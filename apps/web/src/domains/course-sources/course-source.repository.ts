import type { SupabaseClient } from "@supabase/supabase-js";
import { courseSourceDocumentSchema, type DraftFields, type CreateSourceDraft, type ReserveSourceUpload } from "./course-source.schema";
import { CourseSourceError, sourcePersistenceError } from "./course-source-error";

export interface SourceActor { organizationId: string; userId: string }
const DOCUMENT_COLUMNS = "id,artifact_id,organization_id,created_by,request_key,filename,mime_type,size_bytes,expected_sha256,content_sha256,storage_path,status,expires_at,created_at,uploaded_at,supersedes_id,diagnostic_code,extraction_attempts,extraction_text_limit";

export class CourseSourceRepository {
  constructor(private readonly database: SupabaseClient, private readonly actor: SourceActor) {}

  async createDraft(input: CreateSourceDraft): Promise<string> {
    const { data, error } = await this.database.rpc("create_course_source_draft", {
      p_organization: this.actor.organizationId, p_actor: this.actor.userId,
      p_key: input.idempotencyKey, p_title: input.title,
    });
    if (error) sourcePersistenceError(error);
    if (typeof data !== "string") sourcePersistenceError({ message: "Respuesta inválida" });
    if (input.fields) await this.saveDraft(data, { ...input.fields, title: input.title }, null, true);
    return data;
  }

  async saveDraft(id: string, fields: DraftFields, revision: string | null, initializing = false) {
    const query = () => this.database.from("artifacts").select("generation_metadata, updated_at")
      .eq("organization_id", this.actor.organizationId).eq("id", id).eq("state", "DRAFT")
      .eq("course_id", `DOC-${id}`).maybeSingle();
    const { data, error } = await query();
    if (error) sourcePersistenceError(error);
    const conflict = new CourseSourceError(409, "El borrador cambió. Recarga el curso antes de continuar.");
    if (!data) throw conflict;
    const metadata = data.generation_metadata ?? {};
    if (initializing && metadata.draft_revision) return metadata.draft_revision as string;
    if ((metadata.draft_revision ?? null) !== revision) throw conflict;
    const next = crypto.randomUUID();
    const result = await this.database.from("artifacts").update({
      idea_central: fields.title,
      generation_metadata: { ...metadata, original_input: fields, draft_revision: next },
    }).eq("id", id).eq("organization_id", this.actor.organizationId).eq("state", "DRAFT")
      .eq("updated_at", data.updated_at).select("id").maybeSingle();
    if (result.error) sourcePersistenceError(result.error);
    if (!result.data) throw conflict;
    return next;
  }

  async reserve(artifactId: string, input: ReserveSourceUpload) {
    const { data, error } = await this.database.rpc("reserve_course_source_upload_v2", {
      p_artifact: artifactId, p_organization: this.actor.organizationId, p_actor: this.actor.userId,
      p_key: input.idempotencyKey, p_filename: input.filename, p_mime: input.mimeType,
      p_bytes: input.sizeBytes, p_sha256: input.sha256,
      p_supersedes: input.supersedesId || null,
    });
    if (error) sourcePersistenceError(error);
    return courseSourceDocumentSchema.parse(data);
  }

  async get(artifactId: string, documentId: string) {
    const { data, error } = await this.database.from("course_source_documents").select(DOCUMENT_COLUMNS)
      .eq("artifact_id", artifactId).eq("organization_id", this.actor.organizationId).eq("id", documentId).maybeSingle();
    if (error) sourcePersistenceError(error);
    return data ? courseSourceDocumentSchema.parse(data) : null;
  }

  async list(artifactId: string, offset: number, limit: number) {
    const { data, error } = await this.database.from("course_source_documents").select(DOCUMENT_COLUMNS)
      .eq("artifact_id", artifactId).eq("organization_id", this.actor.organizationId)
      .order("created_at", { ascending: false }).order("id", { ascending: false }).range(offset, offset + limit);
    if (error) sourcePersistenceError(error);
    const rows = (data || []).map((row) => courseSourceDocumentSchema.parse(row));
    return { documents: rows.slice(0, limit), nextOffset: rows.length > limit ? offset + limit : null };
  }

  async confirm(artifactId: string, documentId: string, sha256: string, sizeBytes: number) {
    const { data, error } = await this.database.rpc("confirm_course_source_upload", {
      p_artifact: artifactId, p_organization: this.actor.organizationId, p_actor: this.actor.userId,
      p_document: documentId, p_sha256: sha256, p_bytes: sizeBytes,
    });
    if (error) sourcePersistenceError(error);
    return courseSourceDocumentSchema.parse(data);
  }
}
