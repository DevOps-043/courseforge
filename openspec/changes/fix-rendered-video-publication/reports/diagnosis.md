# Diagnóstico del MP4 pendiente de integridad

Seguimiento posterior al push: [contrato del evento programado y bloqueo de acceso](followup-scheduled-contract.md).

Caso: artefacto `8d35b434-2115-4b08-8b12-ad684789942c`, lección 1.2,
referencia `04ca87bc-79af-4f66-b573-cac72921152a`.

## Evidencia real, consultada en modo lectura

Se utilizó la sesión existente de Chrome con Architect y el Table Editor de
Supabase. No se ejecutó SQL, no se guardó ningún formulario ni se leyó `.env`.

- Publicar muestra exactamente el error y referencia reportados. El enlace
  seleccionado corresponde a solicitud `05c50cf7-a2db-4bf6-91ff-ef79bbcb88f1`
  y componente `764469ab-9a73-457d-a7c9-6370f55986f9`.
- Filtrar production_assets por esa URL exacta devuelve **una sola fila**:
  asset `9e50f714-f0f0-431f-96a7-555ff2463fb4`, job
  `8a844354-5ea7-4f82-902a-8b5d9aa78e1f`. Tenant, artefacto y componente
  coinciden. Es FINAL_VIDEO/hyperframes, video/mp4, 21 730 520 bytes, 518 segundos,
  READY_FOR_QA, bucket production-videos y ruta cloud canónica con prefijo bucket.
- checksum está vacío. Los metadatos contienen imported_at, import_protocol
  tus-resumable, render_request_id y provider_render_id; **no contienen
  integrity_method**. Importado el 12 de diciembre a las 15:48 de Ciudad de
  México (21:48 UTC).
- Filtrar private.hyperframes_video_integrity_jobs por esa solicitud devuelve
  trabajo `933aeed9-7841-46ad-9a57-2a8b3cca3665`, PENDING, **0 intentos**,
  next_attempt_at igual al momento de importación.

Esto confirma registro de Storage y encolado de integridad, sin consumo todavía.
No es un fallo de unicidad. La ruta real es cloud; el defecto de reconocimiento
CONTROLLED encontrado en exploración no explica el caso y no integra el parche.

## Flujo y condición exacta del rechazo

1. La finalización de importación TUS registra el asset y completa la solicitud
   (20260821160000_durable_hyperframes_render_orchestration.sql y migraciones
   posteriores). El trigger de 20260930120000_queue_hyperframes_video_integrity.sql
   encola integridad. La fila real acredita que esa parte ocurrió.
2. video-integrity.worker.ts hace claim con lease y llama a
   verifyImportedHyperframesVideo. Valida solicitud/job/revisión, tenant, ruta,
   MIME y tamaño, lee Storage por URL firmada y mide SHA-256. El RPC
   record_hyperframes_final_video_checksum persiste checksum y método verificado;
   terminar el trabajo no concede aprobación QA.
3. Antes del arreglo solo existía start:video-integrity-worker en apps/api,
   un proceso independiente con habilitación explícita. No había consumidor ni
   despacho de esa cola en apps/web/netlify/functions. El caso no muestra ningún
   claim. No se inspeccionaron logs del host independiente para determinar si
   estaba apagado, no desplegado, deshabilitado o fallaba al arrancar.
4. El lector durable hidrata final_video_url; Publicar usa el mapeo guardado
   primero y auto_video_url después. createHybridPublicationFileResolver intenta
   aprobación local y luego la excepción para FINAL_VIDEO MP4 interno.
   READY_FOR_QA no entra por estados aprobados. La consulta interna excluye
   checksum nulo y el helper exige integrity_method. El asset incumple ambas
   condiciones y emite el mensaje observado. Relajar esos filtros permitiría
   publicar bytes sin verificar y no corrige la causa.
5. YouTube/Vimeo resuelven proveedor e ID antes de consultar archivos; no pasan
   por esta cola ni requieren evidencia de Storage. Las regresiones cubren
   ambos proveedores y referencias inválidas.

No se confirma una carrera entre escrituras de finalización: se observa trabajo
sin consumir, no un intento fallido o evidencia parcialmente persistida por el
worker. Existe una ventana normal entre importación e integridad; publicación
debe seguir rechazando el video durante esa ventana.

## Corrección general

- video-integrity-reconcile despacha cada dos minutos un background firmado al
  origen inmutable del despliegue, con timeout de diez segundos y sin redirects.
  Usa el helper schedule del formato v1: se comprobó con el empaquetador instalado
  que un export config.schedule junto a un handler v1 no registra el cron.
- video-integrity-background verifica firma/nonce y payload antes del trabajo.
  Ambos respetan HYPERFRAMES_VIDEO_INTEGRITY_WORKER_ENABLED=true, habilitación
  explícita ya usada por el worker independiente.
- Reutiliza el consumidor existente: un claim por ejecución, SKIP LOCKED,
  lease de 30 minutos, cinco intentos y backoff SQL. Ejecuciones solapadas o el
  worker independiente no adquieren el mismo lease vigente.
- Propaga AbortSignal al verificador con límite de 13 minutos para liberar el
  intento como recuperable antes del máximo background. Si muere el proceso,
  conserva la recuperación existente por expiración del lease.
- No cambia validación de publicación, aprobación, unicidad, integridad,
  aislamiento ni conformidad. No hay excepciones por ID ni migraciones.

## Recuperación y límites

Parche local; no se desplegó ni activó en producción. Tras el despliegue
autorizado, habilitar el consumidor con la variable existente en Functions, o
ejecutar el worker independiente autorizado. El trabajo ya está PENDING:
**no requiere backfill ni editar checksum/QA**. Comprobar SUCCEEDED, checksum de
64 caracteres y método storage-stream-sha256-v1 antes de reintentar publicación.
Si hubo resultado incierto, reconciliar primero su estado para evitar duplicados.

Un ACK de background solo confirma despacho, no verificación: revisar logs
video.integridad.reconcile/video.integridad.background y estado durable. La
activación necesita migraciones de integridad/firma/nonce existentes,
credenciales de servicio y origen de deploy capturado. No se consultó su
configuración secreta ni se verificó ejecución real del nuevo background.
Un trabajo cada dos minutos permite aproximadamente siete lecturas de 13 minutos
solapadas; validar capacidad y egress en el piloto. Deshabilitar la variable
detiene nuevos claims y conserva cola/evidencia; no cancela trabajo ya iniciado.

Hallazgo separado: la excepción interna solo reconoce la ruta cloud, aunque
CONTROLLED usa otro formato. Se reprodujo con fixture, pero no corresponde al
asset afectado y requiere un cambio separado.

## Revisión del cambio

Revisión propia con la skill adversarial-review, sin afirmar independencia:
la solicitud HTTP no permite elegir tenant, asset o ruta; solo dispara un claim
de la cola protegida. Firma, expiración y nonce usan el guard existente. El
verificador conserva comprobaciones de linaje y bytes. El ACK no marca la cola
como completada y un fallo al terminar no reescribe éxito como fallo. El cron y
el modo background se verifican mediante empaquetado real en las regresiones.
Se preservaron cambios ajenos de SofLIA Hub y no se crearon commits ni pushes.

## Verificaciones ejecutadas

- `npm run verify:pr`: código 0. Incluye adaptadores, arnés, enlaces,
  OpenSpec estricto (78 elementos), 39 pruebas del arnés y verify de producto.
- Dentro de verify: lint sin errores ni diferencias con sus 558 avisos de
  baseline; typecheck, ciclos, tooling, versiones de migraciones, branding,
  seguridad, audio y coverage-gaps exitosos.
- `npm run test:video-integrity-dispatch`: 27 comprobaciones exitosas:
  tres de handlers, una de empaquetado, nueve de worker y catorce de verificador.
  Incluye cancelación, fallos de linaje/autoridad, MIME, bytes truncados,
  sobrescritura, firma/nonce mediante el guard inyectado y habilitación.
- `npm run test:course-delivery`: 125/125. Regresión nueva: asset sin checksum
  ni método verificado rechazado; tras representar la escritura del worker,
  se prepara y transfiere sin aprobar QA. Conserva YouTube, Vimeo, rechazos de
  procedencia, adjuntos y bytes alterados.
- Empaquetado local real de las dos funciones con zip-it-and-ship-it instalado:
  confirma cron, modo background y dependencia del verificador de apps/api.
- `git diff --check`: exitoso.

Las pruebas con HTTP local y subprocesos se ejecutaron fuera del sandbox: dentro
falló la prueba preexistente de carga TUS en 127.0.0.1 y fuera pasó. No se
relajaron aserciones. Los logs temporales permanecen en .tmp/rendered-video-verify-pr.log
y .tmp/rendered-video-dispatch-test.log, ignorados por Git. No equivalen a una
publicación real ni al despliegue del cron. Build completo de Next.js y prueba
del nuevo background contra producción no ejecutados.
