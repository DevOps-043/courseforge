import assert from "node:assert/strict";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { assertDeliveryPromptBudget, DeliveryPromptBudgetError, measureDeliveryPrompt } from "../lib/delivery-prompt-budget";
import { deliveryGenerationFailure } from "../lib/delivery-generation-failure";
import { materialGenerationError } from "../../../lib/material-generation-error";
import { generateDeliveryUnit, groupSessionEvidence } from "../services/delivery-generation";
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
      settings: { settingType: "SYNCHRONOUS_MATERIALS", model: { model_name: "gpt-6-luna", fallback_model: null, temperature: 0.2, thinking_level: "medium" },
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
