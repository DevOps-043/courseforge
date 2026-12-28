import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertDeliveryPromptBudget, DeliveryPromptBudgetError, measureDeliveryPrompt } from "../lib/delivery-prompt-budget";
import { deliveryGenerationFailure } from "../lib/delivery-generation-failure";
import { materialGenerationError } from "../../../lib/material-generation-error";
import { buildDeliveryUnitRequest, generateDeliveryUnit, groupSessionEvidence } from "../services/delivery-generation";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { documentFixture } from "./delivery-documents.fixture";

test("la medición desglosa el contexto por sección y solo conserva tamaños", () => {
  const payload = { instruction: "Diseña", context: { curriculum: [{ id: "a", title: "PRIVADO" }], sources: [] }, outputContract: { type: "object" } };
  const prompt = JSON.stringify(payload);
  const measure = measureDeliveryPrompt(prompt, payload);
  assert.equal(measure.characters, prompt.length);
  assert.deepEqual(Object.keys(measure.sections), ["instruction", "context.curriculum", "context.sources", "outputContract"]);
  assert.equal(measure.sections["context.curriculum"], JSON.stringify(payload.context.curriculum).length);
  assert.doesNotMatch(JSON.stringify(measure), /PRIVADO|Diseña/);
  assert.doesNotThrow(() => assertDeliveryPromptBudget(measure, prompt.length));
  assert.throws(() => assertDeliveryPromptBudget(measure, prompt.length - 1), DeliveryPromptBudgetError);
});

test("el rechazo por presupuesto es accionable, no reintentable y no expone contenido", () => {
  const failure = new DeliveryPromptBudgetError(512_345, 400_000);
  const diagnostic = deliveryGenerationFailure(failure, "PREPARATION", 90_000);
  assert.equal(diagnostic.code, "CONTEXT_BUDGET");
  assert.match(diagnostic.message, /512,345|512 345|512.345/);
  assert.match(diagnostic.message, /No se llamó al proveedor/);
  // En materiales la unidad queda marcada sin reintento automático: repetir no reduce el tamaño.
  assert.equal(materialGenerationError(failure, "PREPARATION").retryable, false);
});

function run(sourceExcerpt: string) {
  const { id, context, workspace } = documentFixture();
  context.sources = [{ ...context.sources[0], evidence: { content_excerpt: sourceExcerpt } }];
  return { id, run: { id, artifact_id: id, organization_id: id, operation: "MATERIALS" as const, expected_revision: workspace.revision,
    snapshot: { document: workspace.document, context, locked: [],
      settings: { settingType: "SYNCHRONOUS_MATERIALS", model: { model_name: "gpt-6-luna", fallback_model: null, temperature: 0.2, thinking_level: "medium" as const },
        prompt: { content: "Desarrolla", version: "1" } } },
    units: [{ id, ready: false }] } };
}

test("un contexto que supera el presupuesto se rechaza antes de llamar al proveedor", async (t) => {
  const { id, run: oversized } = run("x".repeat(DELIVERY_LIMITS.promptCharacters));
  let telemetry = 0;
  const admin = { from() { telemetry++; throw new Error("No debe registrar uso ni fallo del proveedor."); } } as unknown as SupabaseClient;
  const key = process.env.OPENAI_API_KEY;
  delete process.env.OPENAI_API_KEY;
  try {
    await assert.rejects(generateDeliveryUnit(admin, oversized as never, { id, ready: false } as never), (error: unknown) => {
      assert.ok(error instanceof DeliveryPromptBudgetError);
      assert.ok(error.characters > DELIVERY_LIMITS.promptCharacters);
      return true;
    });
    assert.equal(telemetry, 0);
  } finally { if (key !== undefined) process.env.OPENAI_API_KEY = key; }
  // Evidencia estructural: tamaño del prompt de la fixture de una sesión frente al presupuesto.
  const { run: regular } = run("Extracto");
  const document = regular.snapshot.document;
  const sample = JSON.stringify({ context: { curriculum: regular.snapshot.context.lessons, agenda: document.agenda, plan: document.plans[id], sources: regular.snapshot.context.sources } });
  t.diagnostic(`fixture de una sesión: contexto ${sample.length} caracteres; presupuesto ${DELIVERY_LIMITS.promptCharacters}`);
  assert.ok(sample.length < DELIVERY_LIMITS.promptCharacters);
});

test("23 fragmentos compartidos por tres lecciones mantienen sus vínculos sin triplicar el texto", () => {
  const records = ["a", "b", "c"].flatMap(lessonId => Array.from({ length: 23 }, (_, index) => ({
    id: String(index), lessonId, text: "Fragmento " + index,
  })));
  const result = groupSessionEvidence(records);
  assert.equal(result.length, 23);
  assert.deepEqual(result[0].lessonIds, ["a", "b", "c"]);
  assert.equal(groupSessionEvidence([...records, { ...records[0], text: "Otra evidencia" }]).length, 24);
});

/** Amplía la fixture de presupuesto sin cambiar ni resumir el extracto compartido. */
function largeRun(operation: "PLAN" | "MATERIALS"): Parameters<typeof buildDeliveryUnitRequest>[0] {
  const { id, run: base } = run("Evidencia sintética para la sesión. ".repeat(3000));
  const document = base.snapshot.document;
  const lessons = base.snapshot.context.lessons;
  lessons.push(...Array.from({ length: 119 }, (_, index) => ({
    id: `lesson-${index + 1}`, title: `Lección ${index + 1}`, module: `Módulo ${Math.floor(index / 10) + 1}`,
    objective: `Aplicar y justificar la decisión del tema ${index + 1} con evidencia documental.`,
  })));
  const first = document.agenda[0];
  document.agenda = Array.from({ length: 24 }, (_, index) => ({
    ...structuredClone(first), id: `10000000-0000-4000-8000-${String(index + 1).padStart(12, "0")}`,
    title: `Sesión ${index + 1}: aplicación y transferencia`,
    objectives: [`Aplicar las decisiones del tramo ${index + 1}`, `Justificar la evidencia del tramo ${index + 1}`],
    coverage: lessons.slice(index * 5, index * 5 + 5).map(lesson => ({ lessonId: lesson.id,
      scope: `Desarrollar ${lesson.title} y justificar su aplicación al caso de la sesión.`, review: false })),
    evidence: `Caso resuelto y justificado para la sesión ${index + 1}, con criterios y evidencia documental.`,
  }));
  document.config.mode = "HYBRID";
  document.config.sessionCount = 24;
  document.hybridRoute = [
    { kind: "ASYNCHRONOUS", id: "10000000-0000-4000-8000-000000000030", title: "Preparación", minutes: 30, lessonIds: ["lesson-80", "lesson-90"] },
    ...document.agenda.map(session => ({ kind: "SYNCHRONOUS" as const, sessionId: session.id })),
  ];
  document.plans[id].nexusLinks = [{ lessonId: "lesson-80", timing: "BEFORE", purpose: "Preparar la aplicación" }];
  document.plans[id].quizLessonId = "lesson-90";
  return { ...base, operation, snapshot: { ...base.snapshot, settings: {
    ...base.snapshot.settings, inherited: false, modelSource: "organization", hash: "fijado",
    prompt: { ...base.snapshot.settings.prompt, code: "PRUEBA", source: "organization" },
  } } };
}

for (const operation of ["PLAN", "MATERIALS"] as const) test(`${operation}: el prompt de 120 lecciones y 24 sesiones es menor sin recortar fuentes`, t => {
  const run = largeRun(operation);
  const { payload, schema } = buildDeliveryUnitRequest(run, run.units[0]);
  // Reconstrucción de las tres secciones anteriores con la misma fixture y esquema.
  // El resto conserva las referencias de ec59c84d en delivery-unit-request.test.ts.
  const previous = { ...payload, context: {
    course: payload.context.course, config: payload.context.config, curriculum: run.snapshot.context.lessons,
    hybridRoute: payload.context.hybridRoute, agenda: run.snapshot.document.agenda,
    session: payload.context.session, plan: payload.context.plan, sources: payload.context.sources,
  }, outputContract: z.toJSONSchema(schema, { io: "input" }) };
  const before = measureDeliveryPrompt(JSON.stringify(previous), previous);
  const after = measureDeliveryPrompt(JSON.stringify(payload), payload);
  assert.ok(after.characters < before.characters);
  assert.equal(after.sections["context.sources"], before.sections["context.sources"]);
  assert.equal(Object.hasOwn(after.sections, "outputContract"), false);
  assert.equal(Object.hasOwn(after.sections, "context.agenda"), false);
  assert.equal(after.sections["context.curriculum"], JSON.stringify(payload.context.curriculum).length);
  assert.ok(after.sections["context.agendaOutline"] > 0);
  assert.ok(after.sections["context.adjacentSessions"] > 0);
  t.diagnostic(JSON.stringify({ operation, before, after }));
});
