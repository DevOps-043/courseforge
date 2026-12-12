import { schedule, type HandlerEvent } from "@netlify/functions";
import { signBackgroundPayload } from "../../src/lib/server/background-payload-signature";
import { createOperationalLogger } from "../../src/lib/server/operational-logger";
import { getFunctionsBaseUrl } from "./shared/bootstrap";
import { jsonResponse, methodNotAllowedResponse } from "./shared/http";

const logger = createOperationalLogger("video.integridad.reconcile");

export function createVideoIntegrityReconciler(dependencies: {
  enabled: () => boolean;
  dispatch: () => Promise<boolean>;
  failed: () => void;
}) {
  return async (event: HandlerEvent) => {
    if (event.httpMethod !== "POST") return methodNotAllowedResponse();
    if (event.headers["x-nf-event"] !== "schedule") return jsonResponse({ error: "Se requiere una invocación programada." }, 401);
    if (!dependencies.enabled()) return jsonResponse({ status: "DISABLED" });
    try {
      if (!await dependencies.dispatch()) throw new Error("Despacho rechazado");
      return jsonResponse({ status: "DISPATCHED" });
    } catch {
      dependencies.failed();
      return jsonResponse({ error: "No se pudo despachar la verificación del video." }, 503);
    }
  };
}

export const handler = schedule("*/2 * * * *", createVideoIntegrityReconciler({
  enabled: () => process.env.HYPERFRAMES_VIDEO_INTEGRITY_WORKER_ENABLED === "true",
  dispatch: async () => {
    const response = await fetch(`${getFunctionsBaseUrl()}/.netlify/functions/video-integrity-background`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify(signBackgroundPayload({ type: "video-integrity" })),
      signal: AbortSignal.timeout(10_000), redirect: "error",
    });
    return response.ok;
  },
  failed: () => logger.error("despacho_fallido", { code: "VIDEO_INTEGRITY_DISPATCH_FAILED" }),
}));
