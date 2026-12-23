import assert from "node:assert/strict";
import test from "node:test";
import * as serverEnv from "../../../lib/server/env";
import { documentFixture } from "./delivery-documents.fixture";
import { synthesizeSessionSlideCopy, SessionSlideCopyError } from "../services/session-slide-copy";
import { buildSessionDeck } from "../services/delivery-deck";

function denseFixture() {
  const fixture = documentFixture();
  fixture.material.concepts = [{ title: "Prueba de puntualidad", sourceRefs: ["source"],
    explanation: "Áurea: A registra 15/150 retrasos (10 %) en zona urbana y B 9/150 (6 %) en zona suburbana. Mejora de 4 puntos porcentuales, 40 % relativo. Ambas registran 1/150 daños (0,67 %). La asignación por zona impide atribuir causalidad.",
    example: "La regla exige al menos 3 puntos, sin más daños y zonas comparables. Repetir con rutas comparables antes de ampliar.", misconceptions: [],
  }];
  fixture.material.slides = ["comprobación individual en Hub", "tasas y daños", "decisión sobre la lista de carga"].map(title => ({
    title: `Contenido base: ${title}`, notes: "NOTA_RESERVADA", sourceRefs: ["source"],
    points: ["El estudio en Nexus precede a la evaluación en Hub.", "La evaluación individual dura 5 minutos.", "La resolución del caso es la evidencia principal."],
  }));
  return fixture;
}

test("desarrolla el caso denso con el sintetizador compartido sin enviar material reservado", async t => {
  const { workspace, material, id } = denseFixture();
  const dossier = material.concepts[0].explanation + " " + material.concepts[0].example;
  material.concepts[0].explanation = "Divide los recuentos entre los pedidos de cada cohorte y comprueba si la comparación es válida.";
  material.concepts[0].example = "Revisa el dossier aprobado antes de decidir.";
  t.mock.method(serverEnv, "getOptionalOpenAIApiKey", () => "test-key");
  const requests: string[] = [];
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    requests.push(JSON.parse(String(init.body)).input);
    return new Response(JSON.stringify({ output_text: JSON.stringify({ slides: [
      { id: "session_slide_1_1", title: "La mejora observada es de cuatro puntos", bullets: [
        "A: 15/150 retrasos (10 %); B: 9/150 (6 %).", "La caída es de 4 puntos porcentuales y del 40 % relativo.",
      ] },
      { id: "session_slide_2_1", title: "El daño observado no cambia", bullets: [
        "Ambas cohortes registran 1/150 daños: cerca del 0,67 %.", "La muestra pequeña exige comprobar el riesgo al repetir.",
      ] },
      { id: "session_slide_3_1", title: "Compara las zonas antes de ampliar", bullets: [
        "Las zonas urbanas y suburbanas pueden explicar la diferencia.", "Repite con rutas comparables antes de extender la lista.",
        "Regla: ≥3 puntos, sin más daños y zonas comparables.",
      ] },
    ] }) }), { status: 200, headers: { "content-type": "application/json" } });
  });
  material.slides = await synthesizeSessionSlideCopy({ artifactId: id, sessionId: id, title: "Evaluar puntualidad",
    material, agentModels: {}, deadlineAt: Date.now() + 180_000, iterationInstructions: "Desarrolla tasas y criterios con mayor claridad.",
    sourceEvidence: [{ id: "source", title: "Dossier aprobado de Áurea", text: dossier }] });
  assert.equal(requests.length, 1);
  assert.match(requests[0], /15\/150/);
  assert.match(requests[0], /insumos, no texto final/);
  assert.match(requests[0], /Desarrolla tasas y criterios con mayor claridad/);
  assert.doesNotMatch(requests[0], /RESERVAD|Criterio reservado|facilitator/);
  assert.equal(material.slides[0].notes, "NOTA_RESERVADA");
  assert.ok(material.slides.every(slide => slide.sourceRefs[0] === "source"));
  const produced = await buildSessionDeck(workspace, id);
  assert.equal(produced.qa.status, "PASS", JSON.stringify(produced.qa.findings));
  assert.doesNotMatch(produced.html, /Contenido base|evaluación individual dura|RESERVAD/);
  assert.match(produced.html, /40 % relativo/);
  assert.equal(requests.length, 1, "Producir el material aprobado no vuelve a llamar al modelo");
});

test("el fallback no convierte una ficha de organización en una presentación terminada", async t => {
  const { material, id } = denseFixture();
  t.mock.method(serverEnv, "getOptionalOpenAIApiKey", () => undefined);
  await assert.rejects(synthesizeSessionSlideCopy({ artifactId: id, sessionId: id, title: "Evaluar puntualidad",
    material, agentModels: {}, deadlineAt: Date.now() + 180_000 }), SessionSlideCopyError);
});

test("el presupuesto agotado no inicia llamadas ni aprueba el borrador", async t => {
  const { material, id } = denseFixture();
  t.mock.method(serverEnv, "getOptionalOpenAIApiKey", () => "test-key");
  t.mock.method(globalThis, "fetch", async () => { assert.fail("No debe iniciar llamadas fuera del plazo"); });
  await assert.rejects(synthesizeSessionSlideCopy({ artifactId: id, sessionId: id, title: "Evaluar puntualidad",
    material, agentModels: {}, deadlineAt: Date.now() }), SessionSlideCopyError);
});

test("la síntesis recibe los seis puntos completos aunque excedan el contrato visual", async t => {
  const { material, id } = denseFixture();
  material.slides = [material.slides[0]];
  material.slides[0].points = Array.from({ length: 6 }, (_, index) => `Insumo ${index + 1}: ${"dato ".repeat(200)}fin-${index + 1}`);
  t.mock.method(serverEnv, "getOptionalOpenAIApiKey", () => "test-key");
  t.mock.method(globalThis, "fetch", async (_url: unknown, init: RequestInit) => {
    const prompt = JSON.parse(String(init.body)).input;
    assert.match(prompt, /fin-6/);
    return new Response(JSON.stringify({ output_text: JSON.stringify({ slides: [{
      id: "session_slide_1_1", title: "Compara resultados con el mismo denominador",
      bullets: ["A registra 15/150 retrasos; B registra 9/150.", "Compara las zonas antes de atribuir el cambio a la lista."],
    }] }) }), { status: 200 });
  });
  const slides = await synthesizeSessionSlideCopy({ artifactId: id, sessionId: id, title: "Evaluar puntualidad",
    material, agentModels: {}, deadlineAt: Date.now() + 180_000 });
  assert.equal(slides.length, 1);
  assert.equal(slides[0].title, "Compara resultados con el mismo denominador");
});
