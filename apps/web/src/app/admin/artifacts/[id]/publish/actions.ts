"use server";

import { getAuthorizedArtifactAdminForTenant } from "@/lib/server/artifact-action-auth";
import { resolveActiveTenantContext } from "@/lib/server/tenant-context";
import { readPublicationVideoLessons } from "@/domains/publication/publication-data.server";
import type { PublicationVideoLesson } from "@/domains/publication/types/publication.types";

export async function refreshProductionVideos(artifactId: string) {
    const tenant = await resolveActiveTenantContext();
    if (!tenant) {
        return {
            success: false as const,
            error: "Empresa no válida o no autorizada.",
            lessons: [] as PublicationVideoLesson[],
        };
    }
    const authorized = await getAuthorizedArtifactAdminForTenant(artifactId, tenant);
    if (!authorized) {
        return {
            success: false as const,
            error: "No autorizado para consultar este artefacto.",
            lessons: [] as PublicationVideoLesson[],
        };
    }
    return readPublicationVideoLessons(authorized.admin, artifactId, tenant.organizationId);
}
