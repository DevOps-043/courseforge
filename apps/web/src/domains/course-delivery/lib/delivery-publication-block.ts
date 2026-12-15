import type { DeliveryConfig } from "../types/delivery.schemas";

export function publicationModeBlock(
  current: DeliveryConfig["mode"],
  requested: "NEXUS" | "HYBRID",
  hybridEnabled: boolean,
): string | null {
  if (current === "SYNCHRONOUS") return deliveryPublicationBlock(current);
  if (current !== requested) return "La modalidad del curso no coincide con el envío solicitado. Actualiza el paso de publicación.";
  return current === "HYBRID" && hybridEnabled ? null : deliveryPublicationBlock(current);
}

export function deliveryPublicationBlock(mode: DeliveryConfig["mode"] | undefined): string | null {
  switch (mode) {
    case "NEXUS":
      return null;
    case "SYNCHRONOUS":
      return "Usa el panel de preparación para entregar una sesión programada en Academy.";
    case "HYBRID":
      return "El envío del taller híbrido requiere la aprobación v2 en Academy y un emisor compatible en Architect.";
    default:
      return "Confirma la modalidad del curso antes de enviar.";
  }
}
