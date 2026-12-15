import type { Handler, HandlerEvent } from "@netlify/functions";
import { z } from "zod";
import { classifyVideoIntegrityFailure, processVideoIntegrityJob } from "../../../api/src/features/video-integrity/video-integrity.worker";
import { createOperationalLogger } from "../../src/lib/server/operational-logger";
import { createServiceRoleClient, getSupabaseUrl } from "./shared/bootstrap";
import { backgroundGuardFailureResponse, jsonResponse, methodNotAllowedResponse, parseVerifiedBackgroundBody } from "./shared/http";

const requestSchema = z.strictObject({ type: z.literal("video-integrity") });
// Reserva dos minutos del máximo background para terminar el lease y responder.
const executionTimeoutMs = 13 * 60 * 1_000;
const logger = createOperationalLogger("video.integridad.background");

export function createVideoIntegrityHandler(dependencies: {
  enabled: () => boolean;
  parse: (event: HandlerEvent) => Promise<unknown>;
  process: (signal: AbortSignal) => ReturnType<typeof processVideoIntegrityJob>;
  completed: (result: Awaited<ReturnType<typeof processVideoIntegrityJob>>) => void;
  failed: (code: string) => void;
}) {
  return async (event: HandlerEvent) => {
    if (event.httpMethod !== "POST") return methodNotAllowedResponse();
    try {
      const body = await dependencies.parse(event);
      if (!requestSchema.safeParse(body).success) return jsonResponse({ error: "Solicitud de integridad inválida." }, 400);
    } catch (error) {
      return backgroundGuardFailureResponse(error);
    }
    if (!dependencies.enabled()) return jsonResponse({ status: "DISABLED" });
    try {
      // Un claim por invocación; SKIP LOCKED y el lease existente arbitran concurrencia y reintentos.
      const result = await dependencies.process(AbortSignal.timeout(executionTimeoutMs));
      dependencies.completed(result);
      return jsonResponse(result);
    } catch (error) {
      const { code } = classifyVideoIntegrityFailure(error);
      dependencies.failed(code);
      return jsonResponse({ error: "No se completó la verificación del video.", code }, 500);
    }
  };
}

export const handler: Handler = createVideoIntegrityHandler({
  enabled: () => process.env.HYPERFRAMES_VIDEO_INTEGRITY_WORKER_ENABLED === "true",
  parse: parseVerifiedBackgroundBody,
  process: signal => processVideoIntegrityJob(createServiceRoleClient(), getSupabaseUrl(), undefined, signal),
  completed: result => logger.info("verificacion_procesada", result),
  failed: code => logger.error("verificacion_fallida", { code }),
});
