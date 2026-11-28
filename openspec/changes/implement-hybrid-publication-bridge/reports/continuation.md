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
