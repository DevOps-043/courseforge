import { z } from "zod";
import { DeliveryAccessError } from "@/domains/course-delivery/services/delivery-access";
import { sessionDeckAccess, readSessionDeck, produceSessionDeck, previousSessionDeckOptions, SessionDeckError } from "@/domains/course-delivery/services/delivery-deck.server";
import { authorizationUnavailableResponse } from "@/lib/server/authorization-unavailable-response";
import { createOperationalLogger, resolveCorrelationId } from "@/lib/server/operational-logger";
import { parseJsonRequest } from "@/lib/server/api-contract";
import { getSupabaseUrl } from "@/lib/server/env";

export const runtime = "nodejs";
type Context = { params: Promise<{ artifactId: string; sessionId: string }> };
const headers = { "Cache-Control": "private, no-store" };
// Las imágenes generadas se sirven desde el storage público del proyecto; las fuentes de una plantilla importada van incrustadas.
function deckCsp() {
  let storage = "";
  try { storage = ` ${new URL(getSupabaseUrl()).origin}`; } catch { storage = ""; }
  return `sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data:${storage}; font-src data:; base-uri 'none'; form-action 'none'; frame-ancestors 'self'`;
}
const produceSchema = z.object({
  revision: z.number().int().nonnegative(),
  slideTemplateRunId: z.uuid().nullable().optional(),
  generateVisuals: z.boolean().optional(),
}).strict();
async function accessFor(context: Context) {
  const { artifactId, sessionId } = await context.params;
  return sessionDeckAccess(z.uuid().parse(artifactId), z.uuid().parse(sessionId));
}
function failure(error: unknown, requestId: string) {
  const unavailable = authorizationUnavailableResponse(error, requestId);
  if (unavailable) return unavailable;
  const known = error instanceof SessionDeckError || error instanceof DeliveryAccessError;
  const invalid = error instanceof z.ZodError || error instanceof SyntaxError;
  createOperationalLogger("imparticion.presentacion", { requestId }).warn("presentacion_rechazada", { name: error instanceof Error ? error.name : "Error", status: known ? error.status : invalid ? 400 : 500 });
  return Response.json({ message: known ? error.message : invalid ? "Solicitud inválida." : "No se pudo preparar la presentación." },
    { status: known ? error.status : invalid ? 400 : 500, headers });
}
export async function GET(request: Request, context: Context) {
  const requestId = resolveCorrelationId(request.headers.get("x-request-id"));
  try {
    const access = await accessFor(context);
    const saved = await readSessionDeck(access);
    const url = new URL(request.url);
    if (!url.searchParams.has("preview") && !url.searchParams.has("download"))
      return Response.json({ deck: saved?.result || null,
        previousOptions: saved ? null : await previousSessionDeckOptions(access) }, { headers });
    if (!saved) throw new SessionDeckError("La presentación aún no se ha producido.", 404);
    if (saved.result.status === "PREPARING") throw new SessionDeckError("La presentación se está ajustando a la plantilla. Espera a que termine.", 409);
    if (saved.result.status !== "READY") throw new SessionDeckError("La presentación tiene errores de QA. Revisa el diagnóstico antes de utilizarla.", 422);
    return new Response(saved.html, { headers: { ...headers,
      "Content-Type": "text/html; charset=utf-8", "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer",
      // sandbox: abierta fuera del iframe, la presentación se ejecuta en un origen opaco, sin cookies ni API de la app.
      "Content-Security-Policy": deckCsp(),
      ...(url.searchParams.has("download") ? { "Content-Disposition": `attachment; filename="presentacion-${saved.result.id}.html"` } : {}),
    } });
  } catch (error) { return failure(error, requestId); }
}
export async function POST(request: Request, context: Context) {
  const requestId = resolveCorrelationId(request.headers.get("x-request-id"));
  try {
    // El cliente elige revisión, plantilla e imágenes; no suministra contenido ni autoridad.
    // La plantilla se resuelve en servidor con la organización de la sesión autenticada.
    const parsed = await parseJsonRequest(request, produceSchema, 256);
    if (!parsed.success) return Response.json({ message: "Solicitud inválida." }, { status: parsed.reason === "too_large" ? 413 : 400, headers });
    const { revision, ...options } = parsed.data;
    return Response.json({ deck: await produceSessionDeck(await accessFor(context), revision, options) }, { headers });
  } catch (error) { return failure(error, requestId); }
}
