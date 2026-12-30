import { cookies } from 'next/headers';
import { resolveTenantContextByOrganizationId } from '@/lib/server/tenant-context';

/** La ausencia o indisponibilidad del tenant no impide abrir el espacio global. */
export async function resolveWorkflowLayoutOrganization(userId: string): Promise<string | null> {
  try {
    const organizationId = (await cookies()).get('cf_active_org')?.value;
    if (!organizationId) return null;
    const tenant = await resolveTenantContextByOrganizationId(organizationId);
    return tenant?.userId === userId ? tenant.organizationId : null;
  } catch {
    return null;
  }
}
