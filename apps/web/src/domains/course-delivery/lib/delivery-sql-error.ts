/** Error de comando con un código estable para logs; el mensaje se muestra al usuario. */
export class DeliveryCommandError extends Error {
  constructor(message: string, readonly code: string) {
    super(message);
    this.name = "DeliveryCommandError";
  }
}

export type DeliverySqlOperation = "SAVE" | "RESERVE" | "APPROVE";

// Excepciones que lanzan las RPC y el guard documental de course_delivery_workspaces.
const DOMAIN_MESSAGES: Record<string, string> = {
  DELIVERY_NOT_FOUND: "Curso no encontrado para esta organización.",
  DELIVERY_REVISION_CONFLICT: "Otra persona modificó el curso. Actualiza antes de continuar.",
  DELIVERY_GENERATION_ACTIVE: "Hay una generación en cola, en curso, en pausa o fallida. Reanúdala o cancélala antes de aprobar.",
  DELIVERY_SYLLABUS_CHANGED: "El temario aprobado cambió durante la revisión. Actualiza y vuelve a comprobarlo.",
  DELIVERY_NEXUS_CHANGED: "El plan de Academy cambió durante la revisión. Actualiza y vuelve a comprobarlo.",
  DELIVERY_MATERIALS_CHANGED: "Los materiales de Academy cambiaron durante la revisión. Actualiza y vuelve a comprobarlos.",
  DELIVERY_SOURCES_CHANGED: "Las fuentes del curso cambiaron durante la revisión. Actualiza y vuelve a comprobarlas.",
  DELIVERY_CURATION_APPROVAL_REQUIRED: "Aprueba la curación vigente antes de aprobar materiales.",
  DELIVERY_NEXUS_MATERIALS_APPROVAL_REQUIRED: "Aprueba los materiales de Academy antes de aprobar los de Hub.",
  DELIVERY_NEXUS_REQUIRED: "Genera el plan de Academy antes de aprobar el plan híbrido.",
  DELIVERY_NEXUS_APPROVAL_REQUIRED: "Aprueba el plan de Academy antes de aprobar el plan híbrido.",
  SOURCE_GENERATION_STALE: "El contenido de sesión necesita respaldo documental vigente antes de aprobarse.",
};

const FALLBACK_MESSAGES: Record<DeliverySqlOperation, string> = {
  SAVE: "No se pudo guardar la configuración de impartición. Actualiza y vuelve a intentarlo.",
  RESERVE: "No se pudo reservar la generación. Actualiza el estado y vuelve a intentarlo.",
  APPROVE: "No se pudo confirmar la aprobación. Actualiza y vuelve a comprobarlo.",
};

/** Traduce un error de PostgREST sin exponer su mensaje libre ni sus detalles. */
export function deliverySqlError(operation: DeliverySqlOperation, error: { code?: string | null; message?: string | null }) {
  const reason = typeof error.message === "string" && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message) ? error.message : null;
  if (reason && DOMAIN_MESSAGES[reason]) return new DeliveryCommandError(DOMAIN_MESSAGES[reason], reason);
  // Índice parcial course_delivery_one_active_run: incluye ejecuciones fallidas o en pausa.
  if (operation === "RESERVE" && error.code === "23505") {
    return new DeliveryCommandError("Ya existe una generación activa, en pausa o fallida para este curso. Reanúdala o cancélala antes de iniciar otra.", "DELIVERY_RUN_ACTIVE");
  }
  if (error.code === "23514") {
    return new DeliveryCommandError(operation === "RESERVE"
      ? "La ejecución supera los límites admitidos: 8 MiB de instantánea y 24 unidades. Reduce el contenido o las sesiones."
      : "El contenido supera el tamaño máximo admitido de 8 MiB. Reduce el contenido antes de guardar.", "DELIVERY_LIMIT_EXCEEDED");
  }
  if (error.code === "PGRST202" || error.code === "42883") {
    return new DeliveryCommandError("Falta una función de impartición en la base de datos. Verifica la migración requerida.", "DELIVERY_SCHEMA_MISSING");
  }
  return new DeliveryCommandError(FALLBACK_MESSAGES[operation], "DELIVERY_UNEXPECTED");
}
