type ProgressRun = { id: string; status: string; expected_revision: number } | null;
type ProgressState = { revision: number; run: ProgressRun };

/** Respuesta de la vista ligera de progreso que el cliente acepta para el curso activo. */
export function isDeliveryProgressFor(result: unknown, artifactId: string): result is ProgressState & { view: "progress"; artifactId: string } {
  if (!result || typeof result !== "object") return false;
  const value = result as Record<string, unknown>;
  return value.view === "progress" && value.artifactId === artifactId && typeof value.revision === "number";
}

/**
 * Decide si el sondeo ligero basta o hay que recargar el snapshot completo:
 * cambió el contenido confirmado, cambió la ejecución o esta dejó de estar en cola o en curso.
 */
export function deliveryProgressNeedsReload(current: ProgressState, progress: ProgressState) {
  if (progress.revision !== current.revision) return true;
  if (!progress.run || !current.run || progress.run.id !== current.run.id) return true;
  if (progress.run.status !== "QUEUED" && progress.run.status !== "RUNNING") return true;
  // Una unidad confirmada entre las dos lecturas del servidor deja la revisión atrasada.
  return progress.run.expected_revision > progress.revision;
}
