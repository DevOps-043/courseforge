import { z } from "zod";

export const ArtifactBaseGenerationSchema = z.object({
  nombres: z
    .array(z.string())
    .length(3)
    .describe("3 opciones de nombres creativos y comerciales para el curso"),
  objetivos: z
    .array(z.string())
    .min(3)
    .max(6)
    .describe(
      "Entre 3 y 6 objetivos de aprendizaje generales iniciando con verbos de la Taxonomía de Bloom",
    ),
  descripcion: z.object({
    texto: z.string().describe("Descripción general del curso"),
    publico_objetivo: z
      .string()
      .describe("Perfil detallado del estudiante ideal"),
    beneficios: z.string().describe("Resultados transformacionales clave"),
    diferenciador: z
      .string()
      .describe("Por qué este curso es único comparado con otros"),
    resumen: z
      .string()
      .nullable()
      .describe("Resumen breve del curso; usa null si no aplica"),
  }),
});

export type GeneratedArtifactBase = z.infer<
  typeof ArtifactBaseGenerationSchema
>;

// Conserva el contrato de Base sin exigir comparaciones o promesas comerciales
// que podrían carecer de evidencia en las fuentes del curso.
export const DocumentaryArtifactBaseGenerationSchema = ArtifactBaseGenerationSchema.extend({
  nombres: ArtifactBaseGenerationSchema.shape.nombres.describe("Tres títulos editoriales que reflejen el alcance documentado"),
  objetivos: ArtifactBaseGenerationSchema.shape.objetivos.describe("Entre 3 y 6 acciones de aprendizaje basadas en los temas y procedimientos documentados"),
  descripcion: ArtifactBaseGenerationSchema.shape.descripcion.extend({
    publico_objetivo: z.string().describe("Público propuesto por el autor o perfil didáctico pertinente"),
    beneficios: z.string().describe("Capacidades de aprendizaje alcanzables a partir de los temas documentados"),
    diferenciador: z.string().describe("Enfoque didáctico del curso y alcance de sus fuentes, sin comparaciones con otros cursos"),
  }),
});
