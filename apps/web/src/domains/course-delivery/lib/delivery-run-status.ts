/**
 * Estados que ocupan el índice course_delivery_one_active_run: bloquean nuevas
 * reservas y aprobaciones, y son los únicos que admiten cancelación.
 */
export const ACTIVE_DELIVERY_RUN_STATUSES = ["QUEUED", "RUNNING", "PAUSED", "FAILED"] as const;

export function isActiveDeliveryRun(status: string) {
  return (ACTIVE_DELIVERY_RUN_STATUSES as readonly string[]).includes(status);
}
