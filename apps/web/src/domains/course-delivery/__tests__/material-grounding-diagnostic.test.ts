import test from "node:test";
import assert from "node:assert/strict";
import { materialGroundingDiagnostic, repairSessionText } from "../lib/material-grounding-diagnostic";
import { documentFixture } from "./delivery-documents.fixture";

test("el diagnostico identifica la afirmacion publica y omite el motivo libre", () => {
  const { material } = documentFixture();
  material.slides[0].points[0] = "B registra 9 retrasos en 150 pedidos.";
  const diagnostic = materialGroundingDiagnostic(material, "[CAMPO: slides[0].points[0]] Texto privado del revisor.");
  assert.match(diagnostic, /slides\[0\].points\[0\]: B registra 9 retrasos en 150 pedidos/);
  assert.doesNotMatch(diagnostic, /Texto privado/);
});

test("las respuestas y notas reservadas solo muestran su ruta validada", () => {
  const { material } = documentFixture();
  material.activities[0].answer = "SOLUCION RESERVADA";
  material.slides[0].notes = "NOTA RESERVADA";
  const diagnostic = materialGroundingDiagnostic(material, "[CAMPO: activities[0].answer] [CAMPO: slides[0].notes]");
  assert.match(diagnostic, /activities\[0\].answer/);
  assert.match(diagnostic, /slides\[0\].notes/);
  assert.doesNotMatch(diagnostic, /SOLUCION RESERVADA|NOTA RESERVADA/);
});

test("no acepta rutas inexistentes, prototipos ni el motivo arbitrario", () => {
  const { material } = documentFixture();
  assert.equal(materialGroundingDiagnostic(material,
    "[CAMPO: slides[999].points[0]] [CAMPO: slides.__proto__.title] [CAMPO: process.env] Texto arbitrario"), "");
});

test("las propuestas de revisión no pueden modificar referencias ni campos ambiguos", () => {
  const { material } = documentFixture();
  const change = { path: "slides[0].notes", original: "NOTA_RESERVADA", replacement: "Revisar" };
  for (const path of ["slides[0].sourceRefs[0]", "slides[0].__proto__", "slides[90].notes"]) {
    assert.equal(repairSessionText(material, [change, { ...change, path }]), null);
  }
  assert.equal(material.slides[0].notes, change.original);
  material.slides[0].notes += change.original;
  assert.equal(repairSessionText(material, [change]), null);
});

test("corrige juntos el evento de la métrica y los instrumentos sin divulgar las respuestas", () => {
  const { material } = documentFixture();
  material.slides[0].points = ["Casos con primer contacto en el plazo"];
  const point = { path: "slides[0].points[0]", original: "primer contacto", replacement: "seguimiento" };
  const answer = { path: "documents.instruments[0].expectedAnswer", original: "RESPUESTA_RESERVADA", replacement: "Calcular el porcentaje con seguimiento" };
  const updated = repairSessionText(material, [point, answer]);
  assert.equal(updated?.slides[0].points[0], "Casos con seguimiento en el plazo");
  assert.equal(updated?.documents?.instruments[0].expectedAnswer, answer.replacement);
  assert.deepEqual(updated?.documents?.instruments[0].participantCriteria, material.documents?.instruments[0].participantCriteria);
  assert.equal(repairSessionText(material, [{ ...point, replacement: answer.original }]), null);
  assert.equal(repairSessionText(material, [{ ...point, replacement: answer.replacement }, answer]), null);
  assert.equal(repairSessionText(material, [{ ...answer, path: "documents.instruments[0].sourceRefs[0]" }]), null);
});
