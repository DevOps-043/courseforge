# Continuidad: puente Architect → Academy → Hub

Actualizado: 2026-11-28, America/Mexico_City.
Documento de traspaso del trabajo local; no acredita despliegue ni publicación v2.

## 1. Objetivo y estado exacto

El usuario pidió planificar y comenzar un puente que permita entregar un taller
híbrido completo desde Architect a Academy, aprobarlo allí y comprobar instructor
y participante en Hub, sin saltar validaciones ni introducir atajos de integridad.
Después pidió documentarlo para continuar en otro chat.

El contrato, la recepción idempotente, la custodia y el ámbito por organización
ya estaban en las ramas principales. Los cambios posteriores siguen en
los checkouts locales de los tres repositorios. Academy permite revisar,
aprobar, activar y programar una plantilla aprobada. Courseforge negocia
capacidad y encola el paquete v2. Hub distingue la preparación del instructor
de los documentos publicados al participante. El envío v2 permanece
deshabilitado por defecto. El taller elegido para el piloto es **Gestión del
tiempo y priorización de tareas**.

### Evidencia de aprobación local

- Migración de Academy `20261128120000_approve_hybrid_publication.sql`. Requiere
  las cuatro migraciones del receptor y del ámbito por organización. Confirmar
  el historial de la instancia mediante el preflight antes de aplicar SQL.
- La API de decisión usa la sesión de Academy y comprueba administración en la
  organización. La transacción revalida los permisos e instructor y serializa
  recepción y decisión por artefacto. Aprobación y rechazo son terminales.
- 26 pruebas dirigidas de recepción, decisión HTTP, ámbito tenant y PostgreSQL embebido
  (PGlite). Cubren rollback después de escrituras parciales, tenant
  ajeno, roles, reintento, rechazo, revisión obsoleta, slug ocupado, intercambio
  de posiciones y preservación de progreso y respuestas. El esquema aislado
  usa columnas y checks del snapshot e índices de orden únicos inmediatos.
- Las pruebas de PostgreSQL embebido verifican activación, programación con
  duración aprobada, rollback de aula y credenciales, reserva única y acceso
  a un adjunto por pertenencia al curso. La validación con Storage y Video SDK
  sigue pendiente en el entorno del piloto.

### Evidencia del emisor local

- Courseforge verifica aprobaciones y conserva el currículo completo y el
  orden explícito del recorrido. Solo las lecciones destinadas a Academy
  requieren video. Los archivos se acreditan por registro de Storage, SHA-256
  y propiedad del componente.
- Academy agrega `20261128121000_hybrid_publication_capabilities.sql` después
  de la aprobación. El endpoint verifica la firma, el revisor y el instructor.
  Se usaron respuestas sintéticas y PostgreSQL local, sin llamadas de emisión
  a una instancia compartida.
- Pasaron 106 pruebas de Courseforge y 15 de Academy para los cambios de
  preparación y negociación. La compuerta `npm run verify:pr` de Courseforge
  pasó fuera del sandbox de Windows, donde el arnés pudo crear su archivo
  temporal. El paquete portable conserva paridad con Academy.
- La cola guarda una intención estable, una revisión monotónica por artefacto,
  el actor, la huella y el paquete privado. El transporte comprueba bytes,
  confirma custodia y reconcilia el recibo y la decisión sin reenviar el curso.
  La interfaz distingue `RECEIVED`, `APPROVED` y `REJECTED`.
- Verificación de esta etapa: `npm run verify:pr` de Courseforge aprobó,
  incluidas 108 pruebas de entrega. Pasaron 31 pruebas dirigidas de Academy.
  La migración
  de Courseforge se ejecutó dos veces en PostgreSQL aislado. Se comprobaron
  el acceso legacy, el bloqueo de lectura y escritura v2 por el navegador,
  la invariancia del paquete en cola y la edición después de la decisión.
- Las confirmaciones en una instancia compartida y una transferencia con
  Storage real siguen pendientes. No se subieron cambios ni se activó
  `HYBRID_PUBLICATION_ENABLED`.

Lectura inicial:

1. `D:/Pulse Hub/SofLIA-HUB/AGENTS.md` y `docs/prompt_maestro.md` del mismo repo.
   Este último es un alias: leer completamente `docs/standards/engineering-practices.md`.
2. `AGENTS.md` y estándares del área de cada repositorio aplicable.
3. [Contexto del cambio](../context-pack.md), [propuesta](../proposal.md),
   [diseño](../design.md), [tareas](../tasks.md) y
   [resultados del primer incremento](first-increment.md) y
   [resultados del segundo incremento](second-increment.md) y
   [recepción HTTP](third-increment.md) y
   [diagnóstico del bloqueo](publication-blocker.md).
4. [Contrato y operación actuales](../../../../docs/architecture/hybrid-publication-bridge.md).

El [listado de tareas](../tasks.md) distingue lo implementado localmente.
La validación externa requiere reconciliar las migraciones, comprobar la
capacidad firmada y completar el taller con ambas cuentas en Hub.

## 2. Repositorios y conservación de trabajo

| Repositorio | Ubicación | Rama de revisión | Commit base |
| --- | --- | --- | --- |
| Architect | `D:/Pulse Hub/courseforge` | `codex/hybrid-publication-bridge` | `c24ced8a` |
| Academy | `D:/Pulse Hub/SofLIA-Learning` | `codex/hybrid-publication-approval` | `73a4ca5e2` |
| Hub | `D:/Pulse Hub/SofLIA-HUB` | `codex/hybrid-publication-studio` | `dc45625d` |

Consultar el estado local y el remoto de las ramas de revisión antes de retomar.
La presencia de una rama en GitHub no acredita un despliegue ni la aplicación
de las migraciones de aprobación y capacidad. Ambas están en la rama
local de Academy. La cola y sus estados se verificaron en local. No usar reset, clean, restauraciones amplias ni
cambiar de checkout sin revisar los cambios locales.

Architect exige trabajar en el checkout principal y no crear worktrees salvo
solicitud explícita. No mover ni descartar cambios ajenos para aislar la tarea.

Cambios de Academy que **ya existían antes del puente** y deben preservarse:

- `apps/web/src/features/live/LiveCatalog.tsx`
- `apps/web/src/features/live/LiveSessionDetails.tsx`
- `apps/web/src/features/live/client.ts`
- `apps/web/src/features/live/session-presentation.ts` (nuevo)
- `apps/web/src/features/live/__tests__/session-presentation.test.tsx` (nuevo)
- `docs/live-video-sdk.md`

Son ajustes de fechas/estado de sesiones, no parte de la implementación del puente.
Los directorios `.tmp/` contienen logs y diagnósticos locales; no versionarlos
indiscriminadamente ni depender de ellos como única evidencia.

## 3. Qué se implementó en el primer incremento

### Architect

Rutas relativas a `D:/Pulse Hub/courseforge`:

- `apps/web/src/domains/publication/contracts/hybrid-publication-route.ts`:
  fuente portable del contrato de **metadatos del recorrido** v2. Identifica
  organización, slug organizacional, artefacto, publicación y revisión; conserva
  currículo, IDs de lecciones de Academy, sesiones, revisión de preparación y ruta.
- `apps/web/src/domains/publication/contracts/fixtures/hybrid-route-v2.json`:
  fixture sintética con solo Hub, solo Academy y compartidas. No es el taller real.
- `apps/web/src/domains/course-delivery/__tests__/hybrid-publication-route.test.ts`:
  valida destinos, reordenación sin sustituir IDs, referencias, duplicados,
  cobertura completa y protección del outbox v1.
- `apps/web/src/domains/publication/publication-outbox.ts`: añade la guarda de
  compatibilidad para que v2/modalidades no soportadas no viajen como v1.
- `scripts/sync-hybrid-publication-contract.mjs`: sincroniza/verifica contrato y
  fixture con un repositorio Academy explícito y valida su package.json.
- Documentación nueva en `docs/architecture/hybrid-publication-bridge.md` y
  `openspec/changes/implement-hybrid-publication-bridge/`.

### Academy

Rutas relativas a `D:/Pulse Hub/SofLIA-Learning`:

- `apps/web/src/lib/course-import/contracts/hybrid-publication-route.ts` y
  `contracts/fixtures/hybrid-route-v2.json`: copia vendorizada de la fuente y fixture.
- Guardas añadidas antes de efectos de contenido en:
  - `apps/web/src/app/api/cron/process-inbox/route.ts`
  - `apps/web/src/features/admin/actions/admin-courses/approve-course.service.ts`
  - `apps/web/src/lib/course-import/course-mutations.ts`
  - `apps/web/src/lib/course-import/apply-payload.ts`
  - `apps/web/src/lib/course-import/preview.ts`
- Pruebas nuevas:
  - `apps/web/src/lib/course-import/__tests__/hybrid-publication-route.test.ts`
  - `apps/web/src/app/api/cron/process-inbox/__tests__/hybrid-compatibility.test.ts`
  - `apps/web/src/features/admin/actions/admin-courses/__tests__/hybrid-approval-guard.test.ts`
- `docs/architecture/hybrid-publication-bridge.md`: estado del receptor y límites.

Las guardas reconocen v2 pero **lo rechazan** con
`COURSE_IMPORT_V2_REQUIRES_ATOMIC_APPROVAL` si el recorrido es válido. Un recorrido
v2 inválido devuelve `COURSE_IMPORT_INVALID_HYBRID_ROUTE`; una versión desconocida,
`COURSE_IMPORT_UNSUPPORTED_VERSION`. V1 con metadatos de modalidad devuelve
`COURSE_IMPORT_LEGACY_DELIVERY_NOT_SUPPORTED`, en vez de descartarlos.

V1 sin esos metadatos conserva su compatibilidad. El cron puede marcar el inbox
como error, pero no escribe staging ni contenido para estos rechazos. El contrato
no crea fechas, videos ficticios, roles ni autorizaciones. Validar el JSON no
prueba que el actor tenga acceso a la organización.

## 4. Diagnóstico que guía la siguiente implementación

El receptor actual NO es seguro para publicar v2:

- El inbox y staging se buscan por slug, insuficiente como identidad multitenant.
- El cron actual valida `modules` como una lista de `unknown`.
- `course-import/apply-payload.ts` hace upsert por posición de módulo/lección y
  elimina contenido obsoleto: no usarlo para v2 ni para preservar progreso.
- `course-import/instructors.ts` puede elegir el primer usuario si no resuelve
  instructor. No permitir este respaldo en el nuevo contrato.
- La aprobación actual hace varias escrituras separadas y algunas confirmaciones
  no verifican todos los errores. V2 necesita su operación transaccional propia.
- Las guardas del incremento 1 no corrigen esas limitaciones internas de v1.

Archivo que mantiene el bloqueo en Architect:
`apps/web/src/domains/course-delivery/services/delivery-publication.ts`.
Sigue lanzando el error del receptor incompatible después de comprobar readiness.

Puntos de entrada útiles para el siguiente análisis:

| Architect | Academy |
| --- | --- |
| `apps/web/src/app/api/publish/route.ts` | `apps/web/src/app/api/cron/process-inbox/route.ts` |
| `apps/web/src/domains/publication/publication-outbox.service.ts` | `apps/web/src/features/admin/actions/admin-courses/approve-course.service.ts` |
| `apps/web/src/domains/publication/lib/publication-payload.ts` | `apps/web/src/lib/course-import/apply-payload.ts` |
| `apps/web/src/domains/course-delivery/services/delivery-repository.ts` | `apps/web/src/lib/course-import/course-mutations.ts` |
| `apps/web/src/domains/course-delivery/services/delivery-live-payload.ts` | `apps/web/src/features/live/engine-preparation.server.ts` |
| `apps/web/src/domains/course-delivery/types/engine-preparation.contract.ts` | `apps/web/src/features/live/engine-preparation.contract.ts` |

Reutilizar los validadores de preparación y documentos existentes al ampliar el
snapshot. No interpretar `preparation_revision` del contrato inicial como si ya
transportara documentos/archivos. No reutilizar un `course_id` de otro taller.

## 5. Próxima unidad concreta

Continuar por la tarea 3.3. Las tareas 2.1 a 2.5 cubren el esquema aditivo,
el receptor autenticado y la aprobación con pruebas en PostgreSQL aislado.

1. Reconciliar el esquema de Academy con el preflight de solo lectura de
   SofLIA-Learning `supabase/scripts/hybrid-publication-preflight.sql` en un
   entorno autorizado. El snapshot Database.sql no acredita el esquema remoto.
2. Preparar un ensayo contra un Storage autorizado para verificar la carga
   firmada y la caducidad de la cuarentena, y confirmar límites del hosting y
   disponibilidad del antimalware antes de habilitar el emisor.
3. Probar la aprobación en una instancia aislada autorizada con el esquema
   completo y dos conexiones concurrentes.
4. Confirmar que las lecciones asíncronas del taller conservan videos y que
   hay una cuenta de instructor y una de participante en la misma organización.
   En la última observación las 20 lecciones seguían sin video asignado.
   Usar medios reales aprobados. Mantener el alcance sin HeyGen.

El rollout previsto es receptor → verificación de capacidad → emisor → piloto
autorizado. Preparar migraciones/despliegue revisables antes de pedir cualquier
aprobación requerida. **No aplicar SQL remoto, cambiar secretos o permisos,
desplegar ni publicar datos reales por inferencia de una prueba local.**

## 6. Verificación ejecutada y reproducción

Resultados acreditados del primer incremento:

- Architect `npm run verify:pr`: código 0; incluye 75 elementos OpenSpec, tipos,
  grafo sin ciclos, seguridad, audio, tooling y 97/97 pruebas de entrega.
- Academy: 4 archivos, 9/9 pruebas dirigidas; lint dirigido sin errores.
- Contrato de Academy con Zod 3.25.76: tipos aislados aprobados. Architect usa
  Zod 4.6.7. Script de paridad y fixture verificados.
- Documentación: 508 documentos comprobados; diff sin errores de whitespace.
- Tipos globales de features Academy: **fallan** con siete errores UI anteriores
  al puente. Se comparó una base virtual con los cinco archivos de producción
  afectados desde HEAD, conservando los demás cambios locales: mismos siete
  diagnósticos, por archivo/línea/código/mensaje. No se alteraron archivos al comparar.
- No se probó recepción v2 desplegada, preservación de progreso en DB ni el taller
  completo en Hub. La revisión adversarial registrada es del mismo agente.

Desde Architect:

```powershell
node scripts/sync-hybrid-publication-contract.mjs --check "D:/Pulse Hub/SofLIA-Learning"
npm run test:course-delivery -w apps/web
npm run verify:pr
npm run docs:check
```

Desde Academy:

```powershell
npm run test -w apps/web -- --maxWorkers=1 --pool=threads src/lib/course-import/__tests__/hybrid-publication-route.test.ts src/app/api/cron/process-inbox/__tests__/hybrid-compatibility.test.ts src/features/admin/actions/admin-courses/__tests__/hybrid-approval-guard.test.ts src/lib/__tests__/course-import-activities.test.ts
```

Tipos aislados, desde `SofLIA-Learning/apps/web`:

```powershell
node ../../node_modules/typescript/bin/tsc --noEmit --strict --skipLibCheck --target ES2022 --module commonjs --moduleResolution node --esModuleInterop --types node src/lib/course-import/contracts/hybrid-publication-route.ts
```

Los tests de servidor nuevos usan entorno Node. Una primera ejecución con jsdom
agotó el arranque de un worker; las repeticiones finales pasaron. No ocultar un
timeout como test aprobado. Si las pruebas Git/temporales de Architect requieren
TEMP/TMP bajo el workspace, usar un directorio temporal propio y conservar códigos
de salida. No bajar controles ni baselines para obtener verde.

Logs opcionales, ignorados por Git, útiles si aún existen:
Architect `.tmp/hybrid-bridge-verify.log`; Academy
`.tmp/hybrid-bridge-all-targeted.log`, `.tmp/hybrid-bridge-types-features.log`,
`.tmp/hybrid-bridge-types-baseline.log` y `.tmp/hybrid-bridge-type-baseline.cjs`.
Los siete diagnósticos previos afectan LiaQuickActionsChips, PageShell,
AdminCompaniesStatCard, FeatureVisual y Section. El reporte first-increment.md
conserva el resultado aunque desaparezcan los logs temporales.

## 7. Contexto del piloto y hallazgos separados

Taller de prueba de Architect:
`https://soflia-coursegen.netlify.app/pulsehub/admin/artifacts/dca8d686-2c8a-413f-b4a6-5b1e4b187547`
— Gestión del tiempo y priorización de tareas — Taller híbrido.

Producción de Architect se promovió previamente mediante PR #16, merge
`27e33483d303a3c96ef74b93adc2f64e0fb77211`. **Ese despliegue no contiene este
trabajo local del puente ni habilita v2.**

Observado antes de implementar:

- Architect: taller APPROVED, 20 lecciones compartidas, ninguna con video asignado
  en la entrega asíncrona. No generar HeyGen ni videos de pago como prueba; el
  usuario autorizó únicamente lo mínimo necesario y ningún HeyGen.
- Academy: taller ausente del catálogo y cola de pendientes revisados. Esto no
  equivale a una consulta exhaustiva de todas las tablas históricas.
- Solo se ofrecía el aula antigua Prueba de grabación Video SDK · 10 noviembre,
  del curso Revisión del panel de sesiones. **No es el taller híbrido.**
- Hub autenticado con AlexEM: selector SofLIA y Empresa Demo; la segunda remite
  a `pulsehub` en Learning. Sin próximas sesiones; historial de Empresa Demo muestra
  aquella aula antigua. No cambiar la organización basándose solo en su etiqueta.
- Detalles abre Academy dentro de Hub. «Abrir Soflia Hub» intenta `soflia://` y
  el navegador integrado lo bloquea. Fallo reproducible separado; no omitir la
  guarda ni desactivar seguridad para continuar. También se observó «Próximamente»
  en Academy para la sesión pasada del 10 de noviembre.
- Instructor y participante tienen componentes implementados en Hub y selección
  de rol mediante permisos de Academy. **No se validó el aula del taller híbrido**.
  Hub se inició con `npm run dev`; comprobar si sigue ejecutándose antes de iniciar
  otra instancia. No asumir que los handles de navegador o la autenticación persisten.

## 8. Revisión de riesgos y recuperación

- La negociación rechaza instalaciones parciales y valida revisor,
  organización e instructor. Los RPC del puente son exclusivos de
  `service_role`. El preflight inventaría contratos y propiedades de
  los buckets sin consultar datos del taller.
- La solicitud fallida antes de crear Video SDK puede reintentarse con
  la misma reserva. Una respuesta incierta se concilia antes de compensar.
  Una plantilla programada conserva su aula y la revisión de origen.
- Las notas y respuestas esperadas se proyectan al instructor. Hub rechaza
  un snapshot de participante que incluya preparación privada.
- Se conservaron la ruta v1, la programación común, los registros de progreso
  y las prácticas colaborativas del checkout principal de Hub.
- Falta validar contrato desplegado, custodia y Video SDK con el entorno
  autorizado del piloto. El control de Chrome se detuvo al no poder verificar
  la URL de su ventana durante la comprobación actual.

### Evidencia local de revisión y programación

- Courseforge aprobó `verify:pr` en el incremento del emisor con 108 pruebas
  de entrega. Se volvió a comprobar la paridad con Academy y OpenSpec estricto.
- Academy aprobó 61 pruebas dirigidas en 11 archivos, incluidas migraciones
  en PostgreSQL aislado, revisión, reintento de programación y regresiones de
  avance y consultas de lecciones. El lint dirigido no tuvo errores. El
  typecheck general sigue reportando deuda ajena al puente, incluida la lectura
  de `toolTask` preexistente en el handler de actividades.
- Hub aprobó 40 pruebas dirigidas, typecheck, lint incremental, validación de
  documentación, 70 pruebas de calidad y 33 pruebas con Python 3.12.10.
  La cobertura general terminó con 7 753 pruebas aprobadas y un fallo de
  inicio diferido de WhatsApp. Las siete pruebas de ese archivo pasaron al
  repetirlo de forma aislada. La cobertura general no quedó acreditada.
- Quedan la habilitación comprobada en el entorno autorizado y el piloto real
  con recepción, aprobación, asignación y ambas cuentas. Los cambios locales
  siguen en las ramas de trabajo y las banderas del piloto se mantienen apagadas.

### Comprobación remota de solo lectura del 28 de noviembre

- Courseforge muestra 20 lecciones asíncronas, 20 sin video asignado
  y cero videos disponibles en Publicar. Producción muestra materiales
  vigentes para las dos sesiones. Netlify publica `b9498085` de `main`
  y no muestra despliegues para la rama de trabajo.
- El catálogo de Academy en `main` tiene aprobación, capacidad, estado,
  revisión, programación y los dos buckets privados. No contiene
  `receive_hybrid_publication`, activación, medios privados ni la columna
  `courses.hybrid_activated_at`. El taller registra cero revisiones recibidas
  y cero aprobadas. El RPC de custodia y el resolvedor de organizaciones
  existen. Hay cero cursos híbridos activos que reconciliar antes de aplicar
  la restricción de activación. Las brechas de esquema confirmadas corresponden
  a `20261126121000_receive_hybrid_publication.sql` y
  `20261128125000_activate_hybrid_publication.sql`.
- La rama de Supabase `qa-load-testing` carece de las funciones del puente
  verificadas. Su disponibilidad como rama no acredita un entorno de prueba
  completo con emisor, Academy, cuentas y Studio.
- La actualización local de disponibilidad de Academy contempla el receptor,
  la custodia, los permisos efectivos y los dos buckets antes de anunciar
  compatibilidad. Pasaron 45 pruebas dirigidas de Academy, incluidos rechazos
  ante ausencia del receptor, permisos de navegador o bucket público.
  Queda por confirmar el entorno autorizado y la procedencia de los videos
  aprobados. Las consultas remotas solo leyeron datos. El editor de Supabase
  generó una consulta privada de diagnóstico por entorno.

### Preparación autorizada en producción

- Se aplicaron en una única transacción de Academy las migraciones
  `20261126121000`, `20261128125000` y `20261128130000`. Se comprobó
  la presencia del receptor, la activación, la resolución de medios y
  los permisos efectivos de ocho RPC. Cada uno concede ejecución a
  `service_role` y la deniega a `anon` y `authenticated`.
- Se reconcilió el permiso MIME de XLSX pendiente de `20261128124000`
  en `live-studio-assets`. Se verificó que sigue siendo privado y que los
  dos buckets conservan 25 MiB por archivo. Supabase SQL Editor confirmó
  la transacción y el estado posterior. El histórico de migraciones por
  CLI no se modificó.
- El commit `527ceb74c` llegó a `codex/hybrid-publication-approval`.
  El repositorio de origen redirige a `DevOps-043/SofLIA-Academy`.
  Netlify seguía sirviendo `73a4ca5e2` en producción. La revisión automática
  rechazó una transferencia adicional al repositorio público por falta
  de verificación de la autorización. Está pendiente la confirmación
  expresa para promover a `main`.
- En Courseforge faltan el contador y la guarda de la cola v2. Academy
  tiene la organización `pulsehub` activa y sin vínculo con el emisor.
  Ambas banderas híbridas se comprobaron ausentes en Netlify.
- En el taller no hay borrador de publicación persistido. Los cinco
  recursos de origen registrados son PNG y no hay un video en los activos
  de producción. La revisión automática bloqueó la sincronización porque
  puede reemplazar asignaciones manuales. El usuario quiere reutilizar un
  mismo video para las 20 lecciones de la prueba. Falta localizar su fuente.

### Preparación verificada de los dos extremos

- Se aplicó `20261128123000` en Courseforge de producción. La consulta
  posterior confirmó columna del contador, trigger habilitado y política
  restrictiva del outbox.
- Se vinculó exclusivamente la organización de origen del taller con el
  destino activo `pulsehub` de Academy. La consulta posterior confirmó una
  vinculación. La prueba SQL de capacidad de Academy devolvió el instructor
  esperado con un revisor y un instructor activos, sin escribir filas.
- Los PR [Academy #25](https://github.com/DevOps-043/SofLIA-Academy/pull/25)
  y [Courseforge #18](https://github.com/DevOps-043/courseforge/pull/18)
  construyeron sus vistas previas en Netlify. En Academy, el chequeo
  progresivo de tipos y la detección de secretos pasaron. La revisión
  global de rutas y la auditoría de dependencias fallaron sobre rutas y
  dependencias que el PR del puente no modificó. La publicación depende de
  corregir esos controles. El envío se conserva apagado.
- Courseforge tiene configurado `https://soflia.ai` como destino. Se comprobó
  la presencia de la configuración de firma en ambas aplicaciones. Falta
  verificar la negociación HTTP firmada en las aplicaciones desplegadas.
- El piloto detectó que Guardar borrador rechazaba los campos de video vacíos
  y que la carga posterior descartaba MP4 manuales. El commit `99727a50`
  conserva estos enlaces, valida por separado los metadatos del envío e
  invalida la página del taller tras guardar. Pasaron cinco pruebas de
  publicación, con el envío híbrido todavía apagado.

### Integración Git del 28 de noviembre

- Courseforge integró `99727a50` a `staging` y `a88ce6b5` a `main`.
  Netlify publicó ese merge en producción.
- Hub integró `24d44ef7` a `main`. Pasaron las 40 pruebas del aula.
- Academy integró `49a3ba7c2` a `main`. Pasaron 51 pruebas dirigidas,
  los tipos de núcleo, la auditoría de dependencias de severidad alta
  y la validación de rutas. La auditoría de paginación informó los mismos
  213 hallazgos por archivo y motivo que en el `main` anterior. El chequeo
  de migraciones informó los mismos 21 casos.
- La integración Git conserva apagado el envío híbrido. El piloto real y
  su habilitación controlada siguen abiertos.

### Transferencia de videos grandes

- Courseforge y Academy amplían el contrato de video asíncrono a 256 MiB
  por archivo y 1 GiB por publicación. Los adjuntos y materiales del aula
  conservan 25 MiB por archivo. El video original pasa por Storage privado
  con TUS en bloques de 6 MiB y verificación SHA-256 en flujo.
- La validación local cubre reanudación de un MP4 de 26 MiB tras perder una
  respuesta, reutilización de una carga completa en cuarentena, rechazo
  de huellas incorrectas y aplicación de los límites y permisos en SQL.
  Pasaron 110 pruebas de Courseforge y 48 pruebas de Academy, además de la
  paridad de contratos, OpenSpec y los tipos de núcleo de Academy.
  La compuerta `npm run verify:pr` de Courseforge también pasó.
- Pendientes las tareas 3.4 y 4.4. Antes del piloto se requiere verificar el
  límite global de Storage de Academy, aplicar `20261128150000`, desplegar
  ambos extremos y probar una transferencia real en el entorno autorizado.
  El MP4 de 85.5 MB del piloto cabe por tamaño. Su registro aprobado
  corresponde a otro artefacto y la custodia exige vínculos aprobados del
  taller para usarlo en las 20 lecciones.

### Paginación de Academy antes del despliegue

- La rama local `codex/academy-api-pagination` corrige 144 de los 213
  hallazgos iniciales. La auditoría comparada por archivo y motivo registra
  cero nuevos y 69 pendientes en 32 rutas.
- El último lote completa la lectura del árbol de jerarquía, los listados de
  regiones, zonas y equipos, los hijos y cursos de un nodo, y los participantes
  de un chat. Los conteos usan el contexto de la organización. Ante una
  página fallida se devuelve un error. Se conserva el conteo cero en
  instalaciones que carecen de la columna de membresía de la jerarquía anterior.
- Pasaron 174 pruebas dirigidas en 28 archivos, ESLint sobre los TypeScript
  modificados, `audit:route-validation` y `git diff --check`. El chequeo
  global de tipos aún informa 277 diagnósticos, incluidos errores preexistentes
  de escritura en rutas de jerarquía.
- La auditoría estricta de paginación sigue fallando. Los cambios están
  locales y el despliegue del soporte de videos grandes sigue pendiente.

### Paginación de cursos y reportes de Academy

- La rama local `codex/academy-api-pagination` corrige 181 de los 213
  hallazgos iniciales. Quedan 32 en 16 rutas. La comparación por archivo
  y motivo registra cero hallazgos nuevos.
- El último lote cubre videos introductorios, respuestas y reacciones del
  foro, analítica de cursos, progreso empresarial, detalle horario de LIA,
  suscripciones, conteo de traducciones y calendario del instructor.
  La analítica empresarial filtra matrículas y progreso por la organización
  solicitada. El reporte de abandono usa el progreso de video persistido.
- Se corrigieron también seis avisos de regiones, zonas y equipos al incorporar
  el rango al mismo constructor de la consulta. La prueba de regiones verifica
  que los filtros de actividad se conservan entre páginas.
- ESLint, `audit:route-validation` y `git diff --check` pasaron. La corrida
  acumulada registró 204 pruebas aprobadas y dos tiempos de espera al iniciar
  procesos de Vitest. Al repetir en serie las suites afectadas y las más
  cercanas al cambio pasaron 19 pruebas en cinco archivos.
- El chequeo global de TypeScript sigue fallando con 247 diagnósticos.
- La auditoría estricta de paginación sigue fallando. Los cambios están
  locales y el despliegue de videos grandes sigue pendiente.

### Cierre de la auditoría de paginación de Academy

- Se corrigieron los 32 hallazgos restantes en la rama local
  `codex/academy-api-pagination`. La auditoría estricta revisó 468 rutas y
  terminó con cero hallazgos frente a los 213 iniciales. La validación
  estricta de rutas, ESLint y `git diff --check` también pasaron.
- Las asignaciones validan todas las páginas de miembros, compras y
  matrículas antes de escribir. Se verificó que el miembro 101 se incluye,
  conserva su matrícula existente y que un error de lectura evita las
  escrituras. El listado aplica el filtro de entidad en la consulta y devuelve
  el total exacto.
- El control de RLS ahora reconoce la activación mediante listas literales
  en los bucles SQL existentes y resuelve el esquema de cada tabla. Las
  pruebas comprueban que siga detectando tablas públicas sin RLS y que no
  acepte una activación condicional o con un identificador distinto.
- Pasaron 98 pruebas dirigidas del lote y del puente. La repetición final de
  los cambios más recientes pasó ocho pruebas. La compuerta local de
  cobertura crítica pasó sus 45 pruebas y el chequeo de tipos de núcleo pasó.
  El chequeo informativo de la aplicación todavía reporta 233 diagnósticos.
- La integración remota, su CI, el despliegue de videos grandes y el piloto
  de publicación siguen pendientes.

### Preparación de producción del 1 de diciembre de 2026

- Academy publicó el receptor de videos grandes desde `main` y luego publicó
  el parche de `cross-spawn` 7.1.2. Pasaron las tres comprobaciones del PR y
  las tres del commit de integración en `main`. Sigue registrado un aviso
  moderado de `i18next`.
  [Despliegue de Academy](https://app.netlify.com/projects/soflia-learning/deploys/6b0e7225e431fdd7679df2da).
- Architect pasó el CI de `staging` con la misma actualización y con la
  auditoría de producción sin hallazgos. El PR 20 integró el emisor a `main` y
  Netlify publicó `df21fc7`. En `main`, la primera corrida pasó las aserciones
  de la paleta de comandos y falló al retirar el perfil temporal de Chromium
  (`ENOTEMPTY`). La segunda ejecución del mismo commit pasó completa.
  [Despliegue de Architect](https://app.netlify.com/projects/soflia-coursegen/deploys/6b0e73c2b68ba7966de424be).
  [CI de Architect](https://github.com/DevOps-043/courseforge/actions/runs/46596706965).
- En la base de producción de Academy están presentes las 10 funciones del
  puente comprobadas. `service_role` puede ejecutar las 10. `anon` y
  `authenticated` no pueden ejecutar ninguna. El bucket de publicación es
  privado y permite 256 MiB por archivo de video. El bucket del aula conserva
  25 MiB y Storage tiene un límite global de 1 GB configurado.
- `ACADEMY_HYBRID_PUBLICATION_ENABLED` está activo en producción y
  `HYBRID_PUBLICATION_ENABLED` está apagado en producción de Architect hasta
  la prueba. El emisor apunta a `https://soflia.ai`. Un `POST` vacío desde
  `fetch` de Node llegó al receptor y obtuvo 401 con
  `HYBRID_PUBLICATION_INVALID_SIGNATURE`. Quedan pendientes la negociación
  firmada con el instructor del taller, la transferencia, la aprobación, la
  asignación y el acceso en Hub.
- Hub `main` contiene la preparación híbrida. El runtime local de Zoom
  compiló y pasaron el chequeo de tipos y las ocho pruebas dirigidas.
  La versión pública 0.9.9 del
  11 de octubre es anterior a esa integración. Para el piloto se usará Hub
  desde `main`.
- Pegar el MP4 de otro artefacto en el borrador no lo vincula a las lecciones
  del piloto. El emisor exige un asset aprobado del taller y del componente de
  cada lección. La cuota de 1 GiB contabiliza los identificadores distintos, de
  modo que 20 registros independientes de 85.5 MB superarían la cuota.

### Verificación con acceso al piloto

- El botón «Enviar a SofLIA» estaba deshabilitado y Netlify confirmó
  `HYBRID_PUBLICATION_ENABLED=false` en producción. Architect mostraba 20 de
  20 enlaces incluidos en el borrador.
- La base de producción de Architect confirmó un registro para el MP4 de
  85,461,380 bytes. Pertenece a otro artefacto de la misma organización,
  tiene ruta y bucket, figura `READY_FOR_QA` y carece de SHA-256. El taller
  piloto tiene cero videos aprobados registrados. El estado de la base
  corrige la referencia anterior a ese MP4 como ya aprobado.
- El piloto exacto con el mismo MP4 en las 20 lecciones requiere verificar y
  aprobar el archivo, registrar una vinculación autorizada y reutilizar el
  mismo asset en el paquete. El interruptor de producción sigue apagado.

### Reutilización del video en el piloto

- Architect admite un MP4 compartido mediante una configuración de servidor
  ligada a la organización, el taller de destino, el artefacto de origen,
  el ID del archivo y su SHA-256. Las lecciones conservan sus referencias y
  el paquete incluye el archivo una sola vez. Preparación y transferencia
  comprueban la aprobación y que la ruta de Storage pertenezca al origen.
- La verificación local incluyó 20 lecciones con un solo archivo y los casos
  de adjunto, otro taller, otra organización, QA pendiente, huella distinta,
  ruta ajena y revocación antes de transferir.
- El MP4 real mide 85,461,380 bytes y dura 243 segundos. Se verificaron las
  pistas H.264 de 1920 × 1080 y AAC, el contenedor y el SHA-256 del original.
  La decodificación completa de ambas pistas terminó sin errores.
- Pasaron las 111 pruebas de impartición, el chequeo de tipos, ESLint en los
  archivos modificados, OpenSpec estricto y `npm run verify:pr`. La prueba local
  de carga necesitó acceso a loopback fuera del sandbox. El PR 22 pasó CI y
  Deploy Preview antes de integrarse a `staging`.
  [Integración a staging](https://github.com/DevOps-043/courseforge/pull/22).
- El PR 23 pasó CI y Deploy Preview. El commit `7f125d66` quedó en `main`.
  [Promoción a main](https://github.com/DevOps-043/courseforge/pull/23).
- Las aserciones del editor pasaron en el primer CI de `main`. El proceso
  falló al limpiar el directorio temporal de Chromium (`ENOTEMPTY`). La
  segunda ejecución del mismo commit pasó completa.
  [CI de main](https://github.com/DevOps-043/courseforge/actions/runs/46605327103).
- La aprobación del MP4 y el registro de su huella en producción se conservan
  pendientes. La conexión con Chrome expiró antes de revisar el flujo del
  artefacto de origen y confirmar el nuevo despliegue de Netlify. El emisor
  sigue apagado y todavía no se ha ejecutado el envío del taller piloto.

### Activación solicitada del emisor en producción

- Netlify CLI confirmó la publicación inicial del commit `7f125d66`. Con la
  autorización del usuario, se cambió `HYBRID_PUBLICATION_ENABLED` a `true`
  en producción de Architect. Se verificaron la bandera, los demás contextos
  y sus ámbitos antes de lanzar el nuevo build desde `main`.
- Netlify confirmó que el nuevo despliegue quedó publicado y en estado
  `ready`. Sigue pendiente comprobar el botón en la sesión de Architect,
  registrar la aprobación y huella del MP4, configurar su vinculación y
  realizar el envío de prueba.
  [Despliegue con el emisor activo](https://app.netlify.com/projects/soflia-coursegen/deploys/6b0edc9bd95b08461e41338d).

### Conflicto de IDs del temario histórico

- Se publicó la vinculación del MP4 en Architect y Supabase confirmó
  `APPROVED` con SHA-256 registrada. El nuevo intento devolvió `CONFLICT`
  (correlación `abea3f1b-ab57-47a0-9062-851241b3c9a1`) antes de encolar.
- El emisor exigía IDs en el temario original. El recorrido ya resolvía esas
  mismas referencias para los cinco módulos y las veinte lecciones. El primer
  envío usa el currículo completo del recorrido, incluidas las lecciones solo
  Hub. Las revisiones posteriores todavía exigen IDs persistidos para no
  reasignar el progreso al reordenar.
- Pasaron 112 pruebas de impartición, la regresión del temario histórico y
  ESLint dirigido. También pasaron tipos y OpenSpec estricto. La corrección
  se integró en `staging` con CI y vista previa de Netlify en verde.
  [Integración a staging](https://github.com/DevOps-043/courseforge/pull/24).
- La promoción a `main` pasó CI y Deploy Preview con el mismo arreglo.
  [Integración a main](https://github.com/DevOps-043/courseforge/pull/25).
- Netlify confirmó el commit `fc87ee58` publicado en Architect. Chrome
  siguió inaccesible y queda pendiente confirmar el nuevo envío con la sesión
  de Architect.
  [Despliegue de producción](https://app.netlify.com/projects/soflia-coursegen/deploys/6b0ef0116be1756c982fc7b4).

### Conflicto al leer las evaluaciones de Architect

- Producción ya servía `fc87ee58`. El siguiente intento se detuvo con
  `CONFLICT` en `questions` (correlación `2cdc28f9-1f56-4c4b-a344-0bc42722922d`).
  Architect guarda las preguntas de los materiales en `items`. El emisor v2
  las rechazaba en una validación previa al transformador que admite ambos
  nombres.
- La corrección conserva IDs, puntuación, calificación mínima y respuestas.
  Las preguntas de verdadero/falso con opciones omitidas usan las dos
  opciones del tipo. Un tipo incompatible o una pregunta sin ID identifica la
  lección y detiene la preparación antes de encolar.
- Pasaron 114 pruebas de impartición, tipos, ESLint sin avisos en los archivos
  modificados y OpenSpec estricto.
  [PR de staging](https://github.com/DevOps-043/courseforge/pull/26).
- Pasaron el CI y las vistas previas en `staging` y en la promoción a `main`.
  Netlify publicó `389ef1d7` en Architect. Queda pendiente confirmar la
  recepción del taller en Academy con la sesión del piloto.
  [Despliegue de producción](https://app.netlify.com/projects/soflia-coursegen/deploys/6b0ef7c194d6e4ba6406f78d).

### Error al guardar la solicitud en cola

- El log de la función Next.js de producción registró
  `PUBLICATION_OUTBOX_QUEUE_FAILED`. PostgREST no encontró la columna
  `publication_requests.correlation_id` en su caché de esquema. La solicitud
  falló antes de persistir la cola y de contactar a Academy.
- Courseforge ya contiene la definición de la columna en la migración
  `20260910140000_add_operational_correlation_ids.sql`. Para recuperar el
  envío, comprobar el catálogo de SofLIA Engine, aplicar el bloque aditivo de
  `publication_requests` y recargar el esquema de PostgREST. Queda pendiente
  comprobar el recibo de Academy. El usuario ejecutó el bloque de recuperación
  en `main` de SofLIA Engine. La captura confirma `correlation_id` de tipo
  `uuid`. Falta verificar que PostgREST lea el esquema actualizado en el
  siguiente envío. El navegador local no está disponible en esta sesión.

### Diagnóstico del envío posterior a la corrección de esquema

- Una consulta de solo lectura en Engine confirmó el envío híbrido en revisión
  1, `READY` con paso `RUNNING`, un intento y un error de entrega reintentable.
- En Academy se encontraron cero revisiones recibidas y una reserva MP4 de
  85,461,380 bytes sin verificar. No hay objeto en la ruta de cuarentena de esa
  reserva. El remitente y el receptor apuntan al mismo proyecto de Storage.
- La revisión híbrida se registra directamente por el receptor v2 después de
  verificar la custodia. `process-inbox` de Academy corresponde al flujo
  anterior. El reconciliador del envío está en Architect.
- El log de Storage de Academy registró `400` al iniciar TUS por la ruta
  estándar. Architect usaba esa ruta con el token de la reserva. La corrección
  usa la ruta TUS firmada y comprueba en la prueba local que los fragmentos y la
  consulta del offset usan la sesión de esa misma ruta.
  [Ejemplo oficial de Supabase](https://github.com/supabase/supabase/blob/master/examples/storage/resumable-upload-signed-uppy/index.html).
- La API de Netlify devolvió `schedule: null` para el reconciliador de
  publicación desplegado en producción. La programación de cinco minutos se
  declara en `netlify.toml` para que Netlify reconozca el cron del handler.
- El arreglo quedó en `ce92c092` sobre `origin/staging`. Pasaron 114 pruebas
  de impartición, ESLint de los tres archivos TypeScript afectados, la lectura
  del cron con un parser TOML y la verificación de enlaces. Pendiente publicar
  el arreglo y confirmar que la misma revisión obtenga el recibo de Academy.
- El commit `aea3c98c` amplía el inventario de funciones privilegiadas para
  reconocer la programación declarada en TOML y sigue exigiendo la guarda de
  invocación programada. Pasó la suite de límites de seguridad. Ambos commits
  se integraron con CI y vista previa aprobados en el
  [PR de staging](https://github.com/DevOps-043/courseforge/pull/29). La
  compuerta local `npm run verify:pr` pasó en la rama de la corrección.
- `main` recibió un arreglo paralelo para la misma ruta firmada y el mismo
  cron mediante el formato moderno de Netlify. Se comprobó `755b58af` publicado
  y el horario `*/5 * * * *` registrado en producción. La promoción de staging
  mostró conflictos con esta implementación y no se fusionó.
  [PR de main](https://github.com/DevOps-043/courseforge/pull/28).
- El reintento de la solicitud original confirmó `SENT`, intento 3 y recibo
  `RECEIVED` el 1 de diciembre de 2026 a las 12:15, hora de Ciudad de México.
  Academy registró una revisión y un MP4 verificado. La revisión 1 aparece como
  «Recibido» en [Talleres híbridos](https://soflia.ai/pulsehub/instructor/hybrid).
