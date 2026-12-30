'use client';

export interface WorkflowIdentity { readonly userId: string; readonly organizationId: string | null }
export interface WorkflowIdentityContext extends WorkflowIdentity { readonly generation: number }
const listeners = new Set<() => void>();
const boundaries = new Map<symbol, WorkflowIdentityContext>();
let current: WorkflowIdentityContext | null = null;
let generation = 0;
let snapshot: WorkflowIdentityContext | null = null;

const sameIdentity = (a: WorkflowIdentity | null, b: WorkflowIdentity) =>
  a?.userId === b.userId && a.organizationId === b.organizationId;

function publish() {
  const next = current && [...boundaries.values()].some(value => value === current) ? current : null;
  if (next === snapshot) return;
  snapshot = next;
  listeners.forEach(listener => listener());
}

export function setWorkflowIdentity(identity: WorkflowIdentity) {
  if (!sameIdentity(current, identity)) {
    current = Object.freeze({ ...identity, generation: ++generation });
  }
  publish();
}

/** El desmontaje nunca restaura una identidad anterior que aún estuviera montada. */
export function registerWorkflowIdentityBoundary(identity: WorkflowIdentity) {
  setWorkflowIdentity(identity);
  const token = Symbol();
  boundaries.set(token, current!);
  publish();
  return () => { boundaries.delete(token); publish(); };
}

export const getWorkflowIdentitySnapshot = () => snapshot;
export const getWorkflowIdentityGeneration = () => generation;
export const getServerWorkflowIdentitySnapshot = () => null;
export function subscribeWorkflowIdentity(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}

export function isCurrentWorkflowContext(context: WorkflowIdentityContext | null): context is WorkflowIdentityContext {
  return Boolean(snapshot && context && sameIdentity(snapshot, context) && snapshot.generation === context.generation);
}
