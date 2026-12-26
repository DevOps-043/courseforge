import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement, type ComponentType } from "react";
import { createRoot } from "react-dom/client";
import { load } from "../../../app/login/__tests__/source-test-loader";
import type { CourseDeliveryController } from "../hooks/useCourseDelivery";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { routeIssues } from "../lib/hybrid-route";
import { isActiveDeliveryRun } from "../lib/delivery-run-status";
import type { DeliveryRunUnit } from "../services/delivery-commands";
import { deliveryReadiness } from "../services/delivery-readiness";
import type { DeliveryOperation } from "../types/delivery.schemas";
import { documentFixture } from "./delivery-documents.fixture";

async function montarPanel(t: TestContext) {
  const dom = new JSDOM("<main></main>");
  const globales = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const descriptores = Object.entries(globales).map(([nombre, valor]) => {
    const original = Object.getOwnPropertyDescriptor(globalThis, nombre);
    Object.defineProperty(globalThis, nombre, { configurable: true, writable: true, value: valor });
    return { nombre, original };
  });
  const contenedor = dom.window.document.querySelector("main")!;
  const raiz = createRoot(contenedor);
  t.after(async () => {
    try { await act(async () => { raiz.unmount(); }); }
    finally {
      dom.window.close();
      for (const { nombre, original } of descriptores) {
        if (original) Object.defineProperty(globalThis, nombre, original);
        else Reflect.deleteProperty(globalThis, nombre);
      }
    }
  });
  // Se renderiza el panel real; sus editores y flujos externos quedan fuera de esta prueba.
  const omitir = () => null;
  const { DeliveryStagePanel } = load<{ DeliveryStagePanel: ComponentType<{ controller: CourseDeliveryController; stage: number }> }>(
    "src/domains/course-delivery/components/DeliveryStagePanel.tsx", {
      "../../../hooks/useUnsavedWarning": { useUnsavedWarning() {} },
      "./DeliveryRestorePanel": { DeliveryRestorePanel: omitir },
      "./AgendaEditor": { AgendaEditor: omitir },
      "./DeliveryContentEditor": { DeliveryContentEditor: omitir },
      "./DeliveryConfigurationFields": { DeliveryConfigurationFields: omitir },
      "./DeliveryLivePanel": { DeliveryLivePanel: omitir },
      "./DeliveryMaterialRunStatus": { DeliveryMaterialRunStatus: omitir },
      "./DeliveryProductionReview": { DeliveryProductionReview: omitir },
      "./HybridPublicationPreflight": { HybridPublicationPreflight: omitir },
      "./delivery-ui.module.css": { default: {} },
      "../lib/hybrid-route": { routeIssues },
      "../lib/delivery-run-status": { isActiveDeliveryRun },
      "../config/delivery.config": { DELIVERY_LIMITS },
    },
  );
  const { id, session, context, workspace } = documentFixture();
  workspace.document.agenda = ["Guardada", "En generación", "Por generar", "Con error"].map((title, index) => ({
    ...session, id: `10000000-0000-4000-8000-00000000000${index + 1}`, title,
  }));
  const units: DeliveryRunUnit[] = workspace.document.agenda.map(item => ({ id: item.id, ready: false }));
  units[0].ready = true;
  units[1].generating = true;
  units[3].error = "Validación · INVALID_OUTPUT: Revisa la estructura de esta sesión.";
  units[3].attempts = 2;
  const run = { id, operation: "PLAN" as DeliveryOperation, status: "RUNNING", units,
    expected_revision: workspace.revision, last_error: null, lease_expires_at: null, retry_units: [] };
  const comandos: Parameters<CourseDeliveryController["command"]>[0][] = [];
  const controller: CourseDeliveryController = {
    artifactId: id, busy: false, refreshing: false, checkedAt: "", error: "", refresh: async () => {},
    command: async input => { comandos.push(structuredClone(input)); },
    snapshot: { organizationSlug: "empresa", enabled: true, workspace,
      readiness: deliveryReadiness(workspace.document, context), lessons: context.lessons,
      syllabusHash: context.syllabusHash, syllabusApproved: true, nexusPlanState: null, nexusMaterialsState: null,
      sourceCount: 0, sourceOptions: [], run, settings: [], canReview: true },
  };
  const renderizar = async (stage = 3) => {
    await act(async () => { raiz.render(createElement(DeliveryStagePanel, { controller, stage })); });
  };
  const lista = () => contenedor.querySelector('[aria-label="Progreso de sesiones"]');
  return { controller, run, contenedor, comandos, renderizar, lista };
}

test("el panel de PLAN muestra los cuatro estados y el error sin reintento por sesión ni intentos", async t => {
  const panel = await montarPanel(t);
  await panel.renderizar();
  const sesiones = Array.from(panel.lista()!.querySelectorAll("article"));
  assert.deepEqual(sesiones.map(item => Array.from(item.querySelectorAll("p")).map(p => p.textContent)), [
    ["Guardada", "Guardado"], ["En generación", "Generando…"], ["Por generar", "Pendiente"],
    ["Con error", "Requiere atención", panel.run.units[3].error],
  ]);
  assert.equal(panel.lista()!.querySelector("button"), null);
  assert.doesNotMatch(panel.contenedor.textContent!, /Reintentar esta sesión|Intentos de esta unidad/);

  panel.run.status = "PAUSED";
  await panel.renderizar();
  assert.doesNotMatch(panel.lista()!.textContent!, /Generando…/);
  const reanudar = Array.from(panel.contenedor.querySelectorAll("button")).find(item => item.textContent === "Reanudar pendientes")!;
  assert.ok(reanudar);
  assert.equal(reanudar.disabled, false);
  await act(async () => { reanudar.click(); });
  assert.deepEqual(panel.comandos, [{ action: "RESUME", runId: panel.run.id }]);
});

test("el progreso de PLAN solo aparece en la etapa 3 con una ejecución PLAN", async t => {
  const panel = await montarPanel(t);
  for (const operation of ["AGENDA", "MATERIALS"] as const) {
    panel.run.operation = operation;
    await panel.renderizar(3);
    assert.equal(panel.lista(), null);
  }
  panel.run.operation = "PLAN";
  await panel.renderizar(5);
  assert.equal(panel.lista(), null);
  panel.controller.snapshot!.run = null;
  await panel.renderizar(3);
  assert.equal(panel.lista(), null);
});

test("el panel de MATERIALS conserva intentos y reintento por sesión en la etapa 5", async t => {
  const panel = await montarPanel(t);
  panel.run.operation = "MATERIALS";
  await panel.renderizar(5);
  const sesiones = Array.from(panel.lista()!.querySelectorAll("article"));
  assert.equal(sesiones.length, 4);
  assert.match(sesiones[0].textContent!, /Guardado · Intentos de esta unidad: 0\/4/);
  assert.match(sesiones[3].textContent!, /Requiere atención · Intentos de esta unidad: 2\/4/);
  assert.ok(sesiones[3].textContent!.includes(panel.run.units[3].error!));
  const reintentar = sesiones[3].querySelector("button")!;
  assert.equal(reintentar.textContent, "Reintentar esta sesión");
  assert.equal(reintentar.disabled, false);
  await act(async () => { reintentar.click(); });
  assert.deepEqual(panel.comandos, [{ action: "RETRY_UNIT", runId: panel.run.id, unitId: panel.run.units[3].id }]);
});
