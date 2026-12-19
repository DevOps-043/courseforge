const CODE_PATTERN = /^[A-Z0-9_]{1,64}$/i;
const REASON_PATTERN = /^[A-Z][A-Z0-9_]{2,63}$/;

/**
 * Resume un fallo para logs operativos. Omite mensajes y detalles libres porque
 * los errores de Supabase o del proveedor pueden incluir contenido del curso.
 * Solo conserva el nombre, el código y un motivo cuando el mensaje es un código
 * de dominio o SQL, como DELIVERY_STALE_RUN.
 */
export function deliveryFailureSummary(error: unknown) {
  const record = typeof error === "object" && error !== null ? error as Record<string, unknown> : {};
  const name = typeof record.name === "string" && record.name ? record.name.slice(0, 64) : "Error";
  const code = typeof record.code === "string" && CODE_PATTERN.test(record.code) ? record.code : undefined;
  const reason = typeof record.message === "string" && REASON_PATTERN.test(record.message) ? record.message : undefined;
  return { name, ...(code ? { code } : {}), ...(reason ? { reason } : {}) };
}
