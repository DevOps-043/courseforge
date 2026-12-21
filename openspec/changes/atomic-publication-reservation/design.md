# Diseño

## Evidencia

Se reprodujeron ambos órdenes con las migraciones de `publication_requests`
y el outbox en PGlite. El guardado incondicional posterior al encolado deja
`DRAFT/QUEUED` y `claim_publication_outbox` devuelve cero filas. En el orden
guardado READY → reserva con lectura anterior, el slug visible es distinto del
slug reservado. Se usan fixtures sintéticas y las sentencias de escritura de
los adaptadores anteriores; no se constató una carrera en producción.

## Invariantes y transacciones

- `draft_revision` representa los campos editables, el retorno a DRAFT/READY y
  las marcas de vigencia del contenido. El trigger lo incrementa ante cambios,
  también si el escritor es la sincronización de videos de producción.
- `save_publication_draft` y `reserve_publication_outbox` son invoker con
  ejecución exclusiva de servidor. Ambas verifican pertenencia, bloquean el
  artefacto y después la solicitud, en ese orden. No se realiza I/O externo bajo
  esos locks. La primera actualización de una fila existente evita disparar
  triggers de INSERT de temario sobre un candidato que ya tiene sello vigente.
- Si cambia el borrador antes de reservar, el CAS devuelve `STALE`. Si la cola
  gana, el guardado devuelve `IN_PROGRESS`; una recepción de Academy en decisión
  pendiente devuelve `RECEIVED`. No se cambia el payload, identidad ni hash de
  una ejecución activa. El worker conserva claim, heartbeat, finalización y
  liberación explícita por aprobación vencida. La sincronización automática de
  videos conserva el borrador reservado hasta que concluya la ejecución; sus
  cambios posteriores se pueden reconciliar en el formulario de publicación.
- Se conserva la revisión híbrida monotónica, el hash, el UUID de publicación,
  la clave idempotente, el reinicio de intento híbrido y la comparación de
  `updated_at`. Ambos recorridos toman sus revisiones del mismo borrador leído.
  Cuando la segunda lectura híbrida detecta cambio, rechaza antes de negociar.
- Los roles de navegador conservan SELECT bajo las políticas existentes. Se
  retiran escrituras directas y se añaden restricciones RLS; los consumidores
  de escritura encontrados son las rutas y los servicios de servidor.

Los adaptadores HTTP conservan 403/404 y devuelven 409 al cambiar el borrador o
estar bloqueado. La reserva concurrente vigente devuelve 202 de manera idempotente;
solo `QUEUED` provoca despacho. Se conserva la reconciliación del outbox tras un
fallo de transporte.

## Compatibilidad y recuperación

La migración añade un contador con default constante, funciones y políticas;
no reescribe el payload histórico. Los guards de fuentes y de temario siguen
presentes. Los marcados de vigencia siguen posibles mientras un worker está activo.
Una fila histórica DRAFT/QUEUED se bloquea ante edición o reserva para evitar
reactivarla silenciosamente. El postflight debe inventariar estas filas sin
publicarlas ni borrarlas y reconciliar los posibles efectos externos por ID.

Aplicar la migración antes del código que consume las nuevas RPC, coordinando el
rollout de publicación para que la versión anterior no siga reservando sin CAS.
Verificar los escritores externos autorizados antes de restringir permisos.
Revertir la aplicación requiere conservar la integridad y reconciliar las colas;
la retirada de los guards o la recuperación de una fila incoherente necesita una
corrección explícita, no un reenvío automático.

## Verificación

PGlite ejecuta las migraciones del contrato de publicación, las políticas RLS
y el guard de temario sobre una fixture. Se reproducen los dos órdenes de
interleaving y se verifican guardado, reserva, claim, rechazo, reintento,
republicación, invalidación y permisos. Las pruebas HTTP cargan rutas y adaptadores
reales con base de datos y proveedor simulados. La ejecución en dos conexiones
independientes y la aceptación del esquema Supabase desplegado siguen pendientes
de un entorno PostgreSQL descartable con ese alcance.
