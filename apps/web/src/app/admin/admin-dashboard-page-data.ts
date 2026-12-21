import { createClient } from "@/utils/supabase/server";
import { normalizePlatformRole } from "@/utils/auth/platform-role";
import { resolveActiveTenantContext } from "@/lib/server/tenant-context";
import { getAdminDashboardData } from "@/domains/admin-dashboard/dashboard-data";

// Panel del portal heredado: solo muestra métricas de la organización activa
// verificada en servidor. Sin membresía y rol vigentes no consulta nada y nunca
// agrega datos de toda la plataforma.
export async function loadLegacyAdminDashboard(basePath: string) {
  const tenant = await resolveActiveTenantContext();
  if (!tenant || !normalizePlatformRole(tenant.platformRole)) return null;

  const supabase = await createClient();
  const { count: totalUsers } = await supabase
    .from("profiles")
    .select("id", { count: "exact", head: true })
    .eq("organization_id", tenant.organizationId);

  return getAdminDashboardData({
    supabase,
    organizationId: tenant.organizationId,
    basePath,
    activeUsers: totalUsers ?? 0,
  });
}
