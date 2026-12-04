import { z } from "zod";

const lessonVideoSchema = z.object({
  lesson_id: z.string().min(1).max(200),
  lesson_title: z.string().min(1).max(500),
  module_title: z.string().min(1).max(500),
  video_provider: z.enum(["youtube", "vimeo", "direct"]),
  video_id: z.string().trim().max(4_000),
  duration: z.number().finite().nonnegative().max(24 * 60 * 60),
  origin: z.enum(["manual", "production"]).optional(),
}).strict();

const instructorEmail = z.string().trim().email().max(320);
const courseSlug = z.string().trim().min(1).max(160).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/);

export const publicationDraftSchema = z.object({
  category: z.string().trim().min(1).max(120),
  level: z.enum(["beginner", "intermediate", "advanced"]),
  instructor_email: instructorEmail.or(z.literal("")),
  slug: courseSlug.or(z.literal("")),
  price: z.number().finite().nonnegative().max(1_000_000),
  thumbnail_url: z.string().url().max(4_000).optional().or(z.literal("")),
  lesson_videos: z.record(z.string().max(200), lessonVideoSchema)
    .transform(mappings => Object.fromEntries(Object.entries(mappings).filter(([, mapping]) => mapping.video_id))),
  selected_lessons: z.array(z.string().min(1).max(200)).max(1_000).nullable().optional(),
  status: z.enum(["DRAFT", "READY"]),
}).strict().superRefine((draft, context) => {
  if (draft.status !== "READY") return;
  if (!draft.instructor_email) {
    context.addIssue({ code: "custom", path: ["instructor_email"], message: "Indica el correo del instructor." });
  }
  if (!draft.slug) {
    context.addIssue({ code: "custom", path: ["slug"], message: "Indica la ruta del curso." });
  }
});

export const savePublicationDraftRequestSchema = z.object({
  artifactId: z.string().uuid(),
  data: publicationDraftSchema,
}).strict();

export const publishRequestSchema = z.object({
  artifactId: z.string().uuid(),
  mode: z.enum(["NEXUS", "HYBRID"]).default("NEXUS"),
}).strict();
