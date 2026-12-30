import { WorkflowIdentityBoundary } from '@/shared/notifications/WorkflowIdentityBoundary';
import { resolveWorkflowLayoutOrganization } from '@/shared/notifications/workflow-layout-identity.server';
import { redirect } from 'next/navigation';
import { createClient } from '@/utils/supabase/server';
import { getAuthBridgeUser } from '@/utils/auth/session';
import { logoutAction } from '../login/actions';
import AdminLayoutClient from './AdminLayoutClient';
import { getSupabaseServiceRoleKey, getSupabaseUrl } from '@/lib/server/env';
import { resolveSidebarProfile } from '@/components/layout/layout.types';
import { normalizePlatformRole } from '@/utils/auth/platform-role';
import { userHasPlatformPermission } from '@/lib/server/platform-authorization';
import { PLATFORM_PERMISSIONS } from '@/utils/auth/platform-permissions';

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const supabase = await createClient();

  // 1. Verificar Sesión - intentar GoTrue primero, luego Auth Bridge
  let { data: { user } } = await supabase.auth.getUser();

  let bridgeUser = null;
  if (!user) {
    bridgeUser = await getAuthBridgeUser();
    if (!bridgeUser) {
      redirect('/login');
    }
  }

  const userId = user?.id || bridgeUser?.id;
  const userEmail = user?.email || bridgeUser?.email;

  // 2. Verificar Rol de Admin local de SofLIA - Engine
  let { data: profile } = await supabase
    .from('profiles')
    .select('avatar_url, first_name, last_name_father, platform_role')
    .eq('id', userId)
    .single();

  // --- FALLBACK ROLE DETECTION ---
  // Si no pudimos leer el perfil con el cliente normal (puede pasar por RLS 
  // si el JWT aún no se propaga completamente), intentamos con el cliente admin.
  if (!profile) {
    const { createClient: createAdminClient } = await import('@supabase/supabase-js');
    const cfAdmin = createAdminClient(
      getSupabaseUrl(),
      getSupabaseServiceRoleKey(),
    );
    const { data: adminProfile } = await cfAdmin
      .from('profiles')
      .select('avatar_url, first_name, last_name_father, platform_role')
      .eq('id', userId)
      .single();
    
    if (adminProfile) {
      profile = adminProfile;
    }
  }

  const effectiveRole =
    normalizePlatformRole(bridgeUser?.platform_role) ||
    normalizePlatformRole(profile?.platform_role);
  const hasValidRole = ['ADMIN', 'ARQUITECTO', 'CONSTRUCTOR', 'SUPERADMIN'].includes(effectiveRole as string);

  if (!hasValidRole) {
    redirect('/login?error=unauthorized');
  }

  // Usar datos disponibles
  const displayProfile = {
    ...(resolveSidebarProfile(profile, bridgeUser) || {}),
    platform_role: effectiveRole,
  };
  const showPlatformMonitoring = await userHasPlatformPermission(
    PLATFORM_PERMISSIONS.AI_USAGE_READ,
  );

  if (!userId) redirect('/login');
  const workflowOrganizationId = await resolveWorkflowLayoutOrganization(userId);

  return (
    <AdminLayoutClient userEmail={userEmail} logoutAction={logoutAction} profile={displayProfile} showPlatformMonitoring={showPlatformMonitoring}>
      <WorkflowIdentityBoundary userId={userId} organizationId={workflowOrganizationId} />
      {children}
    </AdminLayoutClient>
  );
}
