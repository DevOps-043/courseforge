import assert from "node:assert/strict";
import { test } from "node:test";
import { buildHybridSessionTemplate } from "../services/delivery-live-payload";
import type { SupabaseClient } from "@supabase/supabase-js";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as sqlErrors from "../lib/delivery-sql-error";
import * as runStatus from "../lib/delivery-run-status";
import { deliveryFailureSummary } from "../lib/delivery-failure-summary";
import { deliverySqlError } from "../lib/delivery-sql-error";
import * as schemas from "../types/delivery.schemas";
import * as policy from "../lib/delivery-policy";
import * as hybrid from "../lib/hybrid-route";
import * as academy from "../lib/academy-scope";
import * as readiness from "../services/delivery-readiness";
import { deliveryHash } from "../lib/delivery-hash";
import { hybridDocumentFixture } from "./delivery-documents.fixture";

function fixture() {
  const { workspace, context, plan, session } = hybridDocumentFixture();
  const document = workspace.document;
  document.config.mode = "HYBRID";
  document.hybridRoute = [{ kind: "SYNCHRONOUS", sessionId: session.id }, {
    kind: "ASYNCHRONOUS", id: "20000000-0000-4000-8000-000000000002", title: "Estudio", minutes: 45, lessonIds: ["lesson"],
  }];
  plan.nexusLinks = [{ lessonId: "lesson", timing: "AFTER", purpose: "Refuerzo" }];
  document.planInputHashes[session.id] = readiness.sessionPlanInputHash(document, session, context);
  document.materialInputHashes[session.id] = readiness.sessionMaterialInputHash(document, session, context);
  document.planApproval!.content = readiness.planContentHash(document);
  const original = structuredClone(document);
  const filters: [string, unknown][] = [];
  const saved: schemas.DeliveryDocument[] = [];
  let available = true;
  const query = { select: () => query, eq: (key: string, value: unknown) => { filters.push([key, value]); return query; },
    maybeSingle: async () => ({ data: available ? { document: original } : null, error: null }) };
  const admin = { from: (table: string) => { assert.equal(table, "course_delivery_versions"); return query; } } as unknown as SupabaseClient;
  const commands = load<typeof import("../services/delivery-commands")>("src/domains/course-delivery/services/delivery-commands.ts", { "../lib/delivery-sql-error": { deliverySqlError },
    "../../course-sources/course-source-settings": {}, "../config/delivery.config": {}, "../types/delivery.schemas": schemas,
    "../lib/delivery-policy": policy, "../lib/delivery-hash": { deliveryHash }, "./delivery-settings": {},
    "../lib/hybrid-route": hybrid, "../lib/academy-scope": academy, "./academy-scope.server": {}, "./delivery-readiness": readiness,
    "./delivery-live-payload": { buildHybridSessionTemplate },
    "../../plan/services/plan-status.service": {}, "../../materials/services/materials-qa.service": {},
    "./delivery-repository": { readDeliveryContext: async () => context, saveDeliveryWorkspace: async (_admin: unknown, current: typeof workspace, next: schemas.DeliveryDocument) => {
      assert.equal(current.revision, workspace.revision); saved.push(next); return workspace.revision + 1;
    } },
  }, { structuredClone });
  return { workspace, context, original, filters, saved, admin, commands, unavailable: () => { available = false; } };
}

test("previsualiza el diseño aprobado por curso y tenant, sin guardar ni regenerar", async () => {
  const f = fixture(); const original = structuredClone(f.original);
  f.workspace.document.agenda[0].title = "Borrador posterior";
  f.context.nexusHash = "plan-posterior";
  const preview = await f.commands.previewDeliveryRestore(f.admin, f.workspace, 1);
  assert.deepEqual(f.filters, [["artifact_id", f.workspace.artifact_id], ["organization_id", f.workspace.organization_id], ["revision", 1]]);
  assert.equal(f.saved.length, 0);
  assert.deepEqual(f.original, original);
  assert.equal(preview.academyPlanMatches, false);
  assert.deepEqual(preview.document.plans, original.plans);
  assert.deepEqual(preview.document.materials, original.materials);
  assert.equal(preview.document.planApproval, null);
  assert.equal(preview.document.materialsApproval, null);
  assert.equal(preview.document.restoredFrom?.documentHash, deliveryHash(original));
});

test("restaura solo la versión previsualizada y conserva las dependencias pendientes", async () => {
  const f = fixture(); f.context.sources = [];
  const preview = await f.commands.previewDeliveryRestore(f.admin, f.workspace, 1);
  assert.deepEqual(Array.from(preview.document.staleMaterials), [f.original.agenda[0].id]);
  await assert.rejects(f.commands.restoreDeliveryDraft(f.admin, f.workspace, 1, "a".repeat(64)), /previsualizar/);
  assert.equal(f.saved.length, 0);
  assert.equal(await f.commands.restoreDeliveryDraft(f.admin, f.workspace, 1, preview.sourceHash), 3);
  assert.equal(f.saved.length, 1);
  assert.equal(f.saved[0].planApproval, null);
  assert.equal(f.saved[0].materialsApproval, null);
});

test("deniega historial ajeno, revisión futura, temario cambiado y aprobaciones incoherentes", async () => {
  const f = fixture();
  await assert.rejects(f.commands.previewDeliveryRestore(f.admin, f.workspace, 2), /anterior/);
  f.context.syllabusHash = "otro-temario";
  await assert.rejects(f.commands.previewDeliveryRestore(f.admin, f.workspace, 1), /mismo temario/);
  f.context.syllabusHash = "syllabus";
  f.original.materialsApproval!.content = "contenido-modificado";
  await assert.rejects(f.commands.previewDeliveryRestore(f.admin, f.workspace, 1), /coherentes/);
  f.unavailable();
  await assert.rejects(f.commands.previewDeliveryRestore(f.admin, f.workspace, 1), /organización/);
  assert.equal(f.saved.length, 0);
});

test("una revisión no conservada explica la retención sin guardar y mantiene los filtros por curso y organización", async () => {
  const f = fixture();
  f.unavailable();
  await assert.rejects(f.commands.previewDeliveryRestore(f.admin, f.workspace, 1), {
    message: "La revisión no está disponible en este curso y organización. Solo se conservan las 20 revisiones más recientes y las que tienen plan y materiales aprobados.",
  });
  assert.deepEqual(f.filters, [["artifact_id", f.workspace.artifact_id], ["organization_id", f.workspace.organization_id], ["revision", 1]]);
  assert.equal(f.saved.length, 0);
});

test("API exige revisor, rechaza una edición tardía y no proyecta respuestas privadas en la previsualización", async () => {
  const f = fixture(); let allowed = false; let restored = 0; let read = 0;
  const service = load<typeof import("../services/delivery-api")>("src/domains/course-delivery/services/delivery-api.ts", {
    "./delivery-access": { requireDeliveryAccess: async (_id: string, review: boolean) => {
      assert.equal(review, true); if (!allowed) throw new Error("Rol no autorizado");
      return { tenant: { organizationId: f.workspace.organization_id }, admin: f.admin };
    } },
    "./delivery-repository": { readDeliveryWorkspace: async () => { read++; return f.workspace; } },
    "./delivery-readiness": {}, "./delivery-settings": {}, "./delivery-live": {},
    "../../../lib/server/background-function-client": {}, "../../../lib/server/operational-logger": { createOperationalLogger: () => ({ error() {}, info() {}, warn() {} }) }, "../lib/delivery-failure-summary": { deliveryFailureSummary }, "../lib/delivery-sql-error": sqlErrors, "../lib/delivery-run-status": runStatus,
    "../config/delivery-enabled": { deliveryEnabled: () => true },
    "./delivery-commands": { previewDeliveryRestore: () => f.commands.previewDeliveryRestore(f.admin, f.workspace, 1),
      restoreDeliveryDraft: async () => { restored++; return 3; } },
  });
  const command = { action: "PREVIEW_RESTORE" as const, revision: 2, sourceRevision: 1 };
  await assert.rejects(service.executeDeliveryCommand(f.workspace.artifact_id, command), /autorizado/);
  assert.equal(read, 0);
  allowed = true;
  const preview = await service.executeDeliveryCommand(f.workspace.artifact_id, command);
  assert.equal(JSON.stringify(preview).includes("RESERVADA"), false);
  await assert.rejects(service.executeDeliveryCommand(f.workspace.artifact_id, {
    action: "RESTORE_DRAFT", revision: 1, sourceRevision: 1, sourceHash: "a".repeat(64),
  }), /Otra edición/);
  assert.equal(restored, 0);
});
