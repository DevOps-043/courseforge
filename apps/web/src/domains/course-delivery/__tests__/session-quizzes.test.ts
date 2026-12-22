import assert from "node:assert/strict";
import { test } from "node:test";
import { z } from "zod";
import { documentFixture } from "./delivery-documents.fixture";
import { deliveryHash } from "../lib/delivery-hash";
import { materialIssues, participantMaterials } from "../lib/delivery-policy";
import { sessionQuizSchema, sessionQuizzesSchema } from "../types/session-quiz.schemas";
import { generatedSessionMaterialsSchema, hybridMaterialsOutputSchema, sessionMaterialsSchema, synchronousMaterialsResponseSchema } from "../types/delivery.schemas";
import { quizRepairRequest } from "../lib/session-quiz-repair";
import { buildEnginePreparation, buildHybridSessionTemplate } from "../services/delivery-live-payload";
import { deliveryReadiness, sessionMaterialInputHash } from "../services/delivery-readiness";
import { renderDeliveryExport } from "../services/delivery-export";
import { deliverySessionPreview } from "../lib/delivery-session-preview";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { deliverySqlError } from "../lib/delivery-sql-error";
import * as schemas from "../types/delivery.schemas";
import * as policy from "../lib/delivery-policy";
import * as readiness from "../services/delivery-readiness";
import * as hybridPolicy from "../lib/hybrid-route";
import * as academyPolicy from "../lib/academy-scope";

test("la generación exige quizzes; leer materiales históricos conserva contenido y hash", () => {
  const { material, workspace, context, id } = documentFixture();
  assert.equal(generatedSessionMaterialsSchema.safeParse(material).success, true);
  const contract = z.toJSONSchema(generatedSessionMaterialsSchema);
  assert.ok(contract.required?.includes("quizzes"));
  delete material.quizzes;
  const previous = deliveryHash(material);
  const parsed = sessionMaterialsSchema.parse(material);
  assert.equal(Object.hasOwn(parsed, "quizzes"), false);
  assert.equal(deliveryHash(parsed), previous);
  assert.equal(generatedSessionMaterialsSchema.safeParse(material).success, false);
  workspace.document.materialsApproval!.content = deliveryHash(workspace.document.materials);
  assert.equal(deliveryReadiness(workspace.document, context).materialsReady, false);
  assert.ok(deliverySessionPreview(workspace, id, "participant").length);
  assert.match(materialIssues(workspace.document.plans[id], material, ["source"]).join(" "), /Faltan quizzes/);
});

test("el contrato estricto de OpenAI exige blockId y convierte null en ausencia al persistir", () => {
  const { material } = documentFixture();
  const schema = z.toJSONSchema(synchronousMaterialsResponseSchema, { io: "input", target: "draft-7" });
  const assertRequired = (value: unknown) => {
    if (Array.isArray(value)) {
      value.forEach(assertRequired);
    } else if (value && typeof value === "object") {
      const node = value as { properties?: Record<string, unknown>; required?: string[]; additionalProperties?: boolean };
      if (node.properties) {
        assert.deepEqual([...(node.required ?? [])].sort(), Object.keys(node.properties).sort());
        assert.equal(node.additionalProperties, false);
      }
      Object.values(node).forEach(assertRequired);
    }
  };
  assertRequired(schema);
  const response = {
    ...material,
    concepts: material.concepts.map(concept => ({ ...concept, blockId: null })),
    slides: material.slides.map(slide => ({ ...slide, blockId: "block" })),
  };
  const decoded = synchronousMaterialsResponseSchema.parse(response);
  assert.deepEqual(decoded.concepts, material.concepts);
  assert.equal(decoded.slides[0].blockId, "block");
  assert.equal(synchronousMaterialsResponseSchema.safeParse(material).success, false);
  assert.equal(hybridMaterialsOutputSchema.safeParse(response).success, false);
  response.quizzes = [{ ...material.quizzes![0], options: ["Sí", "No"] }];
  assert.equal(quizRepairRequest(JSON.stringify(response), false)?.quiz.id, material.quizzes![0].id);
});

test("rechaza índice fuera de rango, opciones repetidas, límites e identidades duplicadas", () => {
  const quiz = documentFixture().material.quizzes![0];
  assert.equal(sessionQuizSchema.safeParse({ ...quiz, correct: 0 }).success, true);
  assert.equal(sessionQuizSchema.safeParse({ ...quiz, question: "x".repeat(300), options: ["x".repeat(120), "y"] }).success, true);
  for (const patch of [
    { correct: -1 }, { correct: 4 }, { correct: 0.5 }, { options: ["Única"] },
    { options: ["Repetida", " Repetida "] }, { options: Array.from({ length: 7 }, (_, i) => String(i)) },
    { question: "x".repeat(301) }, { options: ["x".repeat(121), "y"] }, { explanation: "" }, { sourceRefs: [] },
  ]) assert.equal(sessionQuizSchema.safeParse({ ...quiz, ...patch }).success, false, JSON.stringify(patch));
  assert.equal(sessionQuizzesSchema.safeParse([quiz, quiz]).success, false);
  assert.equal(sessionQuizzesSchema.safeParse(Array.from({ length: 21 }, (_, i) => ({ ...quiz, id: `q-${i}` }))).success, false);
  const material = documentFixture().material;
  assert.equal(generatedSessionMaterialsSchema.safeParse({ ...material, quizzes: [] }).success, false);
  assert.equal(sessionMaterialsSchema.safeParse({ ...material, quizzes: [] }).success, true);
});

test("bloques y fuentes de preguntas se verifican en la aprobación y la entrega", () => {
  const { material, plan, workspace, id, context } = documentFixture();
  const quiz = material.quizzes![0];
  quiz.blockId = "ajeno"; quiz.sourceRefs = ["otra"];
  assert.equal(materialIssues(plan, material, ["source"]).length, 2);
  assert.throws(() => buildHybridSessionTemplate(workspace, id, context), /bloque/);
  quiz.blockId = plan.blocks[0].id;
  assert.throws(() => buildHybridSessionTemplate(workspace, id, context), /fuentes/);
});

test("ambas vías transportan preguntas estables y rechazan la ausencia sin enviar parcial", () => {
  const { workspace, id, context, material } = documentFixture();
  const target = { organization_slug: "empresa", session_id: id, course_id: id };
  const first = buildEnginePreparation(workspace, id, target, id, context);
  const template = buildHybridSessionTemplate(workspace, id, context);
  assert.deepEqual(first.manifest.quizzes, template.quizzes);
  material.quizzes!.push({ ...material.quizzes![0], id: "quiz-2", correct: 1 });
  const before = buildEnginePreparation(workspace, id, target, id, context).manifest.quizzes;
  material.quizzes!.reverse(); workspace.revision++;
  const after = buildEnginePreparation(workspace, id, target, id, context).manifest.quizzes;
  assert.deepEqual(after.map(item => item.id), before.map(item => item.id).reverse());
  material.quizzes = [];
  assert.throws(() => buildHybridSessionTemplate(workspace, id, context), /Faltan quizzes/);
  assert.throws(() => buildEnginePreparation(workspace, id, target, id, context), /Faltan quizzes/);
});

test("editar preguntas retira vigencia y ninguna proyección pública contiene claves o explicación", () => {
  const { material, workspace, context, id } = documentFixture();
  assert.equal(deliveryReadiness(workspace.document, context).materialsReady, true);
  material.quizzes![0].explanation = "EXPLICACION_RESERVADA_REVISADA";
  assert.equal(deliveryReadiness(workspace.document, context).materialsReady, false);
  const publicQuiz = participantMaterials(material).quizzes![0];
  assert.equal("correct" in publicQuiz, false);
  assert.equal("explanation" in publicQuiz, false);
  for (const audience of ["participant", "presentation"] as const) {
    assert.doesNotMatch(renderDeliveryExport(workspace, context, audience), /EXPLICACION_RESERVADA|Respuesta correcta:/);
    assert.doesNotMatch(JSON.stringify(deliverySessionPreview(workspace, id, audience)), /EXPLICACION_RESERVADA/);
  }
  assert.match(renderDeliveryExport(workspace, context, "facilitator"), /EXPLICACION_RESERVADA_REVISADA/);
  const previousHash = deliveryHash({ plan: workspace.document.plans[id], sources: context.sources });
  assert.notEqual(sessionMaterialInputHash(workspace.document, workspace.document.agenda[0], context), previousHash);
});

function commandsFixture() {
  const fixture = documentFixture();
  const writes: typeof fixture.workspace.document[] = [];
  const service = load<typeof import("../services/delivery-commands")>("src/domains/course-delivery/services/delivery-commands.ts", { "../lib/delivery-sql-error": { deliverySqlError },
    "../../course-sources/course-source-settings": {}, "../config/delivery.config": { DELIVERY_LIMITS: { lessons: 100, sessions: 20 } },
    "../types/delivery.schemas": schemas, "../lib/delivery-policy": policy, "../lib/delivery-hash": { deliveryHash },
    "./delivery-readiness": readiness, "../lib/hybrid-route": hybridPolicy, "../lib/academy-scope": academyPolicy,
    "./delivery-live-payload": { buildHybridSessionTemplate },
    "./academy-scope.server": {}, "../../plan/services/plan-status.service": {}, "../../materials/services/materials-qa.service": {},
    "./delivery-settings": { resolveDeliverySettings: async () => ({}) },
    "./delivery-repository": { readDeliveryContext: async () => fixture.context,
      saveDeliveryWorkspace: async (_admin: unknown, _workspace: unknown, next: typeof fixture.workspace.document) => { writes.push(next); return 3; } },
  }, { structuredClone });
  return { ...fixture, service, writes };
}

test("guardar preguntas invalida aprobación; retirar la última conserva borrador y bloquea aprobación", async () => {
  const { workspace, id, material, service, writes } = commandsFixture();
  const edited = structuredClone(material); edited.quizzes![0].correct = 1;
  await service.editDelivery({} as never, workspace, "MATERIALS", edited, id);
  assert.equal(writes[0].materialsApproval, null);
  assert.equal(writes[0].materials[id].quizzes![0].correct, 1);
  assert.equal(workspace.document.materials[id].quizzes![0].correct, 0);
  edited.quizzes = [];
  await service.editDelivery({} as never, workspace, "MATERIALS", edited, id);
  await assert.rejects(service.approveDelivery({} as never, { ...workspace, document: writes[1] }, "MATERIALS", "reviewer"), /Faltan quizzes/);
  assert.equal(writes.length, 2);
});

test("generar pendientes incluye sesión histórica sin quizzes y conserva las unidades completas", async () => {
  const { workspace, id, material, service, context } = commandsFixture();
  const second = "10000000-0000-4000-8000-000000000002";
  const session = { ...workspace.document.agenda[0], id: second };
  workspace.document.agenda.push(session);
  workspace.document.plans[second] = structuredClone(workspace.document.plans[id]);
  workspace.document.materials[second] = structuredClone(material);
  workspace.document.planInputHashes[second] = workspace.document.planInputHashes[id];
  workspace.document.materialInputHashes[second] = workspace.document.materialInputHashes[id];
  delete material.quizzes;
  let units: { id: string; ready: boolean }[] = [];
  // Este escenario aísla selección de pendientes; los contratos de aprobación se prueban arriba.
  Object.assign(workspace.document.planApproval!, { content: readiness.planContentHash(workspace.document) });
  workspace.document.planInputHashes[second] = readiness.sessionPlanInputHash(workspace.document, session, context);
  workspace.document.materialInputHashes[second] = readiness.sessionMaterialInputHash(workspace.document, session, context);
  const admin = { rpc: async (_name: string, input: { p_units: typeof units }) => { units = input.p_units; return { data: "run", error: null }; } };
  await service.reserveDeliveryRun(admin as never, workspace, "MATERIALS");
  assert.deepEqual(Array.from(units, unit => [unit.id, unit.ready]), [[id, false], [second, true]]);
});

test("el acceso de preguntas conserva identidad, revisión de rol y pertenencia al artefacto", async () => {
  let tenant: { platformRole: string; organizationId: string } | null = null;
  let ownsArtifact = false;
  let calls = 0;
  const service = load<typeof import("../services/delivery-access")>("src/domains/course-delivery/services/delivery-access.ts", {
    "../../../lib/server/tenant-context": { resolveActiveTenantContext: async () => tenant },
    "../../../lib/pipeline-constants": { REVIEWER_ROLE_SET: new Set(["ADMIN", "ARQUITECTO", "SUPERADMIN"]) },
    "../../../lib/server/artifact-action-auth": {
      getAuthorizedArtifactAdminForTenant: async (_id: string, actor: typeof tenant) => {
        calls++; assert.equal(actor?.organizationId, "org"); return ownsArtifact ? { admin: {} } : null;
      },
    },
  });
  await assert.rejects(service.requireDeliveryAccess("course"), /Inicia sesión/);
  tenant = { platformRole: "ALUMNO", organizationId: "org" };
  await assert.rejects(service.requireDeliveryAccess("course"), /No tienes acceso/);
  tenant.platformRole = "CONSTRUCTOR";
  await assert.rejects(service.requireDeliveryAccess("course", true), /Solo Arquitectos/);
  tenant.platformRole = "ARQUITECTO";
  await assert.rejects(service.requireDeliveryAccess("course", true), /organización/);
  ownsArtifact = true;
  assert.ok(await service.requireDeliveryAccess("course", true));
  assert.equal(calls, 2);
});
