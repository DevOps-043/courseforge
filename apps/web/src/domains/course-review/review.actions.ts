"use server";

import { createHash, randomBytes } from "node:crypto";
import { z } from "zod";
import { resolveActiveTenantContext } from "@/lib/server/tenant-context";
import { canReviewContent, getAuthorizedArtifactAdminForTenant, getServiceRoleClient } from "@/lib/server/artifact-action-auth";
import { deliveryHash } from "../course-delivery/lib/delivery-hash";
import { projectReview, reviewChoices, selectedReview, selectionSchema, snapshotSchema, type Scope, type Selection } from "./review";

const request = z.object({
  artifactId: z.uuid(), scope: z.enum(["syllabus", "agenda", "both"]),
  operation: z.enum(["status", "choices", "create", "revoke"]),
}).strict();
const digest = (token: string) => createHash("sha256").update(token).digest("hex");
type Result = { error: string } | { expires: string | null; token?: string; choices?: ReturnType<typeof reviewChoices>; version?: string };

export async function manageReview(artifactId: string, scope: Scope, operation: "status" | "choices" | "create" | "revoke", selection?: Selection): Promise<Result> {
  if (!request.safeParse({ artifactId, scope, operation }).success) return { error: "Solicitud inválida." };
  try {
    const tenant = await resolveActiveTenantContext();
    if (!tenant || !await canReviewContent(tenant.userId, tenant)) return { error: "No tienes permiso para compartir." };
    const access = await getAuthorizedArtifactAdminForTenant(artifactId, tenant);
    if (!access) return { error: "Curso no disponible." };
    const { admin } = access;
    const key = { artifact_id: artifactId, organization_id: tenant.organizationId, scope };
    const table = "course_review_links";
    if (operation === "status") {
      const row = await admin.from(table).select("expires_at").match(key).gt("expires_at", new Date().toISOString()).maybeSingle();
      if (row.error) throw row.error;
      return { expires: row.data?.expires_at ?? null };
    }
    if (operation === "revoke") {
      const result = await admin.from(table).delete().match(key);
      if (result.error) throw result.error;
      return { expires: null };
    }
    const course = await admin.from("artifacts").select("nombres").eq("id", artifactId)
      .eq("organization_id", tenant.organizationId).single();
    const syllabus = await admin.from("syllabus").select("modules").eq("artifact_id", artifactId).maybeSingle();
    if (course.error || syllabus.error) throw new Error();
    const modules = syllabus.data?.modules;
    if (!Array.isArray(modules) || !modules.length) return { error: "Guarda el temario antes de compartirlo." };
    let sessions: unknown;
    if (scope !== "syllabus") {
      const workspace = await admin.from("course_delivery_workspaces")
        .select("agenda:document->agenda,hash:document->>syllabusHash,mode:document->config->>mode")
        .eq("artifact_id", artifactId).eq("organization_id", tenant.organizationId).maybeSingle();
      if (workspace.error) throw workspace.error;
      const data = workspace.data;
      if (!Array.isArray(data?.agenda) || !data.agenda.length || data.mode === "NEXUS") return { error: "No hay sesiones guardadas para compartir." };
      if (data.hash !== deliveryHash(modules)) return { error: "Actualiza las agendas para que coincidan con el temario." };
      sessions = data.agenda;
    }
    const names = course.data.nombres;
    const title = Array.isArray(names) && typeof names[0] === "string" ? names[0] : "Curso";
    const view = projectReview(scope, title, modules, sessions);
    if (!view.success) return { error: "Completa y guarda el contenido seleccionado antes de compartirlo." };
    const version = deliveryHash(view.data);
    if (operation === "choices") return { expires: null, choices: reviewChoices(view.data), version };
    const parsed = selectionSchema.safeParse(selection);
    if (!parsed.success) return { error: "Selecciona el contenido que quieres compartir." };
    if (parsed.data.version !== version) return { error: "El contenido cambió. Vuelve a abrir el panel y revisa tu selección." };
    const snapshot = selectedReview(view.data, scope, parsed.data.keys);
    if (!snapshot) return { error: "Selecciona al menos un elemento de cada sección que vas a compartir." };
    const token = randomBytes(32).toString("hex");
    const now = Date.now();
    const expires = new Date(now + 7 * 86400000).toISOString();
    const result = await admin.from(table).upsert({
      ...key, token_hash: digest(token), created_at: new Date(now).toISOString(),
      expires_at: expires, snapshot,
    }, { onConflict: "artifact_id,organization_id,scope" });
    if (result.error) throw result.error;
    return { token, expires };
  } catch {
    return { error: "No se pudo gestionar el enlace. Vuelve a intentarlo." };
  }
}

// El portador solo puede consultar la copia asociada a su secreto, nunca el curso completo.
export async function readReview(token: string) {
  if (typeof token !== "string" || !/^[a-f0-9]{64}$/.test(token)) return null;
  try {
    const admin = getServiceRoleClient();
    const { data, error } = await admin.from("course_review_links")
      .select("snapshot,created_at,expires_at,organization_id,artifacts!inner(organization_id)")
      .eq("token_hash", digest(token)).gt("expires_at", new Date().toISOString()).maybeSingle();
    const owner = Array.isArray(data?.artifacts) ? data.artifacts[0] : data?.artifacts;
    if (error || !data || !owner || owner.organization_id !== data.organization_id) return null;
    const view = snapshotSchema.safeParse(data.snapshot);
    return view.success ? { content: view.data, created: data.created_at as string, expires: data.expires_at as string } : null;
  } catch {
    return null;
  }
}
