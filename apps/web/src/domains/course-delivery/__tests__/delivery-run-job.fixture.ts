import assert from "node:assert/strict";
import type { TestContext } from "node:test";
import { createRequire } from "node:module";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { executeDeliveryRun } from "../services/delivery-generation";
import { readDeliveryContext } from "../services/delivery-repository";
import type { DeliveryDocument } from "../types/delivery.schemas";
import type { DeliveryRunUnit } from "../services/delivery-commands";
import { documentFixture } from "./delivery-documents.fixture";
import { prepararLecturas, ORGANIZACION, type Fila } from "./delivery-input-reads.fixture";

export async function prepararJob(t: TestContext, operation: "PLAN" | "MATERIALS" = "PLAN") {
  const f = prepararLecturas("WEB_ONLY");
  const { workspace, session, plan, material } = documentFixture();
  workspace.organization_id = ORGANIZACION;
  workspace.document.agenda = [1, 2, 3].map(numero => ({ ...structuredClone(session),
    id: `10000000-0000-4000-8000-00000000000${numero}`, title: `Sesión ${numero}` }));
  workspace.document.plans = operation === "PLAN" ? {} : Object.fromEntries(workspace.document.agenda.map(item => [item.id, structuredClone(plan)]));
  workspace.document.materials = {};
  f.filas.course_delivery_workspaces = [workspace as unknown as Fila];
  const contexto = await readDeliveryContext(f.admin, f.id, ORGANIZACION);
  const run = { id: f.id, artifact_id: f.id, organization_id: ORGANIZACION, operation,
    status: "QUEUED", expected_revision: workspace.revision, lease_token: null as string | null,
    lease_expires_at: null as string | null, last_error: null as string | null,
    units: workspace.document.agenda.map(item => ({ id: item.id, ready: false } as DeliveryRunUnit)),
    snapshot: { document: structuredClone(workspace.document), context: structuredClone(contexto),
      settings: { model: { model_name: "gpt-4o", fallback_model: null } } } };
  f.filas.course_delivery_runs = [run as unknown as Fila];
  f.consultas.length = 0; f.rpcs.length = 0; f.lecturas.length = 0;
  const requireSibling = createRequire(__filename);
  const fuentes = requireSibling("../../course-sources/course-source-generation.service");
  t.mock.method(requireSibling("../config/delivery-enabled"), "deliveryEnabled", () => true);
  t.mock.method(fuentes, "prepareCourseGeneration", async () => null);
  t.mock.method(fuentes, "attestCourseGeneration", async () => null);
  t.mock.method(requireSibling("../services/session-slide-copy"), "synthesizeSessionSlideCopy", async ({ material: contenido }: { material: typeof material }) => contenido.slides);
  let ahora = Date.now();
  t.mock.method(Date, "now", () => ahora);
  const eventos: { event: string; detail: Record<string, unknown> }[] = [];
  t.mock.method(requireSibling("../../../lib/server/operational-logger"), "createOperationalLogger", () => ({
    info: (event: string, detail: Record<string, unknown>) => {
      if (event === "unidad_iniciada") f.marcarUnidad(String(detail.unitId));
      eventos.push({ event, detail });
    },
    error: (event: string, detail: Record<string, unknown>) => { eventos.push({ event, detail }); },
  }));
  const documentos: DeliveryDocument[] = [];
  let alConfirmar = () => {};
  const database = {
    from: f.admin.from.bind(f.admin),
    async rpc(nombre: string, argumentos: Record<string, unknown>) {
      f.rpcs.push({ nombre, argumentos });
      if (nombre === "claim_course_delivery_run") {
        if (run.status !== "QUEUED") return { data: false, error: null };
        run.status = "RUNNING"; run.lease_token = String(argumentos.p_token);
        run.lease_expires_at = new Date(ahora + 720_000).toISOString();
        return { data: true, error: null };
      }
      if (nombre === "take_delivery_material_retry") return { data: null, error: null };
      if (nombre === "finish_delivery_material_run") {
        run.status = String(argumentos.p_status);
        run.last_error = argumentos.p_error as string | null;
        return { data: argumentos.p_status, error: null };
      }
      assert.equal(nombre, "commit_course_delivery_unit");
      assert.equal(argumentos.p_token, run.lease_token);
      assert.equal(run.expected_revision, workspace.revision);
      assert.equal(run.status, "RUNNING");
      assert.ok(Date.parse(run.lease_expires_at!) > ahora);
      documentos.push(argumentos.p_document as DeliveryDocument);
      workspace.document = structuredClone(argumentos.p_document) as DeliveryDocument;
      workspace.revision++; run.expected_revision++;
      run.units = structuredClone(argumentos.p_units) as DeliveryRunUnit[];
      const revisionConfirmada = workspace.revision;
      alConfirmar();
      return { data: revisionConfirmada, error: null };
    },
  } as unknown as SupabaseClient;
  const generadas: string[] = [];
  const generar: NonNullable<Parameters<typeof executeDeliveryRun>[2]> = async (_admin, _run, unit) => {
    generadas.push(unit.id);
    return { output: structuredClone(operation === "PLAN" ? plan : material), model: "gpt-4o" };
  };
  return { ...f, database, run, workspace, plan, material, documentos, generadas, generar, eventos,
    alConfirmar: (callback: () => void) => { alConfirmar = callback; },
    avanzar: (ms: number) => { ahora += ms; } };
}

