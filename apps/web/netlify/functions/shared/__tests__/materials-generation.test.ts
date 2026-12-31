import { loadAptaSources, buildMaterialSourceValidationContext } from "../materials-source-context";
import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import type OpenAI from "openai";
import { requestOpenAiJson } from "../materials-model-client";
import { commitGeneratedLesson } from "../material-components.repository";
import { generateLessonMaterials, processGenerationResult, triggerNextLesson } from "../materials-generation-runtime";
import { resolveVideoDurationPolicy } from "../../../../src/domains/video-duration/video-duration-policy";
import { generateWithRetry, matchesLesson, parseAndValidateMaterialsOutput } from "../materials-generation-helpers";
import { generationFailureMessage, isGenerationStale, isPermanentProviderFailure } from "../../../../src/lib/pipeline-generation-policy";
import { markArtifactGenerationFailed } from "../../../../src/domains/artifacts/lib/artifact-generation-failure";
import type { MaterialsGenerationInput, MaterialsGenerationOutput } from "../../../../src/domains/materials/types/materials.types";
import { normalizeGeneratedDialogueIdentifiers, validateDialogueIdentifiers } from "../../../../src/domains/materials/lib/dialogue-identifiers";
import { validateSofliaDialogueContent } from "../../../../src/domains/materials/validators/materials-control3.validators";
import { validateSofliaDialogueRuntimeConfig } from "../../../../src/domains/publication/lib/soflia-dialogue-runtime-contract";
import { selectMaterialRetryTypes } from "../materials-retry-selection";
import { runInlineValidation, validateGeneratedMaterialLesson, type MaterialComponentRecord } from "../materials-lesson-validation";
import { buildVideoDurationContract } from "../../../../src/domains/video-duration/video-duration-policy";
import { normalizeVideoDurationContent } from "../../../../src/domains/video-duration/video-duration-validation";
import { buildStoryboardNarration } from "../../../../src/domains/materials/generation/video-storyboard-timeline";
import type { VideoGuideContent } from "../../../../src/domains/materials/types/materials.types";
import { CourseSourceError, sourceGroundingFailure } from "../../../../src/domains/course-sources/course-source-error";
import { load } from "../../../../src/app/login/__tests__/source-test-loader";
import { materialSourceSetAvailability } from "../../../../src/domains/course-sources/course-source-material-set";
import { materialGenerationError } from "../../../../src/lib/material-generation-error";
import { synchronizeMaterialLesson } from "../materials-plan-sync";
import { selectLatestComponentsByType } from "../../../../src/domains/materials/lib/material-component-versions";

test("la validación acepta el conjunto automático y las referencias de la lección sin exigir asociaciones manuales", async () => {
  const context = load<typeof import("../materials-source-context")>("netlify/functions/shared/materials-source-context.ts", {
    "../../../src/domains/course-sources/course-source-review.service": {
      readCourseSourcePolicy: async () => ({ policy: "DOCUMENTS_AND_WEB" }),
      readSourceReview: async () => ({
        policy: "DOCUMENTS_AND_WEB", planReady: true, approved: false, coverage: [], associations: [],
        lessons: [{ id: "lesson", title: "Lección", webRequired: 1 }],
        evidence: [{ id: "doc", type: "DOCUMENT", text: "Guía" },
          { id: "web", type: "WEB", lessonId: "lesson", text: "Evidencia" },
          { id: "foreign", type: "WEB", lessonId: "other", text: "Evidencia ajena" }],
      }),
    },
    "../../../src/domains/course-sources/course-source-material-set": { materialSourceSetAvailability },
    "../../../src/domains/curation/lib/lesson-source-requirement": {},
    "./materials-generation-helpers": {},
  });
  const database = { rpc: async (name: string) => {
    assert.equal(name, "current_course_source_component_ids");
    return { data: ["component"], error: null };
  } } as unknown as SupabaseClient;
  const validation = await context.loadMaterialSourceValidationContext(database, "artifact", [{ lesson_id: "lesson-G2" }]);
  assert.deepEqual([...(validation.validSourceIdsByLesson.get("lesson-G2") || [])], ["doc", "web"]);
  assert.deepEqual([...(validation.validComponentIds || [])], ["component"]);
});

test("un fallo de despacho individual despierta la cola sin detener la generación global", async () => {
  const writes: string[] = [];
  const dispatches: Array<{ payload: Record<string,unknown>; options: { onFailure?: (error: Error)=>Promise<void> } }> = [];
  const helpers = load<{callMaterialsNetlifyFunction: (name:string,payload:Record<string,unknown>,fallback:string)=>Promise<unknown>}>("src/domains/materials/actions/materials-action-helpers.ts", {
    "@/lib/server/background-function-client": { dispatchBackgroundFunctionJson: async (_name:string,payload:Record<string,unknown>,options:typeof dispatches[number]["options"])=>{dispatches.push({payload,options});} },
    "@/lib/pipeline-generation-policy": { generationFailureMessage },
    "@/lib/server/artifact-action-auth": { getServiceRoleClient: ()=>({rpc:async()=>{writes.push("lesson");return {error:null};}}) },
    "@/lib/server/tenant-context": {},
    "../services/materials-generation-recovery": {markMaterialsGenerationFailed:async()=>{writes.push("parent");}},
  });
  await helpers.callMaterialsNetlifyFunction("materials-generation-background", {materialsId:"m",artifactId:"a",version:1,lessonId:"lesson",iterationNumber:2,mode:"single-lesson"},"fallo");
  await dispatches[0].options.onFailure!(new Error("timeout privado"));
  assert.deepEqual(writes,["lesson"]);
  assert.equal(dispatches[1].payload.mode,"process-next");
  assert.equal(dispatches[1].payload.version,1);
});

test("respaldo distingue rechazo de citas de indisponibilidad sin filtrar contenido", () => {
  for (const groundingReason of ["UNSUPPORTED_OUTPUT", "SOURCE_NOT_IN_CONTEXT", "QUOTE_NOT_IN_SOURCE", "CLAIM_NOT_IN_OUTPUT"] as const) {
    const diagnostic = sourceGroundingFailure(new CourseSourceError(409, "contenido privado", groundingReason));
    assert.equal(diagnostic.code, groundingReason);
    assert.doesNotMatch(diagnostic.message, /contenido privado/);
  }
  assert.equal(sourceGroundingFailure(new CourseSourceError(503, "privado")).code, "GROUNDING_UNAVAILABLE");
  assert.equal(sourceGroundingFailure(new CourseSourceError(413, "privado")).code, "GROUNDING_SIZE_LIMIT");
  assert.equal(sourceGroundingFailure(new DOMException("privado", "TimeoutError")).code, "GROUNDING_TIMEOUT");
  assert.equal(sourceGroundingFailure(new CourseSourceError(409, "privado")).code, "GROUNDING_CONFLICT");
  assert.equal(sourceGroundingFailure({ statusCode: 429, message: "privado" }).code, "GROUNDING_PROVIDER_LIMIT");
  assert.equal(sourceGroundingFailure({ statusCode: 401 }).code, "GROUNDING_PROVIDER_CONFIGURATION");
  assert.equal(sourceGroundingFailure({ name: "AI_NoObjectGeneratedError" }).code, "GROUNDING_INVALID_RESPONSE");
});

function recoveredVideoFixture(repetitions = 90) {
  const contract = buildVideoDurationContract(undefined, "VIDEO_DEMO");
  const video = normalizeVideoDurationContent({
    title: "Demostración", script: { sections: Array.from({ length: 7 }, (_, index) => ({
      section_number: index + 1, section_type: "demonstration", narration_text: "contenido ".repeat(repetitions).trim(),
      on_screen_text: `Paso ${index + 1}`, visual_notes: "Mostrar resultado", duration_seconds: 0,
    })) }, storyboard: [],
  }, contract) as VideoGuideContent;
  video.storyboard = buildStoryboardNarration(video, contract).map((take, index) => ({
    ...take, visual_type: index < contract.minimumBrollTakes ? "b_roll" : "screen_recording", visual_content: "Resultado", on_screen_text: "Paso",
  }));
  return { contract, video };
}

test("global resume selects only missing or invalid demo and preserves successful components", () => {
  const { contract, video } = recoveredVideoFixture();
  const input: MaterialsGenerationInput = { ...dialogueInput, lesson: { ...dialogueInput.lesson, components: [
    { type: "READING", summary: "Lectura" }, { type: "VIDEO_DEMO", summary: "Demostración", duration_contract: contract },
  ] } };
  const reading: MaterialComponentRecord = { id: "reading-1", type: "READING", content: { title: "Lectura", body_html: "Texto" }, iteration_number: 1 };
  const invalid: MaterialComponentRecord = { id: "video-1", type: "VIDEO_DEMO", content: {}, iteration_number: 1 };
  assert.deepEqual(selectMaterialRetryTypes(input, [reading]), ["VIDEO_DEMO"]);
  assert.deepEqual(selectMaterialRetryTypes(input, [reading, invalid]), ["VIDEO_DEMO"]);
  const saved = [reading, { ...invalid, content: video as unknown as Record<string, unknown>, assets: { video_duration_contract: contract }, iteration_number: 2 }];
  // Valid components are revalidated without generating replacements.
  assert.deepEqual(selectMaterialRetryTypes(input, saved), []);
  assert.equal(reading.iteration_number, 1);
  const sourced = { ...input, requires_sources: true, required_source_count: 1 };
  assert.deepEqual(selectMaterialRetryTypes(sourced, saved), ["READING"]);
});

test("20 lessons retain their mixed-generation components across repeated validation", () => {
  const { contract, video } = recoveredVideoFixture();
  for (let index = 0; index < 20; index++) {
    const lesson = { id: `lesson-${index}`, materials_id: "materials-1", lesson_id: `source-lesson-${index}`,
      updated_at: "2026-09-24T12:00:00Z", state: "GENERATED", expected_components: ["READING", "VIDEO_DEMO"] };
    const components: MaterialComponentRecord[] = [
      { id: "reading", type: "READING", content: { title: "Lectura" }, iteration_number: 1 },
      { id: "demo", type: "VIDEO_DEMO", content: video as unknown as Record<string, unknown>,
        assets: { video_duration_contract: contract }, iteration_number: index < 5 ? 2 : 1,
        validation_status: "FAIL", validation_errors: ["Error anterior ya corregido"] },
    ];
    const original = structuredClone(components);
    const context = { requiresSources: false, requiredSourcesByLesson: new Map<string, number>(), validSourceIdsByLesson: new Map<string, Set<string>>() };
    const first = runInlineValidation(lesson, components, context);
    assert.deepEqual(first, { control3_consistency: "PASS", control4_sources: "PASS", control5_quiz: "PASS", errors: [] });
    assert.deepEqual(runInlineValidation(lesson, components, context), first);
    assert.deepEqual(components, original);
    const broken = structuredClone(components);
    broken[1].content = {};
    const failed = runInlineValidation(lesson, broken, context);
    assert.equal(failed.control3_consistency, "FAIL");
    assert.ok(failed.errors.some((error) => error.includes("VIDEO_DEMO")));
  }
});

test("a successful partial regeneration is complete only when the whole lesson passes validation", () => {
  const { contract, video } = recoveredVideoFixture();
  const input: MaterialsGenerationInput = { ...dialogueInput, requires_sources: false, lesson: { ...dialogueInput.lesson, components: [
    { type: "READING", summary: "Lectura" }, { type: "VIDEO_DEMO", summary: "Demo", duration_contract: contract },
  ] } };
  const output: MaterialsGenerationOutput = { components: { VIDEO_DEMO: video }, source_refs_used: [] };
  const missing = validateGeneratedMaterialLesson(input, output);
  assert.equal(missing.control3_consistency, "FAIL");
  assert.ok(missing.errors.some((error) => error.includes("READING")));
  const saved: MaterialComponentRecord[] = [
    { id: "reading", type: "READING", content: { title: "Lectura" }, iteration_number: 1 },
    { id: "old-video", type: "VIDEO_DEMO", content: {}, iteration_number: 2, validation_status: "FAIL" },
  ];
  assert.deepEqual(validateGeneratedMaterialLesson(input, output, saved).errors, []);
  assert.deepEqual(output.source_refs_used, []);
  assert.equal(saved[1].validation_status, "FAIL", "the preflight must not mutate stored snapshots");
  assert.deepEqual(validateGeneratedMaterialLesson(input, output, saved, "vigente").errors, [
    "READING no tiene distribución registrada",
  ]);
});

test("quiz option failures are assigned to Control 5 without relying on message capitalization", () => {
  const lesson = { id: "lesson", lesson_id: "lesson", materials_id: "materials", updated_at: "", expected_components: ["QUIZ"] };
  const components = [{ id: "quiz", type: "QUIZ", content: { items: Array.from({ length: 3 }, () => ({
    type: "MULTIPLE_CHOICE", options: ["A", "Opción con contenido real"], correct_answer: "Opción con contenido real", explanation: "Esta explicación sí es suficientemente larga.",
  })) } }];
  const result = runInlineValidation(lesson, components, { requiresSources: false, requiredSourcesByLesson: new Map(), validSourceIdsByLesson: new Map() });
  assert.equal(result.control3_consistency, "PASS");
  assert.equal(result.control5_quiz, "FAIL");
  assert.ok(result.errors.some((error) => error.includes("opcion(es)")));
});

const content: MaterialsGenerationOutput = { components: { EXERCISE: { title: "Práctica", body_html: "Texto", instructions: "Comparar", expected_outcome: "Resultado" } }, source_refs_used: [] };
const runtime = { temperature: 0.7, thinkingLevel: "medium" };

const execution = { materialsId: "materials-1", version: 3 };

function dialogueFixture() {
  return {
    interactionType: "soflia_dialogue", runtimeType: "SOFLIA_DIALOGUE", schemaVersion: "1.0.0",
    title: "Audio original y firma sonora", visibleGoal: "Crear una firma sonora",
    learningObjective: "Crear una estrategia de audio original con transparencia sobre IA",
    scenario: "Diseña el audio de una campaña", openingMessage: "¿Qué identidad sonora propones?",
    studentRole: "Productor", sofliaRole: "Tutora", rescueContent: "Explica la autoría y el uso de IA",
    successCriteria: [
      { id: "Firma-Sonóra", label: "Identidad", description: "Justifica la firma sonora", required: true },
      { id: "2 transparencia", label: "Transparencia", description: "Declara el uso de IA", required: true },
    ],
    hintLadder: [
      { id: "Pista-1", level: 1, targetCriterionId: "Firma-Sonóra", content: "Piensa en un motivo reconocible" },
      { id: "Pista-2", level: 2, targetCriterionId: "2 transparencia", content: "Identifica los elementos generados" },
    ],
    expectedEvidence: ["Estrategia justificada"], commonMistakes: ["Omitir la autoría"], challengePrompts: ["Adapta tu propuesta"],
    rubric: [{ id: "Calidad del Audio", label: "Calidad", description: "Coherencia de la propuesta", weight: 100 }],
    policy: { approvalMinimum: 80, maxTurns: 8, maxHints: 3 },
  };
}

const dialogueInput = {
  lesson: { lesson_id: "lesson-4-4", lesson_title: "Audio original", module_id: "module-4", module_title: "Audio", oa_text: "Crear audio original", components: [{ type: "DIALOGUE", summary: "Práctica" }], quiz_spec: null, requires_demo_guide: false },
  sources: [], iteration_number: 3,
} as MaterialsGenerationInput;

test("dialogue generation repairs ID formatting and references before persistence without changing teaching content", () => {
  const dialogue = dialogueFixture();
  const original = structuredClone(dialogue);
  const output = parseAndValidateMaterialsOutput(dialogueInput, { components: { DIALOGUE: dialogue }, source_refs_used: [] });
  const fixed = output.components.DIALOGUE as unknown as ReturnType<typeof dialogueFixture>;
  assert.deepEqual(fixed.successCriteria.map((item) => item.id), ["firma_sonora", "criterion_2_transparencia"]);
  assert.deepEqual(fixed.hintLadder.map((item) => item.targetCriterionId), ["firma_sonora", "criterion_2_transparencia"]);
  assert.deepEqual(fixed.hintLadder.map((item) => item.id), ["pista_1", "pista_2"]);
  assert.equal(fixed.rubric[0].id, "calidad_del_audio");
  assert.deepEqual(dialogue, original, "normalization must not mutate model output");
  assert.equal(fixed.successCriteria[0].description, original.successCriteria[0].description);
  assert.equal(fixed.hintLadder[1].content, original.hintLadder[1].content);
  assert.deepEqual(normalizeGeneratedDialogueIdentifiers(fixed), fixed, "normalization must be idempotent");
  assert.deepEqual(validateSofliaDialogueContent(fixed), []);
  assert.equal(validateSofliaDialogueRuntimeConfig(fixed).valid, true);
});

test("criterion normalization resolves only unambiguous equivalent references", () => {
  const dialogue = dialogueFixture();
  dialogue.hintLadder[0].targetCriterionId = "firma_sonora";
  assert.doesNotThrow(() => parseAndValidateMaterialsOutput(dialogueInput, { components: { DIALOGUE: dialogue }, source_refs_used: [] }));
  dialogue.successCriteria[1].id = "firma sonora";
  assert.throws(() => normalizeGeneratedDialogueIdentifiers(dialogue), /ambiguo/);
  dialogue.hintLadder[0].targetCriterionId = "Firma-Sonóra";
  dialogue.hintLadder[1].targetCriterionId = "firma sonora";
  const normalized = normalizeGeneratedDialogueIdentifiers(dialogue) as ReturnType<typeof dialogueFixture>;
  assert.deepEqual(normalized.successCriteria.map((item) => item.id), ["firma_sonora", "firma_sonora_2"]);
  assert.deepEqual(normalized.hintLadder.map((item) => item.targetCriterionId), ["firma_sonora", "firma_sonora_2"]);
});

test("normalization reserves already valid IDs and rejects absent or duplicated IDs", () => {
  const dialogue = dialogueFixture();
  dialogue.successCriteria[1].id = "firma_sonora";
  dialogue.hintLadder[1].targetCriterionId = "firma_sonora";
  const normalized = normalizeGeneratedDialogueIdentifiers(dialogue) as ReturnType<typeof dialogueFixture>;
  assert.deepEqual(normalized.successCriteria.map((item) => item.id), ["firma_sonora_2", "firma_sonora"]);
  assert.deepEqual(normalized.hintLadder.map((item) => item.targetCriterionId), ["firma_sonora_2", "firma_sonora"]);
  dialogue.successCriteria[1].id = dialogue.successCriteria[0].id;
  assert.throws(() => normalizeGeneratedDialogueIdentifiers(dialogue), /duplicado/);
  dialogue.successCriteria[1].id = "";
  assert.throws(() => normalizeGeneratedDialogueIdentifiers(dialogue), /no vacíos/);
});

test("unrepairable dialogues fail before being accepted as generated", () => {
  const dialogue = dialogueFixture();
  dialogue.hintLadder[0].targetCriterionId = "criterio_que_no_existe";
  assert.throws(() => parseAndValidateMaterialsOutput(dialogueInput, { components: { DIALOGUE: dialogue }, source_refs_used: [] }), /DIALOGUE_IDENTIFIER_INVALID/);
  dialogue.hintLadder[0].targetCriterionId = dialogue.successCriteria[0].id;
  dialogue.rubric[0].weight = 25;
  assert.throws(() => parseAndValidateMaterialsOutput(dialogueInput, { components: { DIALOGUE: dialogue }, source_refs_used: [] }), /DIALOGUE_CONTRACT_INVALID.*sumar 100/);
  assert.throws(() => parseAndValidateMaterialsOutput(dialogueInput, { components: { DIALOGUE: { scenes: [] } }, source_refs_used: [] }), /DIALOGUE_CONTRACT_INVALID.*legacy/);
});

test("all validation boundaries reject duplicate IDs and avoid cascading errors for later valid criteria", () => {
  const dialogue = dialogueFixture();
  dialogue.successCriteria[1].id = "valid_criterion";
  dialogue.hintLadder = [{ id: "hint_1", level: 1, content: "Pista", targetCriterionId: "valid_criterion" }];
  const errors = validateDialogueIdentifiers(dialogue);
  assert.ok(errors.some((error) => error.includes("successCriteria")));
  assert.ok(!errors.some((error) => error.includes("criterios existentes")), "a malformed first criterion must not hide valid later ones");
  dialogue.successCriteria[0].id = "valid_criterion";
  assert.ok(validateSofliaDialogueContent(dialogue).some((error) => error.includes("duplicados")));
  assert.ok(validateSofliaDialogueRuntimeConfig(dialogue).errors.some((error) => error.includes("duplicados")));
});

test("bounded model retries receive dialogue contract feedback instead of repeating the same request", async (context) => {
  const originalFetch = globalThis.fetch;
  const originalKey = process.env.OPENAI_API_KEY;
  process.env.OPENAI_API_KEY = "test-key";
  context.after(() => {
    globalThis.fetch = originalFetch;
    if (originalKey === undefined) delete process.env.OPENAI_API_KEY;
    else process.env.OPENAI_API_KEY = originalKey;
  });
  const prompts: string[] = [];
  globalThis.fetch = async (_url, options) => {
    const payload = JSON.parse(String(options?.body)) as { input: string };
    prompts.push(payload.input);
    const dialogue = dialogueFixture();
    if (prompts.length === 1) dialogue.hintLadder[0].targetCriterionId = "unknown_criterion";
    const generated = JSON.stringify({ components: { DIALOGUE: dialogue }, source_refs_used: [] });
    return new Response(JSON.stringify({ status: "completed", output_text: generated, output: [{ type: "message", role: "assistant", content: [{ type: "output_text", text: generated, annotations: [] }] }] }), { headers: { "content-type": "application/json" } });
  };
  const input = { ...dialogueInput, fix_instructions: "Conserva el objetivo de audio original" };
  const result = await generateWithRetry(input, "[dialogue test]", ["gpt-6-luna"], runtime);
  assert.equal(result.success, true);
  assert.equal(prompts.length, 2);
  assert.match(prompts[0], /Contrato de identificadores DIALOGUE/);
  assert.match(prompts[1], /DIALOGUE_IDENTIFIER_INVALID/);
  assert.match(prompts[1], /Conserva el objetivo de audio original/);
  assert.equal(input.fix_instructions, "Conserva el objetivo de audio original");
});

test("los jobs encadenados conservan el deploy y esperan aceptación HTTP sin flags de build", async (context) => {
  const keys = ["NODE_ENV", "NETLIFY", "URL", "DEPLOY_URL", "NEXT_PUBLIC_SUPABASE_URL", "BACKGROUND_FUNCTION_SECRET"] as const;
  const previous = Object.fromEntries(keys.map(key => [key, process.env[key]]));
  const originalFetch = globalThis.fetch;
  Reflect.deleteProperty(process.env, "NODE_ENV");
  delete process.env.NETLIFY;
  process.env.URL = "https://courseforge.example.com";
  process.env.DEPLOY_URL = "https://build--courseforge.netlify.app";
  process.env.NEXT_PUBLIC_SUPABASE_URL = "https://test.supabase.co";
  process.env.BACKGROUND_FUNCTION_SECRET = "test-background-secret-at-least-32-characters";
  context.after(() => {
    globalThis.fetch = originalFetch;
    for (const key of keys) {
      if (previous[key] === undefined) Reflect.deleteProperty(process.env, key);
      else Reflect.set(process.env, key, previous[key]);
    }
  });
  let localCalls = 0;
  let remoteCalls = 0;
  const fallback = async () => { localCalls++; };
  globalThis.fetch = async (url, options) => {
    remoteCalls++;
    assert.equal(url, "https://build--courseforge.netlify.app/.netlify/functions/materials-generation-background");
    const signed = JSON.parse(String(options?.body)) as { payload: string; signature: string };
    const envelope = JSON.parse(Buffer.from(signed.payload, "base64url").toString("utf8"));
    assert.deepEqual(envelope.value, { materialsId: "materials-1", artifactId: "artifact-1", version: 3, mode: "process-next" });
    assert.ok(signed.signature);
    return new Response(null, { status: 202 });
  };
  await triggerNextLesson("materials-1", "artifact-1", "[test]", 3, fallback);
  assert.equal(remoteCalls, 1);
  assert.equal(localCalls, 0);

  delete process.env.DEPLOY_URL;
  await assert.rejects(triggerNextLesson("materials-1", "artifact-1", "[test]", 3, fallback), /Falta el destino/);
  assert.equal(remoteCalls, 1);
  assert.equal(localCalls, 0);
  process.env.DEPLOY_URL = "https://build--courseforge.netlify.app";

  globalThis.fetch = async () => { throw new TypeError("fetch failed"); };
  await assert.rejects(triggerNextLesson("materials-1", "artifact-1", "[test]", 3, fallback), /fetch failed/);
  globalThis.fetch = async () => new Response(null, { status: 503 });
  await assert.rejects(triggerNextLesson("materials-1", "artifact-1", "[test]", 3, fallback), /HTTP 503/);
  // An HTTP failure must never be reported as a successful timer-based dispatch.
  assert.equal(localCalls, 0);
});

const scopePlans = [{ lesson_id: "lesson-1", lesson_title: "Lesson", module_title: "Module", oa_text: "Aplicar el procedimiento", components: [{ type: "EXERCISE" as const }] }];
function scopeRead(table: string) {
  const query = { select: () => query, eq: () => query,
    single: async () => ({ data: table === "artifacts" ? { organization_id: "org" } : { modules: [{ title: "Module", lessons: [{ id: "lesson-1", title: "Lesson" }] }], state: "STEP_APPROVED" }, error: null }),
    maybeSingle: async () => ({ data: null, error: null }),
  };
  return query;
}
function databaseStub(writeError: { message: string } | null = null, accepted = true) {
  const writes: Array<Record<string, unknown>> = [];
  const database = { from: scopeRead, rpc: async (name: string, payload: Record<string, unknown>) => {
    if (name === "synchronize_material_lesson_plan") {
      const plan = payload.p_plan as { lesson_id: string; lesson_title: string; module_title: string; oa_text?: string; components: Array<{ type: string }> };
      return { error: null, data: { id: payload.p_lesson, ...plan, module_id: "module-1", expected_components: plan.components.map(item => item.type), iteration_count: payload.p_iteration } };
    }
    assert.ok(["commit_material_generation", "commit_material_generation_for_plan"].includes(name));
    writes.push(payload);
    return { error: writeError, data: accepted };
  } } as unknown as SupabaseClient;
  return { database, writes };
}

test("resume revalidates formerly rejected narration without replacing components or requiring a model", async () => {
  const { contract, video } = recoveredVideoFixture(100);
  const saved: MaterialComponentRecord[] = [{
    id: "existing-video", type: "VIDEO_DEMO", content: video as unknown as Record<string, unknown>,
    assets: { video_duration_contract: contract, production_status: "COMPLETED" },
    validation_status: "FAIL", validation_errors: ["NARRATION_TARGET_MISMATCH: legacy target window"], iteration_number: 1,
  }];
  const snapshot = structuredClone(saved);
  for (const iteration of [1, 2]) {
    for (const accepted of [true, false]) {
      const { database, writes } = databaseStub(null, accepted);
      let reads = 0;
      database.from = ((table: string) => table !== "material_components" ? scopeRead(table) : ({ select: () => ({ eq: async () => {
        reads++;
        return { data: saved, error: null };
      } }) })) as unknown as SupabaseClient["from"];
      const result = await generateLessonMaterials({
        execution, supabase: database, resumePendingOnly: true,
        lesson: { id: "lesson-1", lesson_id: "lesson-1", lesson_title: "Lesson", module_id: "module-1", module_title: "Module", expected_components: ["VIDEO_DEMO"], iteration_count: iteration },
        generationContext: { artifactId: "artifact", lessonPlans: [{ ...scopePlans[0], components: [{ type: "VIDEO_DEMO", duration_contract: contract }] }], lessonSources: [], requiresSources: false, videoDurationPolicy: resolveVideoDurationPolicy(undefined) },
        logPrefix: "[resume test]", models: [], modelRuntimeConfig: runtime,
      });
      assert.deepEqual(result, accepted ? { success: true } : { success: false, superseded: true });
      assert.equal(reads, 1);
      assert.equal(writes.length, 1);
      assert.equal(writes[0].p_iteration, iteration);
      assert.equal(writes[0].p_success, true);
      assert.deepEqual(writes[0].p_rows, [], "no component IDs, assets or content are replaced");
      assert.deepEqual(saved, snapshot);
    }
  }
});

test("el conflicto curricular tiene diagnóstico seguro y no recomienda repetir la entrada obsoleta", () => {
  for (const error of [Object.assign(new Error("texto privado"), { code: "MATERIAL_PLAN_CHANGED" }),
    new Error("El plan de esta lección cambió. Actualiza sus materiales antes de regenerar componentes documentales.")]) {
    const diagnostic = materialGenerationError(error, "GENERATION");
    assert.equal(diagnostic.code, "MATERIAL_PLAN_CHANGED");
    assert.equal(diagnostic.stage, "PREPARATION");
    assert.equal(diagnostic.retryable, false);
    assert.match(diagnostic.message, /sincronizar/);
    assert.doesNotMatch(diagnostic.message, /texto privado|GENERATION_FAILED/);
  }
});

test("una migración de sincronización ausente no habilita reutilizar entradas obsoletas", async () => {
  const database = { rpc: async () => ({ data: null, error: { code: "PGRST202", message: "privado" } }) } as unknown as SupabaseClient;
  await assert.rejects(synchronizeMaterialLesson(database, execution, "lesson", scopePlans[0], 1), error => {
    const diagnostic = materialGenerationError(error, "GENERATION");
    assert.equal(diagnostic.code, "MATERIAL_PLAN_SYNC_SCHEMA");
    assert.equal(diagnostic.retryable, false);
    assert.doesNotMatch(diagnostic.message, /privado/);
    return true;
  });
});

test("conserva el video válido y selecciona solo el componente afectado por el plan", () => {
  const { contract, video } = recoveredVideoFixture();
  const input: MaterialsGenerationInput = { ...dialogueInput, lesson: { ...dialogueInput.lesson,
    components: [{ type: "READING", summary: "" }, { type: "VIDEO_DEMO", summary: "", duration_contract: contract }] } };
  const saved: MaterialComponentRecord[] = [
    { id: "reading", type: "READING", content: { title: "Lectura", body: "Contenido" }, assets: { material_plan_requires_generation: true } },
    { id: "video", type: "VIDEO_DEMO", content: video as unknown as Record<string, unknown>, assets: { video_duration_contract: contract, final_video_storage_path: "conservado.mp4" } },
    { id: "retired", type: "EXERCISE", content: {} },
  ];
  const before = structuredClone(saved);
  assert.deepEqual(selectMaterialRetryTypes(input, saved), ["READING"]);
  assert.deepEqual(selectLatestComponentsByType(saved, ["READING", "VIDEO_DEMO"]).map(item => item.id), ["reading", "video"]);
  assert.deepEqual(saved, before);
  const dod = runInlineValidation({ id: "lesson", lesson_id: "lesson", materials_id: "materials", updated_at: "", expected_components: ["READING"] }, saved,
    { requiresSources: false, requiredSourcesByLesson: new Map(), validSourceIdsByLesson: new Map() });
  assert.match(dod.errors.join(" "), /el plan cambió/);
});

test("publicación no ofrece un video retirado aunque el archivo histórico siga almacenado", async () => {
  const reader = load<typeof import("../../../../src/domains/publication/publication-data.server")>("src/domains/publication/publication-data.server.ts", {
    "server-only": {},
    "./lib/publication-payload-builders": { hasVideoComponent: (items: Array<{ type: string }>) => items.some(item => item.type === "VIDEO_DEMO"), sortLessonsNaturally: (items: unknown[]) => items },
    "../materials/lib/material-component-versions": { selectLatestComponentsByType },
    "../production/hyperframes/hyperframes-final-video.service": { HyperframesFinalVideoService: class { async findLatestByComponentIds() { return new Map(); } } },
    "../course-delivery/services/academy-scope.server": {},
    "../course-delivery/lib/academy-scope": {},
  });
  const lessons = [
    { lesson_id: "retirada", lesson_title: "Lección sin video vigente", module_title: "Módulo", expected_components: ["READING"], material_components: [{ id: "video-anterior", type: "VIDEO_DEMO", content: {}, assets: { final_video_storage_path: "anterior.mp4" } }] },
    { lesson_id: "vigente", lesson_title: "Lección con video vigente", module_title: "Módulo", expected_components: ["VIDEO_DEMO"], material_components: [{ id: "video-vigente", type: "VIDEO_DEMO", content: {} }] },
  ];
  const before = structuredClone(lessons);
  const database = { from: (table: string) => {
    const query = { data: lessons, error: null, select: () => query, eq: () => query, maybeSingle: async () => ({ data: { id: "materials" }, error: null }) };
    assert.ok(["materials", "material_lessons"].includes(table));
    return query;
  } } as unknown as SupabaseClient;
  const result = await reader.readPublicationVideoLessons(database, "artifact", "organization");
  assert.deepEqual(Array.from(result.lessons, lesson => lesson.id), ["vigente"]);
  assert.deepEqual(lessons, before);
});

test("el reintento documental tras regenerar Plan usa el objetivo y componentes nuevos antes de llamar al modelo", async context => {
  const requireSibling = createRequire(__filename);
  const sourceService = requireSibling("../../../../src/domains/course-sources/course-source-generation.service");
  context.mock.method(requireSibling("../../../../src/domains/course-delivery/services/academy-scope.server"), "readAcademyScope", async () => ({
    routeHash: null, lessonIds: ["lesson-1"], modules: [{ lessons: [{ id: "lesson-1" }] }],
  }));
  const sourceId = "10000000-0000-4000-8000-000000000001";
  context.mock.method(sourceService, "prepareCourseGeneration", async () => ({
    snapshotId: "snapshot", sources: [{ id: sourceId, kind: "DOCUMENT", title: "Fuente", text: "Evidencia sintética", locator: {} }],
  }));
  context.mock.method(sourceService, "attestCourseGeneration", async () => "10000000-0000-4000-8000-000000000002");
  let calls = 0;
  context.mock.method(requireSibling("../materials-generation-helpers"), "generateWithRetry", async (input: MaterialsGenerationInput) => {
    calls++;
    assert.equal(input.lesson.oa_text, scopePlans[0].oa_text);
    assert.deepEqual(input.lesson.components.map(item => item.type), ["EXERCISE"]);
    return { success: true, content: { components: { EXERCISE: { title: "Aplicación" } }, source_refs_used: [sourceId] } };
  });
  const { database, writes } = databaseStub();
  const result = await generateLessonMaterials({ execution, supabase: database,
    lesson: { id: "material-lesson", lesson_id: "lesson-1-G1", lesson_title: "Lesson", module_id: "module-1", module_title: "Module", oa_text: "Recordar el contenido anterior", expected_components: ["READING"], iteration_count: 2 },
    generationContext: { artifactId: "artifact", lessonPlans: scopePlans, lessonSources: [], requiresSources: true, documentary: true, videoDurationPolicy: resolveVideoDurationPolicy(undefined) },
    logPrefix: "[Prueba plan regenerado]", models: ["simulado"], modelRuntimeConfig: runtime,
  });
  assert.equal(result.success, true);
  assert.equal(calls, 1);
  assert.deepEqual(writes[0].p_plan, scopePlans[0]);
  assert.deepEqual((writes[0].p_rows as Array<{ type: string }>).map(row => row.type), ["EXERCISE"]);
});

test("manual full regeneration still requires generation rather than accepting saved content", async () => {
  const { database, writes } = databaseStub();
  const result = await generateLessonMaterials({
    execution, supabase: database, componentTypes: [],
    lesson: { id: "lesson-1", lesson_id: "lesson-1", lesson_title: "Lesson", module_id: "module-1", module_title: "Module", expected_components: ["EXERCISE"], iteration_count: 2 },
    generationContext: { artifactId: "artifact", lessonPlans: scopePlans, lessonSources: [], requiresSources: false, videoDurationPolicy: resolveVideoDurationPolicy(undefined) },
    logPrefix: "[manual test]", models: [], modelRuntimeConfig: runtime,
  });
  assert.equal(result.success, false, "manual regeneration cannot succeed without a configured model");
  assert.equal(writes[0].p_success, false);
  assert.match(String(writes[0].p_error), /MODEL_SETTING_NOT_CONFIGURED/);
});

test("el reintento híbrido guarda la distribución vigente y conserva el video publicado internamente", async (testContext) => {
  const requireSibling = createRequire(__filename);
  const routeHash = "recorrido-vigente";
  testContext.mock.method(requireSibling("../../../../src/domains/course-delivery/services/academy-scope.server"), "readAcademyScope", async () => ({
    routeHash, lessonIds: ["lesson-1"], modules: [{ lessons: [{ id: "lesson-1" }] }],
  }));
  testContext.mock.method(requireSibling("../materials-generation-helpers"), "generateWithRetry", async (input: MaterialsGenerationInput) => {
    assert.deepEqual(input.lesson.components.map(component => component.type), ["EXERCISE"]);
    return { success: true, content };
  });
  const { contract, video } = recoveredVideoFixture();
  const saved: MaterialComponentRecord[] = [
    { id: "demo-anterior", type: "VIDEO_DEMO", iteration_number: 1, assets: { delivery_route_hash: "anterior" } },
    { id: "demo-vigente", type: "VIDEO_DEMO", iteration_number: 2, content: video as unknown as Record<string, unknown>,
      assets: { delivery_route_hash: routeHash, video_duration_contract: contract, final_video_storage_path: "produccion/prueba.mp4" } },
    { id: "ejercicio", type: "EXERCISE", iteration_number: 2, content: { title: "Práctica" },
      assets: { delivery_route_hash: "anterior" } },
  ];
  const snapshot = structuredClone(saved);
  const { database, writes } = databaseStub();
  database.from = ((table: string) => table !== "material_components" ? scopeRead(table) : ({
    select: () => ({ eq: async () => ({ data: saved, error: null }) }),
  })) as unknown as SupabaseClient["from"];
  const lessonPlan = { lesson_id: "lesson-1", lesson_title: "Lección", module_title: "Módulo",
    delivery_route_hash: routeHash, components: [{ type: "EXERCISE" as const }, { type: "VIDEO_DEMO" as const }] };
  const result = await generateLessonMaterials({
    execution, supabase: database, resumePendingOnly: true,
    lesson: { id: "lesson-1", lesson_id: "lesson-1", lesson_title: "Lección", module_id: "module-1", module_title: "Módulo",
      expected_components: ["EXERCISE", "VIDEO_DEMO"], iteration_count: 3 },
    generationContext: { artifactId: "artifact", lessonPlans: [lessonPlan],
      lessonSources: [], requiresSources: false, videoDurationPolicy: resolveVideoDurationPolicy(undefined) },
    logPrefix: "[Prueba híbrida]", models: [], modelRuntimeConfig: runtime,
  });
  assert.deepEqual(result, { success: true });
  assert.equal(writes.length, 1);
  const rows = writes[0].p_rows as Array<{ type: string; assets: Record<string, unknown>; iteration_number: number }>;
  assert.deepEqual(rows.map(row => [row.type, row.assets.delivery_route_hash, row.iteration_number]), [
    ["EXERCISE", routeHash, 3],
  ]);
  assert.deepEqual(saved, snapshot);
});

test("la lección 1.1 regenera solo el diálogo de otra distribución y conserva MP4 y asignación del demo", async (testContext) => {
  const requireSibling = createRequire(__filename);
  const routeHash = "recorrido-1-1";
  let changed = false;
  let reads = 0;
  testContext.mock.method(requireSibling("../../../../src/domains/course-delivery/services/academy-scope.server"), "readAcademyScope", async () => ({
    routeHash: changed && reads++ > 0 ? "recorrido-nuevo" : routeHash,
    lessonIds: ["lesson-1-1"], modules: [{ lessons: [{ id: "lesson-1-1" }] }],
  }));
  const output = parseAndValidateMaterialsOutput(dialogueInput, { components: { DIALOGUE: dialogueFixture() }, source_refs_used: [] });
  testContext.mock.method(requireSibling("../materials-generation-helpers"), "generateWithRetry", async (input: MaterialsGenerationInput) => {
    assert.deepEqual(input.lesson.components.map(component => component.type), ["DIALOGUE"]);
    return { success: true, content: output };
  });
  const { contract, video } = recoveredVideoFixture();
  const saved: MaterialComponentRecord[] = [
    { id: "dialogue-1-1", type: "DIALOGUE", iteration_number: 1,
      content: output.components.DIALOGUE as unknown as Record<string, unknown>, assets: { delivery_route_hash: "anterior" } },
    { id: "video-1-1", type: "VIDEO_DEMO", iteration_number: 1, content: video as unknown as Record<string, unknown>,
      assets: { delivery_route_hash: routeHash, video_duration_contract: contract,
        final_video_storage_path: "sinteticos/demo-1-1.mp4", video_assignment_id: "asignacion-demo-1-1" } },
  ];
  const original = structuredClone(saved);
  const { database, writes } = databaseStub();
  database.from = ((table: string) => table !== "material_components" ? scopeRead(table) : ({
    select: () => ({ eq: async () => ({ data: saved, error: null }) }),
  })) as unknown as SupabaseClient["from"];
  const lessonPlan = { lesson_id: "lesson-1-1", lesson_title: "Clasificación inicial de usos y límites", module_title: "Módulo 1",
    delivery_route_hash: routeHash, components: [{ type: "DIALOGUE" as const }, { type: "VIDEO_DEMO" as const }] };
  const params = {
    execution, supabase: database, componentTypes: ["DIALOGUE"], iterationNumber: 2,
    lesson: { id: "material-lesson-1-1", lesson_id: "lesson-1-1", lesson_title: lessonPlan.lesson_title, module_id: "module-1", module_title: "Módulo 1",
      expected_components: ["DIALOGUE", "VIDEO_DEMO"], iteration_count: 2 },
    generationContext: { artifactId: "artifact", lessonPlans: [lessonPlan], lessonSources: [], requiresSources: false,
      videoDurationPolicy: resolveVideoDurationPolicy(undefined) },
    logPrefix: "[Prueba diálogo 1.1]", models: [], modelRuntimeConfig: runtime,
  };
  assert.deepEqual(await generateLessonMaterials(params), { success: true });
  assert.equal(writes.length, 1);
  const rows = writes[0].p_rows as Array<{ type: string; assets: Record<string, unknown>; iteration_number: number }>;
  assert.deepEqual(rows.map(row => [row.type, row.assets.delivery_route_hash, row.iteration_number]), [["DIALOGUE", routeHash, 2]]);
  assert.deepEqual(saved, original);
  const validationLesson = { id: "material-lesson-1-1", materials_id: "materials-1", lesson_id: "lesson-1-1", updated_at: "",
    expected_components: ["DIALOGUE", "VIDEO_DEMO"] };
  const sourceContext = { requiresSources: false, requiredSourcesByLesson: new Map<string, number>(), validSourceIdsByLesson: new Map<string, Set<string>>() };
  assert.ok(runInlineValidation(validationLesson, saved, sourceContext, routeHash).errors.some(error => error.includes("DIALOGUE pertenece a otra distribución")));
  changed = true;
  await assert.rejects(generateLessonMaterials(params), /recorrido cambió/);
  assert.equal(writes.length, 1, "un recorrido cambiado no debe guardar un segundo resultado");
});

test("Nexus revisa de nuevo el componente corregido y guarda solo contenido confirmado", async (testContext) => {
  const requireSibling = createRequire(__filename);
  const sourceService = requireSibling("../../../../src/domains/course-sources/course-source-generation.service");
  testContext.mock.method(requireSibling("../../../../src/domains/course-delivery/services/academy-scope.server"), "readAcademyScope", async () => ({ routeHash: null, lessonIds: ["lesson-1"], modules: [{ lessons: [{ id: "lesson-1" }] }] }));
  const helpers = requireSibling("../materials-generation-helpers");
  const sourceId = "10000000-0000-4000-8000-000000000001";
  const receipt = "10000000-0000-4000-8000-000000000002";
  const original = { ...dialogueFixture(), title: "Versión inicial" };
  const corrected = { ...original, title: "Versión corregida" };
  const lesson = { id: "material-lesson", lesson_id: "lesson-1-G1", lesson_title: "Lección", module_id: "module-1", module_title: "Módulo", expected_components: ["DIALOGUE"], iteration_count: 2 };
  testContext.mock.method(sourceService, "prepareCourseGeneration", async () => ({
    snapshotId: "snapshot", sources: [{ id: sourceId, kind: "DOCUMENT", title: "Fuente", text: "Evidencia sintética", locator: {} }],
  }));
  const requests: MaterialsGenerationInput[] = [];
  testContext.mock.method(helpers, "generateWithRetry", async (input: MaterialsGenerationInput) => {
    requests.push(input);
    const dialogue = normalizeGeneratedDialogueIdentifiers(requests.length === 1 ? original : corrected);
    return { success: true, content: { components: { DIALOGUE: dialogue }, source_refs_used: [sourceId] } };
  });
  const reviews: string[] = [];
  testContext.mock.method(sourceService, "attestCourseGeneration", async (_admin: unknown, _context: unknown, component: { title: string }, _models: unknown, _deadline: unknown, explain?: (detail: string, repairs: unknown[]) => void) => {
    reviews.push(component.title);
    explain?.("[CAMPO: title] [CAMPO: inexistente] Motivo privado", [
      { path: "title", original: original.title, replacement: corrected.title },
      { path: "title", original: "inexistente", replacement: "no usar" },
    ]);
    if (component.title === original.title) throw new CourseSourceError(409, "Rechazado", "UNSUPPORTED_OUTPUT");
    return receipt;
  });
  const { database, writes } = databaseStub();
  const result = await generateLessonMaterials({
    execution, supabase: database, lesson,
    generationContext: { artifactId: "artifact", lessonPlans: [{ lesson_id: "lesson-1", lesson_title: "Lección", module_title: "Módulo", components: [{ type: "DIALOGUE" }] }], lessonSources: [], requiresSources: true, documentary: true, videoDurationPolicy: resolveVideoDurationPolicy(undefined) },
    logPrefix: "[Prueba documental]", models: ["gpt-6-luna"], modelRuntimeConfig: runtime,
  });
  assert.deepEqual(result, { success: true });
  assert.deepEqual(reviews, [original.title, corrected.title]);
  assert.equal(requests.length, 2);
  assert.match(requests[1].fix_instructions || "", /sin respaldo/);
  assert.match(requests[1].fix_instructions || "", /Versión corregida/);
  assert.doesNotMatch(requests[1].fix_instructions || "", /inexistente|Motivo privado/);
  assert.equal(writes.length, 1);
  const [row] = writes[0].p_rows as Array<{ content: { title: string }; assets: Record<string, unknown> }>;
  assert.equal(row.content.title, corrected.title);
  assert.equal(row.assets.course_source_evidence_id, receipt);
});

test("component replacement and lesson state are committed atomically with execution ownership", async () => {
  const { database, writes } = databaseStub();
  await commitGeneratedLesson(database, "lesson-1", content, 2, "[test]", ["EXERCISE"], {}, { ...execution, success: true });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].p_version, 3);
  assert.equal(writes[0].p_iteration, 2);
  assert.equal(writes[0].p_success, true);
  assert.deepEqual((writes[0].p_rows as Array<{ type: string }>).map(row => row.type), ["EXERCISE"]);
});

test("persistence failure never marks the lesson GENERATED", async () => {
  const { database, writes } = databaseStub({ message: "write failed" });
  await assert.rejects(processGenerationResult({ execution, supabase: database, lessonId: "lesson-1", lessonTitle: "Lección", result: { success: true, content }, iterationNumber: 2, logPrefix: "[test]" }));
  assert.equal(writes.length, 1);
});

test("partial failure commits successful materials with NEEDS_FIX", async () => {
  const { database, writes } = databaseStub();
  const result = await processGenerationResult({ execution, supabase: database, lessonId: "lesson-1", lessonTitle: "Lección", result: { success: false, content, error: "VIDEO_DEMO/GENERATION_FAILED" }, iterationNumber: 2, logPrefix: "[test]" });
  assert.equal(result.success, false);
  assert.equal(writes[0].p_success, false);
  assert.equal(writes[0].p_error, "VIDEO_DEMO/GENERATION_FAILED");
  assert.equal((writes[0].p_rows as unknown[]).length, 1);
});

test("cancelled or replaced executions never report success", async () => {
  const { database } = databaseStub(null, false);
  const result = await processGenerationResult({ execution, supabase: database, lessonId: "lesson-1", lessonTitle: "Lección", result: { success: true, content }, iterationNumber: 2, logPrefix: "[test]" });
  assert.deepEqual(result, { success: false, superseded: true });
});


test("OpenAI requests disable hidden retries and reject truncated JSON", async () => {
  let options: { maxRetries: number; timeout: number; signal: AbortSignal } | undefined;
  const client = { responses: { create: async (_request: unknown, settings: typeof options) => { options = settings; return { output_text: '{}', status: "incomplete", incomplete_details: { reason: "max_output_tokens" } }; } } } as unknown as OpenAI;
  await assert.rejects(requestOpenAiJson(client, "gpt-test", "prompt", runtime, 5_000), /TRUNCATED_MODEL_JSON/);
  assert.equal(options?.maxRetries, 0);
  assert.equal(options?.timeout, 5_000);
  assert.ok(options?.signal instanceof AbortSignal);
});

test("courses without external curation keep an empty source list", async () => {
  const database = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) }) } as unknown as SupabaseClient;
  assert.deepEqual(await loadAptaSources(database, "artifact-1"), []);
});

test("an exhausted lesson budget prevents non-video provider calls", async () => {
  const result = await generateWithRetry({} as MaterialsGenerationInput, "[test]", ["gemini-test"], runtime, undefined, undefined, undefined, Date.now() - 1);
  assert.equal(result.success, false);
  assert.match(result.error ?? "", /MATERIALS_TIME_BUDGET_EXHAUSTED/);
});

test("matching titles never assign another identified lesson's sources", () => {
  assert.equal(matchesLesson({ lesson_id: "lesson-1", lesson_title: "Introduction" }, { lesson_id: "undefined-G1", lesson_title: "Introduction" }), true);
  assert.equal(matchesLesson({ lesson_id: "lesson-2", lesson_title: "Introduction" }, { lesson_id: "lesson-1-G1", lesson_title: "Introduction" }), false);
  assert.equal(matchesLesson({ lesson_id: "lesson-1", lesson_title: "Introduction" }, { lesson_id: "lesson-1-G1", lesson_title: "Introduction" }), true);
});

test("post-generation validation resolves all 20 persisted lesson IDs like generation", () => {
  const contract = buildVideoDurationContract(undefined, "VIDEO_DEMO");
  const plans = Array.from({ length: 20 }, (_, index) => ({
    lesson_id: `lesson-${index + 1}`, lesson_title: "Introducción", module_title: "Módulo",
    components: [{ type: "VIDEO_DEMO" as const, duration_contract: { ...contract, targetDurationSeconds: 720 } }],
  }));
  const lessons = plans.map((plan, index) => ({
    id: `material-lesson-${index}`, lesson_id: `${plan.lesson_id}-G${index + 1}`,
    lesson_title: plan.lesson_title, materials_id: "materials", updated_at: "", expected_components: ["EXERCISE"],
  }));
  const sources = plans.flatMap((plan) => Array.from({ length: 4 }, (_, index) => ({
    id: `${plan.lesson_id}-source-${index}`, lesson_id: plan.lesson_id,
    lesson_title: plan.lesson_title, source_ref: `https://example.test/${plan.lesson_id}/${index}`,
  })));
  const context = buildMaterialSourceValidationContext(lessons, plans, sources, true);
  for (const lesson of lessons) {
    const refs = [...context.validSourceIdsByLesson.get(lesson.lesson_id)!];
    assert.equal(refs.length, 4, "identical titles must not mix sources from different lessons");
    assert.equal(context.requiredSourcesByLesson.get(lesson.lesson_id), 4, "the suffix must not lose the plan's coverage requirement");
    const components = [{ id: "exercise", type: "EXERCISE", content: { title: "Práctica" }, source_refs: refs }];
    assert.equal(runInlineValidation(lesson, components, context).control4_sources, "PASS");
    const badRefs = [refs[0], refs[0], "unknown", "foreign-source"];
    const failed = runInlineValidation(lesson, [{ ...components[0], source_refs: badRefs }], context);
    assert.equal(failed.control4_sources, "FAIL");
    assert.ok(failed.errors.includes("La lección utiliza 1/4 fuentes validadas requeridas"));
    assert.ok(failed.errors.includes("2 referencia(s) no pertenecen a las fuentes válidas de la lección"));
  }
});

test("source context supports legacy title matching but rejects conflicting IDs", () => {
  const lesson = { lesson_id: "lesson-1-G1", lesson_title: "Introducción" };
  const sources = [
    { id: "legacy", lesson_id: null, lesson_title: " Introduccion ", source_ref: "https://example.test/1" },
    { id: "own", lesson_id: "lesson-1-G9", source_ref: "https://example.test/2" },
    { id: "foreign", lesson_id: "lesson-2", lesson_title: "Introducción", source_ref: "https://example.test/3" },
  ];
  const context = buildMaterialSourceValidationContext([lesson], [], sources, true);
  assert.deepEqual([...context.validSourceIdsByLesson.get(lesson.lesson_id)!], ["legacy", "own"]);
  const empty = buildMaterialSourceValidationContext([lesson], [], [], true);
  const materialLesson = { ...lesson, id: "lesson", materials_id: "materials", updated_at: "" };
  assert.equal(runInlineValidation(materialLesson, [], empty).control4_sources, "FAIL");
  assert.equal(runInlineValidation(materialLesson, [], { ...empty, requiresSources: false }).control4_sources, "PASS");
});

test("shared source loading scopes approved rows to the artifact and excludes failed reports", async () => {
  const filters: Array<[string, unknown]> = [];
  const rows = [
    { id: "valid", validation_report: { status: "valid" } },
    { id: "legacy", validation_report: null },
    { id: "invalid", validation_report: { status: "invalid" } },
    { id: "pending", validation_report: { status: "pending" } },
  ];
  const database = { from: (table: string) => {
    const query = {
      select: () => query,
      eq: (field: string, value: unknown) => { filters.push([`${table}.${field}`, value]); return query; },
      maybeSingle: async () => ({ data: { id: "curation-1" }, error: null }),
      then: (resolve: (result: unknown) => unknown) => Promise.resolve({ data: rows, error: null }).then(resolve),
    };
    return query;
  } } as unknown as SupabaseClient;
  assert.deepEqual((await loadAptaSources(database, "artifact-1")).map((row) => row.id), ["valid", "legacy"]);
  assert.deepEqual(filters, [["curation.artifact_id", "artifact-1"], ["curation_rows.curation_id", "curation-1"], ["curation_rows.apta", true]]);
});

test("source-required lessons fail before spending provider tokens when coverage is missing", async () => {
  const { database, writes } = databaseStub();
  const result = await generateLessonMaterials({ execution, supabase: database,
    lesson: { id: "lesson-1", lesson_id: "lesson-1-G1", lesson_title: "Lesson", module_id: "module-1", module_title: "Module", expected_components: ["EXERCISE"], iteration_count: 1 },
    generationContext: { artifactId: "artifact", lessonPlans: scopePlans, lessonSources: [], requiresSources: true, videoDurationPolicy: resolveVideoDurationPolicy(undefined) },
    logPrefix: "[test]", models: ["invalid-model-must-never-be-called"], modelRuntimeConfig: runtime,
  });
  assert.equal(result.success, false);
  assert.match(String(writes[0].p_error), /Fuentes insuficientes/);
  assert.deepEqual(writes[0].p_rows, []);
});

test("source-required model output must cite the required validated sources", () => {
  const input = {
    lesson: { lesson_id: "lesson-1", lesson_title: "Lesson", module_id: "module-1", module_title: "Module", oa_text: "Apply", components: [{ type: "EXERCISE", summary: "Practice" }], quiz_spec: null, requires_demo_guide: false },
    sources: [
      { id: "source-1", source_title: "One", source_ref: "https://example.test/1", cobertura_completa: true },
      { id: "source-2", source_title: "Two", source_ref: "https://example.test/2", cobertura_completa: true },
    ],
    requires_sources: true,
    required_source_count: 2,
    iteration_number: 1,
  } as MaterialsGenerationInput;
  const response = { components: { EXERCISE: { title: "Practice" } }, source_refs_used: ["source-1"] };
  assert.throws(
    () => parseAndValidateMaterialsOutput(input, response),
    /INSUFFICIENT_SOURCE_USAGE/,
  );
  assert.doesNotThrow(() => parseAndValidateMaterialsOutput(input, {
    ...response,
    source_refs_used: ["source-1", "source-2"],
  }));
});

test("provider failures are actionable without leaking response bodies", () => {
  assert.match(generationFailureMessage({ status: 404 }), /modelo.*no está disponible/);
  assert.match(generationFailureMessage(new Error("No object generated: response did not match schema")), /formato inválido/);
  assert.match(generationFailureMessage({ code: "23514", message: "secret payload" }), /base de datos/);
  assert.match(generationFailureMessage(new Error("MATERIAL_PRUNE_REFERENCED: hay lecciones")), /trabajo de Producción vinculado.*no se eliminó nada/);
  assert.match(generationFailureMessage({ status: 429, code: "insufficient_quota", message: "secret" }), /saldo/);
  assert.equal(isPermanentProviderFailure({ status: 429, code: "insufficient_quota" }), true);
  assert.equal(isPermanentProviderFailure({ status: 429 }), false);
  assert.equal(generationFailureMessage(new Error("secret")).includes("secret"), false);
  assert.equal(isGenerationStale(new Date(0).toISOString(), 16 * 60_000), true);
  assert.equal(isGenerationStale("invalid"), false);
});

test("initial generation failures are persisted only for the owning running execution", async () => {
  const filters: Array<[string, unknown]> = [];
  let update: { state?: string; validation_report?: { results: Array<{ message: string }> } } = {};
  const query = {
    update: (payload: typeof update) => { update = payload; return query; },
    eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
    then: (resolve: (value: { error: null }) => unknown) => Promise.resolve({ error: null }).then(resolve),
  };
  const database = { from: () => query } as unknown as SupabaseClient;
  await markArtifactGenerationFailed(database, "artifact-1", "run-1", { status: 429, code: "insufficient_quota" });
  assert.equal(update.state, "ESCALATED");
  assert.match(update.validation_report!.results[0].message, /saldo/);
  assert.deepEqual(filters, [["id", "artifact-1"], ["state", "GENERATING"], ["generation_metadata->>run_id", "run-1"]]);
});

test("source refs given as source_ref resolve to the source id; ambiguous or foreign refs are rejected", () => {
  const sources = [
    { id: "doc-1", source_title: "Manual", source_ref: "document:doc-1", cobertura_completa: true },
    { id: "web-1", source_title: "Guía A", source_ref: "https://example.test/guia", cobertura_completa: true },
    { id: "web-2", source_title: "Guía B", source_ref: "https://example.test/guia", cobertura_completa: true },
  ];
  const sourcedInput = { ...dialogueInput, sources, requires_sources: true, required_source_count: 1 } as MaterialsGenerationInput;
  const output = parseAndValidateMaterialsOutput(sourcedInput, { components: { DIALOGUE: dialogueFixture() }, source_refs_used: ["document:doc-1", "doc-1", " web-1 "] });
  assert.deepEqual(output.source_refs_used, ["doc-1", "web-1"]);
  assert.throws(() => parseAndValidateMaterialsOutput(sourcedInput, { components: { DIALOGUE: dialogueFixture() }, source_refs_used: ["https://example.test/guia"] }), /UNKNOWN_SOURCE_REFS: "https:\/\/example\.test\/guia".*campo "id"/);
  assert.throws(() => parseAndValidateMaterialsOutput(sourcedInput, { components: { DIALOGUE: dialogueFixture() }, source_refs_used: ["fuente-inventada"] }), /UNKNOWN_SOURCE_REFS: "fuente-inventada"/);
});
