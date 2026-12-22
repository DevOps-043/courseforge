import { z } from "zod";
import { DELIVERY_LIMITS as limits } from "../config/delivery.config";
import { sessionDocumentsSchema } from "./delivery-documents.schemas";
import { completeQuizzesSchema, sessionQuizzesSchema } from "./session-quiz.schemas";

const text = z.string().trim().min(1).max(limits.text);
const reference = z.string().trim().min(1).max(200);
export const deliveryModeSchema = z.enum(["NEXUS", "SYNCHRONOUS", "HYBRID"]);
export const deliveryConfigSchema = z.object({
  mode: deliveryModeSchema.default("NEXUS"),
  quizMode: z.enum(["SYNC", "ASYNC"]).optional(),
  approach: z.enum(["COMPLEMENTARY", "CLASS_VERSION"]).default("COMPLEMENTARY"),
  balance: z.enum(["EXPLANATION", "BALANCED", "PRACTICE"]).default("BALANCED"),
  sessionCount: z.number().int().min(1).max(limits.sessions).nullable().default(null),
  sessionMinutes: z.number().int().min(15).max(limits.sessionMinutes).default(90),
}).strict();
export const coverageSchema = z.object({
  lessonId: reference,
  scope: text,
  review: z.boolean(),
}).strict();
export const agendaSessionSchema = z.object({
  id: z.uuid(),
  title: text,
  minutes: z.number().int().min(15).max(limits.sessionMinutes),
  objectives: z.array(text).min(1).max(20),
  coverage: z.array(coverageSchema).min(1).max(limits.lessons),
  evidence: text,
}).strict();
export const agendaSchema = z.array(agendaSessionSchema).min(1).max(limits.sessions);
export const generatedAgendaSchema = z.object({
  sessions: z.array(agendaSessionSchema.omit({ id: true })).min(1).max(limits.sessions),
}).strict();
export const hybridRouteSchema = z.array(z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("SYNCHRONOUS"), sessionId: z.uuid() }).strict(),
  z.object({ kind: z.literal("ASYNCHRONOUS"), id: z.uuid(), title: text, minutes: z.number().int().min(1).max(4800), lessonIds: z.array(reference).min(1).max(limits.lessons) }).strict(),
])).max(limits.sessions + limits.lessons);
export type HybridRoute = z.infer<typeof hybridRouteSchema>;
export const sessionPlanSchema = z.object({
  quizLessonId: reference.optional(),
  simulatedCase: z.string().trim().max(4000).optional(),
  blocks: z.array(z.object({
    id: reference,
    purpose: text,
    taskCount: z.number().int().min(0).max(30).optional(),
    exchangeFiles: z.boolean().optional(),
    quizMinutes: z.number().int().min(0).max(480).optional(),
    minutes: z.number().int().positive().max(limits.sessionMinutes),
    explanation: text,
    activity: text,
    criteria: z.array(text).min(1).max(10),
    resources: z.array(text).max(20),
  }).strict()).min(1).max(30),
  nexusLinks: z.array(z.object({
    lessonId: reference,
    timing: z.enum(["BEFORE", "AFTER"]),
    purpose: text,
  }).strict()).max(limits.lessons),
}).strict();
export const sessionMaterialsSchema = z.object({
  quizzes: sessionQuizzesSchema.optional(),
  documents: sessionDocumentsSchema.optional(),
  concepts: z.array(z.object({ blockId: reference.optional(), title: text, explanation: text, example: text, misconceptions: z.array(text).max(10), sourceRefs: z.array(reference).min(1).max(20) }).strict()).min(1).max(30),
  activities: z.array(z.object({ id: reference, title: text, instructions: text, template: text, answer: text, criteria: z.array(text).min(1).max(10), sourceRefs: z.array(reference).min(1).max(20) }).strict()).min(1).max(30),
  preparation: z.object({ understand: text, explain: text, conduct: text, deepen: text, expand: text }).strict(),
  slides: z.array(z.object({ blockId: reference.optional(), title: text, points: z.array(text).min(1).max(6), notes: z.string().max(1800), sourceRefs: z.array(reference).min(1).max(20) }).strict()).min(1).max(40),
}).strict();
export const generatedSessionMaterialsSchema = sessionMaterialsSchema.extend({ documents: sessionDocumentsSchema, quizzes: completeQuizzesSchema });

function omitNullBlockId<T extends { blockId: string | null }>(
  { blockId, ...fields }: T,
): Omit<T, "blockId"> & { blockId?: string } {
  return blockId === null ? fields : { ...fields, blockId };
}

/** OpenAI exige declarar cada propiedad; null representa la ausencia de bloque en sesión. */
export const synchronousMaterialsResponseSchema = generatedSessionMaterialsSchema.extend({
  concepts: generatedSessionMaterialsSchema.shape.concepts.element.extend({
    blockId: reference.nullable(),
  }).transform(omitNullBlockId).array().min(1).max(30),
  slides: generatedSessionMaterialsSchema.shape.slides.element.extend({
    blockId: reference.nullable(),
  }).transform(omitNullBlockId).array().min(1).max(40),
});

export const hybridPlanOutputSchema = sessionPlanSchema.required({ simulatedCase: true }).extend({
  blocks: sessionPlanSchema.shape.blocks.element.required().array().min(1).max(30),
});
export const hybridMaterialsOutputSchema = generatedSessionMaterialsSchema.extend({
  slides: sessionMaterialsSchema.shape.slides.element.required().array().min(1).max(40),
  concepts: sessionMaterialsSchema.shape.concepts.element.required().array().min(1).max(30),
  documents: sessionDocumentsSchema.extend({
    jobAid: sessionDocumentsSchema.shape.jobAid.safeExtend({ applicable: z.literal(true) }),
  }),
});
export type DeliveryConfig = z.infer<typeof deliveryConfigSchema>;
export type AgendaSession = z.infer<typeof agendaSessionSchema>;
export type SessionPlan = z.infer<typeof sessionPlanSchema>;
export type SessionMaterials = z.infer<typeof sessionMaterialsSchema>;
export type DeliveryOperation = "AGENDA" | "PLAN" | "MATERIALS";
export interface DeliveryApproval { revision: number; syllabus: string; nexus: string; sources: string; content: string; userId: string }
export interface DeliveryDocument {
  restoredFrom?: { revision: number; documentHash: string };
  hybridRoute?: HybridRoute;
  academyDistribution?: { fingerprint: string; routeHash: string };
  config: DeliveryConfig;
  syllabusHash: string;
  agenda: AgendaSession[];
  plans: Record<string, SessionPlan>;
  materials: Record<string, SessionMaterials>;
  stalePlans: string[];
  staleMaterials: string[];
  planInputHashes: Record<string, string>;
  materialInputHashes: Record<string, string>;
  planApproval: DeliveryApproval | null;
  materialsApproval: DeliveryApproval | null;
}
export const deliveryDocumentSchema = z.object({
  restoredFrom: z.object({ revision: z.number().int().positive(), documentHash: z.string().regex(/^[a-f0-9]{64}$/) }).strict().optional(),
  hybridRoute: hybridRouteSchema.optional(),
  academyDistribution: z.object({
    fingerprint: z.string().regex(/^[a-f0-9]{64}$/),
    routeHash: z.string().regex(/^[a-f0-9]{64}$/),
  }).strict().optional(),
  config: deliveryConfigSchema, syllabusHash: z.string(), agenda: z.array(agendaSessionSchema).max(limits.sessions),
  plans: z.record(z.string(), sessionPlanSchema), materials: z.record(z.string(), sessionMaterialsSchema),
  stalePlans: z.array(z.string()).default([]), staleMaterials: z.array(z.string()).default([]),
  planInputHashes: z.record(z.string(), z.string()).default({}), materialInputHashes: z.record(z.string(), z.string()).default({}),
  planApproval: z.object({ revision: z.number().int(), syllabus: z.string(), nexus: z.string(), sources: z.string(), content: z.string(), userId: z.string() }).nullable(),
  materialsApproval: z.object({ revision: z.number().int(), syllabus: z.string(), nexus: z.string(), sources: z.string(), content: z.string(), userId: z.string() }).nullable(),
}).strict();
export interface DeliveryWorkspace { artifact_id: string; organization_id: string; revision: number; document: DeliveryDocument }
export interface CurriculumLesson { id: string; title: string; module: string; moduleIndex?: number; objective: string }
export function emptyDeliveryDocument(): DeliveryDocument {
  return { config: deliveryConfigSchema.parse({}), syllabusHash: "", agenda: [], plans: {}, materials: {}, stalePlans: [], staleMaterials: [], planInputHashes: {}, materialInputHashes: {}, planApproval: null, materialsApproval: null };
}
