export const BASE_OBJECTIVE_LIMITS = { min: 3, max: 8, characters: 1000 } as const;

export const BASE_BLOOM_VERBS = [
  "comprender", "aplicar", "analizar", "evaluar", "crear", "desarrollar",
  "identificar", "describir", "diseñar", "implementar", "demostrar", "explicar",
];

export function validateArtifactBase(content: { nombres: unknown; objetivos: unknown; descripcion: unknown }) {
  const names = Array.isArray(content.nombres) ? content.nombres : [];
  const objectives = Array.isArray(content.objetivos) ? content.objetivos : [];
  const description = content.descripcion && typeof content.descripcion === "object" ? content.descripcion as { texto?: unknown; resumen?: unknown } : {};
  const text = typeof description.texto === "string" && description.texto.trim() ? description.texto : description.resumen;
  const invalidObjectives = objectives.flatMap((objective, index) =>
    typeof objective === "string" && BASE_BLOOM_VERBS.some(verb => objective.trim().toLowerCase().startsWith(verb)) ? [] : [index + 1]);
  const checkBloom = invalidObjectives.length === 0;
  const checkNames = names.length === 3 && names.every(name => typeof name === "string" && name.trim().length > 0);
  const checkObjectives = objectives.length >= BASE_OBJECTIVE_LIMITS.min && objectives.length <= BASE_OBJECTIVE_LIMITS.max;
  const checkDescription = typeof text === "string" && text.trim().length > 30;
  const results = [
    { code: "V01", passed: checkBloom, message: checkBloom ? "Objetivos cumplen Taxonomía de Bloom" : "Revisa los objetivos " + invalidObjectives.join(", ") + ". Empieza cada uno con uno de estos verbos de acción (Bloom): " + BASE_BLOOM_VERBS.join(", ") + "." },
    { code: "V02", passed: checkNames, message: checkNames ? "Se generaron 3 opciones de nombres" : "Se requieren tres propuestas de nombre completas" },
    { code: "V03", passed: checkObjectives, message: checkObjectives ? "Cantidad adecuada de objetivos (3-8)" : `Cantidad de objetivos fuera de rango (${objectives.length})` },
    { code: "V04", passed: checkDescription, message: checkDescription ? "Descripción cumple longitud mínima" : "La descripción debe tener al menos 31 caracteres" },
  ];
  return { results, all_passed: results.every(item => item.passed) };
}

/** Una fila vacía representa un objetivo eliminado, incluso en cursos históricos. */
export function normalizeBaseObjectives(values: string[]): string[] {
  return values.map(value => value.trim()).filter(Boolean);
}
