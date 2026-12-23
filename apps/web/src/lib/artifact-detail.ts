import { normalizePlatformRole } from "@/utils/auth/platform-role";
import type {
  ArtifactStageRelation,
  ArtifactDisplayProfile,
  ArtifactTemarioRelation,
  ArtifactViewRecord,
} from "@/app/admin/artifacts/[id]/artifact-view.types";
import {
  hasVideoComponent,
  sortLessonsNaturally,
} from "@/domains/publication/lib/publication-payload-builders";
import { selectLatestComponentsByType } from "@/domains/materials/lib/material-component-versions";
import { hybridOutboxEnabled } from "@/domains/publication/publication-outbox";
import { hybridReceiptSchema } from "@/domains/publication/lib/hybrid-publication-transport.server";
import type {
  PublicationComponent,
  PublicationRequestRecord,
  PublicationVideoLesson,
} from "@/domains/publication/types/publication.types";
import type { SyllabusModule } from "@/domains/syllabus/types/syllabus.types";
import { getServiceRoleClient } from "@/lib/server/artifact-action-auth";
import { resolveActiveTenantContext, resolveTenantContextByOrganizationId } from "@/lib/server/tenant-context";

interface ArtifactDetailLoadOptions {
  artifactId: string;
  activeOrganizationId?: string | null;
  fallbackName: string;
}

interface ArtifactDetailPageData {
  artifact: ArtifactViewRecord;
  publicationRequest: PublicationRequestRecord | null;
  publicationLessons: PublicationVideoLesson[];
  hybridPublicationEnabled: boolean;
  displayProfile: ArtifactDisplayProfile;
}

interface ProfileRow extends ArtifactDisplayProfile {
  username?: string | null;
}

interface PublicationLessonSection {
  duration_seconds?: number;
}

interface PublicationLessonRow {
  lesson_id: string;
  lesson_title: string;
  material_components?: PublicationComponent[] | null;
  module_title: string;
}

interface ArtifactRelationRecord extends ArtifactStageRelation {}

interface SyllabusRelationRecord extends ArtifactTemarioRelation {
  modules?: SyllabusModule[] | null;
}

interface ArtifactRawRecord extends ArtifactViewRecord {
  organization_id: string;
  instructional_plans?: ArtifactRelationRecord | ArtifactRelationRecord[] | null;
  syllabus?: SyllabusRelationRecord | SyllabusRelationRecord[] | null;
}

const PROFILE_SELECT = "username, first_name, email";
const ARTIFACT_DETAIL_SELECT = `
  id,
  organization_id,
  course_id,
  created_at,
  updated_at,
  descripcion,
  generation_metadata,
  idea_central,
  nombres,
  objetivos,
  production_complete,
  state,
  validation_report,
  syllabus(
    id,
    state,
    qa,
    modules
  ),
  instructional_plans(
    id,
    state,
    approvals,
    final_status
  )
`;
const CURATION_DETAIL_SELECT = `
  id,
  state,
  qa_decision,
  upstream_dirty,
  upstream_dirty_source
`;
const MATERIALS_DETAIL_SELECT = `
  id,
  state,
  qa_decision,
  upstream_dirty,
  upstream_dirty_source
`;
const PUBLICATION_REQUEST_SELECT = `
  id,
  artifact_id,
  category,
  level,
  instructor_email,
  thumbnail_url,
  slug,
  price,
  lesson_videos,
  status,
  publish_step,
  soflia_course_id,
  soflia_response,
  sent_at,
  response_at,
  rejection_reason,
  created_at,
  updated_at,
  selected_lessons,
  upstream_dirty,
  upstream_dirty_source
`;

function normalizeSingleRelation<T>(value: T | T[] | null | undefined): T | null {
  if (Array.isArray(value)) {
    return value[0] ?? null;
  }

  return value ?? null;
}

async function loadDisplayProfile(
  admin: ReturnType<typeof getServiceRoleClient>,
  tenant: { userId: string; userEmail?: string | null; platformRole: string },
  fallbackName: string,
): Promise<ArtifactDisplayProfile> {
  const { data } = await admin.from("profiles").select(PROFILE_SELECT).eq("id", tenant.userId).maybeSingle();
  const profile = data as ProfileRow | null;
  return {
    first_name: profile?.first_name || profile?.username || tenant.userEmail?.split("@")[0] || fallbackName,
    email: profile?.email || tenant.userEmail,
    platform_role: tenant.platformRole,
  };
}

async function loadPublicationLessons(
  client: ReturnType<typeof getServiceRoleClient>,
  materialsId: string,
): Promise<PublicationVideoLesson[]> {
  const { data: rawLessons } = await client
    .from("material_lessons")
    .select(
      `
      lesson_id,
      lesson_title,
      module_title,
      material_components(
        type,
        iteration_number,
        assets,
        content
      )
    `,
    )
    .eq("materials_id", materialsId);

  if (!rawLessons) {
    return [];
  }

  const sorted = sortLessonsNaturally(rawLessons as PublicationLessonRow[]);

  return sorted
    .filter((lesson) => hasVideoComponent(lesson.material_components))
    .map((lesson) => {
      const activeComponents = selectLatestComponentsByType(
        lesson.material_components,
      );
      let videoUrl = "";
      let duration = 0;

      const videoComponent = activeComponents.find(
        (component) =>
          component.assets?.final_video_url ||
          component.assets?.video_url ||
          component.type.includes("VIDEO"),
      );

      if (videoComponent) {
        videoUrl =
          videoComponent.assets?.final_video_url ||
          videoComponent.assets?.video_url ||
          "";

        const content = videoComponent.content as {
          duration_estimate_minutes?: number;
          script?: { sections?: PublicationLessonSection[] };
        } | null;

        if (content?.script?.sections) {
          duration = content.script.sections.reduce(
            (total: number, section: PublicationLessonSection) =>
              total + (section.duration_seconds || 0),
            0,
          );
        }

        if (duration === 0 && content?.duration_estimate_minutes) {
          duration = Math.round(content.duration_estimate_minutes * 60);
        }
      }

      return {
        id: lesson.lesson_id,
        title: lesson.lesson_title,
        module_title: lesson.module_title,
        auto_video_url: videoUrl,
        auto_duration: duration,
      };
    });
}

export async function loadArtifactDetailPageData(
  options: ArtifactDetailLoadOptions,
): Promise<ArtifactDetailPageData | null> {
  const tenant = options.activeOrganizationId
    ? await resolveTenantContextByOrganizationId(options.activeOrganizationId)
    : await resolveActiveTenantContext();
  const rol = normalizePlatformRole(tenant?.platformRole);
  if (!tenant || !rol) return null;

  const admin = getServiceRoleClient();
  const { data: artifactRaw, error } = await admin
    .from("artifacts")
    .select(ARTIFACT_DETAIL_SELECT)
    .eq("id", options.artifactId)
    .eq("organization_id", tenant.organizationId)
    .single();
  if (error || !artifactRaw) return null;
  const { organization_id: organizacionDelCurso, ...typedArtifactRaw } = artifactRaw as ArtifactRawRecord;
  if (organizacionDelCurso !== tenant.organizationId) return null;

  const [displayProfile, curationResult, materialsResult, publicationResult] =
    await Promise.all([
      loadDisplayProfile(admin, { ...tenant, platformRole: rol }, options.fallbackName),
      admin
        .from("curation")
        .select(CURATION_DETAIL_SELECT)
        .eq("artifact_id", options.artifactId)
        .maybeSingle(),
      admin
        .from("materials")
        .select(MATERIALS_DETAIL_SELECT)
        .eq("artifact_id", options.artifactId)
        .maybeSingle(),
      admin
        .from("publication_requests")
        .select(PUBLICATION_REQUEST_SELECT)
        .eq("artifact_id", options.artifactId)
        .maybeSingle(),
    ]);

  const syllabusData = normalizeSingleRelation(typedArtifactRaw.syllabus);
  const instructionalPlanData = normalizeSingleRelation(
    typedArtifactRaw.instructional_plans,
  );
  const curationData = curationResult.data || null;
  const materialsData = materialsResult.data || null;
  const publicationLessons = materialsData
    ? await loadPublicationLessons(admin, materialsData.id)
    : [];
  const publication = publicationResult.data;
  const receipt = hybridReceiptSchema.safeParse(publication?.soflia_response);
  const publicationRequest = publication ? {
    ...publication,
    ...(receipt.success && ["SENT", "APPROVED", "REJECTED"].includes(publication.status)
      ? { hybrid_receipt_status: receipt.data.status }
      : {}),
  } as PublicationRequestRecord : null;

  return {
    artifact: {
      ...typedArtifactRaw,
      temario: syllabusData,
      instructional_plan: instructionalPlanData,
      curation: curationData,
      materials: materialsData,
      syllabus_state: syllabusData?.state,
      syllabus_status: syllabusData?.state,
      plan_state: instructionalPlanData?.state,
      curation_state: curationData?.state,
      materials_state: materialsData?.state,
    },
    publicationRequest,
    publicationLessons,
    hybridPublicationEnabled: hybridOutboxEnabled(),
    displayProfile,
  };
}
