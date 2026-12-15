import { schedule } from "@netlify/functions";
import { z } from "zod";
import { signBackgroundPayload } from "../../src/lib/server/background-payload-signature";
import { createOperationalLogger } from "../../src/lib/server/operational-logger";
import { getFunctionsBaseUrl } from "./shared/bootstrap";
import { jsonResponse } from "./shared/http";

const logger = createOperationalLogger("video.integridad.reconcile");
const scheduledPayloadSchema = z.object({ next_run: z.iso.datetime({ offset: true }) });

export function createVideoIntegrityReconciler(dependencies: {
  enabled: () => boolean;
  dispatch: () => Promise<boolean>;
  failed: () => void;
}) {
  return async (event: { body?: string | null }) => {
    // Netlify bloquea la invocación por URL al registrar schedule. Su evento
    // programado aporta next_run; no garantiza método ni cabeceras HTTP.
    try {
      if (!scheduledPayloadSchema.safeParse(JSON.parse(event.body ?? "null")).success) {
        return jsonResponse({ error: "La invocación programada requiere next_run válido." }, 400);
      }
    } catch {
      return jsonResponse({ error: "La invocación programada requiere JSON válido." }, 400);
    }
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
