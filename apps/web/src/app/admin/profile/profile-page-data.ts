import type { SupabaseClient } from "@supabase/supabase-js";
import { resolveActiveTenantContext, resolveTenantContextByOrganizationId } from "@/lib/server/tenant-context";

// Cuenta los cursos propios solo dentro de una organización cuya membresía
// vigente pertenece al mismo actor autenticado; sin ella el conteo es cero.
export async function countOwnArtifactsInVerifiedOrganization(
  supabase: SupabaseClient,
  userId: string,
  organizationId?: string | null,
) {
  const tenant = organizationId
    ? await resolveTenantContextByOrganizationId(organizationId)
    : await resolveActiveTenantContext();
  if (!tenant || tenant.userId !== userId) return 0;

  const { count } = await supabase
    .from("artifacts")
    .select("id", { count: "exact", head: true })
    .eq("created_by", userId)
    .eq("organization_id", tenant.organizationId);
  return count || 0;
}
