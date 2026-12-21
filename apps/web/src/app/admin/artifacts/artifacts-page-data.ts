import { createClient } from "@/utils/supabase/server";
import { normalizePlatformRole } from "@/utils/auth/platform-role";
import { resolveActiveTenantContext, resolveTenantContextByOrganizationId } from "@/lib/server/tenant-context";
import type { Artifact } from "./artifacts-list.types";
import { isStandaloneAssemblyArtifact } from "./artifacts-list.utils";

interface ArtifactStateRelation {
  state?: string | null;
}

interface ArtifactRow extends Artifact {
  syllabus?: ArtifactStateRelation[] | ArtifactStateRelation | null;
  instructional_plans?: ArtifactStateRelation[] | ArtifactStateRelation | null;
  curation?: ArtifactStateRelation[] | ArtifactStateRelation | null;
  materials?: ArtifactStateRelation[] | ArtifactStateRelation | null;
}

interface ProfileRow {
  id: string;
  username: string | null;
  email: string | null;
}

interface MaterialComponentRow {
  id?: string | null;
  type?: string | null;
  iteration_number?: number | null;
  assets?: {
    final_video_url?: string | null;
  } | null;
}

interface MaterialLessonRow {
  id?: string | null;
  material_components?: MaterialComponentRow[] | null;
}

interface MaterialsRow {
  artifact_id: string;
  material_lessons?: MaterialLessonRow[] | null;
}

const ARTIFACTS_LIST_SELECT = `
  id,
  idea_central,
  descripcion,
  state,
  created_at,
  created_by,
  production_complete,
  syllabus(state),
  instructional_plans(state),
  curation(state),
  materials(state)
`;

function getSingleStateRelation(
  relation?: ArtifactStateRelation[] | ArtifactStateRelation | null,
) {
  return Array.isArray(relation) ? relation[0] : relation;
}

function buildProductionStatusMap(materials: MaterialsRow[] = []) {
  const statusMap: Record<string, { total: number; completed: number }> = {};

  materials.forEach((material) => {
    const artifactId = material.artifact_id;
    if (!statusMap[artifactId]) {
      statusMap[artifactId] = { total: 0, completed: 0 };
    }

    material.material_lessons?.forEach((lesson) => {
      const latestByType = new Map<string, MaterialComponentRow>();
      lesson.material_components?.forEach((component) => {
        if (!component.type) return;
        const current = latestByType.get(component.type);
        if (
          !current ||
          (component.iteration_number || 0) > (current.iteration_number || 0)
        ) {
          latestByType.set(component.type, component);
        }
      });

      latestByType.forEach((component) => {
        if (component.type?.includes("VIDEO") || component.type === "DEMO_GUIDE") {
          statusMap[artifactId].total += 1;
          if (component.assets?.final_video_url) {
            statusMap[artifactId].completed += 1;
          }
        }
      });
    });
  });

  return statusMap;
}

function mergeArtifactsWithProfiles(
  artifacts: ArtifactRow[],
  profiles: ProfileRow[],
  productionStatusMap: Record<string, { total: number; completed: number }>,
) {
  return artifacts.map((artifact) => {
    const syllabus = getSingleStateRelation(artifact.syllabus);
    const instructionalPlan = getSingleStateRelation(
      artifact.instructional_plans,
    );
    const curation = getSingleStateRelation(artifact.curation);
    const materials = getSingleStateRelation(artifact.materials);
    const productionStatus = productionStatusMap[artifact.id] || {
      total: 0,
      completed: 0,
    };

    return {
      ...artifact,
      syllabus_state: syllabus?.state || undefined,
      plan_state: instructionalPlan?.state || undefined,
      curation_state: curation?.state || undefined,
      materials_state: materials?.state || undefined,
      production_status: productionStatus,
      production_complete:
        artifact.production_complete ||
        (productionStatus.total > 0 &&
          productionStatus.completed === productionStatus.total),
      profiles: profiles.find((profile) => profile.id === artifact.created_by) || null,
    };
  });
}

export async function loadArtifactsPageData(options?: {
  activeOrganizationId?: string | null;
  onlyCurrentUser?: boolean;
}) {
  // La membresía y el rol vigentes del actor se resuelven en servidor antes de
  // cualquier consulta; sin ellos no hay listado ni consulta sin organización.
  const tenant = options?.activeOrganizationId
    ? await resolveTenantContextByOrganizationId(options.activeOrganizationId)
    : await resolveActiveTenantContext();
  if (!tenant || !normalizePlatformRole(tenant.platformRole)) {
    return { currentUserId: null, artifactsWithProfiles: [] };
  }
  const currentUserId = tenant.userId;
  const supabase = await createClient();

  let query = supabase
    .from("artifacts")
    .select(ARTIFACTS_LIST_SELECT)
    .eq("organization_id", tenant.organizationId)
    .order("created_at", { ascending: false });

  if (options?.onlyCurrentUser) {
    query = query.eq("created_by", currentUserId);
  }

  const { data: artifactsData } = await query;
  const artifacts = ((artifactsData as ArtifactRow[] | null) || []).filter(
    (artifact) => !isStandaloneAssemblyArtifact(artifact),
  );

  const userIds = [...new Set(artifacts.map((artifact) => artifact.created_by))];
  let profiles: ProfileRow[] = [];

  if (userIds.length > 0) {
    const { data } = await supabase
      .from("profiles")
      .select("id, username, email")
      .in("id", userIds);
    profiles = (data as ProfileRow[] | null) || [];
  }

  const artifactIds = artifacts.map((artifact) => artifact.id);
  let productionStatusMap: Record<string, { total: number; completed: number }> = {};

  if (artifactIds.length > 0) {
    const { data: materials } = await supabase
      .from("materials")
      .select(`
        artifact_id,
        material_lessons (
          material_components (
            id,
            type,
            iteration_number,
            assets
          )
        )
      `)
      .in("artifact_id", artifactIds);

    productionStatusMap = buildProductionStatusMap(
      (materials as MaterialsRow[] | null) || [],
    );
  }

  return {
    currentUserId,
    artifactsWithProfiles: mergeArtifactsWithProfiles(
      artifacts,
      profiles,
      productionStatusMap,
    ),
  };
}
