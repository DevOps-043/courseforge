"use server";

import { DeliveryAccessError, requireDeliveryAccess } from "../services/delivery-access";
import { parseDeliverySetting, resolveDeliverySettings } from "../services/delivery-settings";
import { DELIVERY_CAPABILITIES, DELIVERY_PROMPTS } from "../config/delivery.config";

export async function getDeliverySettingsAction() {
  const { tenant, admin } = await requireDeliveryAccess(undefined, true);
  return Promise.all((["AGENDA", "PLAN", "MATERIALS"] as const).map(async operation => ({
    operation, settings: await resolveDeliverySettings(admin, tenant.organizationId, operation).catch(error => {
      if (!(error instanceof Error) || !error.message.startsWith("Configura un modelo")) throw error;
      return {
        model: { model_name: "", fallback_model: null, temperature: 0.3, thinking_level: "medium" as const },
        settingType: DELIVERY_CAPABILITIES[operation].setting, inherited: false, modelSource: "organization" as const,
        prompt: { code: DELIVERY_CAPABILITIES[operation].prompt, content: DELIVERY_PROMPTS[DELIVERY_CAPABILITIES[operation].prompt], version: "code-1", source: "default" as const },
        hash: "unconfigured",
      };
    }),
  })));
}
export async function saveDeliverySettingsAction(input: unknown) {
  const parsed = parseDeliverySetting(input);
  if (!parsed.success) return parsed;
  const { operation, model, prompt } = parsed.data;
  try {
    const { tenant, admin } = await requireDeliveryAccess(undefined, true);
    const { error } = await admin.rpc("save_course_delivery_setting", {
      p_organization_id: tenant.organizationId, p_user_id: tenant.userId,
      p_setting_type: DELIVERY_CAPABILITIES[operation].setting, p_model: model, p_prompt: prompt,
    });
    if (!error) return { success: true } as const;
    console.error("Falló el guardado de configuración de sesiones", { operation, code: error.code });
  } catch (error) {
    if (error instanceof DeliveryAccessError) return { success: false, message: error.message } as const;
    console.error("No se pudo acceder al servicio de configuración de sesiones", { operation });
  }
  return { success: false, message: "No se pudo confirmar el guardado. Revisa la configuración antes de reintentar." } as const;
}
