"use server";

import { z } from "zod";
import { createOperationalLogger, resolveCorrelationId } from "../../../lib/server/operational-logger";
import { hybridOutboxEnabled } from "../../publication/publication-outbox";
import {
  HybridPublicationHttpError,
  hybridCapabilityInput,
  negotiateHybridPublication,
} from "../../publication/lib/hybrid-publication-transport.server";
import { deliveryEnabled } from "../config/delivery-enabled";
import { DeliveryAccessError, requireDeliveryAccess } from "../services/delivery-access";

export async function checkHybridPublicationAccessAction(artifactId: string) {
  if (!z.uuid().safeParse(artifactId).success) {
    return { ok: false as const, message: "Curso no válido." };
  }
  const requestId = resolveCorrelationId(null);
  try {
    const { tenant } = await requireDeliveryAccess(artifactId, true);
    if (!deliveryEnabled() || !hybridOutboxEnabled()) {
      return { ok: false as const, message: "La publicación híbrida no está habilitada en este entorno." };
    }
    if (!tenant.userEmail) {
      return { ok: false as const, message: "Tu cuenta necesita un correo válido en Academy para comprobar la conexión." };
    }
    await negotiateHybridPublication(hybridCapabilityInput(tenant, tenant.userEmail));
    return { ok: true as const };
  } catch (error) {
    if (error instanceof DeliveryAccessError) {
      return { ok: false as const, message: error.message };
    }
    const academyStatus = error instanceof HybridPublicationHttpError ? error.status : undefined;
    createOperationalLogger("publication.preflight", { correlationId: requestId }).warn("publication.hybrid.preflight_failed", {
      artifactId, academyStatus,
    });
    const message = error instanceof HybridPublicationHttpError && (academyStatus === 403 || academyStatus === 409)
      ? error.message : "No se pudo verificar la conexión con Academy. Vuelve a comprobarla.";
    return { ok: false as const, message, requestId };
  }
}
