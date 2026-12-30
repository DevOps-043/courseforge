import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getWorkflowIdentitySnapshot, isCurrentWorkflowContext, registerWorkflowIdentityBoundary } from '../workflow-identity';

test('La frontera conserva contexto al desmontar, oculta sin fronteras y rechaza otro usuario o tenant', () => {
  assert.equal(getWorkflowIdentitySnapshot(), null);
  const unmountAdmin = registerWorkflowIdentityBoundary({userId:'u1',organizationId:'a'});
  const a = getWorkflowIdentitySnapshot();
  const unmountArchitect = registerWorkflowIdentityBoundary({userId:'u1',organizationId:'a'});
  unmountAdmin();
  assert.equal(getWorkflowIdentitySnapshot(), a);
  unmountArchitect();
  assert.equal(getWorkflowIdentitySnapshot(), null);
  assert.equal(isCurrentWorkflowContext(a), false);
  const remount = registerWorkflowIdentityBoundary({userId:'u1',organizationId:'a'});
  assert.equal(getWorkflowIdentitySnapshot(), a);
  const switchTenant = registerWorkflowIdentityBoundary({userId:'u1',organizationId:'b'});
  assert.equal(isCurrentWorkflowContext(a), false);
  remount();
  assert.equal(getWorkflowIdentitySnapshot()?.organizationId, 'b');
  switchTenant();
  const login = registerWorkflowIdentityBoundary({userId:'u2',organizationId:null});
  assert.equal(getWorkflowIdentitySnapshot()?.organizationId, null);
  assert.equal(isCurrentWorkflowContext(a), false);
  login();
});
