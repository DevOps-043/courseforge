import { initialAgenda } from "../lib/initial-agenda";
import { assignLessonDestination, lessonAssignment } from "../lib/hybrid-lesson-assignment";
import { test } from "node:test";
import assert from "node:assert/strict";
import * as hybridPolicy from "../lib/hybrid-route";
import * as academyPolicy from "../lib/academy-scope";
import { hybridRouteIssues, routeTotals } from "../lib/hybrid-route";
import * as deliveryPolicy from "../lib/delivery-policy";
import * as schemas from "../types/delivery.schemas";
import { deliveryHash } from "../lib/delivery-hash";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { agendaIssues } from "../lib/delivery-policy";
import { hybridRouteSchema, deliveryDocumentSchema, emptyDeliveryDocument, type AgendaSession, type HybridRoute } from "../types/delivery.schemas";
import * as readiness from "../services/delivery-readiness";
import { planContentHash, sessionPlanInputHash, sessionMaterialInputHash } from "../services/delivery-readiness";

const id = "10000000-0000-4000-8000-000000000001", second = "10000000-0000-4000-8000-000000000002";
const lessons = ["live", "study"].map(id => ({ id, title: id, module: "Módulo", objective: "Aplicar" }));
const agenda: AgendaSession[] = [{ id, title: "Encuentro", minutes: 180, objectives: ["Aplicar"], evidence: "Práctica", coverage: [{ lessonId: "live", scope: "Aplicar", review: false }] }];
const route: HybridRoute = [{ kind: "SYNCHRONOUS", sessionId: id }, { kind: "ASYNCHRONOUS", id: second, title: "Estudio", minutes: 300, lessonIds: ["study"] }];

test("el híbrido cubre el currículo entre ambas modalidades sin duplicarlo en vivo", () => {
  assert.deepEqual(agendaIssues(agenda, lessons, null, false), []);
  assert.ok(agendaIssues(agenda, lessons).length);
  assert.deepEqual(hybridRouteIssues(route, agenda, lessons), []);
  assert.deepEqual(routeTotals(route, agenda), { synchronous: 180, asynchronous: 300 });
});
test("el recorrido rechaza cobertura incompleta, referencias ajenas y duplicados", () => {
  assert.ok(hybridRouteIssues([route[0]], agenda, lessons).length);
  assert.ok(hybridRouteIssues([route[1]], agenda, lessons).length);
  assert.ok(hybridRouteIssues([...route, route[0]], agenda, lessons).length);
  assert.ok(hybridRouteIssues([...route, route[1]], agenda, lessons).length);
  assert.ok(hybridRouteIssues([{ kind: "SYNCHRONOUS", sessionId: second }, route[1]], agenda, lessons).length);
  assert.ok(hybridRouteIssues([route[0], { ...route[1], kind: "ASYNCHRONOUS", id: second, title: "Estudio", minutes: 1, lessonIds: ["foreign"] }], agenda, lessons).length);
});
test("el esquema conserva orden y contratos antiguos y valida tamaño y minutos", () => {
  assert.equal(deliveryDocumentSchema.safeParse(emptyDeliveryDocument()).success, true);
  assert.deepEqual(hybridRouteSchema.parse(route), route);
  assert.equal(hybridRouteSchema.safeParse([{ kind: "ASYNCHRONOUS", id: second, title: "Estudio", minutes: 0, lessonIds: ["study"] }]).success, false);
  assert.equal(hybridRouteSchema.safeParse(Array(325).fill(route[0])).success, false);
});
test("cambiar el orden invalida las huellas de planes sin modificar sus contenidos", () => {
  const document = { ...emptyDeliveryDocument(), agenda, hybridRoute: route };
  const previous = planContentHash(document);
  const input = sessionPlanInputHash(document, agenda[0], { syllabusHash: "syllabus" } as Parameters<typeof sessionPlanInputHash>[2]);
  document.hybridRoute = [...route].reverse();
  assert.notEqual(planContentHash(document), previous);
  assert.notEqual(sessionPlanInputHash(document, agenda[0], { syllabusHash: "syllabus" } as Parameters<typeof sessionPlanInputHash>[2]), input);
});

test("los vínculos de estudio respetan el orden de las modalidades", () => {
  const document = { ...emptyDeliveryDocument(), agenda, hybridRoute: route };
  document.config.mode = "HYBRID";
  const plan = { blocks: [], nexusLinks: [{ lessonId: "study", timing: "AFTER" as const, purpose: "Refuerzo" }] };
  assert.deepEqual(hybridPolicy.hybridPlanIssues(document, agenda[0], plan), []);
  assert.ok(hybridPolicy.hybridPlanIssues(document, agenda[0], { ...plan, nexusLinks: [{ ...plan.nexusLinks[0], timing: "BEFORE" }] }).length);
});

test("guardar el recorrido valida antes de persistir y conserva revisión y contenido previo", async () => {
  const modules = [{ title: "Módulo", lessons }];
  const syllabusHash = deliveryHash(modules);
  const document = emptyDeliveryDocument(); document.config.mode = "HYBRID";
  document.materialsApproval = { revision: 3, syllabus: syllabusHash, nexus: "nexus", sources: "sources", content: "content", userId: "reviewer" };
  const workspace = { artifact_id: id, organization_id: second, revision: 3, document };
  const writes: typeof document[] = [];
  const service = load<{ editDelivery: (admin: object, current: typeof workspace, kind: string, value: unknown) => Promise<number> }>("src/domains/course-delivery/services/delivery-commands.ts", {
    "../../course-sources/course-source-settings": {}, "../config/delivery.config": {},
    "../types/delivery.schemas": schemas, "../lib/delivery-policy": deliveryPolicy,
    "../lib/delivery-hash": { deliveryHash }, "./delivery-settings": {},
    "../lib/hybrid-route": hybridPolicy, "./delivery-readiness": readiness,
    "../lib/academy-scope": academyPolicy,
    "./academy-scope.server": {},
    "../../plan/lib/plan-completeness": {}, "../../plan/actions/plan.actions": {}, "../../materials/actions/materials.actions": {},
    "./delivery-repository": {
      readDeliveryContext: async () => ({ syllabusApproved: true, syllabusHash, lessons, modules }),
      saveDeliveryWorkspace: async (_admin: object, previous: typeof workspace, next: typeof document) => {
        assert.equal(previous.organization_id, second); assert.equal(previous.revision, 3); writes.push(next); return 4;
      },
    },
  }, { structuredClone });
  await assert.rejects(service.editDelivery({}, workspace, "HYBRID_ROUTE", { agenda, route: [route[0]] }));
  assert.equal(writes.length, 0);
  assert.equal(await service.editDelivery({}, workspace, "HYBRID_ROUTE", { agenda, route }), 4);
  assert.equal(writes.length, 1); assert.equal(writes[0].materialsApproval, null);
  assert.deepEqual(Array.from(writes[0].stalePlans), [id]);
  assert.equal(workspace.document.agenda.length, 0); assert.ok(workspace.document.materialsApproval);
  assert.equal(await service.editDelivery({}, { ...workspace, revision: 4, document: writes[0] }, "HYBRID_ROUTE", { agenda, route }), 4);
  assert.equal(writes.length, 1);
  assert.equal(await service.editDelivery({}, { ...workspace, document: { ...document, agenda } }, "HYBRID_ROUTE", { agenda, route }), 4);
  assert.equal(writes.length, 2);

  const draft = structuredClone(writes[0]);
  const context = { syllabusHash, sources: [] } as unknown as Parameters<typeof sessionPlanInputHash>[2];
  draft.plans[id] = {
    blocks: [{ id: "practica", purpose: "Aplicar", minutes: 180, explanation: "", activity: "", criteria: [], resources: [] }],
    nexusLinks: [{ lessonId: "study", timing: "AFTER", purpose: "Refuerzo" }],
  };
  draft.staleMaterials = [];
  draft.stalePlans = [];
  draft.planInputHashes[id] = sessionPlanInputHash(draft, agenda[0], context);
  draft.materialInputHashes[id] = sessionMaterialInputHash(draft, agenda[0], context);
  const renamed = [route[0], { ...route[1], title: "Estudio después del taller" }];
  await service.editDelivery({}, { ...workspace, document: draft }, "HYBRID_ROUTE", { agenda, route: renamed });
  const compatible = writes[2];
  assert.deepEqual(Array.from(compatible.stalePlans), []);
  assert.deepEqual(Array.from(compatible.staleMaterials), []);
  assert.equal(compatible.planInputHashes[id], sessionPlanInputHash(compatible, agenda[0], context));
  assert.equal(compatible.materialInputHashes[id], draft.materialInputHashes[id]);
  const academyBefore = academyPolicy.academyScope(draft, modules);
  const academyAfter = academyPolicy.academyScope(compatible, modules);
  assert.equal(academyAfter.routeHash, academyBefore.routeHash);
  assert.doesNotThrow(() => academyPolicy.assertAcademyPlans(academyAfter, [{
    lesson_id: "study", delivery_route_hash: academyBefore.routeHash,
  }]));

  await service.editDelivery({}, { ...workspace, document: draft }, "HYBRID_ROUTE", { agenda, route: [...route].reverse() });
  assert.deepEqual(Array.from(writes[3].stalePlans), [id]);
  await service.editDelivery({}, { ...workspace, document: draft }, "HYBRID_ROUTE", {
    agenda: [{ ...agenda[0], minutes: agenda[0].minutes + 5 }], route,
  });
  assert.deepEqual(Array.from(writes[4].stalePlans), [id]);
  assert.deepEqual(Array.from(writes[4].staleMaterials), [id]);

  await service.editDelivery({}, { ...workspace, document: compatible }, "HYBRID_ROUTE", {
    agenda, route: [route[0], { ...route[1], lessonIds: ["study", "live"] }],
  });
  const redistributed = writes[5];
  assert.notEqual(academyPolicy.academyScope(redistributed, modules).routeHash, academyBefore.routeHash);
  assert.equal(redistributed.academyDistribution, undefined);
  assert.deepEqual(Array.from(redistributed.stalePlans), [id]);
  const outdated = { ...workspace, document: { ...draft, syllabusHash: "anterior" } };
  await assert.rejects(service.editDelivery({}, outdated, "HYBRID_ROUTE", { agenda, route }), /temario cambió/);
  await service.editDelivery({}, outdated, "HYBRID_ROUTE", { agenda, route, syllabusHash });
  assert.equal(writes[6].syllabusHash, syllabusHash);
  assert.deepEqual(Array.from(writes[6].stalePlans), [id]);
  assert.deepEqual(Array.from(writes[6].staleMaterials), [id]);
});

test("la propuesta nace de Base, permite destinos independientes y respeta el recorrido guardado", () => {
  const document = emptyDeliveryDocument();
  document.config = { mode: "HYBRID", sessionCount: 2, sessionMinutes: 45, balance: "PRACTICE", approach: "CLASS_VERSION" };
  assert.equal(initialAgenda(document, lessons, false).agenda.length, 0);
  const initial = initialAgenda(document, lessons, true);
  assert.deepEqual(initial.agenda.map(item => item.minutes), [45, 45]);
  assert.match(initial.agenda[0].title, /Práctica/);
  assert.deepEqual(hybridRouteIssues(initial.route, initial.agenda, lessons), []);
  const edited = assignLessonDestination(initial.agenda, initial.route, lessons[0], "SYNCHRONOUS");
  const saved = deliveryDocumentSchema.parse({ ...document, agenda: edited.agenda, hybridRoute: edited.route });
  const current = initialAgenda(saved, lessons, true);
  assert.equal(current.proposed, false);
  assert.equal(lessonAssignment(current.agenda, current.route, "live").destination, "SYNCHRONOUS");
  assert.equal(lessonAssignment(current.agenda, current.route, "study").destination, "SHARED");
  document.config.mode = "SYNCHRONOUS";
  assert.deepEqual(agendaIssues(initialAgenda(document, lessons, true).agenda, lessons, 2), []);
});
