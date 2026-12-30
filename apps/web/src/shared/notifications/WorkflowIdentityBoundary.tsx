'use client';

import { useLayoutEffect } from 'react';
import { registerWorkflowIdentityBoundary, type WorkflowIdentity } from './workflow-identity';

/** Contexto de presentación recibido del servidor; no autoriza operaciones. */
export function WorkflowIdentityBoundary({ userId, organizationId }: WorkflowIdentity) {
  useLayoutEffect(() => registerWorkflowIdentityBoundary({ userId, organizationId }), [userId, organizationId]);
  return null;
}
