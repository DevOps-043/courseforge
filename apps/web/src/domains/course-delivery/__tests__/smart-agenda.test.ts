import test from "node:test";
import { academyAgenda, matchAgendaTargets } from "../lib/agenda-targets";

test("la entrega masiva requiere correspondencia inequívoca dentro de un mismo curso", () => {
  const agenda = [{ id: "a", title: "Inicio" }, { id: "b", title: "Cierre" }];
  const targets = agenda.map((item, i) => ({ session_id: item.id, title: item.title, course_id: "curso", starts_at: "2030-01-0" + (i + 1) }));
  assert.equal(matchAgendaTargets(agenda, targets, "curso").length, 2);
  assert.deepEqual(matchAgendaTargets(agenda, [...targets, targets[0]], "curso"), []);
  assert.deepEqual(matchAgendaTargets(agenda, targets, "otro"), []);
  assert.deepEqual(matchAgendaTargets(agenda.reverse(), targets, "curso"), []);
});
import assert from "node:assert/strict";
import { emptyDeliveryDocument } from "../types/delivery.schemas";
import { buildSmartAgenda } from "../lib/smart-agenda";
const lessons = [{ id: "a", module: "Uno", title: "Datos", objective: "Comparar" }];
const session = { title: "Comparar datos", minutes: 80, objectives: ["Comparar"], evidence: "Tabla",
  coverage: [{ lessonId: "a", review: false, scope: "Datos" }] };
const newId = () => crypto.randomUUID();
test("la transferencia de agenda excluye evidencias, referencias y datos reservados", () => {
  const id = newId();
  assert.deepEqual(academyAgenda([{ ...session, id }]), {
    version: 1, sessions: [{ id, title: session.title, minutes: 80, description: "Comparar" }],
  });
});
test("SofLIA construye el recorrido de estudio antes de la clase y conserva bloqueos", () => {
  const doc = emptyDeliveryDocument();
  doc.config.mode = "HYBRID";
  Object.assign(doc, buildSmartAgenda(doc, lessons, 1, { sessions: [session] }, [], newId));
  assert.equal(doc.hybridRoute?.[0].kind, "ASYNCHRONOUS");
  assert.equal(doc.agenda[0].minutes, doc.config.sessionMinutes);
  const result = buildSmartAgenda(doc, lessons, 1, { sessions: [{ ...session, title: "Nuevo" }] }, [doc.agenda[0].id], newId);
  assert.deepEqual(result.agenda, doc.agenda);
  assert.deepEqual(result.hybridRoute, doc.hybridRoute);
});
test("SofLIA rechaza referencias externas, cobertura incompleta y cantidades incorrectas", () => {
  const doc = emptyDeliveryDocument();
  assert.throws(() => buildSmartAgenda(doc, lessons, 2, { sessions: [session] }, [], newId), /cantidad/);
  assert.throws(() => buildSmartAgenda(doc, lessons, 1, { sessions: [{ ...session, coverage: [
    { lessonId: "b", review: false, scope: "Ajena" }] }] }, [], newId), /ajena.*cobertura/);
});
