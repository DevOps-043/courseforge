import assert from "node:assert/strict";
import test from "node:test";
import { hybridDocumentFixture } from "./delivery-documents.fixture";
import { sessionReviewIssues } from "../lib/session-quality";
import { planIssues, reviewSessionMaterials } from "../lib/delivery-policy";
import { deliverySessionPreview } from "../lib/delivery-session-preview";
import { finishQuizRepair, quizRepairRequest } from "../lib/session-quiz-repair";
import { renderDeliveryExport } from "../services/delivery-export";
import { buildSessionDeck } from "../services/delivery-deck";
import { buildHybridSessionTemplate } from "../services/delivery-live-payload";
import { hybridMaterialsOutputSchema, sessionMaterialsSchema } from "../types/delivery.schemas";

test("agenda de 60 minutos limita fragmentación, logística, tareas y cierre", () => {
  const { session, plan, workspace } = hybridDocumentFixture();
  const check = () => planIssues(session, plan, workspace.document.config).join(" ");
  assert.equal(check(), "");
  const block = plan.blocks[1];
  block.taskCount = 8;
  assert.match(check(), /tarea compleja/);
  block.taskCount = 1;
  block.minutes = 8;
  block.exchangeFiles = true;
  assert.match(check(), /Bloque 2 requiere al menos 10/);
  block.activity = "Formar equipos en 1 minuto";
  assert.match(check(), /subbloque/);
  block.activity = "0–4: identificar la pregunta. 4–8: compartirla.";
  assert.match(check(), /subbloque/);
  block.activity = "Contrastar dos explicaciones.";
  block.explanation = "10–13 min para organizar los grupos.";
  assert.match(check(), /subbloque/);
  block.explanation = "10–35 min de práctica.";
  assert.doesNotMatch(check(), /subbloque/);
  block.activity = "Quiz quiz-ruta-01, blockId de cierre";
  assert.match(check(), /avisos internos/);
  plan.blocks[2].minutes = 9;
  assert.match(check(), /Bloque 3 requiere al menos 10/);
  plan.blocks.push(block, block);
  assert.match(check(), /tres o cuatro/);
});

test("los defectos se muestran al editor y bloquean Hub sin modificar el borrador", async () => {
  const { workspace, material, session, plan, id, context } = hybridDocumentFixture();
  const check = () => sessionReviewIssues(workspace.document, session, material).join(" ");
  assert.equal(check(), "");
  plan.simulatedCase = "Áurea Logística";
  material.preparation.understand = "Pendiente: el facilitador debe preparar un caso hipotético";
  material.slides[0].points.push("s3-conexion · Aplicar", "No adelantar el bloque Academy", id, "Requiere revisión humana", "facilitator_only: clave");
  material.activities[0].instructions = "Revisar lesson-5-4";
  material.documents!.jobAid.applicable = false;
  assert.match(check(), /lección/);
  assert.match(check(), /ayuda/);
  assert.match(check(), /avisos/);
  const review = reviewSessionMaterials(workspace.document, session, material, ["source"]);
  assert.equal(review.qa_metadata.human_review_required, true);
  assert.ok(!("qa_metadata" in review.content_payload));
  assert.doesNotMatch(JSON.stringify(review.qa_metadata), /Áurea|s3-conexion/);
  assert.throws(() => buildHybridSessionTemplate(workspace, id, context), /identificadores/);
  await assert.rejects(() => buildSessionDeck(workspace, id), /avisos internos/);
  for (const audience of ["participant", "facilitator", "presentation"] as const) {
    const preview = JSON.stringify(deliverySessionPreview(workspace, id, audience));
    assert.doesNotMatch(preview, /s3-conexion|adelantar el bloque|Requiere revisión|facilitator_only|Pendiente/);
    assert.ok(!preview.includes(id));
  }
  assert.match(material.preparation.understand, /Pendiente/);
});

test("guía única con notas y soluciones en el bloque correcto, HTML público sin notas", () => {
  const { workspace, material, context, id } = hybridDocumentFixture();
  material.slides[0].blockId = "practice";
  const sections = deliverySessionPreview(workspace, id, "facilitator").filter(item => item.phase === "Consola en vivo");
  assert.equal(sections.length, 3);
  assert.match(sections[2].title, /00:45–01:00/);
  assert.match(JSON.stringify(sections[0]), /EXPLICACION_RESERVADA/);
  assert.doesNotMatch(JSON.stringify(sections[0]), /NOTA_RESERVADA/);
  assert.match(JSON.stringify(sections[1]), /NOTA_RESERVADA/);
  const guide = renderDeliveryExport(workspace, context, "facilitator");
  for (const text of ["NOTA_RESERVADA", "Falla de red", "Lista de verificaciones", "00:45–01:00"]) {
    assert.equal(guide.split(text).length, 2);
  }
  assert.doesNotMatch(renderDeliveryExport(workspace, context, "presentation"), /RESERVADA/);
});

test("un quiz corto se lee como borrador y se corrige de forma aislada sin sustituir contenido válido", () => {
  const { material, workspace, id, context } = hybridDocumentFixture();
  assert.equal(hybridMaterialsOutputSchema.safeParse(material).success, true);
  const original = structuredClone(material);
  material.quizzes![0].options = ["A", "B"];
  assert.equal(sessionMaterialsSchema.safeParse(material).success, true);
  assert.equal(hybridMaterialsOutputSchema.safeParse(material).success, false);
  assert.throws(() => buildHybridSessionTemplate(workspace, id, context), /cuatro/);
  const request = quizRepairRequest(JSON.stringify(material), true);
  assert.ok(request);
  assert.deepEqual(finishQuizRepair(request, request.schema.parse({
    options: original.quizzes![0].options, correct: 0, explanation: original.quizzes![0].explanation,
  })), original);
  assert.equal(quizRepairRequest('{"quizzes":', true), null);
});

test("la guía conserva la devolución propia y no repite soluciones ni el número de sesión", () => {
  const { workspace, session, material, context, id } = hybridDocumentFixture();
  session.title = "1. Priorización";
  material.activities[0].answer = "Respuesta exclusiva";
  material.documents!.instruments[0].expectedAnswer = material.activities[0].answer;
  material.documents!.instruments[0].feedback = "Devolución exclusiva";
  const guide = renderDeliveryExport(workspace, context, "facilitator");
  assert.equal(guide.split("Respuesta exclusiva").length, 2);
  assert.match(guide, /Devolución exclusiva/);
  assert.doesNotMatch(guide, /1\. 1\. Priorización/);
  material.documents!.instruments[0].instructions = material.activities[0].instructions;
  const participant = deliverySessionPreview(workspace, id, "participant");
  assert.ok(participant.some(item => item.body?.includes("Resuelve") && item.points?.includes("Justifica")));
});

test("el instrumento público no admite la solución copiada en un criterio ni en la consigna", () => {
  const { workspace, session, material, id, context } = hybridDocumentFixture();
  const instrument = material.documents!.instruments[0];
  instrument.participantCriteria = ["Justifica tu elección con datos."];
  instrument.expectedAnswer = "Sí";
  assert.deepEqual(sessionReviewIssues(workspace.document, session, material), []);
  instrument.participantCriteria = ["Se espera " + material.activities[0].answer.toLowerCase()];
  assert.throws(() => buildHybridSessionTemplate(workspace, id, context), /solución del instrumento/);
  instrument.participantCriteria = ["Contrasta los denominadores."];
  instrument.instructions = instrument.expectedAnswer;
  assert.match(sessionReviewIssues(workspace.document, session, material).join(" "), /solución del instrumento/);
});

test("la referencia visible de Academy se comprueba por posición y vínculo aunque tenga UUID", () => {
  const { workspace, plan, session, material, id } = hybridDocumentFixture();
  const lessons = [id, "lesson-5-1"].map(key => ({ id: key, title: "Tema", module: "Módulo", moduleIndex: 4, objective: "Aplicar" }));
  plan.nexusLinks = [{ lessonId: id, timing: "BEFORE", purpose: "Preparar" }];
  session.evidence = "Lección 5.1";
  assert.deepEqual(planIssues(session, plan, workspace.document.config, lessons), []);
  material.preparation.understand = "Lección 5.2";
  assert.match(sessionReviewIssues(workspace.document, session, material, lessons).join(" "), /numeración/);
  plan.nexusLinks[0].lessonId = "lesson-5-1";
  assert.match(planIssues(session, plan, workspace.document.config, lessons).join(" "), /numeración/);
  assert.deepEqual(sessionReviewIssues(workspace.document, session, material, lessons), []);
});
