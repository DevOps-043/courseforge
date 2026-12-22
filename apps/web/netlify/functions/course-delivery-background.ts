import type { Handler } from "@netlify/functions";
import { z } from "zod";
import { backgroundGuardFailureResponse, methodNotAllowedResponse, parseVerifiedBackgroundBody, jsonResponse } from "./shared/http";
import { createServiceRoleClient } from "./shared/bootstrap";
import { executeDeliveryRun } from "../../src/domains/course-delivery/services/delivery-generation";
import { deliveryFailureSummary } from "../../src/domains/course-delivery/lib/delivery-failure-summary";
import { shouldDispatchBackgroundInProcess } from "../../src/lib/server/background-request-environment";
import { dispatchBackgroundFunctionJson } from "../../src/lib/server/background-function-client";
import { createOperationalLogger } from "../../src/lib/server/operational-logger";

export const handler: Handler = async event => {
  if (event.httpMethod !== "POST") return methodNotAllowedResponse();
  let payload: unknown;
  try { payload = await parseVerifiedBackgroundBody(event); } catch (error) { return backgroundGuardFailureResponse(error); }
  const parsed = z.object({ runId: z.uuid(), remaining: z.array(z.string()).max(24).optional() }).strict().safeParse(payload);
  if (!parsed.success) return jsonResponse({ error: "Solicitud de generación inválida." }, 400);
  // Nadie lee la respuesta de un job en segundo plano: el log es la única evidencia del fallo.
  let stage: "ejecucion" | "redespacho" = "ejecucion";
  try {
    const result = await executeDeliveryRun(createServiceRoleClient(), parsed.data.runId, undefined, parsed.data.remaining);
    if (result.status === "QUEUED") {
      stage = "redespacho";
      // Una función desplegada puede congelarse en cuanto devuelve la respuesta.
      const local = shouldDispatchBackgroundInProcess({
        hasLocalHandler: true, netlify: process.env.NETLIFY, nodeEnv: process.env.NODE_ENV,
      });
      await dispatchBackgroundFunctionJson("course-delivery-background", { runId: result.runId, remaining: result.remaining }, {
        fallbackError: "El reintento quedó en cola. Actualiza el estado para reanudar si no comienza.",
        localHandlerLoader: local ? async () => ({ handler }) : undefined,
      });
    }
    return jsonResponse({ success: result.status !== "FAILED", ...result }, result.status === "FAILED" ? 503 : 200);
  }
  catch (error) {
    createOperationalLogger("imparticion.job", { runId: parsed.data.runId })
      .error(stage === "redespacho" ? "redespacho_fallido" : "ejecucion_fallida", deliveryFailureSummary(error), { etapa: stage });
    return jsonResponse({ error: "No se pudo ejecutar la generación de sesiones." }, 503);
  }
};
