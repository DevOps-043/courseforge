import assert from "node:assert/strict";
import { test } from "node:test";
import { deliverySessionContext } from "../lib/delivery-session-context";
import { buildDeliveryUnitRequest } from "../services/delivery-generation";
import { sessionContextFixture } from "./delivery-session-context.fixture";

function solicitud(operation: "AGENDA" | "PLAN" | "MATERIALS", hybrid = false) {
  const fixture = sessionContextFixture();
  const { context, workspace, id } = fixture;
  if (hybrid) workspace.document.config.mode = "HYBRID";
  const run: Parameters<typeof buildDeliveryUnitRequest>[0] = {
    id, artifact_id: id, organization_id: id, operation, expected_revision: 1, units: [{ id, ready: false }],
    snapshot: { context, document: workspace.document, settings: {
      settingType: "PRUEBA", inherited: false, modelSource: "organization", hash: "fijado",
      model: { model_name: "gpt-6.1-terra", fallback_model: null, temperature: 0.2, thinking_level: "medium" },
      prompt: { content: "Diseña", code: "PRUEBA", version: "1", source: "organization" },
    } },
  };
  return { ...fixture, run };
}

test("PLAN síncrono envía exactamente la cobertura en el orden del temario", () => {
  const { run } = solicitud("PLAN");
  const { payload } = buildDeliveryUnitRequest(run, run.units[0]);
  assert.deepEqual(payload.context.curriculum.map(lesson => lesson.id), ["vinculada", "cubierta"]);
});

test("PLAN híbrido incluye toda allowedLinks además de la cobertura y excluye las demás", () => {
  const { run } = solicitud("PLAN", true);
  const { payload } = buildDeliveryUnitRequest(run, run.units[0]);
  const ids = payload.context.curriculum.map(lesson => lesson.id);
  assert.deepEqual(ids, ["previa", "vinculada", "cubierta", "posterior"]);
  assert.deepEqual(payload.planRequirements?.allowedLinks, [
    { lessonId: "previa", timing: "BEFORE" }, { lessonId: "posterior", timing: "AFTER" },
  ]);
  for (const link of payload.planRequirements!.allowedLinks) assert.ok(ids.includes(link.lessonId));
});

for (const hybrid of [false, true]) test(`MATERIALS ${hybrid ? "híbrido" : "síncrono"} conserva cobertura, nexusLinks y quizLessonId`, () => {
  const { run } = solicitud("MATERIALS", hybrid);
  const { payload } = buildDeliveryUnitRequest(run, run.units[0]);
  assert.deepEqual(payload.context.curriculum.map(lesson => lesson.id), ["previa", "vinculada", "quiz", "cubierta"]);
});

test("la agenda compacta y los vecinos contienen solo los campos permitidos", () => {
  const { run } = solicitud("PLAN");
  const { payload } = buildDeliveryUnitRequest(run, run.units[0]);
  const context = payload.context;
  assert.ok("agendaOutline" in context);
  assert.deepEqual(context.agendaOutline, run.snapshot.document.agenda.map(({ id, title, minutes }) => ({ id, title, minutes })));
  assert.deepEqual(context.adjacentSessions, {
    previous: { title: "Anterior", objectives: ["Preparar"] }, next: { title: "Siguiente", objectives: ["Transferir"] },
  });
  assert.equal(Object.hasOwn(context, "agenda"), false);
  assert.deepEqual(Object.keys(context), ["course", "config", "curriculum", "hybridRoute", "agendaOutline", "adjacentSessions", "session", "plan", "sources"]);
});

for (const operation of ["PLAN", "MATERIALS"] as const) test(`${operation} omite vecinos inexistentes y respeta el orden de la agenda`, () => {
  const { workspace: { document }, context, session } = sessionContextFixture();
  const [first, , last] = document.agenda;
  assert.deepEqual(deliverySessionContext(operation, document, context.lessons, first, []).adjacentSessions,
    { next: { title: session.title, objectives: session.objectives } });
  assert.deepEqual(deliverySessionContext(operation, document, context.lessons, last, []).adjacentSessions,
    { previous: { title: session.title, objectives: session.objectives } });
  document.agenda = [session];
  assert.deepEqual(deliverySessionContext(operation, document, context.lessons, session, []).adjacentSessions, {});
});

for (const operation of ["PLAN", "MATERIALS"] as const) test(`${operation} ignora IDs desconocidos, deduplica y no muta argumentos`, () => {
  const { workspace: { document }, context, session, plan } = sessionContextFixture();
  session.coverage.push({ ...session.coverage[0] }, { lessonId: "desconocida", scope: "Sin correspondencia", review: false });
  plan.nexusLinks.push({ ...plan.nexusLinks[0] }, { lessonId: "desconocida", timing: "AFTER", purpose: "Sin correspondencia" });
  const allowed = ["posterior", "posterior", "desconocida"];
  const args = [operation, document, context.lessons, session, allowed] as const;
  const antes = structuredClone(args);
  const result = deliverySessionContext(...args);
  assert.deepEqual(result.curriculum.map(lesson => lesson.id), operation === "PLAN"
    ? ["vinculada", "cubierta", "posterior"] : ["previa", "vinculada", "quiz", "cubierta"]);
  assert.deepEqual(args, antes);
});

test("MATERIALS sin plan usa solo la cobertura e ignora allowedLessonIds", () => {
  const { workspace: { document }, context, session } = sessionContextFixture();
  delete document.plans[session.id];
  assert.deepEqual(deliverySessionContext("MATERIALS", document, context.lessons, session, ["posterior"]).curriculum,
    context.lessons.filter(lesson => ["vinculada", "cubierta"].includes(lesson.id)));
  assert.deepEqual(deliverySessionContext("MATERIALS", document, [], session, []).curriculum, []);
  document.agenda = [];
  const result = deliverySessionContext("MATERIALS", document, context.lessons, session, []);
  assert.deepEqual(result.agendaOutline, []);
  assert.deepEqual(result.adjacentSessions, {});
});

for (const hybrid of [false, true]) test(`AGENDA ${hybrid ? "híbrida" : "síncrona"} conserva todas las lecciones y sesiones completas`, () => {
  const { run } = solicitud("AGENDA", hybrid);
  const { payload } = buildDeliveryUnitRequest(run, { id: "agenda", ready: false });
  assert.deepEqual(payload.context.curriculum, run.snapshot.context.lessons);
  assert.ok("agenda" in payload.context);
  assert.deepEqual(payload.context.agenda, run.snapshot.document.agenda);
  assert.equal(Object.hasOwn(payload.context, "agendaOutline"), false);
  assert.equal(Object.hasOwn(payload.context, "adjacentSessions"), false);
});
