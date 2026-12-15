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

const BASE_ACTIONS: Record<keyof typeof REJECTIONS, string> = {
  UNSUPPORTED_OUTPUT: "Acota el propósito a los temas documentados o añade una fuente que los cubra.",
  MISSING_CITATIONS: "Comprueba que el texto procesado contiene los pasajes necesarios y reintenta Base.",
  SOURCE_NOT_IN_CONTEXT: "Revisa la selección de documentos y guarda la política de fuentes antes de reintentar.",
  QUOTE_NOT_IN_SOURCE: "Comprueba en la vista de texto que la extracción conserva el pasaje. Si está cortado, reemplaza el archivo y vuelve a procesarlo.",
  CLAIM_NOT_IN_OUTPUT: "Reintenta Base para verificar las afirmaciones literales. Si se repite, simplifica el propósito.",
};

export function baseGroundingMessage(reason: unknown) {
  const rejection = groundingRejectionDiagnostic(reason);
  if (!rejection) return null;
  return `${rejection.message} ${BASE_ACTIONS[rejection.code]} La versión rechazada no se aplicó al curso.`;
}
