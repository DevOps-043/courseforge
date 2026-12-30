import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { load } from '../../../app/login/__tests__/source-test-loader';

test('Organización global: ausencia, tenant ajeno o indisponibilidad son null sin modificar sesión', async () => {
  let cookie: string | undefined = undefined;
  let tenant: {userId:string; organizationId:string} | null = null;
  let failed = false;
  const {resolveWorkflowLayoutOrganization: resolve} = load<{resolveWorkflowLayoutOrganization: (id:string)=>Promise<string|null>}>(
    'src/shared/notifications/workflow-layout-identity.server.ts', {
      'next/headers': {cookies:async()=>({get:()=>cookie?{value:cookie}:undefined})},
      '@/lib/server/tenant-context': {resolveTenantContextByOrganizationId:async()=>{if(failed)throw new Error('Autoridad no disponible');return tenant;}},
    });
  assert.equal(await resolve('u'),null);
  cookie='a'; assert.equal(await resolve('u'),null);
  tenant={userId:'otro',organizationId:'a'}; assert.equal(await resolve('u'),null);
  tenant={userId:'u',organizationId:'a'}; assert.equal(await resolve('u'),'a');
  failed=true; assert.equal(await resolve('u'),null);
});

test('Los seis layouts entregan contexto del servidor y platform sigue fuera de v1', () => {
  for (const area of ['admin','architect','builder']) for(const tenant of [false,true]) {
    const file=path.resolve(`src/app/${tenant?'[empresaSlug]/':''}${area}/layout.tsx`);
    const source=readFileSync(file,'utf8');
    assert.equal((source.match(/<WorkflowIdentityBoundary /g)||[]).length,1);
    assert.ok(source.includes(tenant
      ? 'userId={tenant.userId} organizationId={tenant.organizationId}'
      : 'userId={userId} organizationId={workflowOrganizationId}'));
    if(!tenant)assert.ok(source.includes('await resolveWorkflowLayoutOrganization(userId)'));
  }
  assert.equal(readFileSync(path.resolve('src/app/platform/layout.tsx'),'utf8').includes('WorkflowIdentityBoundary'),false);
});
