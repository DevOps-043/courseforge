const REJECTIONS = {
  UNSUPPORTED_OUTPUT: "La revisión detectó contenido sin respaldo suficiente en las fuentes.",
  MISSING_CITATIONS: "La revisión favorable no incluyó citas verificables.",
  SOURCE_NOT_IN_CONTEXT: "La revisión citó una fuente ajena al contexto de generación.",
  QUOTE_NOT_IN_SOURCE: "Una cita de la revisión no coincide literalmente con la fuente.",
  CLAIM_NOT_IN_OUTPUT: "La revisión citó una afirmación que no coincide con el componente.",
} as const;

/** Solo códigos conocidos y texto fijo: jamás copiar citas ni explicación libre del auditor. */
export function groundingRejectionDiagnostic(reason: unknown) {
  if (typeof reason !== "string" || !Object.hasOwn(REJECTIONS, reason)) return null;
  const code = reason as keyof typeof REJECTIONS;
  return { code, message: REJECTIONS[code] };
}

export function baseGroundingGuidance(reason: unknown, section: unknown) {
  const rejection = groundingRejectionDiagnostic(reason);
  if (!rejection) return null;
  if (rejection.code !== "UNSUPPORTED_OUTPUT") {
    return rejection.message + " Reintenta la revisión con las mismas fuentes para volver a comprobar las citas.";
  }
  const advice = section === "NOMBRES" ? "Revisa los títulos y limita el tema a lo que cubren tus documentos."
    : section === "OBJETIVOS" ? "Revisa los objetivos y limita los resultados esperados a lo que enseñan tus documentos."
    : section === "DESCRIPCION" ? "Revisa la descripción y elimina cifras o beneficios que tus documentos no acrediten."
    : "Ajusta el propósito y los resultados esperados a lo que cubren tus documentos.";
  return rejection.message + " " + advice + " También puedes añadir fuentes y reintentar.";
}
