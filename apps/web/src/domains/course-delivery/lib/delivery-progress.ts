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

type SnapshotLike = { workspace: { artifact_id: string; revision: number }; run: ProgressRun };
export const DELIVERY_READ_ERROR = "No se pudo consultar la impartición. Vuelve a intentarlo.";
/** Qué debe hacer el panel con una respuesta vigente del GET de impartición. */
export type DeliveryReadOutcome =
  | { kind: "error"; message: string }
  | { kind: "reload" }
  | { kind: "run"; run: ProgressRun }
  | { kind: "snapshot"; keepSettings: boolean };

/**
 * Interpreta una respuesta ya vigente (no obsoleta) sin efectos: el hook solo aplica el resultado.
 * En modo progreso acepta también el snapshot completo de un servidor anterior.
 */
export function interpretDeliveryRead(input: { ok: boolean; result: unknown; artifactId: string; progress: boolean; previous: SnapshotLike | null }): DeliveryReadOutcome {
  const { ok, result, artifactId, progress, previous } = input;
  const body = result && typeof result === "object" ? result as { message?: unknown; workspace?: { artifact_id?: unknown } } : null;
  const lightweight = progress && isDeliveryProgressFor(result, artifactId);
  if (!ok || (!lightweight && body?.workspace?.artifact_id !== artifactId)) {
    return { kind: "error", message: !ok && typeof body?.message === "string" && body.message ? body.message : DELIVERY_READ_ERROR };
  }
  if (lightweight) {
    if (!previous || previous.workspace.artifact_id !== artifactId
      || deliveryProgressNeedsReload({ revision: previous.workspace.revision, run: previous.run }, result)) return { kind: "reload" };
    return { kind: "run", run: result.run };
  }
  // Un servidor anterior (despliegue escalonado o rollback) ignora view=progress y devuelve el snapshot completo.
  return { kind: "snapshot", keepSettings: progress };
}
