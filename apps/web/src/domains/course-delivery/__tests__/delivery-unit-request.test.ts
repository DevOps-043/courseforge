import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import path from "node:path";
import { test } from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { z } from "zod";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { buildDeliveryUnitRequest, generateDeliveryUnit } from "../services/delivery-generation";
import { generatedAgendaSchema, sessionPlanSchema, synchronousMaterialsResponseSchema, hybridMaterialsOutputSchema, type DeliveryOperation } from "../types/delivery.schemas";
import { planGenerationRequirements } from "../lib/delivery-plan-generation";
import { documentFixture, hybridDocumentFixture } from "./delivery-documents.fixture";

type Solicitud = ReturnType<typeof buildDeliveryUnitRequest>;
type Ejecucion = Parameters<typeof buildDeliveryUnitRequest>[0];
const correccion = "Conserva los tiempos y corrige el respaldo.";

function prepararSolicitud(operation: DeliveryOperation, hybrid: boolean, asyncQuiz: boolean): Ejecucion {
  const { id, context, workspace } = hybrid ? hybridDocumentFixture() : documentFixture();
  if (hybrid) {
    workspace.document.config.quizMode = asyncQuiz ? "ASYNC" : "SYNC";
    workspace.document.hybridRoute = [
      { kind: "ASYNCHRONOUS", id: "10000000-0000-4000-8000-000000000002", title: "Preparación", minutes: 30, lessonIds: ["lesson"] },
      { kind: "SYNCHRONOUS", sessionId: id },
    ];
  }
  return { id, artifact_id: id, organization_id: id, operation, expected_revision: workspace.revision,
    units: [{ id: operation === "AGENDA" ? "agenda" : id, ready: false }],
    snapshot: { document: workspace.document, context, locked: [id], settings: {
      settingType: `${hybrid ? "HYBRID" : "SYNCHRONOUS"}_${operation}`, inherited: false, modelSource: "organization",
      model: { model_name: "gpt-6.1-terra", fallback_model: null, temperature: 0.2, thinking_level: "medium" },
      prompt: { code: "PRUEBA", content: "Desarrolla la sesión con el recorrido aprobado.", version: "1", source: "organization" }, hash: "fijado",
    } },
  };
}

// SHA-256 del JSON de las secciones conservadas, obtenido del payload anterior
// al cambio con estas mismas fixtures. Excluye solo las tres secciones autorizadas.
const referenciaAnterior: Record<string, string> = {
  "AGENDA/síncrono/en vivo": "db2076b76ebbac90fe0ea91f2cdef80098585353db21a77948e9b55cf7d793ee",
  "PLAN/síncrono/en vivo": "555b4a68e91817565d68146ac8878092938e38a5d6bc8a3f08c85b374dd5b803",
  "MATERIALS/síncrono/en vivo": "9a0e465b4f5401ebeafea831bc8ea42ac5e6982a04c69d67dca7373d54484e30",
  "AGENDA/híbrido/en vivo": "a6f517dc133ef8903674c8466a32aba108bf5737696b95655dcd949cc1c3e7a2",
  "PLAN/híbrido/en vivo": "e48320c127053198c180af7ce718a17b8ad1b0f9d1fd943da6fc042fcd55741c",
  "MATERIALS/híbrido/en vivo": "bc37401d3c6b1c2217267916da13527bd78729cf9657a6888a3708ea280616bb",
  "AGENDA/híbrido/asíncrono": "c29feb65a001e2fe1419cdf413eeb3fe77ec3a0579bf15d51cbfd7a019b31d85",
  "PLAN/híbrido/asíncrono": "f52dcb15312782cd7a59bea7cecfad090eb64c4dc169c19dedb9b48b92bb3f25",
  "MATERIALS/híbrido/asíncrono": "e096369378e26ea9cd864a1d6119b59e57c5e231baa0ad33385e04fd7ba319b1"
};

function seccionesConservadas(payload: Solicitud["payload"]) {
  const context = Object.fromEntries(Object.entries(payload.context).filter(([key]) => !["curriculum", "agenda", "agendaOutline", "adjacentSessions"].includes(key)));
  const resto = Object.fromEntries(Object.entries(payload).filter(([key]) => key !== "context"));
  return { ...resto, context };
}

for (const hybrid of [false, true]) for (const asyncQuiz of hybrid ? [false, true] : [false]) {
  for (const operation of ["AGENDA", "PLAN", "MATERIALS"] as const) {
    const caso = `${operation}/${hybrid ? "híbrido" : "síncrono"}/${asyncQuiz ? "asíncrono" : "en vivo"}`;

    test(`${caso}: conserva las secciones ajenas al contrato y no muta la entrada`, () => {
      const run = prepararSolicitud(operation, hybrid, asyncQuiz);
      const antes = structuredClone(run);
      const { payload, system } = buildDeliveryUnitRequest(run, run.units[0], correccion);
      const referencia = createHash("sha256").update(JSON.stringify(seccionesConservadas(payload))).digest("hex");
      assert.equal(referencia, referenciaAnterior[caso]);
      assert.deepEqual(run, antes);
      assert.deepEqual(payload.context.curriculum, antes.snapshot.context.lessons);
      if (operation === "AGENDA") {
        assert.ok("agenda" in payload.context);
        assert.deepEqual(payload.context.agenda, antes.snapshot.document.agenda);
        assert.equal(Object.hasOwn(payload.context, "agendaOutline"), false);
        assert.equal(Object.hasOwn(payload.context, "adjacentSessions"), false);
      } else {
        assert.equal(Object.hasOwn(payload.context, "agenda"), false);
      }
      assert.equal(system, operation === "PLAN" ? planGenerationRequirements(antes.snapshot.document, antes.snapshot.document.agenda[0]).rules : undefined);
    });

    test(`${caso}: entrega el esquema al SDK sin duplicarlo en el prompt`, async () => {
      const run = prepararSolicitud(operation, hybrid, asyncQuiz);
      const unit = run.units[0];
      const expected = buildDeliveryUnitRequest(run, unit, correccion);
      let llamadas = 0;
      // Carga el servicio compilado por la suite; mantiene sus dependencias reales
      // y sustituye únicamente proveedor, resolución de modelo, telemetría y log.
      const servicio = load<{ generateDeliveryUnit: typeof generateDeliveryUnit }>(path.join(__dirname, "../services/delivery-generation.js"), {
        ai: { NoObjectGeneratedError: { isInstance: () => false }, generateObject: async (options: { schema: z.ZodType; prompt: string; system?: string; providerOptions: { openai: Record<string, unknown> } }) => {
          llamadas++;
          assert.equal(options.prompt, JSON.stringify(expected.payload));
          assert.equal(Object.hasOwn(JSON.parse(options.prompt), "outputContract"), false);
          assert.equal(options.system, expected.system);
          assert.notEqual(options.providerOptions.openai.strictJsonSchema, false);
          assert.equal(JSON.stringify(options.providerOptions), JSON.stringify({ openai: { store: false, reasoningEffort: "medium" } }));
          assert.deepEqual(z.toJSONSchema(options.schema, { io: "input" }), z.toJSONSchema(expected.schema, { io: "input" }));
          if (operation === "AGENDA") assert.equal(options.schema, generatedAgendaSchema);
          else if (operation === "MATERIALS") assert.equal(options.schema, hybrid ? hybridMaterialsOutputSchema : synchronousMaterialsResponseSchema);
          else if (!hybrid) assert.equal(options.schema, sessionPlanSchema);
          else {
            const plan = structuredClone(run.snapshot.document.plans[unit.id]);
            if (asyncQuiz) plan.quizLessonId = "lesson";
            assert.equal(options.schema.safeParse(plan).success, true);
            assert.equal(options.schema.safeParse({ ...plan, nexusLinks: [{ lessonId: "ajena", timing: "BEFORE", purpose: "Aplicar" }] }).success, false);
            if (asyncQuiz) assert.equal(options.schema.safeParse({ ...plan, quizLessonId: "ajena" }).success, false);
          }
          return { object: { generado: true }, finishReason: "stop" };
        } },
        "../../../shared/ai/openai-text-model": { resolveAiModel: () => ({}) },
        "../../../shared/ai/usage-telemetry": { recordAiSdkUsage: async () => {}, recordAiFailure: async () => {} },
        "../../../lib/server/operational-logger": { createOperationalLogger: () => ({ info() {} }) },
      }, { AbortSignal });
      const result = await servicio.generateDeliveryUnit({} as SupabaseClient, run, unit, Infinity, correccion);
      assert.deepEqual(JSON.parse(JSON.stringify(result)), { output: { generado: true }, model: "gpt-6.1-terra" });
      assert.equal(llamadas, 1);
    });
  }
}
