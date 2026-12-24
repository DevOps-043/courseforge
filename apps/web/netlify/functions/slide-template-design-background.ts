import type { Handler } from "@netlify/functions";
import { z } from "zod";
import { backgroundGuardFailureResponse, jsonResponse, methodNotAllowedResponse, parseVerifiedBackgroundBody } from "./shared/http";
import { createServiceRoleClient } from "./shared/bootstrap";
import { completeSlideTemplateAiDesign, failSlideTemplateAiDesign } from "../../src/domains/production/slides/import/slide-template-ai-design-job.server";
import { defaultSlideTemplateDesignProvider } from "../../src/domains/production/slides/import/slide-template-ai-design.server";
import { createOperationalLogger } from "../../src/lib/server/operational-logger";
import type { BundleAgentAuthContext } from "../../src/domains/production/bundle-agent/types";

const requestSchema = z.object({
  conversationId: z.uuid(),
  organizationId: z.uuid(),
  userId: z.uuid(),
  platformRole: z.string().min(1).max(40),
  jobId: z.uuid(),
}).strict();

/** Diseña con IA una plantilla HTML de diapositivas y guarda una versión nueva. */
export const handler: Handler = async event => {
  if (event.httpMethod !== "POST") return methodNotAllowedResponse();
  let payload: unknown;
  try { payload = await parseVerifiedBackgroundBody(event); } catch (error) { return backgroundGuardFailureResponse(error); }
  const parsed = requestSchema.safeParse(payload);
  if (!parsed.success) return jsonResponse({ error: "Solicitud de diseño inválida." }, 400);
  const logger = createOperationalLogger("diapositivas.diseno_ia", { conversationId: parsed.data.conversationId, jobId: parsed.data.jobId });
  logger.info("diseno_iniciado", { fase: "bootstrap" });
  let context: BundleAgentAuthContext | undefined;
  try {
    const admin = createServiceRoleClient();
    // La carga está firmada por el servidor, que verificó rol y organización al solicitarla.
    context = { admin, organizationId: parsed.data.organizationId, userId: parsed.data.userId, platformRole: parsed.data.platformRole };
    const result = await completeSlideTemplateAiDesign(context, parsed.data,
      async () => {
        logger.info("diseno_configurando", { fase: "configuracion" });
        const configured = await defaultSlideTemplateDesignProvider(admin, parsed.data.organizationId);
        if (!configured) return null;
        return { ...configured, provider: async (input: Parameters<typeof configured.provider>[0]) => {
          logger.info("diseno_solicitando", { fase: "proveedor" });
          const response = await configured.provider(input);
          logger.info("diseno_respuesta", { fase: "validacion", modelo: response.model });
          return response;
        } };
      });
    logger.info("diseno_completado", { estado: result.status });
    return jsonResponse({ success: result.status !== "FAILED", ...result }, 200);
  } catch (error) {
    logger.error("diseno_fallido", error);
    if (context) {
      try { await failSlideTemplateAiDesign(context, parsed.data); }
      catch (persistError) { logger.error("diseno_cierre_fallido", persistError); }
    }
    return jsonResponse({ error: "No se pudo completar el diseño con IA." }, 503);
  }
};
