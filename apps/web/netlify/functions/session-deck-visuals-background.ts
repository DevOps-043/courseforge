import type { Handler } from "@netlify/functions";
import { z } from "zod";
import { backgroundGuardFailureResponse, jsonResponse, methodNotAllowedResponse, parseVerifiedBackgroundBody } from "./shared/http";
import { createServiceRoleClient } from "./shared/bootstrap";
import { completeSessionDeckBackground } from "../../src/domains/course-delivery/services/delivery-deck.server";
import { createOperationalLogger } from "../../src/lib/server/operational-logger";

const requestSchema = z.object({
  assetId: z.uuid(),
  artifactId: z.uuid(),
  organizationId: z.uuid(),
  jobId: z.uuid(),
  checksum: z.string().regex(/^[a-f0-9]{64}$/),
}).strict();

/** Ajusta el texto a la plantilla importada, genera las imágenes del deck de una sesión síncrona y lo recompila. */
export const handler: Handler = async event => {
  if (event.httpMethod !== "POST") return methodNotAllowedResponse();
  let payload: unknown;
  try { payload = await parseVerifiedBackgroundBody(event); } catch (error) { return backgroundGuardFailureResponse(error); }
  const parsed = requestSchema.safeParse(payload);
  if (!parsed.success) return jsonResponse({ error: "Solicitud de imágenes inválida." }, 400);
  try {
    // El servicio verifica organización, artefacto y checksum antes de modificar el deck.
    const result = await completeSessionDeckBackground(createServiceRoleClient(), parsed.data);
    return jsonResponse({ success: result.status !== "FAILED", ...result }, 200);
  } catch (error) {
    createOperationalLogger("imparticion.presentacion.imagenes", { assetId: parsed.data.assetId }).error("ejecucion_fallida", error);
    return jsonResponse({ error: "No se pudo completar la preparación de la presentación." }, 503);
  }
};
