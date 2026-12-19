/** Rechazo previo al proveedor: el prompt de la unidad supera el presupuesto de caracteres. */
export class DeliveryPromptBudgetError extends Error {
  readonly status = 413;
  constructor(readonly characters: number, readonly limit: number) {
    super("DELIVERY_PROMPT_BUDGET");
    this.name = "DeliveryPromptBudgetError";
  }
}

export interface DeliveryPromptMeasure { characters: number; sections: Record<string, number> }

const length = (value: unknown) => value === undefined ? 0 : JSON.stringify(value).length;

/**
 * Mide el prompt serializado y su desglose por sección, sin conservar contenido.
 * El desglose de `context` es el que crece con el curso: currículo, agenda, plan y fuentes.
 */
export function measureDeliveryPrompt(prompt: string, payload: Record<string, unknown>): DeliveryPromptMeasure {
  const sections: Record<string, number> = {};
  for (const [key, value] of Object.entries(payload)) {
    if (key === "context" && value && typeof value === "object") {
      for (const [part, content] of Object.entries(value)) sections[`context.${part}`] = length(content);
    } else sections[key] = length(value);
  }
  return { characters: prompt.length, sections };
}

export function assertDeliveryPromptBudget(measure: DeliveryPromptMeasure, limit: number) {
  if (measure.characters > limit) throw new DeliveryPromptBudgetError(measure.characters, limit);
}
