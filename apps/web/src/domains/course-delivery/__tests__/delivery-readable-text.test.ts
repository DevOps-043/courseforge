import assert from "node:assert/strict";
import test from "node:test";
import { deliveryReadableNames, readableDeliveryText, readableDeliveryValue, readableLessonTitle } from "../lib/delivery-readable-text";
import { displayText } from "../lib/session-quality";
import { sessionGuide } from "../lib/session-guide";
import { documentFixture } from "./delivery-documents.fixture";

const SOURCE_A = "b72b7b8e-cf35-4177-abc5-d74049d5f05f";
const SOURCE_B = "f6338f6b-e372-4d48-bc93-2e4a2407430e";
const LESSON_UUID = "29014783-497e-41a7-a2f6-16d8a51d4ddb";
const names = deliveryReadableNames({
  lessons: [
    { id: "l1", title: "La nueva realidad de la prospección B2B", moduleIndex: 0 },
    { id: LESSON_UUID, title: "Diagnóstico del proceso comercial", moduleIndex: 0 },
  ],
  sources: [{ id: SOURCE_A, title: "4.4 Stages in the B2B Buying Process" }, { id: SOURCE_B, title: "B2B Buyers" }, { id: "sin-titulo", title: null }],
});

test("sustituye lecciones y fuentes referidas por ID con sus nombres", () => {
  const text = `Revisar lesson-1-1 junto con ${SOURCE_A} y ${SOURCE_B}. Para lesson-1-2, revisar ${LESSON_UUID}.`;
  assert.equal(readableDeliveryText(text, names),
    "Revisar la lección «La nueva realidad de la prospección B2B» junto con «4.4 Stages in the B2B Buying Process» y «B2B Buyers». "
    + "Para la lección «Diagnóstico del proceso comercial», revisar la lección «Diagnóstico del proceso comercial».");
  assert.equal(readableDeliveryText("lesson-1-2 amplía el caso.", names), "La lección «Diagnóstico del proceso comercial» amplía el caso.");
});

test("retira citas formadas solo por identificadores y sus restos vacíos", () => {
  assert.equal(readableDeliveryText(`El comprador investiga antes del contacto [${SOURCE_A}; ${SOURCE_B}]; una etapa relaciona acción y evidencia [; ].`, names),
    "El comprador investiga antes del contacto; una etapa relaciona acción y evidencia.");
  assert.equal(readableDeliveryText("Reducción de alternativas [] y selección ( ).", names), "Reducción de alternativas y selección.");
});

test("sin contexto elimina IDs desconocidos sin dejar conectores colgando", () => {
  assert.equal(displayText(`Revisar lesson-1-1 junto con ${SOURCE_A} y ${SOURCE_B}.`), "Revisar Lección 1.1.");
  assert.equal(displayText("Prepara el caso s1-intro."), "Prepara el caso.");
  assert.equal(readableDeliveryText("Texto sin referencias, con: dos puntos.", names), "Texto sin referencias, con: dos puntos.");
  assert.equal(readableLessonTitle("lesson-3-2"), "Lección 3.2");
  assert.equal(readableLessonTitle(LESSON_UUID), "");
  assert.equal(readableLessonTitle(LESSON_UUID, names), "Diagnóstico del proceso comercial");
});

test("recorre el contenido sin tocar identificadores estructurales", () => {
  const value = { id: SOURCE_A, blockId: "lesson-1-1", sourceRefs: [SOURCE_A], quizzes: [{ id: "q1", question: `¿Qué indica ${SOURCE_A}?` }], preparation: { deepen: "Revisar lesson-1-1." } };
  const readable = readableDeliveryValue(value, names);
  assert.equal(readable.id, SOURCE_A);
  assert.equal(readable.blockId, "lesson-1-1");
  assert.deepEqual(readable.sourceRefs, [SOURCE_A]);
  assert.equal(readable.quizzes[0].question, "¿Qué indica «4.4 Stages in the B2B Buying Process»?");
  assert.equal(readable.preparation.deepen, "Revisar la lección «La nueva realidad de la prospección B2B».");
});

test("la guía del instructor muestra nombres en lugar de IDs", () => {
  const { session, plan, material } = documentFixture();
  material.preparation.deepen = `Revisar lesson-1-1 junto con ${SOURCE_A}.`;
  material.preparation.understand = `Distinción central [${SOURCE_A}; ${SOURCE_B}].`;
  const output = JSON.stringify(sessionGuide(session, plan, material, false, names));
  assert.match(output, /Revisar la lección «La nueva realidad de la prospección B2B» junto con «4\.4 Stages in the B2B Buying Process»\./);
  assert.match(output, /Distinción central\./);
  assert.doesNotMatch(output, /[a-f\d]{8}-[a-f\d]{4}-|lesson-\d|\[\s*[;,]?\s*\]/);
});
