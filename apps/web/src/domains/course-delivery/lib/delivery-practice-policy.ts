import { engineSessionTemplateSchema } from "../types/engine-preparation.contract";
import type { SessionMaterials } from "../types/delivery.schemas";

type Practice = Pick<SessionMaterials["activities"][number], "instructions" | "template">;

const publishedInstructions = engineSessionTemplateSchema.shape.practices.element.shape.instructions;
export const PRACTICE_INSTRUCTIONS_LIMIT = publishedInstructions.maxLength!;

export function practiceInstructionsForDelivery({ instructions, template }: Practice) {
  return `${instructions}\n\n${template}`.trim();
}

export function practiceLengthIssues(activities: readonly Practice[]) {
  return activities.flatMap((activity, index) => {
    const length = practiceInstructionsForDelivery(activity).length;
    return length > PRACTICE_INSTRUCTIONS_LIMIT
      ? [`Práctica ${index + 1}: la consigna y la plantilla suman ${length} caracteres. Acórtalas a ${PRACTICE_INSTRUCTIONS_LIMIT} como máximo.`]
      : [];
  });
}
