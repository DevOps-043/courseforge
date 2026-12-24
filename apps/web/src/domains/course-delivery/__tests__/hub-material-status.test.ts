import test from "node:test";
import assert from "node:assert/strict";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "../../../app/login/__tests__/source-test-loader";

test("QA distingue un fallo de Hub de la actividad de Academy sin desbloquear la aprobación", () => {
  const { HybridMaterialsQaPanel } = load<{ HybridMaterialsQaPanel: ComponentType<{ delivery: unknown; academy: unknown }> }>(
    "src/domains/materials/components/HybridMaterialsQaPanel.tsx", { "./hybrid-qa-panel.module.css": { default: {} } });
  const document = { agenda: [{ id: "s" }], materials: { s: { documents: {} } }, staleMaterials: [] };
  const render = (status: string, isGenerating = false) => renderToStaticMarkup(createElement(HybridMaterialsQaPanel, {
    delivery: { snapshot: { workspace: { document }, run: { status }, canReview: true, readiness: { planReady: true } } },
    academy: { isApproved: true, isGenerating },
  }));
  const failed = render("FAILED");
  assert.match(failed, /Hub terminó con errores/);
  assert.doesNotMatch(failed, /Espera a que termine|está generando/);
  assert.match(failed, /<button[^>]*disabled/);
  assert.match(render("FAILED", true), /Academy está procesando/);
  assert.match(render("RUNNING"), /Hub está generando/);
  assert.match(render("PAUSED"), /Hub está en pausa/);
  assert.doesNotMatch(render("COMPLETED"), /<button[^>]*disabled/);
});
