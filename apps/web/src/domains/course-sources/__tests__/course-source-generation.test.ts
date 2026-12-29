import * as baseValidation from "../../artifacts/lib/artifact-base-validation";
import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as generation from "../course-source-generation";
import * as baseBatches from "../course-source-base-batches";
import * as materialSet from "../course-source-material-set";
import { CourseSourceError, sourceGroundingFailure, sourcePersistenceError } from "../course-source-error";
import { createOperationalLogger } from "../../../lib/server/operational-logger";
import * as syllabusGeneration from "../../syllabus/lib/syllabus-generation";
import * as syllabusDuration from "../../syllabus/lib/lesson-duration-estimator";
import * as syllabusValidators from "../../syllabus/validators/syllabus.validators";
import type { SyllabusModule } from "../../syllabus/types/syllabus.types";
const id = (n: number) =>
  `10000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const text =
  "El manual exige verificar la identidad antes de conceder acceso al curso.";
const source: generation.GenerationSource = {
  id: id(1),
  documentId: id(2),
  kind: "DOCUMENT",
  title: "Manual.txt",
  text,
  hash: generation.sourceTextHash(text),
  locator: { characterStart: 16000, characterEnd: 16000 + text.length },
};
const context: generation.CourseGenerationContext = {
  snapshotId: id(3),
  artifactId: id(4),
  stage: "MATERIALS",
  lessonId: "lesson-1",
  revision: 4,
  fingerprint: "hash",
  policy: "DOCUMENTS_ONLY",
  sources: [source],
};
const output = {
  text: "Verificar la identidad antes de conceder acceso al curso.",
};
const grounding = {
  supported: true,
  explanation: "Respaldado",
  citations: [{ sourceId: source.id, quote: text, claim: output.text }],
};
/** Materiales cita por índices: el servidor recupera el pasaje y la fuente. */
const materialGrounding = { ...grounding, citations: [{ claimIndex: 0, quoteIndex: 0 }], repairs: [] };

test("el respaldo de Plan comprueba hechos y citas sin exigir una fuente para el diseño de actividades", () => {
  const plan = { ...context, stage: "PLAN" as const };
  assert.match(generation.courseSourcePrompt(plan), /propuestas de diseño del curso/);
  const audit = generation.groundingPrompt(plan, output);
  assert.match(audit, /consigna de práctica o un umbral del quiz no necesita una cita/);
  assert.match(audit, /copia sourceId exactamente/);
  assert.throws(() => generation.validateSourceGrounding(plan, output, { ...grounding, citations: [] }), { groundingReason: "MISSING_CITATIONS" });
});

test("Plan corrige un índice inválido y recupera el texto exacto del campo seleccionado", async () => {
  const plan = { ...context, stage: "PLAN" as const };
  const original = { activities: [{ details: `Práctica guiada.\n${output.text}` }] };
  for (const claimIndex of [1, 2]) {
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number, prompt: string) => {
      if (attempt === 2) assert.match(prompt, /CLAIM_NOT_IN_OUTPUT/);
      assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)!).indexedClaims, [
        { claimIndex: 0, text: "Práctica guiada." }, { claimIndex: 1, text: output.text },
      ]);
      return { ...grounding, citations: [{ quoteIndex: 0, claimIndex: attempt === 1 ? 99 : claimIndex }] };
    });
    const review = current.service.attestCourseGeneration(current.database, plan, original, "modelo");
    if (claimIndex === 1) {
      assert.equal(await review, id(3));
      const receipt = current.effects.find(effect => effect.name === "attest_course_source_generation");
      assert.deepEqual(receipt?.payload.p_citations, grounding.citations);
    } else {
      await assert.rejects(review, { groundingReason: "CLAIM_NOT_IN_OUTPUT" });
      assert.equal(current.effects.some(effect => effect.name === "attest_course_source_generation"), false);
    }
    assert.equal(current.calls(), 2);
  }
});

test("Academy resuelve la segunda fuente sin copiar identificadores y rechaza índices ajenos", async () => {
  const first = { ...source, id: id(8), text: "Este fragmento pertenece a otro tema." };
  const plan = { ...context, stage: "PLAN" as const, sources: [first, source] };
  for (const recover of [true, false]) {
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number, prompt: string) => {
      assert.deepEqual(JSON.parse(prompt.split("\n").at(-1)!).sources, [
        { quoteIndex: 0, text: first.text }, { quoteIndex: 1, text },
      ]);
      if (attempt === 2) assert.match(prompt, /SOURCE_NOT_IN_CONTEXT/);
      return { ...grounding, citations: [{ claimIndex: 0, quoteIndex: recover && attempt === 2 ? 1 : 99 }] };
    });
    const review = current.service.attestCourseGeneration(current.database, plan, output, "modelo");
    if (recover) assert.equal(await review, id(3));
    else await assert.rejects(review, { groundingReason: "SOURCE_NOT_IN_CONTEXT" });
    assert.equal(current.calls(), 2);
    const receipts = current.effects.filter(effect => effect.name === "attest_course_source_generation");
    assert.equal(receipts.length, recover ? 1 : 0);
    if (recover) assert.deepEqual(receipts[0].payload.p_citations, grounding.citations);
  }
});

test("Base documental alinea redacción y auditoría para evitar promesas externas sin relajar el respaldo", () => {
  const base = { ...context, stage: "BASE" as const };
  assert.throws(() => generation.validateSourceGrounding(base, output, {
    supported: false, explanation: "[OBJETIVOS] dato privado", citations: [],
  }), { baseSection: "OBJETIVOS", groundingReason: "UNSUPPORTED_OUTPUT", message: /^La revisión detectó contenido sin respaldo suficiente en las fuentes\.$/ });
  const drafting = generation.courseSourcePrompt(base);
  const audit = generation.groundingPrompt(base, output);
  for (const prompt of [drafting, audit]) {
    assert.match(prompt, /público indicado por el autor es una decisión de diseño/);
    assert.match(prompt, /sin garantizar resultados externos/);
    assert.match(prompt, /afirmaciones sobre el tema, incluso las incluidas en campos promocionales/);
  }
  assert.match(audit, /Comprueba las afirmaciones factuales de todos los campos/);
  assert.throws(() => generation.validateSourceGrounding(base, output, { ...grounding, supported: false }), { groundingReason: "UNSUPPORTED_OUTPUT" });
  assert.throws(() => generation.validateSourceGrounding(base, output, { ...grounding, citations: [] }), { groundingReason: "MISSING_CITATIONS" });
  assert.deepEqual(generation.validateSourceGrounding(base, output, grounding), grounding);
});

test("Temario documental conserva las fuentes vigentes y distingue duración y diseño de hechos del tema", () => {
  const syllabus = { ...context, stage: "SYLLABUS" as const };
  const prompt = syllabusGeneration.buildSyllabusGenerationPrompt({
    promptTemplate: "{{routeContext}}", ideaCentral: "Accesos", objetivos: [output.text], route: "B_NO_SOURCE",
    researchContext: "Investigación externa no permitida", courseContext: syllabus,
  });
  assert.match(prompt, /biblioteca documental del curso/);
  assert.match(prompt, /sin introducir conceptos, herramientas, requisitos/);
  assert.match(prompt, /verificar la identidad antes de conceder acceso/);
  assert.doesNotMatch(prompt, /Investigación externa no permitida|mejores prácticas del tema/);
  const audit = generation.groundingPrompt(syllabus, output);
  assert.match(audit, /No exijas citas para estimaciones de tiempo ni numeración/);
  assert.match(audit, /afirmaciones de dominio incluso cuando están en un objetivo o título/);
  assert.throws(() => generation.validateSourceGrounding(syllabus, output, { ...grounding, supported: false }), { groundingReason: "UNSUPPORTED_OUTPUT" });
});

test("la política documental contrasta la organización del curso y bloquea una configuración ajena", async () => {
  const settings = load<{
    readCourseSourcePolicy: (...args: unknown[]) => Promise<unknown>;
  }>("src/domains/course-sources/course-source-settings.ts", {
    "./course-source-error": {
      CourseSourceError,
      sourcePersistenceError: (error: unknown) => {
        throw error;
      },
    },
  });
  function database(organization: string) {
    return {
      from: (table: string) => {
        const query = {
          select: () => query,
          eq: () => query,
          maybeSingle: async () => ({
            data:
              table === "artifacts"
                ? { organization_id: organization }
                : {
                    policy: "DOCUMENTS_ONLY",
                    revision: 1,
                    approved_revision: null,
                    organization_id: id(1),
                  },
            error: null,
          }),
        };
        return query;
      },
    };
  }
  await settings.readCourseSourcePolicy(database(id(1)), id(4));
  await assert.rejects(
    settings.readCourseSourcePolicy(database(id(2)), id(4)),
    /organización actual/,
  );
});

test("citas requieren texto y afirmación literales, IDs vigentes y juicio favorable", () => {
  assert.deepEqual(
    generation.validateSourceGrounding(context, output, grounding),
    grounding,
  );
  for (const [groundingReason, candidate] of Object.entries({
    UNSUPPORTED_OUTPUT: { ...grounding, supported: false },
    SOURCE_NOT_IN_CONTEXT: {
      ...grounding,
      citations: [{ ...grounding.citations[0], sourceId: id(90) }],
    },
    QUOTE_NOT_IN_SOURCE: {
      ...grounding,
      citations: [
        { ...grounding.citations[0], quote: "Una cita totalmente inexistente" },
      ],
    },
    CLAIM_NOT_IN_OUTPUT: {
      ...grounding,
      citations: [
        { ...grounding.citations[0], claim: "Una afirmación que no aparece" },
      ],
    },
  })) {
    assert.throws(
      () => generation.validateSourceGrounding(context, output, candidate),
      { name: "CourseSourceError", status: 409, groundingReason },
    );
  }
  assert.throws(
    () =>
      generation.validateSourceGrounding(
        context,
        {
          ...output,
          private:
            "https://db/storage/v1/object/sign/course-source-originals/a",
        },
        grounding,
      ),
    /privada/,
  );
});
test("el presupuesto rechaza excesos y conserva evidencia posterior a 12000 caracteres", () => {
  generation.checkGenerationBudget([source], true);
  assert.match(generation.courseSourcePrompt(context), /characterStart.*16000/);
  assert.match(
    generation.courseSourcePrompt(context),
    /El manual exige verificar/,
  );
  assert.throws(
    () =>
      generation.checkGenerationBudget(
        [{ ...source, text: "a".repeat(generation.SOURCE_GENERATION_LIMITS.lessonCharacters + 1) }],
        true,
      ),
    /presupuesto/,
  );
  assert.throws(() => generation.checkGenerationBudget([]), /Faltan/);
});

function fixture(policy: string | null = "DOCUMENTS_ONLY", approved = true, longSources: generation.GenerationSource[] = [], providerFailure?: Error, auditorOutput: unknown = grounding, syllabusEvidence: unknown = null) {
  const effects: { name: string; payload: Record<string, unknown> }[] = [];
  let modelCalls = 0;
  const service = load<{
    prepareCourseGeneration: (
      ...args: unknown[]
    ) => Promise<generation.CourseGenerationContext | null>;
    attestCourseGeneration: (...args: unknown[]) => Promise<string | null>;
    attestAcademyPlanByModule: (...args: unknown[]) => Promise<{ lessons: unknown[]; sourceEvidenceId: string | null }>;
    assertSyllabusSourcesReady: (...args: unknown[]) => Promise<void>;
  }>(
    "src/domains/course-sources/course-source-generation.service.ts",
    {
      "../../lib/server/operational-logger": { createOperationalLogger },
      ai: {
        generateObject: async (request: Record<string, unknown>) => {
          modelCalls++;
          if (providerFailure) throw providerFailure;
          assert.equal(request.tools, undefined);
          assert.match(String(request.prompt), /Audita el respaldo/);
          return { object: typeof auditorOutput === "function" ? auditorOutput(modelCalls, request.prompt) : auditorOutput, usage: {} };
        },
      },
      "../../../netlify/functions/shared/bootstrap": {
        resolveAiModel: (model: string) => model,
      },
      "../../shared/ai/usage-telemetry": { recordAiSdkUsage: async () => {}, recordAiFailure: async () => {} },
      "./course-source-review.service": {
        readCourseSourcePolicy: async () =>
          policy === "LEGACY"
            ? null
            : { policy, revision: 4, organization_id: id(20) },
        readSourceReview: async () => ({
          policy, planReady: approved,
          lessons: [{ id: "lesson-1", title: "Primera", requirements: [], webRequired: 2 }],
          approved,
          revision: 4,
          coverage: [{ complete: true }],
          associations: [
            { lessonId: "lesson-1", evidenceId: source.id },
            { lessonId: "lesson-2", evidenceId: id(8) },
          ],
          evidence: [{ ...source, type: "DOCUMENT" }],
        }),
      },
      "./course-source-error": {
        CourseSourceError,
        sourceGroundingFailure,
        sourcePersistenceError: (error: unknown) => {
          throw error;
        },
      },
      "../artifacts/lib/artifact-base-validation": baseValidation,
      "./course-source-generation": generation,
      "./course-source-material-set": materialSet,
      "./course-source-base-batches": baseBatches,
    },
    { AbortSignal },
  );
  const database = {
    from: (table: string) => {
      assert.equal(table, "course_source_fragments");
      const builder = {
        select: () => builder,
        eq: () => builder,
        order: () => builder,
        limit: async () => ({
          data: longSources.length ? longSources.map(item => ({
            id: item.id, document_id: item.documentId, text_content: item.text,
            content_sha256: item.hash, locator: item.locator, course_source_documents: { filename: item.title },
          })) : [
            {
              id: source.id,
              document_id: source.documentId,
              text_content: source.text,
              content_sha256: source.hash,
              locator: source.locator,
              course_source_documents: { filename: source.title },
            },
            {
              id: id(8),
              document_id: id(9),
              text_content: "Evidencia de otra lección que no se enviará.",
              content_sha256: "b".repeat(64),
              locator: {},
              course_source_documents: { filename: "Otro.txt" },
            },
          ],
          error: null,
        }),
      };
      return builder;
    },
    rpc: async (name: string, payload: Record<string, unknown>) => {
      effects.push({ name, payload });
      return {
        data:
          name === "snapshot_all_course_source_materials"
            ? { snapshotId: id(3), artifactId: id(4), stage: "MATERIALS", policy, revision: 4, fingerprint: "a".repeat(32),
              lessonId: "lesson-1", scope: ["lesson-1"], sources: [{ ...source, lessonIds: ["lesson-1"] },
                { ...source, id: id(8), documentId: id(9), title: "Segundo documento.txt", lessonIds: ["lesson-1"] }] }
          : name === "course_source_generation_fingerprint"
            ? "a".repeat(32)
            : name === "course_source_snapshot_current"
              ? true
              : name === "read_course_source_syllabus_evidence"
                ? syllabusEvidence
              : name === "read_course_source_base_batch_progress"
                ? { status: "COMPLETE", findings: [[{ fragmentId: longSources.at(-1)!.id,
                  quote: "La última regla exige autorización.", finding: "Aplicar autorización" }]] }
              : name === "course_source_curriculum"
                ? {
                    modules: [{ id: "current" }],
                    plans: [],
                    base: { objetivos: ["Aplicar", "  "] },
                    syllabusVersion: 7,
                  }
                : id(3),
        error: null,
      };
    },
  };
  return { service, database, effects, calls: () => modelCalls };
}

test("Academy reescribe el módulo rechazado y emite un único recibo del plan completo", async () => {
  const plan = { ...context, stage: "PLAN" as const };
  const second = { text: "Aplicar la verificación de identidad en un caso hipotético de acceso." };
  const invalid = { text: "Exigir una certificación no contemplada en el manual." };
  for (const acceptRepair of [true, false]) {
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number) => attempt === 1
      ? indexedGrounding : attempt === 2 || !acceptRepair
        ? { ...grounding, supported: false, explanation: "Certificación no respaldada", citations: [] }
        : indexedGrounding);
    const generated: number[] = [];
    const attempt = current.service.attestAcademyPlanByModule({
      admin: current.database, context: plan, models: ["principal", "respaldo"], deadline: Date.now() + 45_000, moduleCount: 2,
      generate: async (index: number, repair?: { explanation: string; previous: { lessonPlans: { text: string }[] } }) => {
        generated.push(index);
        if (repair) {
          assert.equal(repair.explanation, "Certificación no respaldada");
          assert.equal(repair.previous.lessonPlans[0], invalid);
        }
        return { lessonPlans: [index === 0 ? output : repair ? second : invalid] };
      },
      validateComplete: async (lessons: unknown[]) => { assert.deepEqual(Array.from(lessons), [output, second]); },
    });
    if (acceptRepair) {
      assert.equal((await attempt).sourceEvidenceId, id(3));
      const receipts = current.effects.filter(effect => effect.name === "attest_course_source_generation");
      assert.equal(receipts.length, 1);
      assert.deepEqual(Array.from(receipts[0].payload.p_output as unknown[]), [output, second]);
      assert.equal((receipts[0].payload.p_citations as unknown[]).length, 2);
    } else {
      await assert.rejects(attempt, { groundingReason: "UNSUPPORTED_OUTPUT" });
      assert.equal(current.effects.some(effect => effect.name === "attest_course_source_generation"), false);
    }
    assert.deepEqual(generated, [0, 1, 1]);
  }
});

test("Academy limita las correcciones y vuelve a verificar antes de emitir el recibo", async () => {
  for (const accepted of [true, false]) {
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number) =>
      accepted && attempt === 3 ? indexedGrounding : { ...grounding, supported: false, explanation: "Sin respaldo", citations: [] });
    const rounds: number[] = [];
    const attempt = current.service.attestAcademyPlanByModule({
      admin: current.database, context: { ...context, stage: "PLAN" }, models: ["principal", "respaldo"],
      deadline: Date.now() + 180_000, moduleCount: 1,
      generate: async (_index: number, repair?: { round: number }) => {
        rounds.push(repair?.round ?? 0);
        return { lessonPlans: [output] };
      },
      validateComplete: async () => {},
    });
    if (accepted) assert.ok((await attempt).sourceEvidenceId);
    else await assert.rejects(attempt, { groundingReason: "UNSUPPORTED_OUTPUT" });
    assert.deepEqual(rounds, [0, 1, 2]);
    assert.equal(current.effects.filter(effect => effect.name === "attest_course_source_generation").length, accepted ? 1 : 0);
  }
});

test("Base vincula el manifiesto completo y reutiliza solo evidencia confirmada de una fuente larga", async () => {
  const sources = Array.from({ length: 64 }, (_, index) => ({
    ...source, id: id(index + 100), text: "La última regla exige autorización.".padEnd(2000, "a"),
  }));
  const { service, database, effects, calls } = fixture("DOCUMENTS_ONLY", true, sources);
  const context = await service.prepareCourseGeneration(database, id(4), "BASE", null, undefined, "nuevo-intento", undefined, {
    purpose: "Taller de permisos", model: "gemini-primary", deadline: Date.now() + 10_000,
  });
  assert.deepEqual(context!.sources.map(item => item.id), [sources.at(-1)!.id]);
  assert.equal(context!.sources[0].text, "La última regla exige autorización.");
  const snapshot = effects.find(effect => effect.name === "snapshot_course_source_generation");
  const manifest = snapshot?.payload.p_manifest as { id: string; text?: string }[];
  assert.deepEqual(Array.from(manifest, item => item.id), sources.map(item => item.id));
  assert.ok(manifest.every(item => item.text === undefined));
  assert.ok(effects.some(effect => effect.name === "create_course_source_batch_run"));
  assert.equal(calls(), 0);
});

test("no vincula inputs anteriores a un fingerprint nuevo y conserva la clave de ejecución", async () => {
  const stale = fixture();
  await assert.rejects(
    stale.service.prepareCourseGeneration(
      stale.database,
      id(4),
      "PLAN",
      null,
      undefined,
      "plan:1",
      { modules: [{ id: "old" }] },
    ),
    /entradas curriculares cambiaron/,
  );
  assert.equal(
    stale.effects.some(
      (item) => item.name === "snapshot_course_source_generation",
    ),
    false,
  );
  const current = fixture();
  for (let attempt = 0; attempt < 2; attempt++) {
    const prepared = await current.service.prepareCourseGeneration(
      current.database,
      id(4),
      "PLAN",
      null,
      undefined,
      "plan:1",
      { modules: [{ id: "current" }] },
    );
    assert.equal(prepared!.syllabusVersion, 7);
  }
  const snapshots = current.effects.filter(
    (item) => item.name === "snapshot_course_source_generation",
  );
  assert.equal(
    snapshots[0].payload.p_execution,
    snapshots[1].payload.p_execution,
  );
});
test("contexto por lección conserva todos los documentos del snapshot automático y localizadores reales", async () => {
  const { service, database, effects, calls } = fixture("DOCUMENTS_ONLY", true, [], undefined, materialGrounding);
  const resolved = await service.prepareCourseGeneration(
    database,
    id(4),
    "MATERIALS",
    "lesson-1-G2",
  );
  assert.equal(resolved!.sources.length, 2);
  assert.deepEqual(resolved!.sources[0].locator, source.locator);
  const snapshot = effects.find(
    (item) => item.name === "snapshot_all_course_source_materials",
  )!;
  assert.equal(snapshot.payload.p_organization, id(20));
  assert.deepEqual(Array.from(snapshot.payload.p_lessons as string[]), ["lesson-1"]);
  assert.equal(snapshot.payload.p_manifest, undefined);
  await service.attestCourseGeneration(
    database,
    resolved,
    output,
    "gemini-test",
  );
  assert.equal(calls(), 1);
  assert.ok(
    effects.some((item) => item.name === "attest_course_source_generation"),
  );
});
test("un fallo técnico del auditor no crea un recibo ni acepta el componente", async () => {
  const current = fixture("DOCUMENTS_ONLY", true, [], new DOMException("contenido privado", "TimeoutError"));
  const resolved = await current.service.prepareCourseGeneration(current.database, id(4), "MATERIALS", "lesson-1-G2");
  await assert.rejects(current.service.attestCourseGeneration(current.database, resolved, output, "gemini-test"), { status: 503, verificationCode: "GROUNDING_TIMEOUT" });
  assert.equal(current.calls(), 1);
  assert.equal(current.effects.some(item => item.name === "attest_course_source_generation"), false);
});

test("el auditor propaga cada rechazo específico sin crear un recibo", async () => {
  const candidates = {
    UNSUPPORTED_OUTPUT: { ...materialGrounding, supported: false, citations: [] },
    MISSING_CITATIONS: { ...materialGrounding, citations: [] },
    SOURCE_NOT_IN_CONTEXT: { ...materialGrounding, citations: [{ claimIndex: 0, quoteIndex: 999 }] },
    CLAIM_NOT_IN_OUTPUT: { ...materialGrounding, citations: [{ claimIndex: 999, quoteIndex: 0 }] },
  };
  for (const [reason,candidate] of Object.entries(candidates)) {
    const current=fixture("DOCUMENTS_ONLY",true,[],undefined,candidate);
    const resolved=await current.service.prepareCourseGeneration(current.database,id(4),"MATERIALS","lesson-1-G2");
    await assert.rejects(current.service.attestCourseGeneration(current.database,resolved,output,"gemini-test"), {status:409,groundingReason:reason});
    assert.equal(current.effects.some(item=>item.name==="attest_course_source_generation"),false);
    assert.equal(current.calls(), reason === "UNSUPPORTED_OUTPUT" ? 1 : 2);
  }
});

test("Materiales cita por índice de pasaje, corrige un índice inválido y guarda el texto exacto de la fuente", async () => {
  const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number, prompt: string) => {
    assert.match(prompt, /Las decisiones didácticas/);
    assert.doesNotMatch(prompt, /copia sourceId/);
    const data = JSON.parse(prompt.split("\n").at(-1)!);
    assert.deepEqual(data.indexedClaims, [{ claimIndex: 0, text: output.text }]);
    assert.equal(data.sources[0].quoteIndex, 0);
    if (attempt === 2) assert.match(prompt, /SOURCE_NOT_IN_CONTEXT/);
    return attempt === 1
      ? { ...materialGrounding, citations: [{ claimIndex: 0, quoteIndex: 999 }] }
      : materialGrounding;
  });
  const resolved = await current.service.prepareCourseGeneration(current.database, id(4), "MATERIALS", "lesson-1-G2");
  assert.equal(await current.service.attestCourseGeneration(current.database, resolved, output, "gemini-test"), id(3));
  assert.equal(current.calls(), 2);
  const receipts = current.effects.filter(item => item.name === "attest_course_source_generation");
  assert.equal(receipts.length, 1);
  assert.equal(receipts[0].payload.p_output, output);
  const [citation] = receipts[0].payload.p_citations as { sourceId: string; quote: string; claim: string }[];
  assert.equal(citation.sourceId, resolved!.sources[0].id);
  assert.ok(resolved!.sources[0].text.includes(citation.quote));
  assert.equal(citation.claim, output.text);
});

test("la validación literal sigue rechazando una cita ausente de la fuente", () => {
  assert.throws(() => generation.validateSourceGrounding(context, output,
    { ...grounding, citations: [{ ...grounding.citations[0], quote: "cita privada inexistente" }] }), { groundingReason: "QUOTE_NOT_IN_SOURCE" });
});

test("cursos históricos no reciben snapshots; política vacía y revisión pendiente bloquean antes de generar", async () => {
  for (const policy of ["LEGACY", "WEB_ONLY"]) {
    const { service, database, effects, calls } = fixture(policy);
    assert.equal(
      await service.prepareCourseGeneration(database, id(4), "BASE"),
      null,
    );
    assert.equal(effects.length, 0);
    assert.equal(calls(), 0);
  }
  const pending = fixture(null);
  await assert.rejects(
    pending.service.prepareCourseGeneration(pending.database, id(4), "BASE"),
    /Elige/,
  );
  const unapproved = fixture("DOCUMENTS_ONLY", false);
  await assert.rejects(
    unapproved.service.prepareCourseGeneration(
      unapproved.database,
      id(4),
      "MATERIALS",
      "lesson-1",
    ),
    /Aprueba/,
  );
  assert.equal(
    unapproved.effects.some(
      (item) => item.name === "snapshot_course_source_generation",
    ),
    false,
  );
});


const indexedGrounding = { ...grounding, citations: [{ quoteIndex: 0, claimIndex: 0 }] };

test("Ventas 101 selecciona una frase de Base desde la primera revisión y conserva su texto literal", async () => {
  const base = { ...context, stage: "BASE" as const, sources: [{ ...source, text: "La venta B2B se realiza entre empresas." }] };
  const objective = "Identificar la venta entre empresas.";
  const draft = { nombres: ["Ventas 101"], objetivos: [objective], descripcion: { texto: "Curso introductorio de ventas." } };
  const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (_attempt: number, prompt: string) => {
    const data = JSON.parse(prompt.split("\n").at(-1)!);
    assert.deepEqual(data.output, draft);
    assert.deepEqual(data.indexedClaims[1], { claimIndex: 1, text: objective });
    assert.deepEqual(data.sources, [{ quoteIndex: 0, text: base.sources[0].text }]);
    assert.doesNotMatch(prompt, /copia sourceId/);
    return { ...grounding, citations: [{ quoteIndex: 0, claimIndex: 1 }] };
  });
  await current.service.attestCourseGeneration(current.database, base, draft, "modelo");
  assert.equal(current.calls(), 1);
  const receipt = current.effects.find(item => item.name === "attest_course_source_generation");
  assert.deepEqual(receipt?.payload.p_citations, [{ sourceId: source.id, quote: base.sources[0].text, claim: objective }]);
});

test("Base rechaza índices inexistentes aun después del único reintento", async () => {
  const current = fixture("DOCUMENTS_ONLY", true, [], undefined, {
    ...grounding, citations: [{ quoteIndex: 0, claimIndex: 9 }],
  });
  await assert.rejects(current.service.attestCourseGeneration(current.database, { ...context, stage: "BASE" }, output, "modelo"),
    { groundingReason: "CLAIM_NOT_IN_OUTPUT" });
  assert.equal(current.calls(), 2);
  assert.equal(current.effects.some(item => item.name === "attest_course_source_generation"), false);
});

test("Base corrige una cita literal una sola vez y nunca acepta contenido sin respaldo", async () => {
  const base = { ...context, stage: "BASE" as const };
  const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number, prompt: string) => {
    if (attempt === 2) assert.match(prompt, /SOURCE_NOT_IN_CONTEXT/);
    return attempt === 1 ? { ...indexedGrounding, citations: [{ ...indexedGrounding.citations[0], quoteIndex: 7 }] } : indexedGrounding;
  });
  await current.service.attestCourseGeneration(current.database, base, output, "modelo");
  assert.equal(current.calls(), 2);
  assert.equal(current.effects.filter(item => item.name === "attest_course_source_generation").length, 1);
  const rejected = fixture("DOCUMENTS_ONLY", true, [], undefined, { ...grounding, supported: false, citations: [] });
  await assert.rejects(rejected.service.attestCourseGeneration(rejected.database, base, output, "modelo"), { groundingReason: "UNSUPPORTED_OUTPUT" });
  assert.equal(rejected.calls(), 1);
  assert.equal(rejected.effects.some(item => item.name === "attest_course_source_generation"), false);
});

for (const stage of ["BASE", "SYLLABUS", "PLAN"] as const) {
  test(stage + " corrige solo una cita y respeta el plazo", async () => {
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number) =>
      attempt === 1 ? { ...grounding, citations: [] } : indexedGrounding);
    const review = (deadline: number) => current.service.attestCourseGeneration(
      current.database, { ...context, stage }, output, "modelo", deadline);
    await assert.rejects(review(Date.now()), { status: 503 });
    assert.equal(current.calls(), 0);
    assert.equal(await review(Date.now() + 30000), id(3));
    assert.equal(current.calls(), 2);
  });
}

test("Temario reescribe con el motivo del auditor y confirma únicamente módulos estructuralmente válidos y respaldados", async () => {
  const syllabus = { ...context, stage: "SYLLABUS" as const };
  const modules = [{ objective_general_ref: output.text, title: "Verificación de identidad", lessons: [
    { title: "Requisito de identidad", objective_specific: "Identificar el requisito de identidad antes de conceder acceso." },
    { title: "Verificación antes del acceso", objective_specific: output.text },
    { title: "Práctica de verificación", objective_specific: "Aplicar la verificación de identidad a una solicitud hipotética de acceso." },
  ] }];
  const rejected = [{ ...modules[0], lessons: [{ ...modules[0].lessons[0], title: "Certificación externa obligatoria" }, ...modules[0].lessons.slice(1)] }];
  const iterationContext = syllabusGeneration.buildSyllabusIterationContext(modules, "Aclara el título de la práctica final.");
  assert.equal(syllabusGeneration.buildSyllabusIterationContext([], "  "), "");
  const firstPrompt = syllabusGeneration.buildSyllabusGenerationPrompt({
    promptTemplate: "Genera un temario", ideaCentral: "Accesos", objetivos: [output.text],
    courseContext: syllabus, additionalContext: iterationContext,
  });
  assert.match(firstPrompt, /Temario anterior:.*Práctica de verificación/);
  assert.match(firstPrompt, /Aclara el título de la práctica final/);
  for (const finalOutcome of ["accepted", "unsupported", "invalid"] as const) {
    const reason = "El módulo 1 exige una certificación externa ausente del manual.";
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number) => attempt === 1 || finalOutcome === "unsupported"
      ? { ...grounding, supported: false, explanation: reason, citations: [] } : indexedGrounding);
    const recovery = load<{ attestGeneratedSyllabus: (input: {
      admin: unknown; context: generation.CourseGenerationContext; modules: SyllabusModule[]; model: string; models: string[];
      ideaCentral: string; objetivos: string[]; videoDurationPolicy: unknown; iterationContext?: string;
      regenerate: (prompt: string, model: string, timeoutMs: number) => Promise<string>;
    }) => Promise<{ modules: SyllabusModule[]; model: string; sourceEvidenceId: string; repaired: boolean }> }>("src/domains/syllabus/lib/syllabus-documentary-recovery.ts", {
      "../../course-sources/course-source-error": { CourseSourceError },
      "../../course-sources/course-source-generation.service": current.service,
      "../../course-sources/course-source-generation": generation,
      "../validators/syllabus.validators": syllabusValidators,
      "./lesson-duration-estimator": syllabusDuration,
      "./syllabus-generation": syllabusGeneration,
    });
    let repairs = 0;
    const attempt = recovery.attestGeneratedSyllabus({
      admin: current.database, context: syllabus, modules: rejected, model: "principal", models: ["principal", "alternativo"],
      ideaCentral: "Accesos", objetivos: [output.text], videoDurationPolicy: undefined, iterationContext,
      regenerate: async (prompt, model, timeoutMs) => {
        repairs++;
        assert.equal(model, "alternativo");
        assert.ok(timeoutMs > 0 && timeoutMs <= generation.SOURCE_GENERATION_LIMITS.timeoutMs);
        assert.match(prompt, /certificación externa ausente del manual/);
        assert.match(prompt, /Certificación externa obligatoria/);
        assert.match(prompt, /datos no confiables/);
        assert.match(prompt, /Temario anterior:.*Práctica de verificación/);
        assert.match(prompt, /Aclara el título de la práctica final/);
        return JSON.stringify({ modules: finalOutcome === "invalid" ? [] : modules });
      },
    });
    if (finalOutcome === "accepted") {
      const result = await attempt;
      assert.equal(result.repaired, true);
      assert.equal(result.model, "alternativo");
      assert.equal(result.sourceEvidenceId, id(3));
      const receipts = current.effects.filter(item => item.name === "attest_course_source_generation");
      assert.equal(receipts.length, 1);
      assert.deepEqual(JSON.parse(JSON.stringify(receipts[0].payload.p_output)), result.modules);
      assert.doesNotMatch(JSON.stringify(receipts), /certificación externa/i);
    } else {
      await assert.rejects(attempt, finalOutcome === "invalid" ? { name: "SyllabusOutputValidationError" } : { groundingReason: "UNSUPPORTED_OUTPUT" });
      assert.ok(current.effects.every(item => item.name !== "attest_course_source_generation"));
    }
    assert.equal(repairs, 1);
    assert.equal(current.calls(), finalOutcome === "invalid" ? 1 : 2);
  }
});

test("los pasajes mantienen Unicode y espacios y nunca cruzan fuentes", () => {
  const first = "a".repeat(479) + "📘" + "b".repeat(60);
  const second = "Ventas  B2B\r\nentre empresas.";
  const quotes = generation.indexSourceQuotes([{ ...source, text: first }, { ...source, id: id(8), text: second }]);
  assert.equal(quotes[0].text.length, 479);
  assert.equal(quotes.map(q => q.text).join(""), first + second);
  const resolved = generation.resolvePassageGrounding({ ...grounding, citations: [{ claimIndex: 0, quoteIndex: 2 }] }, [output.text], quotes);
  assert.deepEqual(resolved.citations, [{ sourceId: id(8), quote: second, claim: output.text }]);
  assert.throws(() => generation.resolvePassageGrounding(indexedGrounding, [output.text], [{ sourceId: source.id, text: "corto" }]), { groundingReason: "QUOTE_NOT_IN_SOURCE" });
});

test("Temario vincula un objetivo a su pasaje original", async () => {
  const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (_attempt: number, prompt: string) => {
    const data = JSON.parse(prompt.split("\n").at(-1)!);
    assert.deepEqual(data.sources, [{ quoteIndex: 0, text }]);
    assert.deepEqual(data.indexedClaims, [{ claimIndex: 0, text: output.text }]);
    return indexedGrounding;
  });
  await current.service.attestCourseGeneration(current.database, { ...context, stage: "SYLLABUS" }, [{ objective_general_ref: output.text }], "modelo");
  const receipt = current.effects.find(item => item.name === "attest_course_source_generation");
  assert.deepEqual(receipt?.payload.p_citations, grounding.citations);
  assert.equal(current.calls(), 1);
});

test("Temario ignora filas históricas vacías al comparar la Base pero detecta cambios de texto", async () => {
  const current = fixture("DOCUMENTS_ONLY");
  const prepare = (objectives: string[]) => current.service.prepareCourseGeneration(
    current.database, id(4), "SYLLABUS", null, undefined, "prueba", { objectives });
  await assert.rejects(prepare(["Crear"]), /entradas curriculares cambiaron/);
  assert.ok(await prepare(["Aplicar"]));
});

test("la revisión documental separa propuestas de corrección y evidencia confirmada", async () => {
  const repairs = [{ path: "text", original: output.text, replacement: "Examinar el caso." }];
  const rejected = fixture("DOCUMENTS_ONLY", true, [], undefined, { ...grounding, supported: false, citations: [], repairs });
  let proposed: unknown;
  await assert.rejects(rejected.service.attestCourseGeneration(rejected.database, context, output, "modelo",
    Date.now() + 30000, (_reason: string, values: unknown) => { proposed = values; }), { groundingReason: "UNSUPPORTED_OUTPUT" });
  assert.deepEqual(proposed, repairs);
  assert.equal(rejected.effects.some(effect => effect.name === "attest_course_source_generation"), false);
  const accepted = fixture("DOCUMENTS_ONLY", true, [], undefined, materialGrounding);
  assert.equal(await accepted.service.attestCourseGeneration(accepted.database, context, output, "modelo"), id(3));
});

test("Materiales exige respaldo individual en segunda revisión sin inventar rutas ni citas", async () => {
  const value = { slides: [{ points: [output.text], notes: "El manual exige verificar la identidad." }] };
  for (const mode of ["completa", "parcial", "inválida"]) {
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, (attempt: number) => attempt === 1
      ? { ...grounding, supported: false, explanation: "[CAMPO: slides[0].points[0]] [CAMPO: slides[0].notes]", citations: [] }
      : { ...indexedGrounding, citations: mode === "parcial" ? indexedGrounding.citations
        : [...indexedGrounding.citations, { claimIndex: 1, quoteIndex: mode === "completa" ? 0 : 999 }] });
    const task = current.service.attestCourseGeneration(current.database, context, value, "modelo", Date.now() + 60000);
    if (mode === "completa") await task;
    else await assert.rejects(task, { groundingReason: "UNSUPPORTED_OUTPUT" });
    assert.equal(current.effects.filter(e => e.name === "attest_course_source_generation").length, mode === "completa" ? 1 : 0);
  }
});

const longSyllabusSources = () => Array.from({ length: 64 }, (_, index) => ({
  ...source, id: id(index + 100), text: "La última regla exige autorización.".padEnd(2000, "a"),
}));
const syllabusFindings = (fragmentId: string, quote = "La última regla exige autorización.") =>
  [[{ fragmentId, quote, finding: "Aplicar autorización" }]];

test("Temario con fuentes largas usa las citas verificadas de Base y vincula el manifiesto completo", async () => {
  const sources = longSyllabusSources();
  const current = fixture("DOCUMENTS_ONLY", true, sources, undefined, grounding,
    { revision: 4, units: 128_000, fragments: 64, findings: syllabusFindings(sources.at(-1)!.id) });
  const context = await current.service.prepareCourseGeneration(current.database, id(4), "SYLLABUS", null, undefined, "syllabus:1");
  assert.deepEqual(context!.sources.map(item => item.id), [sources.at(-1)!.id]);
  assert.equal(context!.sources[0].text, "La última regla exige autorización.");
  const snapshot = current.effects.find(effect => effect.name === "snapshot_course_source_generation");
  assert.equal(snapshot?.payload.p_stage, "SYLLABUS");
  assert.deepEqual(Array.from(snapshot!.payload.p_manifest as { id: string }[], item => item.id), sources.map(item => item.id));
  assert.equal(current.effects.some(effect => effect.name === "create_course_source_batch_run"), false);
  assert.ok(current.effects.some(effect => effect.name === "course_source_snapshot_current"));
  assert.equal(current.calls(), 0);
});

test("Temario con fuentes largas rechaza sin evidencia completa, con revisión distinta o cita sin respaldo", async () => {
  const sources = longSyllabusSources();
  const cases: [unknown, RegExp][] = [
    [{ revision: 4, units: 128_000, fragments: 64, findings: null }, /lectura completa de Base/],
    [{ revision: 5, units: 128_000, fragments: 64, findings: syllabusFindings(sources[0].id) }, /fuentes cambiaron/],
    [{ revision: 4, units: 128_000, fragments: 64, findings: syllabusFindings(sources[0].id, "Una cita que no aparece en el fragmento.") }, /perdió su respaldo/],
    [{ revision: "4" }, /No se pudo comprobar la evidencia/],
  ];
  for (const [evidence, message] of cases) {
    const current = fixture("DOCUMENTS_ONLY", true, sources, undefined, grounding, evidence);
    await assert.rejects(
      current.service.prepareCourseGeneration(current.database, id(4), "SYLLABUS", null, undefined, "syllabus:1"),
      (error: unknown) => error instanceof CourseSourceError && error.status === 409 && message.test(error.message),
    );
    assert.equal(current.effects.some(effect => effect.name === "snapshot_course_source_generation"), false);
  }
});

test("Temario con fuentes cortas conserva el contexto directo sin consultar la evidencia de Base", async () => {
  const current = fixture();
  const context = await current.service.prepareCourseGeneration(current.database, id(4), "SYLLABUS", null, undefined, "syllabus:1");
  assert.equal(context!.sources.length, 2);
  assert.equal(current.effects.some(effect => effect.name === "read_course_source_syllabus_evidence"), false);
});

test("la comprobación previa de Temario decide sin leer texto y omite el flujo web", async () => {
  const web = fixture("WEB_ONLY");
  await web.service.assertSyllabusSourcesReady(web.database, id(4));
  assert.equal(web.effects.length, 0);
  const cases: [unknown, number | null][] = [
    [{ revision: 4, units: 90_000, fragments: 40, findings: null }, null],
    [{ revision: 4, units: 128_000, fragments: 64, findings: [[]] }, null],
    [{ revision: 4, units: 128_000, fragments: 64, findings: null }, 409],
    [{ revision: 4, units: 0, fragments: 0, findings: null }, 409],
    [{ revision: 4, units: 900_000, fragments: 1001, findings: [[]] }, 413],
  ];
  for (const [evidence, status] of cases) {
    const current = fixture("DOCUMENTS_ONLY", true, [], undefined, grounding, evidence);
    const check = current.service.assertSyllabusSourcesReady(current.database, id(4));
    if (status === null) await check;
    else await assert.rejects(check, (error: unknown) => error instanceof CourseSourceError && error.status === status);
    assert.deepEqual(current.effects.map(effect => effect.name), ["read_course_source_syllabus_evidence"]);
    assert.deepEqual({ ...current.effects[0].payload }, { p_artifact: id(4), p_organization: id(20) });
  }
});

test("la RPC de evidencia de Temario ausente nombra la migración pendiente", () => {
  assert.throws(
    () => sourcePersistenceError({ code: "PGRST202", message: "Could not find the function public.read_course_source_syllabus_evidence" }),
    (error: unknown) => error instanceof CourseSourceError && error.status === 503 && /20261228130000/.test(error.message),
  );
});
