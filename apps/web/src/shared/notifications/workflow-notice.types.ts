import type { WorkflowIdentityContext } from './workflow-identity';

export interface WorkflowFailure {
  readonly flow: string;
  readonly operation: string;
  readonly kind: 'failure' | 'unconfirmed';
  readonly message?: string;
  readonly resource: { readonly type: string; readonly id: string; readonly title: string };
  readonly reference?: string;
  readonly attempt?: string;
}
export interface WorkflowNotice extends Omit<WorkflowFailure, 'message'> {
  readonly key: string;
  readonly message: string;
  readonly count: number;
  readonly serial: number;
}
export type { WorkflowIdentityContext };
export const UNCONFIRMED_WORKFLOW_MESSAGE = 'No pudimos confirmar el resultado. Consulta el estado antes de repetir la operación.';
export function workflowOccurrenceKey(value: Pick<WorkflowFailure, 'flow' | 'operation' | 'resource'>): string {
  return JSON.stringify([value.flow, value.operation, value.resource.type, value.resource.id]);
}
