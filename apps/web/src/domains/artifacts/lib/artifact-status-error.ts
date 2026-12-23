// Excepciones de los guards documentales de public.artifacts (course_source_*).
const STATUS_MESSAGES: Record<string, string> = {
  SOURCE_GENERATION_STALE:
    "La Base no tiene respaldo vigente de tus documentos: su generación falló o las fuentes cambiaron después. Vuelve a generarla para poder aprobarla.",
  SOURCE_REVIEW_REQUIRED: "Configura la política de fuentes y procesa al menos un documento antes de continuar.",
  SOURCE_CONTEXT_INTEGRATION_REQUIRED: "Integra el contexto documental del curso antes de continuar.",
};

/** Traduce un error de PostgREST sin exponer su mensaje libre ni sus detalles. */
export function artifactStatusErrorMessage(error: { message?: string | null }) {
  const reason = typeof error.message === "string" && /^[A-Z][A-Z0-9_]{2,63}$/.test(error.message) ? error.message : null;
  return (reason && STATUS_MESSAGES[reason]) || "No se pudo actualizar el estado de la Base. Actualiza la página y vuelve a intentarlo.";
}
