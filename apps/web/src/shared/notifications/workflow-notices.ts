'use client';

import { getWorkflowIdentityGeneration, getWorkflowIdentitySnapshot, isCurrentWorkflowContext, subscribeWorkflowIdentity } from './workflow-identity';
import { UNCONFIRMED_WORKFLOW_MESSAGE, workflowOccurrenceKey, type WorkflowFailure, type WorkflowIdentityContext, type WorkflowNotice } from './workflow-notice.types';
export { workflowOccurrenceKey } from './workflow-notice.types';

interface Occurrence { attempt?: string; closed: boolean; notice: WorkflowNotice }
const occurrences = new Map<string, Occurrence>();
const listeners = new Set<() => void>();
const additions = new Set<(notice: WorkflowNotice) => void>();
const empty: readonly WorkflowNotice[] = Object.freeze([]);
let snapshot = empty;
let serial = 0;
let generation = getWorkflowIdentityGeneration();

function publish() {
  const next = getWorkflowIdentitySnapshot()
    ? [...occurrences.values()].filter(item => !item.closed).map(item => item.notice) : [];
  if (snapshot.length === next.length && snapshot.every((item, i) => item === next[i])) return;
  snapshot = next.length ? Object.freeze(next) : empty;
  listeners.forEach(listener => listener());
}
subscribeWorkflowIdentity(() => {
  const nextGeneration = getWorkflowIdentityGeneration();
  if (generation !== nextGeneration) { occurrences.clear(); generation = nextGeneration; }
  publish();
});

export const getWorkflowNoticesSnapshot = () => snapshot;
export const getServerWorkflowNoticesSnapshot = () => empty;
export function subscribeWorkflowNotices(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
export function subscribeWorkflowNoticeAdditions(listener: (notice: WorkflowNotice) => void) {
  additions.add(listener);
  return () => { additions.delete(listener); };
}

/** Solo texto proyectado por el consumidor; nunca serializar errores/objetos. */
export function reportWorkflowFailure(value: WorkflowFailure, context: WorkflowIdentityContext | null): string | null {
  if (!isCurrentWorkflowContext(context)) return null;
  if (!['failure', 'unconfirmed'].includes(value.kind) ||
      ![value.flow, value.operation, value.resource?.type, value.resource?.id, value.resource?.title].every(item => typeof item === 'string' && item.trim()) ||
      (value.message !== undefined && typeof value.message !== 'string') ||
      (value.reference !== undefined && typeof value.reference !== 'string') ||
      (value.attempt !== undefined && typeof value.attempt !== 'string')) return null;
  const key = workflowOccurrenceKey(value);
  const previous = occurrences.get(key);
  if (previous && previous.attempt === value.attempt) {
    if (!previous.closed) {
      previous.notice = Object.freeze({ ...previous.notice, count: previous.notice.count + 1 });
      publish();
    }
    return key;
  }
  const message = value.kind === 'unconfirmed' ? UNCONFIRMED_WORKFLOW_MESSAGE : value.message?.trim();
  if (!message) return null;
  const notice: WorkflowNotice = Object.freeze({
    key, flow: value.flow, operation: value.operation, kind: value.kind, message,
    resource: Object.freeze({ ...value.resource }), reference: value.reference,
    attempt: value.attempt, count: 1, serial: ++serial,
  });
  occurrences.set(key, { attempt: value.attempt, closed: false, notice });
  publish();
  additions.forEach(listener => listener(notice));
  return key;
}

/** El contexto y attempt opcionales protegen resoluciones tardías de consumidores asíncronos. */
export function resolveWorkflowOccurrence(key: string, context = getWorkflowIdentitySnapshot(), attempt?: string) {
  if (!isCurrentWorkflowContext(context)) return;
  const existing = occurrences.get(key);
  if (attempt !== undefined && existing?.attempt !== attempt) return;
  occurrences.delete(key);
  publish();
}
export function dismissWorkflowNotice(key: string) {
  const item = occurrences.get(key);
  if (item) { item.closed = true; publish(); }
}
export function dismissAllWorkflowNotices() {
  occurrences.forEach(item => { item.closed = true; });
  publish();
}
