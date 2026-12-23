import { z } from "zod";
import { deliveryCommandSchema, deliveryProgress, deliverySnapshot, executeDeliveryCommand } from "@/domains/course-delivery/services/delivery-api";
import { DELIVERY_LIMITS } from "@/domains/course-delivery/config/delivery.config";
import { API_ERROR_CODE, parseJsonRequest } from "@/lib/server/api-contract";
import { apiErrorResponse, apiSuccessResponse } from "@/lib/server/api-response";
import { createOperationalLogger, resolveCorrelationId } from "@/lib/server/operational-logger";
import { DeliveryAccessError } from "@/domains/course-delivery/services/delivery-access";
import { deliveryFailureSummary } from "@/domains/course-delivery/lib/delivery-failure-summary";
import { authorizationUnavailableResponse } from "@/lib/server/authorization-unavailable-response";

type Context = { params: Promise<{ artifactId: string }> };
export async function GET(request: Request, context: Context) { return respond(request, context); }
export async function POST(request: Request, context: Context) { return respond(request, context); }
async function respond(request: Request, context: Context) {
  const requestId = resolveCorrelationId(request.headers.get("x-request-id"));
  try {
    const { artifactId } = await context.params;
    if (!z.uuid().safeParse(artifactId).success) return apiErrorResponse({ code: API_ERROR_CODE.invalidRequest, message: "Curso inválido.", requestId, status: 400 });
    if (request.method === "GET") {
      const search = new URL(request.url).searchParams;
      // view=progress: sondeo ligero. progress=1 conserva el snapshot completo para clientes anteriores.
      const body = search.get("view") === "progress" ? await deliveryProgress(artifactId) : await deliverySnapshot(artifactId, search.get("progress") !== "1");
      return apiSuccessResponse(body, { requestId, headers: { "Cache-Control": "no-store" } });
    }
    const parsed = await parseJsonRequest(request, deliveryCommandSchema, DELIVERY_LIMITS.requestBytes);
    if (!parsed.success) return apiErrorResponse({ code: parsed.reason === "too_large" ? API_ERROR_CODE.payloadTooLarge : API_ERROR_CODE.invalidRequest, message: "Solicitud de impartición inválida.", requestId, status: parsed.reason === "too_large" ? 413 : 400 });
    return apiSuccessResponse(await executeDeliveryCommand(artifactId, parsed.data), { requestId, status: ["GENERATE", "RESUME", "ITERATE_SLIDES"].includes(parsed.data.action) ? 202 : 200 });
  } catch (error) {
    // Indisponibilidad de identidad o tenant: 503 reintentable, nunca un conflicto.
    const unavailable = authorizationUnavailableResponse(error, requestId);
    if (unavailable) return unavailable;
    createOperationalLogger("imparticion.api", { requestId }).warn("solicitud_rechazada", deliveryFailureSummary(error));
    const message = error instanceof Error && !error.name.includes("Zod") ? error.message : "Los campos no cumplen el contrato de impartición.";
    const status = error instanceof DeliveryAccessError ? error.status : error instanceof z.ZodError ? 400 : 409;
    const code = status === 400 ? API_ERROR_CODE.invalidRequest : status === 401 ? API_ERROR_CODE.authRequired : status === 404 ? API_ERROR_CODE.resourceNotFound : status === 403 ? API_ERROR_CODE.roleForbidden : API_ERROR_CODE.conflict;
    return apiErrorResponse({ code, message, requestId, status });
  }
}
