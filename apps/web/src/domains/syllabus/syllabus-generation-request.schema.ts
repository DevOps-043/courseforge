import { normalizeBaseObjectives } from "../artifacts/lib/artifact-base-validation";
import { z } from "zod";
import { syllabusSourceDocumentsSchema } from "./syllabus-source-documents";

const objectiveSchema = z.string().trim().max(1_000);

export const syllabusGenerationRequestSchema = z.object({
  artifactId: z.string().uuid(),
  ideaCentral: z.string().trim().min(1).max(20_000),
  iterationInstructions: z.string().trim().min(1).max(10_000).optional(),
  promptOverride: z.string().trim().min(1).max(40_000).optional(),
  objetivos: z.array(objectiveSchema).max(20).transform(normalizeBaseObjectives).pipe(z.array(z.string()).min(1)),
  route: z.enum(["A_WITH_SOURCE", "B_NO_SOURCE"]),
  sourceDocuments: syllabusSourceDocumentsSchema.optional(),
}).strict().superRefine((request, context) => {
  if (request.route === "A_WITH_SOURCE" && !request.sourceDocuments?.length) {
    context.addIssue({
      code: "custom",
      message: "La generación basada en documentos requiere al menos un documento fuente.",
      path: ["sourceDocuments"],
    });
  }
});

export const syllabusGenerationBackgroundRequestSchema =
  syllabusGenerationRequestSchema.safeExtend({
    iterationNumber: z.number().int().min(1).optional(),
  });

export type SyllabusGenerationRequest = z.infer<
  typeof syllabusGenerationRequestSchema
>;

export function prepareSyllabusRequest(input: SyllabusGenerationRequest): SyllabusGenerationRequest {
  const result = syllabusGenerationRequestSchema.safeParse(input);
  if (result.success) return result.data;
  const [field, index] = result.error.issues[0].path;
  switch (field) {
    case "objetivos":
      throw new Error(typeof index === "number"
        ? "Revisa el objetivo " + (index + 1) + " en Base. Debe tener entre 1 y 1000 caracteres."
        : "Comprueba que la Base tenga entre 1 y 20 objetivos antes de generar el temario.");
    case "ideaCentral": throw new Error("Revisa el título en Base. Debe tener entre 1 y 20 000 caracteres.");
    case "sourceDocuments": throw new Error("Comprueba los archivos del temario y espera a que termine su procesamiento.");
    case "promptOverride": throw new Error("Revisa el prompt del temario en Opciones avanzadas. El límite es de 40 000 caracteres.");
    case "iterationInstructions": throw new Error("Revisa los comentarios de la iteración. El límite es de 10 000 caracteres.");
    default: throw new Error("Recarga el curso y selecciona de nuevo el método de generación del temario.");
  }
}
