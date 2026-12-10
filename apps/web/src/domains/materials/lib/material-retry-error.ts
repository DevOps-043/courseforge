/** Diagnóstico público estable; nunca devuelve mensajes SQL ni datos del proveedor. */
export function materialRetryFailure(error: { code?: string; message?: string } | null | undefined) {
  if (error?.message?.includes("MATERIAL_RETRY_CAPACITY")) {
    return { code: "MAT-RETRY-CAPACITY", status: 409,
      message: "Hay dos lecciones activas. Puedes reintentar en cuanto termine una, sin esperar al resto de la tanda." };
  }
  if (error?.message?.includes("MATERIAL_RETRY_CONFLICT")) {
    return { code: "MAT-RETRY-CONFLICT", status: 409,
      message: "La lección o el paquete cambiaron, están en validación o ya no admiten este reintento. Actualiza el estado y revisa los intentos disponibles. Referencia: MAT-RETRY-CONFLICT." };
  }
  if (error?.code === "42883" || error?.code === "PGRST202") {
    return { code: "MAT-RETRY-SCHEMA", status: 503,
      message: "La operación de corrección no está disponible. Contacta a soporte con la referencia MAT-RETRY-SCHEMA." };
  }
  return { code: "MAT-RETRY-UNAVAILABLE", status: 503,
    message: "No se pudo confirmar la operación de corrección. Actualiza el estado antes de volver a intentarlo. Si persiste, contacta a soporte con la referencia MAT-RETRY-UNAVAILABLE." };
}
