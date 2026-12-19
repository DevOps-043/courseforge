import assert from "node:assert/strict";
import test from "node:test";
import {
  getMaterialsModelProvider,
  isSupportedMaterialsModel,
} from "../materials-model-provider";

import { normalizeOpenAiReasoningEffort, resolveOpenAiTextModels } from "../text-model-provider";

test("rechaza modelos retirados para Materiales", () => {
  assert.equal(getMaterialsModelProvider("gemini-3.6-flash"), null);
  assert.equal(getMaterialsModelProvider("gemini-2.5-flash"), null);
  assert.equal(getMaterialsModelProvider("gpt-4o-mini"), null);
  assert.equal(getMaterialsModelProvider("gpt-5.6-terra"), null);
  assert.equal(getMaterialsModelProvider("o3-mini"), null);
  assert.equal(getMaterialsModelProvider("gpt-6-inexistente"), null);
  assert.equal(getMaterialsModelProvider("gpt-image-2"), null);
});

test("detecta modelos OpenAI para Materiales", () => {
  for (const model of ["gpt-6-luna", "gpt-6.1-terra", "gpt-6.2-sol", "gpt-6.3-astra"]) {
    assert.equal(getMaterialsModelProvider(model), "openai");
  }
});

test("rechaza proveedores no implementados", () => {
  assert.equal(getMaterialsModelProvider("claude-example"), null);
  assert.equal(isSupportedMaterialsModel("claude-example"), false);
});

test("sustituye los modelos guardados que se retiraron y conserva los vigentes", () => {
  assert.deepEqual(resolveOpenAiTextModels("gpt-4o-mini", "o3-mini"), {
    model: "gpt-6.1-terra",
    fallbackModel: "gpt-6.2-sol",
  });
  assert.deepEqual(resolveOpenAiTextModels("gpt-6.2-sol", "gpt-4o-mini"), {
    model: "gpt-6.2-sol",
    fallbackModel: "gpt-6.1-terra",
  });
  assert.deepEqual(resolveOpenAiTextModels("gpt-6.2-astra", "gpt-5.6-luna"), {
    model: "gpt-6.3-astra",
    fallbackModel: "gpt-6-luna",
  });
  assert.deepEqual(resolveOpenAiTextModels("gpt-6.3-astra", "gpt-6-luna"), {
    model: "gpt-6.3-astra",
    fallbackModel: "gpt-6-luna",
  });
});

test("resuelve el esfuerzo mínimo heredado y conserva niveles válidos de GPT-6", () => {
  assert.equal(normalizeOpenAiReasoningEffort("minimal"), "low");
  assert.equal(normalizeOpenAiReasoningEffort("high"), "high");
  assert.equal(normalizeOpenAiReasoningEffort("max"), "xhigh");
});
