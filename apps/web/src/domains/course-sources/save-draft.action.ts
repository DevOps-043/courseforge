"use server";

import { z } from "zod";
import { requireCourseSourceAccess } from "./course-source-access";
import { CourseSourceError } from "./course-source-error";
import { CourseSourceRepository } from "./course-source.repository";
import { draftFieldsSchema } from "./course-source.schema";

export async function saveDocumentDraft(payload: unknown) {
  const parsed = z.object({ id: z.uuid(), revision: z.uuid().nullable(), fields: draftFieldsSchema }).strict().safeParse(payload);
  if (!parsed.success) return { error: "Revisa el título, la duración y la longitud de los campos." };
  const { id, revision, fields } = parsed.data;
  try {
    const { admin, tenant } = await requireCourseSourceAccess(id);
    const repository = new CourseSourceRepository(admin, tenant);
    return { revision: await repository.saveDraft(id, fields, revision) };
  } catch (error) {
    return { error: error instanceof CourseSourceError && error.status === 409 ? error.message : "No se pudo guardar el borrador." };
  }
}
