Estado: contexto operativo conservado del repositorio; adaptación del arnés revisada el 2026-10-15.
Contraste parcial de rutas y backend: 2026-11-04. La [auditoría de deuda técnica](../../TECHNICAL_DEBT_AUDIT.md)
documenta cobertura y pendientes; este contraste no certifica todo el contexto.

# SofLIA Architect

SofLIA Architect es una plataforma multi-tenant para crear, validar, producir y publicar cursos con IA. Convierte una idea o un paquete SCORM en un artefacto educativo con syllabus, plan instruccional, fuentes curadas, materiales, assets visuales, ensamblado Remotion y publicacion hacia SofLIA.

## Estado Real Del Sistema

- **Identidad de producto centralizada**: `apps/web/src/config/app.ts` concentra nombre, nombre corto, logo, contacto e identidad del asistente para UI, metadata, prompts predeterminados y contenido nuevo. El nombre completo configurado es SofLIA Architect; identificadores técnicos, integración SofLIA e historial persistido mantienen compatibilidad. Ver [branding](product-branding.md).

- **Autoría sincrónica e híbrida bajo habilitación**: el dominio course-delivery integra agenda, sesiones, configuración de IA y documentos imprimibles en las ocho etapas. Está desactivado por defecto mediante SYNCHRONOUS_COURSES_ENABLED y su habilitación aplica a todas las organizaciones, conservando los permisos de cada curso. Requiere migración aditiva y piloto; no se aplicó SQL remoto ni se desplegó. Ver [operación](../operations/synchronous-hybrid-courses.md).

- **Monorepo npm workspaces**: `apps/web` y `apps/api`.
- **Frontend**: Next.js 16, React 19, TypeScript, TailwindCSS 4, Zustand, Remotion Player.
- **Sistema visual**: fuentes locales Newsreader, Inter Tight e IBM Plex Sans;
  tokens engine por tema y controles estándar/compactos. Contrato y cobertura:
  [estándar frontend](../standards/frontend-design-system.md).
- **Backend web**: Next.js API routes y Netlify Functions para jobs largos del pipeline.
- **Backend de producción**: Next.js API routes y workers especializados. El servidor Express legado en `apps/api/src/server.ts` solo monta `GET /health`; no monta render local/Lambda ni builds cloud. El worker de escritorio fue retirado de las rutas HTTP; persisten módulos y tablas residuales, que no prueban exposición activa.
- **DB/Auth**: Supabase PostgreSQL con RLS, tabla `profiles`, Auth Bridge JWT HS256 y soporte multi-organizacion.
- **IA**: OpenAI para modelos de texto, búsqueda web y generación de imágenes. Los valores predeterminados de texto son GPT-6.1 Terra y GPT-6.2 Sol de respaldo.
- **Servicios**: Gamma API, la herramienta `web_search` de OpenAI Responses, SofLIA API, Google Drive, Microsoft Graph/OneDrive, Artlist, AWS Remotion Lambda, S3, CodeBuild y CloudFront para templates externos.
- **Editor de composicion**: el dominio `production/composition-editor` gestiona documento, assets, pistas, mezcla de audio, profundidad de capas, presets de movimiento, auto-organizacion y patches validados de propuestas del agente. El documento se persiste como versiones inmutables con hash y auditoria; el RPC `append_video_composition_draft_document_v2` devuelve resultados explicitos de guardado y evita colas de bloqueo.
- **HyperFrames**: el dominio `production/hyperframes` cubre borradores, composiciones, preflight, revisiones, preview, render y sincronizacion de assets; sus rutas viven bajo `/api/production/hyperframes`.
- **Fuente de verdad HyperFrames**: antes de cambiar documento, SFX, preview, snapshot ZIP, variables, upload o render, leer y actualizar `docs/architecture/hyperframes-composition-render-flow-source-of-truth.md` en el mismo cambio.

El editor nativo compone comandos locales mientras una única cola confirma
versiones con If-Match; las respuestas anteriores no sustituyen el borrador
posterior. La actualización de contenido de texto literal conserva el iframe,
incluso junto a HTML controlado, sin mutar sus raíces editoriales. Las revisiones
HTML mantienen host, manifiesto y compilación autorizados. Contrato y límites:
[flujo HyperFrames](hyperframes-composition-render-flow-source-of-truth.md).

## Protocolo De Sincronizacion Documental

Antes de actualizar este contexto o `README.md`, aplicar [docs/PROTOCOLO_DE_INVESTIGACION_Y_SINCRONIZACION.md](../PROTOCOLO_DE_INVESTIGACION_Y_SINCRONIZACION.md): ejecutar `npm run docs:audit`, contrastar con evidencia primaria y actualizar ambos documentos solo con hechos verificables. La auditoria generada en `docs/documentation-audit.md` es evidencia temporal, no una tercera fuente de verdad.

## Comandos

```bash
npm install
npm run dev
npm run build
npm run lint
npm run test:remotion --workspace=apps/web
npm run test:auth-bridge --workspace=apps/web
npm run test:curation --workspace=apps/web
```

Notas:

- `npm run dev` levanta `apps/web` en `:3000`.
- `npm run dev:legacy-api` levanta el servidor Express legado en `:4000`, cuyo único endpoint montado es `/health`.
- En `apps/web`, `npm run lint` usa `eslint . --quiet`; para tipos usa `npm run typecheck` desde la raíz.
- En `apps/api`, `npm run lint` es `tsc --noEmit` (no hay ESLint en ese workspace).
- Los scripts `test:*` compilan primero con `tsc -p <tsconfig.*-test.json>` hacia `.tmp/` y luego ejecutan los `.js` resultantes con `node`; no son runners tipo Jest/Vitest, así que para correr un test individual hay que compilar y apuntar `node` directamente al archivo compilado bajo `.tmp/`.
- Para cambios de Remotion o produccion visual, ejecuta los tests Remotion del workspace afectado. Para cambios en Auth Bridge (`apps/web/src/app/login`) usa `test:auth-bridge`; para cambios en curacion (`netlify/functions/shared/curation-v2`) usa `test:curation`.

---

## Arquitectura

```text
apps/
  web/
    src/app/                 Next.js App Router, dashboards y API routes
    src/domains/             Dominios de negocio del frontend
    src/remotion/            Composiciones internas de Remotion
    netlify/functions/       Background jobs del pipeline educativo
  api/
    src/features/auth/       Auth auxiliar
    src/features/production/ API Express legacy para render, previews y builds
packages/
  shared/
  ui/
supabase/
  migrations/
  Scripts/
docs/
reportes/
scripts/
```

Los dominios en `apps/web/src/domains` siguen una convencion por capacidades: `actions`, `components`, `config`, `hooks`, `lib`, `services`, `types` y `validators` solo cuando el dominio lo necesita.

## Rutas y Roles

El sistema tiene rutas globales y rutas tenant-aware bajo `[empresaSlug]`.

- Admin: `/admin`, `/[empresaSlug]/admin`
- Builder: `/builder`, `/[empresaSlug]/builder`
- Architect: `/architect`, `/[empresaSlug]/architect`
- Login/registro: `/login`, `/register`
- Dashboard base: `/dashboard`

Areas admin principales:

- `/admin/artifacts` y `/admin/artifacts/[id]`
- `/admin/artifacts/new`
- `/admin/artifacts/[id]/publish`
- `/admin/library`
- `/admin/settings`
- `/admin/users`
- `/admin/integrations`
- `/admin/templates`
- `/admin/remotion/bundle-agent`

## Multi-tenancy y Auth Bridge

- El login valida credenciales contra SofLIA y emite JWT propio con `jose`.
- Las cookies principales son `cf_access_token`, `cf_active_org`, `cf_user_orgs` y `cf_remember_me`.
- El usuario puede pertenecer a varias organizaciones.
- `organization_id` se propaga a artefactos, settings, prompts, credenciales cloud, SCORM y flujos de produccion.
- El nombre de variable `COURSEFORGE_JWT_SECRET` sigue existiendo por compatibilidad y no debe renombrarse en documentacion tecnica si el codigo aun lo consume.

## SofLIA - Asistente IA

SofLIA es el asistente integrado en la app.

- API: `POST /api/lia`
- Modelo principal: GPT-6.1 Terra
- Usa la herramienta `web_search` de OpenAI Responses cuando aplica.
- Responde en markdown con fuentes.
- Los prompts y contexto viven principalmente en servicios compartidos y resolvers de prompts.

## Pipeline De Creacion De Cursos

La base de fuentes documentales propias vive en `domains/course-sources`:
`POST /api/artifacts/drafts` crea un borrador sin IA; las rutas
`/api/artifacts/:artifactId/sources` y `/sources/uploads[/confirm]` reservan,
listan y confirman originales privados. La migración `20261105010000` está
preparada localmente, sin aplicación remota ni despliegue en este cambio.
`UPLOADED` no significa texto extraído ni fuente apta. La biblioteca visual de
F2 solicita `course-source-extraction-background` firmado y persiste fragmentos
con lease y confirmación atómica mediante la migración `20261106010000`.
`READY` acredita extracción, no cobertura curricular. La migración `20261106020000`
añade sustitución con historial y conciliación/purga puntual de reservas abandonadas.
La migración `20261106030000` añade política, revisión por objetivo/tema y
aprobación versionada mediante `/sources/review`; la curación documental busca
solo vacíos en mixto y no navega en modo exclusivo. La migración `20261106040000`
sustituye las guardas temporales por snapshots de generación y recibos de respaldo
ligados al contenido exacto. Base/Temario/Plan usan documentos READY; Materiales
y sesiones consumen la revisión aprobada por lección. Los reintentos conservan
el contexto y las herramientas web permanecen fuera de esas generaciones;
en mixto, la curación resuelve los vacíos antes de aprobar evidencia web.
QA, producción y publicación comprueban vigencia; `/sources/legacy` permite
importar explícitamente PDF privados o TXT derivados del temario histórico.
Las cinco migraciones permanecen sin aplicación remota ni despliegue. El flujo
histórico sin configuración y WEB_ONLY continúa; la aceptación desplegada queda
en F6. Evidencia local y límites: [cierre F4](../../openspec/changes/course-owned-document-sources/reports/phase-4.md).

Los reintentos de materiales admiten lecciones listas en paquetes aprobados o
listos para QA: reserva y marcado retiran QA atómicamente y conservan versión y
componentes no seleccionados. Las decisiones QA comparan estado, versión y fecha
para no restaurar una aprobación obsoleta. La migración `20261210010000` está
aplicada en producción con autorización el 10 de diciembre de 2026. Operación y diagnósticos:
[recuperación de reintentos](../operations/material-lesson-retry.md).
Contratos, cuotas y operación:
[fuentes propias](course-owned-document-sources.md).

### Fase 1: BASE

Entrada: titulo, descripcion, publico objetivo y resultados esperados.

Proceso principal: `apps/web/netlify/functions/generate-artifact-background.ts`

Salida:

- `objetivos[]`
- `nombres[]`
- `generation_metadata`
- estado `GENERATING` -> `STEP_APPROVED`

### Fase 2: SYLLABUS

Proceso principal: `syllabus-generation-background.ts`

- Genera modulos y lecciones.
- Valida estructura y cobertura Bloom.
- Selecciona ruta `A_WITH_SOURCE` o `B_NO_SOURCE`.
- Con fuentes documentales de más de 120,000 unidades, usa las citas verificadas de la lectura completa de Base para la revisión vigente. Sin esa lectura, `POST /api/syllabus` responde 409 sin consumir iteración. Requiere la migración `20261228130000` (sin aplicación remota). Ver [Temario con fuentes largas](../../openspec/changes/syllabus-long-documentary-sources/design.md).
- Estado esperado: `STEP_READY_FOR_QA`.

### Fase 3: PLAN INSTRUCCIONAL

Proceso principal: `instructional-plan-background.ts`

Genera `lesson_plans[]` con OA, nivel Bloom, criterios medibles y componentes:

- `DIALOGUE`
- `READING`
- `QUIZ`
- `DEMO_GUIDE`
- `EXERCISE`
- `VIDEO_THEORETICAL`
- `VIDEO_DEMO`
- `VIDEO_GUIDE`

Los componentes `DIALOGUE` modernos usan runtime `SOFLIA_DIALOGUE`; los formatos legacy deben regenerarse antes de publicar si no cumplen el contrato.

### Fase 4: CURACION

Procesos principales:

- `unified-curation-logic.ts`
- `curation-background.ts`
- `validate-curation-background.ts`

Busca fuentes con OpenAI Responses y la herramienta `web_search` de OpenAI Responses, valida URLs, contenido, paywalls, soft 404 y calidad minima. Admin aprueba o rechaza fuentes en QA.

### Fase 5: MATERIALES

Procesos principales:

- `materials-generation-background.ts`
- `validate-materials-background.ts`

Genera lecturas, quizzes, dialogos, ejercicios, guias demo y scripts/storyboards para video. Usa configuracion modular por organizacion en `model_settings` y `system_prompts`.

### Fase 6: PRODUCCION VISUAL

Incluye:

- Prompts de B-roll (`video-prompts-generation.ts`)
- Slides/Gamma y exportes visuales
- Importacion de assets desde Google Drive, OneDrive/cloud storage y Artlist
- Composiciones Remotion internas en `apps/web/src/remotion`
- Templates Remotion versionados y validados
- Bundle agent para generar specs/bundles desde conversacion
- Preview externo de bundles aprobados
- Render final mediante los flujos de producción vigentes; el worker de escritorio y sus rutas de render fueron retirados (véase README).

## Remotion y Produccion

Las transiciones admiten dos clips AUDIO con CROSS_DISSOLVE + CROSSFADE. El
runtime `audioOnly` evita efectos visuales y proyecta ventanas y offsets de audio
extendidos sobre handles verificados. Lanes separadas evitan solapar medios en
un mismo track del proveedor. El timeline ofrece zoom focal hasta 128x, doble
clic sobre la onda y división del audio; el corte continúa alineado a frames,
sin modificar el archivo original. [Contrato](../../openspec/changes/audio-clip-editing/design.md).

La mezcla admite `audioMix.masterVolume` opcional (0..1, ausencia = 1 sin cambiar
hashes anteriores). Se guarda mediante `audio-mix.update`, separado del ducking,
y multiplica una vez el volumen final y sus envolventes. Preview, render y la
referencia de audio usan la misma ganancia. Los SFX de biblioteca se reconocen
como fuentes de audio configurables. El control está en la línea del tiempo;
contrato en el [flujo HyperFrames](hyperframes-composition-render-flow-source-of-truth.md).

La automatización admite `nativeCaptions` optativo en defaults y overrides por
componente. El refresco de runs aprobados prepara captions transparentes desde
voces por escena con timestamps, con append optimista y auditoría SYSTEM.
`readiness.nativeCaptions` distingue éxito, dependencia pendiente, revisión,
fallo y desactivación; conserva identidad de capas para evitar recrear una capa
retirada. No añade ASR ni autoriza render. Contrato:
[flujo HyperFrames](hyperframes-composition-render-flow-source-of-truth.md).

Una capa existente puede regenerarse con confirmación explícita y puntual del
revisor, vinculada a item, clip y hash. La opción se ofrece desde la revisión de
producción; «Generar desde la voz» también pregunta antes de reemplazar una capa.
No se persiste permiso de sobrescritura para el reconciliador.

En `apps/web` permanece `GET /api/v1/production/jobs/:jobId/status`.
Las rutas `/api/v1/production/remotion/*` fueron retiradas. `apps/api` conserva
workers de audio/integridad y código residual, pero su servidor Express no monta
endpoints de render, previews externos ni builds cloud. Los identificadores
`local`, `lambda`, `desktop_worker` y `RENDER_PROVIDER` pueden aparecer en módulos
residuales; no deben interpretarse como proveedores HTTP activos por su presencia.

Reglas importantes:

- No usar `RENDER_PROVIDER` como evidencia de un proveedor activo: verificar el consumidor vigente.
- En produccion local/Cloud Run se requieren timeouts altos para renders largos.
- Lambda requiere region, function name, serve URL y bucket.
- Templates externos deben pasar validacion, versionado y aprobacion. Los nuevos bundles usan Remotion `4.0.547`, alineado con `apps/web/package.json` y `apps/web/src/config/remotion.ts`. Un render externo requiere verificar su build y runtime compatibles; actualizar dependencias locales no actualiza servicios cloud ni certifica bundles históricos.
- El API redacta secretos en logs y diagnosticos.

## Importacion SCORM

Dominio: `apps/web/src/domains/scorm`

Flujo:

1. Upload de `.zip` a storage.
2. Parsing de manifest, SCOs, recursos y HTML.
3. Analisis de componentes, quizzes y gaps.
4. Enriquecimiento con OpenAI.
5. Transformacion a estructura SofLIA Architect.

Rutas:

- `POST /api/admin/scorm/upload`
- `POST /api/admin/scorm/process`

Tablas principales: `scorm_imports`, `scorm_resources`.

## Publicacion a SofLIA

Ruta principal: `/admin/artifacts/[id]/publish`

Flujo:

1. Completar metadata del curso.
2. Seleccionar lecciones.
3. Mapear videos por leccion.
4. Guardar borrador con `POST /api/save-draft`.
5. Publicar con `POST /api/publish`.

La publicacion valida el contrato `SOFLIA_DIALOGUE` para dialogos modernos y bloquea dialogos legacy cuando no son publicables.

## APIs Web Principales

- `POST /api/auth/login`
- `POST /api/auth/sign-up`
- `GET /api/auth/callback`
- `POST /api/auth/switch-organization`
- `GET /api/auth/google/login`
- `GET /api/auth/google/callback`
- `GET /api/auth/microsoft/login`
- `GET /api/auth/microsoft/callback`
- `POST /api/lia`
- `POST /api/syllabus`
- `POST /api/save-draft`
- `POST /api/publish`
- `POST /api/admin/users`
- `POST /api/admin/scorm/upload`
- `POST /api/admin/scorm/process`
- `POST /api/gpt/sources`
- `POST /api/production/cloud-storage/import`
- `GET /api/production/cloud-storage/list`
- `POST /api/production/google-drive/import`
- `GET /api/production/google-drive/list`
- `POST /api/production/artlist/import`
- `GET /api/production/artlist/search`
- `POST /api/admin/remotion/bundle-agent/*`

## Base de Datos

Tablas y areas relevantes:

- `profiles`
- `artifacts`
- `syllabus`
- `instructional_plans`
- `curation`, `curation_rows`
- `materials`, `material_lessons`, `material_components`
- `publication_requests`
- `scorm_imports`, `scorm_resources`
- `model_settings`
- `system_prompts`
- `pipeline_events`
- `remotion_templates`
- `remotion_template_versions`
- `remotion_template_builds`
- `production_jobs`
- `production_evidence`
- `render_workers`
- `user_cloud_storage_credentials`
- `user_google_credentials`
- `organization_user_roles`

Storage buckets principales:

- `scorm-packages`
- `thumbnails`
- `production-videos`
- buckets Remotion/AWS segun entorno

## Variables De Entorno

No documentar valores reales. Solo nombres.

Base:

- `NEXT_PUBLIC_SUPABASE_URL`
- `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY`
- `COURSEFORGE_JWT_SECRET`
- `NEXT_PUBLIC_APP_URL`
- `SOFLIA_API_URL`
- `SOFLIA_API_KEY`
- `SOFLIA_INBOX_SUPABASE_URL`
- `SOFLIA_INBOX_SUPABASE_KEY`

IA:

- `GOOGLE_GENERATIVE_AI_API_KEY`
- `GOOGLE_API_KEY`
- `OPENAI_API_KEY`
- `OPENAI_BUNDLE_AGENT_MODEL`

Produccion y assets:

- `GAMMA_API_KEY`
- `GPT_SOURCES_API_KEY`
- `HEYGEN_API_KEY`
- `ARTLIST_CLIENT_ID`
- `ARTLIST_CLIENT_SECRET`
- `GOOGLE_CLIENT_ID`
- `GOOGLE_CLIENT_SECRET`
- `GOOGLE_REDIRECT_URI`
- `GOOGLE_DRIVE_SERVICE_ACCOUNT_KEY`
- `NEXT_PUBLIC_GOOGLE_CLIENT_ID`
- `NEXT_PUBLIC_GOOGLE_DEVELOPER_KEY`
- `NEXT_PUBLIC_GOOGLE_APP_ID`
- `MICROSOFT_CLIENT_ID`
- `MICROSOFT_CLIENT_SECRET`
- `MICROSOFT_REDIRECT_URI`
- `OAUTH_TOKEN_CRYPTO_SECRET`
- `GOOGLE_OAUTH_CRYPTO_SECRET`

API/Remotion:

- `PRODUCTION_API_URL`
- `RENDER_PROVIDER`
- `REMOTION_DESKTOP_WORKER_TOKEN_PEPPER`
- `REMOTION_DESKTOP_WORKER_LINK_CODE_PEPPER`

API/Remotion legacy, solo si se usa `apps/api`:

- `EXPRESS_INTERNAL_API_URL`
- `EXPRESS_PUBLIC_URL`
- `API_PUBLIC_URL`
- `ALLOWED_ORIGINS`
- `REMOTION_ENTRY_POINT`
- `REMOTION_RENDER_TIMEOUT_MS`
- `EXTERNAL_TEMPLATE_RENDER_TIMEOUT_MS`
- `EXTERNAL_TEMPLATE_PREVIEW_RENDER_TIMEOUT_MS`
- `REMOTION_LAMBDA_*`
- `REMOTION_TEMPLATE_CODEBUILD_*`
- `AWS_ACCESS_KEY_ID` / `SOFLIA_AWS_ACCESS_KEY_ID`
- `AWS_SECRET_ACCESS_KEY` / `SOFLIA_AWS_SECRET_ACCESS_KEY`
- `AWS_SESSION_TOKEN` / `SOFLIA_AWS_SESSION_TOKEN`

## Patrones Importantes

- Usar [EngineSelect](../../apps/web/src/components/ui/EngineSelect.tsx) para elegir valores en la interfaz. La variante compacta mantiene el patrón en barras e inspectores. Proveer un nombre accesible y validar las selecciones obligatorias en el formulario.
- Usar `profiles` en lugar de FK directas a `auth.users`.
- Mantener `organization_id` en flujos tenant-aware.
- No ejecutar bundles Remotion subidos sin validacion, versionado y aprobacion.
- Para templates externos, distinguir preview interno, preview sandbox y render final.
- No renombrar variables legacy aun usadas por codigo.
- Preferir validadores Zod y servicios de dominio sobre logica en componentes.
- Mantener business rules fuera de route handlers cuando exista dominio equivalente.
- Mantener `courseforge-composition-v2` como unica fuente editable para motion: `document.motion` es canonico y el HTML/timeline se compila desde ese documento. Ver [ADR de motion](../architecture/adr-composition-motion-source-of-truth.md).
- Para medios y render HyperFrames, mantener separados el snapshot inmutable sin credenciales y el ZIP desechable con URLs firmadas materializadas justo antes del upload. Ver [fuente de verdad del flujo](../architecture/hyperframes-composition-render-flow-source-of-truth.md).
- Al abrir un deck generado en el editor, la proyección narrativa admite únicamente las URLs exactas de imágenes verificadas por el lector editorial; conserva los hashes, registros y permisos independientes del borrador. Diagnóstico y regresión: [corrección de imágenes del borrador](../../openspec/changes/fix-generated-deck-draft-images/design.md).

## Revisión de Base en Architect

El editor de Base permite añadir y quitar objetivos. Al guardar exige de 3 a 8 objetivos con texto de hasta 1000 caracteres cada uno. Vaciar un objetivo equivale a quitarlo al guardar. Los cursos históricos omiten las filas vacías al contar, generar y revisar módulos en ambas rutas de Temario. Se conservan el orden, el mínimo documental y la comprobación de vigencia de los objetivos con texto.

Al generar o editar una Base documental se verifica la salida completa. Desde la primera revisión, el auditor selecciona por índice las frases citables de Base o Temario y los pasajes que las respaldan. El servidor recupera el texto literal y el identificador de cada fuente. Un índice inexistente admite un único reintento de cita. El rechazo identifica la sección cuando existe una etiqueta reconocida. El autor conserva la edición para corregirla. Véase [recuperación documental](../../openspec/changes/recover-documentary-base-grounding/specs/documentary-base-recovery/spec.md).

## Revisión externa

El [enlace de vista previa](course-review-links.md) permite consultar una copia temporal del temario o las agendas sin abrir el área de trabajo.
