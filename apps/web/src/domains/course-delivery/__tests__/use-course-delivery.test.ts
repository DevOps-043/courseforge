import assert from "node:assert/strict";
import { test, type TestContext } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { usePolling } from "../../../shared/hooks/usePolling";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { interpretDeliveryRead } from "../lib/delivery-progress";
import { documentFixture } from "./delivery-documents.fixture";

const CURSO = "10000000-0000-4000-8000-000000000001";
const OTRO_CURSO = "10000000-0000-4000-8000-000000000002";
const EJECUCION = "40000000-0000-4000-8000-000000000004";
const url = (curso: string) => `/api/artifacts/${curso}/delivery`;

function ejecucion(revision: number, status: "QUEUED" | "RUNNING" | "COMPLETED") {
  return { id: EJECUCION, operation: "PLAN", status, expected_revision: revision, units: [], last_error: null, lease_expires_at: null, retry_units: [] };
}

function snapshot(curso: string, revision: number, status: "QUEUED" | "RUNNING" | "COMPLETED") {
  const { workspace } = documentFixture();
  return {
    workspace: { ...workspace, artifact_id: curso, revision },
    run: ejecucion(revision, status),
    settings: [{ operation: "PLAN", model: "Modelo de prueba", inherited: false, source: "organization", version: "1" }],
  };
}

function progreso(curso: string, revision: number, status: "QUEUED" | "RUNNING" | "COMPLETED") {
  return { view: "progress", artifactId: curso, revision, run: ejecucion(revision, status) };
}

async function montar(t: TestContext) {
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

  // Reloj controlado: se ejecutan los efectos y la limpieza del usePolling real.
  const intervalos = new Map<number, () => void>();
  let siguienteIntervalo = 0;
  t.mock.method(dom.window, "setInterval", (callback: () => void, delay: number) => {
    assert.equal(delay, DELIVERY_LIMITS.pollIntervalMs);
    const id = ++siguienteIntervalo;
    intervalos.set(id, callback);
    return id;
  });
  t.mock.method(dom.window, "clearInterval", (id: number) => { intervalos.delete(id); });

  const solicitudes: { url: string; responder: (respuesta: Response) => void }[] = [];
  const fetchSimulado = (ruta: string) => new Promise<Response>(responder => { solicitudes.push({ url: ruta, responder }); });
  const { useCourseDelivery } = load<typeof import("../hooks/useCourseDelivery")>(
    "src/domains/course-delivery/hooks/useCourseDelivery.ts",
    {
      "next/navigation": { useRouter: () => ({ refresh() {} }) },
      "../../../shared/hooks/usePolling": { usePolling },
      "../config/delivery.config": { DELIVERY_LIMITS },
      "../lib/delivery-progress": { interpretDeliveryRead },
    },
    { window: dom.window, fetch: fetchSimulado, AbortSignal },
  );

  function Panel({ curso }: { curso: string }) {
    const { snapshot, error, refreshing, refresh } = useCourseDelivery(curso);
    return createElement("section", null,
      createElement("output", null, JSON.stringify({ snapshot, error, refreshing })),
      createElement("button", { onClick: () => { void refresh(); } }, "Actualizar"),
    );
  }

  const renderizar = async (curso: string) => { await act(async () => { raiz.render(createElement(Panel, { curso })); }); };
  const responder = async (indice: number, cuerpo: object, status = 200) => {
    assert.ok(solicitudes[indice], `Solicitud ${indice} inexistente`);
    await act(async () => { solicitudes[indice].responder(Response.json(cuerpo, { status })); });
  };
  const sondear = async () => { await act(async () => { for (const callback of intervalos.values()) callback(); }); };
  const actualizar = async () => { await act(async () => { contenedor.querySelector("button")!.click(); }); };
  const enfocar = async () => { await act(async () => { dom.window.dispatchEvent(new dom.window.Event("focus")); }); };
  const estado = () => JSON.parse(contenedor.querySelector("output")!.textContent!) as {
    snapshot: ReturnType<typeof snapshot> | null; error: string; refreshing: boolean;
  };
  const rutas = () => solicitudes.map(solicitud => solicitud.url);

  await renderizar(CURSO);
  assert.deepEqual(rutas(), [url(CURSO)]);
  return { renderizar, responder, sondear, actualizar, enfocar, estado, rutas, intervalos };
}

test("el sondeo conserva el documento y la configuración cuando solo cambia la ejecución", async t => {
  const panel = await montar(t);
  const inicial = snapshot(CURSO, 4, "QUEUED");
  await panel.responder(0, inicial);
  assert.equal(panel.intervalos.size, 1);
  await panel.sondear();
  await panel.sondear(); // Una lectura todavía pendiente impide solapar otro sondeo.
  assert.deepEqual(panel.rutas(), [url(CURSO), `${url(CURSO)}?view=progress`]);
  await panel.responder(1, progreso(CURSO, 4, "RUNNING"));
  assert.deepEqual(panel.estado().snapshot, { ...inicial, run: ejecucion(4, "RUNNING") });
  assert.equal(panel.rutas().length, 2);
});

test("el cambio de revisión recarga el documento y el estado terminal detiene el sondeo", async t => {
  const panel = await montar(t);
  await panel.responder(0, snapshot(CURSO, 4, "RUNNING"));
  await panel.sondear();
  await panel.responder(1, progreso(CURSO, 5, "RUNNING"));
  assert.deepEqual(panel.rutas(), [url(CURSO), `${url(CURSO)}?view=progress`, url(CURSO)]);
  const confirmado = snapshot(CURSO, 5, "RUNNING");
  await panel.responder(2, confirmado);
  assert.deepEqual(panel.estado().snapshot, confirmado);
  await panel.sondear();
  await panel.responder(3, progreso(CURSO, 5, "COMPLETED"));
  assert.equal(panel.rutas()[4], url(CURSO));
  await panel.responder(4, snapshot(CURSO, 5, "COMPLETED"));
  assert.equal(panel.estado().snapshot?.run.status, "COMPLETED");
  assert.equal(panel.intervalos.size, 0);
  await panel.sondear();
  assert.equal(panel.rutas().length, 5);
});

test("la consulta manual tiene prioridad sobre el foco y las respuestas de sondeo obsoletas", async t => {
  const panel = await montar(t);
  await panel.responder(0, snapshot(CURSO, 4, "RUNNING"));
  await panel.sondear();
  await panel.actualizar();
  assert.equal(panel.estado().refreshing, true);
  await panel.enfocar();
  assert.deepEqual(panel.rutas(), [url(CURSO), `${url(CURSO)}?view=progress`, url(CURSO)]);
  await panel.responder(1, { message: "Error obsoleto" }, 503);
  assert.equal(panel.estado().error, "");
  assert.equal(panel.estado().refreshing, true);
  await panel.sondear();
  assert.equal(panel.rutas().length, 3);
  const confirmado = snapshot(CURSO, 5, "RUNNING");
  await panel.responder(2, confirmado);
  assert.deepEqual(panel.estado(), { snapshot: confirmado, error: "", refreshing: false });
});

test("el cambio de curso descarta la lectura anterior aunque se resuelva después", async t => {
  const panel = await montar(t);
  await panel.renderizar(OTRO_CURSO);
  assert.deepEqual(panel.rutas(), [url(CURSO), url(OTRO_CURSO)]);
  const nuevo = snapshot(OTRO_CURSO, 1, "COMPLETED");
  await panel.responder(1, nuevo);
  await panel.responder(0, snapshot(CURSO, 9, "RUNNING"));
  assert.deepEqual(panel.estado().snapshot, nuevo);
  assert.equal(panel.intervalos.size, 0);
});

test("una lectura fallida permite recuperar el panel con una consulta manual", async t => {
  const panel = await montar(t);
  await panel.responder(0, { message: "Servicio temporalmente indisponible" }, 503);
  assert.equal(panel.estado().error, "Servicio temporalmente indisponible");
  assert.equal(panel.estado().snapshot, null);
  await panel.actualizar();
  const confirmado = snapshot(CURSO, 1, "COMPLETED");
  await panel.responder(1, confirmado);
  assert.deepEqual(panel.estado(), { snapshot: confirmado, error: "", refreshing: false });
});
