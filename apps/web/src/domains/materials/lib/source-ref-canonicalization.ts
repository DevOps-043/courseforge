interface ReferencedSource {
  id: string;
  source_ref?: string | null;
}

/**
 * Cada fuente llega al modelo con dos identificadores: `id` y `source_ref`
 * (`document:<id>` o la URL). El contrato de `source_refs_used` exige `id`, pero el
 * nombre del campo invita a devolver `source_ref`. Ambos designan la misma fuente, así
 * que se normalizan a `id`. Un `source_ref` compartido por varias fuentes es ambiguo y
 * se trata como desconocido; nunca se adivina a cuál se refiere.
 */
export function canonicalizeSourceRefs(sources: readonly ReferencedSource[], refs: readonly string[]) {
  const ids = new Set(sources.map((source) => source.id));
  const idsByRef = new Map<string, string[]>();
  for (const source of sources) {
    const ref = source.source_ref?.trim();
    if (ref) idsByRef.set(ref, [...(idsByRef.get(ref) || []), source.id]);
  }
  const canonical: string[] = [];
  const unknown: string[] = [];
  for (const raw of refs) {
    const ref = raw.trim();
    const byRef = idsByRef.get(ref);
    const id = ids.has(ref) ? ref : byRef?.length === 1 ? byRef[0] : undefined;
    if (!id) unknown.push(raw);
    else if (!canonical.includes(id)) canonical.push(id);
  }
  return { refs: canonical, unknown };
}

/** Mensaje de corrección para el modelo; nombra las referencias rechazadas, recortadas. */
export function unknownSourceRefsMessage(unknown: readonly string[]) {
  const sample = unknown.slice(0, 3).map((ref) => JSON.stringify(ref.slice(0, 80))).join(", ");
  return `UNKNOWN_SOURCE_REFS: ${sample} no corresponde a ninguna fuente recibida. En source_refs_used usa únicamente el valor del campo "id" de las fuentes de DATOS DE ENTRADA.`;
}
