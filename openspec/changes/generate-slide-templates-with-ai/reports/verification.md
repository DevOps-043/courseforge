# Verificación

Fecha: 2026-12-23. Entorno local con Supabase y proveedor simulados. No se llamó
a OpenAI ni se aplicó la migración en Supabase remoto.

## Comandos

| Comando | Resultado |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` (apps/web) | sin errores, incluye la función Netlify nueva |
| `npm run test:slide-template-import` | 65 pasan, 0 fallan |
| `npm run test:coverage-gaps` | 0 fallan |
| `npm run test:auth-bridge`, `test:course-delivery`, `test:remotion`, `test:slide-source-refs` | 0 fallan |
| `npm run lint` | 0 errores, 0 diferencias con la línea base |
| `npm run architecture:cycles` | 0 ciclos |
| `npm run db:migrations:check` | aprobado (244 archivos SQL) |

## Qué cubre `slide-template-ai-design.test.ts`

- El contrato contiene las etiquetas reales del sanitizador y los propósitos.
- El HTML del contrato se convierte en un diseño con propósitos y roles
  declarados; el texto no declarado queda como decoración y el marcado se retira.
- Scripts, imágenes externas, falta de cierre o de título producen problemas
  accionables.
- La referencia para rediseñar conserva roles y máximos y vuelve a validarse.
- Reparación: JSON inválido y luego script, antes de un HTML válido (3 intentos,
  con correcciones en el prompt).
- Fallo final con los problemas del último intento.
- Dos instrucciones dan CSS distinto, y el rediseño recibe el HTML anterior.
- El trabajo:
  - se registra y se despacha;
  - rechaza uno simultáneo, un rol sin permiso y otra organización;
  - al completarse guarda la revisión 1 sin la instrucción;
  - un despacho obsoleto no actúa;
  - guardar con selección conserva la procedencia;
  - el rediseño crea la revisión 2;
  - sin proveedor, o con un diseño inválido, registra FAILED con problemas;
  - un PENDING antiguo se proyecta como fallido.
- Las opciones no combinan `aiDesign` con una base.

La primera ejecución detectó un defecto: el registro DONE o FAILED incluía un
campo ajeno al esquema estricto y no se reconocía. Se corrigió antes de entregar.

## Pendiente

- Aplicar `20261223120000_seed_slide_template_design_agent.sql`.
- Probar con proveedor real dos instrucciones contrastantes. El tiempo de
  generación y la calidad visual no se han medido; el plazo del cliente OpenAI
  es de 240 s por intento.
- `npm run verify:pr` completo no se ejecutó.

## Auditoría local de los tres commits — 2026-12-23

Revisión sobre `bbdf93c6`, sin cambios de producto, proveedores reales ni escrituras
remotas. Se aplicaron `ai-specs/skills/adversarial-review/SKILL.md` y
`ai-specs/skills/verify-change/SKILL.md`. La revisión la realizó el mismo agente;
no se presenta como revisión independiente. Los dos archivos ajenos del cambio
archivado de iteración se conservaron intactos.

### Comprobaciones ejecutadas

| Comando | Código | Resultado |
|---|---:|---|
| `npm run verify:pr` desde la raíz | 1 | 1409 pruebas declaradas en 62 resúmenes de Node sin fallos; se detiene después por una aserción del script de integración de decks |
| `npm run test:slide-template-import` en apps/web | 0 | 65 pruebas, 7 suites, 65 pasan |
| `npm run test:course-delivery` en apps/web | 0 | 250 pruebas, 250 pasan |
| `npm run test:coverage-gaps` en apps/web | 0 | 118 pruebas en 10 ejecuciones de Node, 0 fallos |
| `npm run test:auth-bridge` en apps/web | 0 | 709 pruebas: 15 de contrato y 694 de autoridad/sesión; 0 fallos |
| Smoke de fidelidad con Chrome del sistema | 1 | Cierre del navegador durante la primera captura |
| Misma smoke con Chromium y Playwright 1.60.0 | 0 | 13 diseños: 1 al 0,033 %; 2–13 al 0 %; errors: [] |

Salida exacta del fallo de Chrome:

```text
locator.waitFor: Target page, context or browser has been closed
Call log:
  - waiting for locator('iframe').contentFrame().locator('meta[name="qa-capture"][content="original-1"]')
```

Comando de fidelidad desde la raíz:

```powershell
node apps/web/tools/qa/import-slide-template-fidelity.smoke.mjs 'D:/Pulse Hub/SofLIA-Learning/node_modules' apps/web/tools/qa/fixtures/SofLIA_en_vivo.html
# Segundo intento, después del fallo de Chrome:
$env:SLIDE_IMPORT_QA_BROWSER_CHANNEL='chromium'
# Repetir el comando anterior.
```

Runtime: Node 24.19.0, Playwright 1.60.0 y Chromium revisión 1223 ya instalados.
La preparación produjo 13 144 bytes y 11 recursos únicos (490 715 bytes).
BD/storage simulados; preparación, ZIP, recarga y comparación de píxeles reales.
Esto acredita fidelidad de importación del fixture; no calidad de generación real.
Se inspeccionó además la captura del diseño 7, sin observar cortes del texto de muestra.

Logs y reproducciones locales en `.tmp/slide-review/`; capturas y JSON visual en
`apps/web/.tmp/html-template-fidelity-qa/`. Son artefactos temporales, no evidencia
de producción. Los mensajes de error de casos negativos simulados no se cuentan
como fallos de una suite cuyo código es 0.

### Fallo de verify:pr: regresión del fixture introducida por 324c8d0a

El comando completo terminó con código 1. Lint: 0 errores, 542 warnings y 0
diferencias con baseline; tipos pasan; grafo: 2591 módulos, 10453 aristas, 0
ciclos y 0 referencias sin resolver; migraciones: 245 archivos aprobados.
Las suites anteriores a producción híbrida pasaron. Dentro de esa última etapa,
las 250 pruebas de course-delivery también pasaron y después falló el script
no TAP `scripts/test-session-decks.cjs`. El total 1409 suma los resúmenes de
Node de la ejecución completa, no pruebas únicas ni todas las aserciones de los
scripts. No hubo fallos TAP; sí esta aserción externa, por eso el comando NO pasa.

Salida exacta relevante:

```text
AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:
+ actual - expected

+ undefined
- null

    at main (D:\Pulse Hub\courseforge\scripts\test-session-decks.cjs:60:10)
    at process.processTicksAndRejections (node:internal/process/task_queues:104:5) {
  generatedMessage: true,
  code: 'ERR_ASSERTION',
  actual: undefined,
  expected: null,
  operator: 'strictEqual',
  diff: 'simple'
}
```

Causa: el GET sin deck ahora llama a `previousSessionDeckOptions`
(`delivery-deck.server.ts:131`), que encadena order/limit/maybeSingle. El mock de
`scripts/test-session-decks.cjs:43` solo implementa select/eq/maybeSingle/upsert;
no tiene order/limit. La ruta devuelve 500 por TypeError, sin propiedad deck,
y la aserción espera null. El mock también conserva el contrato antiguo de
ignoreDuplicates en su upsert; no se corrigió ninguna de estas discrepancias.

Atribución ejecutada sin checkout, worktree ni modificación de fuentes:

| Fuentes usadas por el mismo script | Código | Salida |
|---|---:|---|
| anteriores a 324c8d0a (a483533f) | 0 | los cuatro bloques PASS de API/UI |
| exactamente 324c8d0a | 1 | misma aserción en línea 60 |
| main bbdf93c6, dentro de verify:pr | 1 | misma aserción en línea 60 |

El probe intercepta esbuild y carga con git show las fuentes web modificadas
respecto a cada referencia, conservando script, dependencias y fixtures compilados
actuales. No es una ejecución de verify:pr completo sobre la rama anterior.
Evidencia: `.tmp/slide-review/baseline-session-probe.cjs`,
`baseline-session-probe.log` y `first-commit-session-probe.log`.
El fallo es del fixture de integración no actualizado con el cambio 324c8d0a;
no hay evidencia de que sea una regresión funcional de Supabase real por order.
No se llegó a los scripts posteriores test-production-review-ui ni
test-hybrid-assignment-ui debido al encadenamiento con &&.

Comprobación documental adicional: `npm run docs:check`, código 0,
722 documentos; `git diff --check` de los tres informes, sin errores.

### Base de datos: pendiente por acceso

No se ejecutaron consultas remotas. No hay conector Supabase disponible y no se
leyeron credenciales ni archivos `.env` para conseguir acceso. Por tanto, no se
certifican filas globales activas, procedencia de specs reales, ausencia de la
instrucción en registros reales, ni estados terminales/diagnósticos de trabajos.
La aplicación de la migración es información aportada por el usuario, no una
comprobación de esta auditoría. No se alteró su casilla histórica en tasks.md.
La migración y las pruebas simuladas no sustituyen esta comprobación.

### Revisión adversarial de a3bac9e4

**P2 — La reserva no es atómica y admite dos trabajos simultáneos.**
`apps/web/src/domains/production/slides/import/slide-template-ai-design-job.server.ts:97`
lee el estado; las líneas 100–108 comprueban y luego insertan, sin reserva atómica.
Con dos `requestSlideTemplateAiDesign` en `Promise.allSettled`, el fixture aceptó
2 solicitudes, despachó 2 trabajos y dejó 2 PENDING. Esto permite gasto duplicado,
además de carreras con la restricción UNIQUE de versión. La prueba existente hace
la segunda solicitud después de terminar la primera; no cubre simultaneidad.
Confirmación local: `adversarial-repro.cjs`, caso `solicitudes_simultaneas`.

**P2 — Un trabajo sustituido puede volver a convertirse en el último vigente.**
`apps/web/src/domains/production/slides/import/slide-template-ai-design-job.server.ts:148`.
La vigencia solo se comprueba antes de llamar al proveedor (línea 127). Si un
trabajo se proyecta como caducado y se inicia otro mientras el proveedor anterior
sigue activo, el primero inserta su spec y un DONE posterior sin volver a
comprobar identidad/vigencia. Reproducción: iniciar A y pausar su proveedor,
simular 16 minutos de antigüedad, solicitar B y liberar A. A devuelve DONE,
inserta un spec y `latestSlideTemplateAiDesignJob` devuelve A en lugar de B.
Además, la proyección de caducidad no persiste un terminal para el trabajo antiguo.
Confirmación local: `adversarial-repro.cjs`, caso `trabajo_sustituido_durante_ia`.

**P2 — Se aceptan plantillas que ocultan todas sus diapositivas.**
`apps/web/src/domains/production/slides/import/slide-template-ai-design.service.ts:187`.
La comprobación final construye HTML de muestra; no comprueba geometría ni
visibilidad en navegador. Añadir `display:none` a `.slide` en el fixture válido
produce `design != null`, `issues: []` y conserva el CSS que oculta el contenido.
El paquete puede guardarse aunque la presentación aparezca en blanco. No es un
bypass del saneamiento: es una falta de validación funcional de la salida IA.
Confirmación local: `adversarial-repro.cjs`, caso `html_invisible`.

**P2 — Hay fallos terminales que no incluyen metadata.issues.**
`apps/web/src/domains/production/slides/import/slide-template-ai-design-job.server.ts:131`.
`fail()` omite issues cuando la lista está vacía; ausencia de proveedor, error de
infraestructura y fallo al despachar también registran FAILED sin issues
(líneas 112, 137 y 162). Reproducción sin proveedor: FAILED con `hasIssues: false`.
Incumple la condición de diagnóstico pedida; la prueba solo exige issues cuando
el HTML es inválido, no en todos los tipos de fallo.
Confirmación local: `adversarial-repro.cjs`, caso `fallo_sin_proveedor`.

### Controles revisados sin bypass confirmado

- La ruta de specs resuelve identidad/organización en servidor antes de solicitar
  el trabajo; el servicio exige ADMIN/SUPERADMIN y filtra conversación, mensajes
  y specs por organización. El worker acepta únicamente un sobre firmado; su rol
  procede del despacho autorizado, no del JSON directo de un usuario.
- Los workers pasan por el guard compartido de firma, antigüedad y nonce. No se
  hizo una prueba de revocación de membresía durante un trabajo en producción.
- El HTML pasa por el sanitizador compartido; scripts/recursos generan problemas,
  eventos y atributos peligrosos se filtran, y CSS de red se descarta. La falta
  de validación visual anterior no acredita ejecución de código.
- La ruta del deck conserva sandbox sin allow-same-origin, default-src none,
  connect-src implícitamente bloqueado, imágenes limitadas a data y al origen
  de Supabase, fuentes data y frame-ancestors self. El iframe también tiene
  sandbox allow-scripts. Las aserciones de ruta pasaron; no se certifica aquí
  comportamiento de un despliegue ni apertura de archivos descargados.

### Pendientes y responsables

- Ingeniería: actualizar el fixture de integración con autorización y repetir verify:pr completo; completar los scripts que no llegaron a ejecutarse. Confirmar autorización antes de corregir los hallazgos. Esta
  auditoría no modifica la implementación ni debilita QA.
- Administrador con acceso Supabase: ejecutar solo consultas de lectura para
  comprobar las filas y los registros reales solicitados; devolver únicamente
  conteos, estados e identificadores, sin instrucciones ni contenido de clientes.
- QA/producto y operador autorizado: importar la plantilla con los límites de su
  ficha y hacer las pruebas reales de dos estilos y de Academy/Hub, incluyendo
  preview, descarga, imágenes, ajuste y recuperación. Requiere autorización para
  proveedores con costo; no se hizo en esta auditoría.
- Mantener abiertos los tres cambios; no archivar todavía. No hubo commit, push,
  despliegue ni cambios en Supabase.


## Correcciones autorizadas y verificación final — 2026-12-23

Se corrigieron los seis hallazgos de la auditoría anterior y el fixture de
integración. La evidencia de rechazo anterior se mantiene como historial, no
como estado actual. No hubo commit, push, despliegue, SQL remoto ni llamadas a
proveedores reales. Las pruebas de IA usan simulaciones.

### Correcciones y regresiones

| Hallazgo | Corrección | Evidencia ejecutada |
|---|---|---|
| P1: copy inventado con QA PASS | Revisión en petición separada contra el original aprobado; validateSourceGrounding valida supported y citas; cobertura de cada campo modificado; cifras nuevas rechazadas; sin auditor no se acepta una paráfrasis | Caso 99 %: no llega al HTML; fit FAILED y sin QA PASS. También rechazo, citas parciales y presupuesto agotado |
| P1: snapshot pendiente sobrescrito | backgroundJobId aleatorio en snapshot, metadata y despacho; CAS por checksum + jobId; confirma fila actualizada | Dos plantillas con el mismo checksum vacío: el worker válido antiguo devuelve SKIPPED y se conserva la nueva en PREPARING |
| P2: dos reservas simultáneas | RPC con lock por actor/organización y conversación; cupo y reserva transaccionales | Una sola solicitud aceptada y un solo despacho; 7 pruebas SQL reales locales |
| P2: resultado tardío tapa al vigente | Cierre atómico que vuelve a comprobar job, actor, plazo y spec de partida; actualiza el mensaje original y guarda spec/DONE en una transacción | Proveedor A pausado, B sustituye a A: A termina SKIPPED, 0 specs de A y B conserva su estado |
| P2: plantilla oculta aceptada | Guarda estática de campos/ancestros, CSS, media e inline antes de aceptar el diseño | display:none, visibility:hidden, opacidad/dimensiones cero y otros casos rechazados |
| P2: FAILED sin issues | Normalización de issues no vacíos en cierre, despacho, falta de proveedor y caducidad | Pruebas unitarias, SQL y probe con hasIssues:true |
| Mock de verify:pr | order/limit y upsert actuales; imágenes desactivadas en el fixture local; etiqueta accesible buscada por for/id | Cuatro bloques PASS de API/UI y etapa híbrida completa de verify:pr |

Código principal: imported-slide-fit-grounding.service.ts,
imported-slide-fitting-ai.server.ts, delivery-deck.server.ts,
slide-template-ai-design-job.server.ts y slide-template-design-visibility.service.ts.
No se modificaron el QA visual ni el baseline de lint.

### Comandos y resultados

| Comando | Código | Resultado |
|---|---:|---|
| `npm run verify:pr` | 0 | Compuerta completada; 1417 pruebas declaradas en 62 resúmenes de Node; 0 fallos; scripts de integración y revisión híbrida completos |
| `npm run test:slide-template-import -w apps/web` final | 0 | 72 pruebas pasan, 8 suites |
| `npm run test:course-delivery -w apps/web` | 0 | 252 pruebas pasan; también se repite dentro de verify:pr |
| `npm run test:coverage-gaps -w apps/web` final | 0 | 125 pruebas pasan en 10 ejecuciones: 72, 7, 20, 4, 2, 6, 1, 3, 2, 8 |
| `test:auth-bridge` dentro de verify:pr | 0 | 709 pruebas pasan: 15 de contrato + 694 restantes |
| `npm run test:slide-template-design-sql` | 0 | 7 pruebas, PostgreSQL local con PGlite; migración real sobre fixture aislado |
| `node scripts/test-session-decks.cjs` | 0 | Cuatro bloques PASS de API/UI; conserva aprobación, QA, aislamiento, integridad, concurrencia y accesibilidad |
| Smoke de fidelidad, Playwright 1.60.0 / Chromium 1223 | 0 | Diseño 1: 0,033 %; diseños 2–13: 0 %; errors: [] |
| `npm run typecheck` sobre fuentes finales | 0 | Sin errores |
| ESLint de los seis archivos finales de ajuste, job, visibilidad y sus pruebas | 0 | Sin hallazgos; lint completo dentro de verify:pr mantiene 542 warnings y 0 diferencias con baseline |
| `npm run docs:check` | 0 | 724 documentos |
| `npm run openspec:validate` | 0 | 106 elementos pasan, 0 fallan |
| `git diff --check` del alcance propio | 0 | Sin errores; el cambio archivado ajeno se excluye |

El total de verify:pr suma resúmenes, no pruebas únicas ni todas las aserciones
no TAP. El último caso de caducidad se añadió durante esa ejecución: su bloque
de cobertura contiene 71 pruebas de plantillas. Las ejecuciones finales
independientes de plantillas (72), cobertura (125), tipos y lint incluyen ese
caso y las fuentes finales. No se omite ni se deshabilita ninguna prueba.

Los fallos iniciales del fixture durante la corrección fueron un type requerido
en una prueba nueva y el selector de la primera etiqueta, que ya no correspondía
a iteración al existir el selector de plantilla. Se corrigieron los fixtures y
se repitieron los comandos. No son fallos pendientes ni se relajaron aserciones.

El grafo final observado por verify:pr: 2593 módulos, 10460 aristas, 0 ciclos y
0 referencias sin resolver. Migraciones: 246 archivos aprobados localmente.
La smoke repite el mismo fixture y el mismo umbral de 0,1 %; no se incrementó.

Logs y códigos en `.tmp/slide-review/fix-*.log` y `fix-*.exit`. Las reproducciones
anteriores se repitieron con salidas separadas:

```text
solicitudes_simultaneas: accepted=1, dispatched=1, pending=1
fallo_sin_proveedor: FAILED, hasIssues=true
html_invisible: accepted=false
trabajo_sustituido_durante_ia: oldStatus=SKIPPED, newJobLostInProjection=false, specs=0
snapshot_pendiente_reemplazado con copy inventado: overwroteNewOptions=false, fit=PENDING, qa=null, inventedContentPublished=false
```

El último probe mantiene el deck nuevo pendiente; el proveedor inventado del
trabajo anterior falla y no modifica ese deck. El caso positivo con un ajuste
simulado válido verifica además SKIPPED en la prueba de sesión.

### Migración y límites operativos

`supabase/migrations/20261223200000_atomic_slide_template_ai_design.sql` está
preparada y probada solo localmente. Debe aplicarse con autorización antes de
activar/desplegar esta versión. Sin RPC de reserva el flujo falla antes del
proveedor. No se añadió una dependencia de producción. CI dispone de un paso
para la nueva suite SQL después de instalar el PGlite aislado existente.

Los RPC serializan sus operaciones; las pruebas PGlite comprueban el contrato
transaccional, permisos y rollback. No son una prueba de carga de varias
conexiones de Supabase remoto. En un futuro despliegue hay que evitar mezclar
workers antiguos pendientes con el contrato nuevo de jobId y esperar su cierre
o caducidad antes de iniciar nuevas producciones.

La comprobación visual estática detecta ocultación explícita; no certifica toda
la geometría, contraste o legibilidad de cualquier CSS. La fidelidad del fixture
sí se comparó en Chromium. La revisión semántica de paráfrasis depende también
del auditor: se exigen citas y se rechazan errores, sin prometer infalibilidad.
El ajuste comparte un presupuesto máximo de siete minutos y no inicia otra
llamada de 60 s sin margen suficiente.

Continúan pendientes: aplicación remota de la nueva migración por un operador
autorizado; comprobación de filas/estados reales en Supabase; pruebas manuales
con proveedor real para dos estilos y Academy/Hub, preview, descarga e imágenes.
No están autorizadas en esta tarea. Los tres cambios siguen abiertos y el
trabajo ajeno bajo archive/2026-12-23-iterate-course-slides se conservó intacto.


## Publicación autorizada y prueba real

El usuario confirmó la aplicación en Supabase de la migración transaccional y
autorizó commit, publicación en main y validación de ambos flujos con IA real
sobre el mismo caso denso de Áurea. La aplicación remota se registra por su
confirmación, sin afirmar una consulta SQL independiente. Se mantiene abierto
OpenSpec hasta completar la aceptación real.

## Despliegue y pruebas reales iniciadas — seguimiento

Commit `52968ddf9667de9b3d6a59d549e6be0acf59b942` publicado en main.
Netlify confirmó ready para deploy `6b2c6d779eae6363ce54015d`, publicado
2026-12-24T00:56:27.731Z. La migración remota se registra como aplicada según
confirmación del usuario; no se ejecutó SQL remoto desde esta sesión.

Caso de prueba: Áurea Logística, dossier aprobado compartido por el curso híbrido.
Ambas iteraciones iniciales recibieron exactamente la misma instrucción de
1067 caracteres y respondieron HTTP 202, sin 400 en esos puntos de entrada.

- Hub `00c8e728-2fb7-4b29-84eb-defa5d7d8379`: FAILED por UNSUPPORTED_OUTPUT
  en activities[1].answer, campo reservado previo fuera del copy. Conservó revisión 14.
  Se acotó el ejemplo reservado a los factores del dossier. La edición retiró el
  respaldo vigente y el servidor rechazó aprobarla, correctamente. Se regeneró
  desde fuentes en `f216f214-ce4b-4bad-9f3f-9c5781e75723`: COMPLETED,
  modelo gpt-6.2-sol, revisión 17 y cuatro diapositivas nuevas. Posteriormente
  se aprobó mediante UI, revisión 18. No se alteró el QA para aprobar.
- Academy `29b3ce19-5715-4bc2-8547-7d4b9afefea3`: FAILED al no aplicar IA
  a todas las diapositivas. El endpoint de auditoría conserva stages vacío;
  el diagnóstico público no permite atribuir una causa más específica.
  Conservó el deck previo con QA fechado 2026-12-23T19:11:26.167Z; ese deck
  NO se contabiliza como una generación nueva de esta prueba.

Se inició un reintento con distribución explícita del contenido entre secciones:
misma instrucción de 1308 caracteres en ambos formularios, verificada por igualdad.
Hub: `74091852-cab1-4ec2-bc37-8c4fbd310093`.
Academy: `003bc3fa-e05c-4977-89fc-742258fb5c0b`.
Ambas solicitudes respondieron 202. El último estado leído de Academy fue RUNNING.
El acceso a Chrome se perdió al continuar la conversación, antes de leer los
terminales. No se inició otra generación para sustituir estas ejecuciones.

Pendiente: recuperar acceso a la pestaña CourseForge, consultar ambos estados,
revisar/aprobar si procede, producir el HTML de Hub y capturar las salidas nuevas
lado a lado. No se certifica todavía éxito de las dos iteraciones ni ausencia
de viñetas partidas. No se presentan capturas antiguas como resultado nuevo.
La inspección de una ventana ajena (YouTube) fue rechazada por revisión automática;
se solicitó al usuario dejar visible la pestaña autorizada. Trabajo ajeno intacto.

## Validación desplegada completada — 2026-12-24

Se recuperó Chrome y se consultaron los trabajos existentes; no se reinició la IA.
Commit desplegado: `52968ddf`, Netlify `6b2c6d779eae6363ce54015d` (ready).

| Flujo | Ejecución nueva | Resultado |
|---|---|---|
| Hub | `74091852-cab1-4ec2-bc37-8c4fbd310093` | COMPLETED, gpt-6.2-sol, revisión 19; 4 diapositivas editoriales nuevas |
| Academy | `003bc3fa-e05c-4977-89fc-742258fb5c0b` | SUCCEEDED; gpt-6.1-terra; 21/21 diapositivas aplicadas, 6 lotes OpenAI, sin fallback y warning null |

Entrada: mismo dossier aprobado de Áurea y misma instrucción de 1308 caracteres,
verificada por igualdad en ambos formularios. Los modelos y la granularidad son
los configurados en cada flujo: no se afirma una comparación con idéntico modelo
ni un deck con idéntico número de páginas.

Se revisaron títulos y puntos públicos de Hub; la aprobación por UI conservó las
guardas documentales y produjo revisión 20. El deck nuevo de sesión se produjo
con Base SofLIA e imágenes activadas. Asset `0df6f764-bf6b-5766-a9f8-144b2fab2e74`:
READY, QA PASS, 6 diapositivas tras paginar las 4 editoriales; 4 imágenes listas,
0 fallidas. Academy: QA PASS y 21 diapositivas; 4 apoyos nuevos y fondo reutilizado.
Los estados y trazas nuevos distinguen estas salidas del deck antiguo conservado
por el primer intento fallido de Academy.

No se observó HTTP 400 en las solicitudes de generación registradas (202 en ambos
puntos de entrada), ni al producir y abrir el deck nuevo de sesión. Esta afirmación
se limita a las ejecuciones observadas, no a toda posible solicitud del producto.

Se recorrieron las 6 páginas de Hub y las 21 de Academy en el navegador. Se
comprobaron los rectángulos de texto renderizado contra el lienzo activo: 0 textos
fuera del lienzo y 0 viñetas vacías. Las frases de Hub que excedían el presupuesto
se mantuvieron completas en páginas sucesivas, sin residuos numéricos ni fragmentos
de viñeta. En la página 5, un punto largo se renderiza como párrafo y se conserva.

La comprobación inicial de scrollHeight señaló títulos con 4 px de diferencia;
la inspección de capturas y los rectángulos del texto no mostraron cortes. Se
reemplazó ese indicador por la comprobación de Range contra el lienzo, conservando
la inspección visual. No se cambió el HTML de las diapositivas para realizar QA.

Limitación visual observada: en Hub, página 3, el símbolo % de «6 %» pasa al
renglón siguiente dentro de la misma viñeta. No es una viñeta partida entre páginas,
pero queda como mejora tipográfica; no se declara perfección visual. Academy es
más compacto en esta comparación; Hub presenta títulos mayores y una narrativa
más resumida. Ambos desarrollan datos y condiciones del caso, sin copiar la ficha
base ni mostrar respuestas reservadas.

Evidencia local: `C:/Users/Lordg/.codex/visualizations/2026/12/22/01a29e73-0dce-7541-be42-9da7204392cb/slide-comparison-52968ddf/`.
Contiene academy-audit.json, hub-result.json, puntos públicos, comprobaciones de las
27 páginas y capturas de comparación y daños. Los JPG lado-a-lado son composición
de capturas reales con etiquetas; no son diapositivas reconstruidas o rediseñadas.

Las pruebas reales iniciales fallidas permanecen documentadas arriba. El QA no se
debilitó y se conservó el contenido ante rechazo. La corrección documental del
material reservado se hizo por el editor autorizado, no cambiando fuentes ni
saltándose recibos. La validación específica del diseño de plantillas IA con dos
estéticas contrastantes y la comprobación SQL remota independiente siguen fuera
de esta ejecución; los tres cambios no se archivan automáticamente.

## Nuevas pruebas autorizadas de plantillas — 2026-12-24

Se iniciaron únicamente los dos diseños contrastantes solicitados, desde el
estudio de la app desplegada. Ambos POST specs respondieron 202 y se observó
PENDING. No se repitió BaseSofLIA ni se alteraron prompts/configuración/materiales.

| Estética solicitada | Conversación | Trabajo inicial | Estado observado inicialmente |
|---|---|---|---|
| Editorial oscuro | 45edf33c-7aaa-490f-b94b-f2862328de01 | 49b166b8-7978-42c1-8112-9b283cbe8aab | PENDING, 16:06:59Z |
| Minimalista pastel | 60d677e3-dfd0-4ec2-8fe3-9e7fdbaa338b | c4ef9041-04df-4cbb-a31e-7a08324c545b | PENDING, 16:07:52Z |

La comprobación SQL independiente no se puede ejecutar con las conexiones
actuales: no hay herramienta Supabase/SQL para este proyecto. No se buscaron
credenciales ni se leyeron archivos de entorno. La inspección de respuestas de
la app no sustituye la comprobación SQL independiente.
Se omite la prueba opcional de materiales desactualizados: solo se usa el curso
Áurea autorizado y no se modifican sus materiales aprobados para esta prueba.

### Caducidad de los primeros diseños y único reintento

Ambas instrucciones se conservaron idénticas en el reintento; no se añadieron
requisitos ni se ajustó el prompt del sistema. Tras 15 minutos, la UI mostró
«El diseño con IA no respondió. Vuelve a intentarlo.» Al reservar el reintento,
el mensaje del trabajo anterior pasó de PENDING persistido a FAILED con
`metadata.issues = ["El trabajo superó el plazo de 15 minutos."]`.
La mera proyección de caducidad en la UI no había cerrado antes el registro.

| Estilo | Trabajo anterior | Trabajo del único reintento | Inicio UTC | Respuesta |
|---|---|---|---|---|
| Editorial | 49b166b8-7978-42c1-8112-9b283cbe8aab | 16f19523-37f9-4deb-aef9-536ecafa3595 | 16:22:57 | 202, PENDING |
| Pastel | c4ef9041-04df-4cbb-a31e-7a08324c545b | bd6d487c-d4fc-4c5f-bff7-4e2f27247b80 | 16:23:39 | 202, PENDING |

No hay spec de los intentos caducados ni modelo confirmado en su metadata.
Se registra modelo no disponible: configurar un modelo no acredita que ese
proveedor haya completado una llamada. Estos estados se observaron en la API de
la app mediante Chrome autenticado, no mediante SQL ni inspección de secretos.

### Resultado final de los reintentos — 2026-12-24, 16:39 UTC

Los dos reintentos volvieron a superar 15 minutos sin spec. No se ejecutó un
tercer intento. La UI mostró «El diseño con IA no respondió. Vuelve a intentarlo.»
En la lectura autenticada de la API a las 16:39:07Z, el último mensaje de cada
conversación seguía PENDING persistido, sin issues ni modelo. Se distingue esta
situación del FAILED proyectado por caducidad. No se actualizó la BD para cerrar
los trabajos. Los primeros intentos sí quedaron FAILED con issues al reservar
los reintentos, como se documentó arriba.

| Prueba | ID de trabajo | Estado final observado | Modelo confirmado | QA | Páginas | Imágenes |
|---|---|---|---|---|---|---|
| Editorial inicial | 49b166b8-7978-42c1-8112-9b283cbe8aab | FAILED persistido al reintentar; issue de 15 min | No disponible | No disponible | 0 | 0 |
| Editorial reintento único | 16f19523-37f9-4deb-aef9-536ecafa3595 | Caducado en UI; PENDING persistido a las 16:39Z | No disponible | No disponible | 0 | 0 |
| Pastel inicial | c4ef9041-04df-4cbb-a31e-7a08324c545b | FAILED persistido al reintentar; issue de 15 min | No disponible | No disponible | 0 | 0 |
| Pastel reintento único | bd6d487c-d4fc-4c5f-bff7-4e2f27247b80 | Caducado en UI; PENDING persistido a las 16:39Z | No disponible | No disponible | 0 | 0 |

**P1 — Diseño IA sin resultado con las dos estéticas y su único reintento.**
Escenario: crear una plantilla desde el estudio generado, con cada instrucción
contrastante autorizada. La API acepta 202 pero no aparece ningún spec ni DONE
antes de la caducidad, en cuatro solicitudes. No hay evidencia para atribuir la
causa al proveedor, al validador de HTML o a una fase concreta del worker. No se
verificó que el proveedor llegara a procesar cada solicitud ni su consumo.
Se propone revisar logs operativos filtrados por estos jobId y confirmar entrada,
resolución de configuración, llamada al proveedor y cierre transaccional. No se
leyeron logs amplios ni secretos ni se hicieron cambios para evitar el fallo.

**P2 — La caducidad de UI deja el último trabajo PENDING persistido.**
`slide-template-ai-design-job.server.ts:41` proyecta la caducidad, pero la lectura
no persiste FAILED. Se verificó que los trabajos finales caducados conservan
PENDING y carecen de issues en la API. Los anteriores solo se cerraron al reservar
otro intento. La condición de aceptación de todos los TOOL terminales no se cumple
en esta muestra. Propuesta pendiente: cierre idempotente de trabajos caducados y
garantía de finalización también ante fallo del wrapper del worker; conservar CAS,
rol/tenant, issues no vacíos y rechazo de resultados tardíos. No se aplicó.

No existe una plantilla IA final que permita revisar diferencia visual, rediseño,
ajuste fino, guardado/reapertura o producir sus cuatro decks Hub/Academy. Esas
pruebas quedan bloqueadas y sus tareas siguen abiertas. La prueba importada
paralela también falló por el contrato de visualSlots; detalle en
[su informe](../../harden-imported-slide-templates/reports/verification.md).
No se ofrecen capturas antiguas como si fueran resultados de estas ejecuciones.

Artefacto local de estados filtrados: `template-qa-20261224/ai-job-final-states.json`
bajo la carpeta de visualizaciones de esta sesión. Solo contiene IDs, estados,
marcas temporales, conteos y diagnósticos; no incluye contenido de clientes ni PII.
La captura nueva disponible es una muestra de la plantilla importada, no un deck
del caso denso. La aceptación visual de los tres cambios no se considera cerrada.

Solo se marcó la tarea de importar SofLIA en vivo con la ficha. No se repitieron
verify:pr, suites locales, SQL local ni generaciones BaseSofLIA ya validadas.
Se comprobó el diff propio; no se tocó el trabajo ajeno del archive. No hubo
commit, push, deploy, cambios de código/prompts/fuentes aprobadas, SQL remoto ni
archivo de OpenSpec. Queda para Ingeniería diagnosticar y corregir los bloqueos
con autorización; QA debe repetir únicamente los casos fallidos tras la corrección
y completar preview/descarga, fuentes/CSP, ajuste, estilos y edición. Un operador
Supabase con acceso debe hacer la comprobación SQL opcional pendiente.


## Corrección local autorizada de los tres hallazgos — 2026-12-24

Se conserva arriba la evidencia histórica de las pruebas reales fallidas. Esta
sección documenta cambios locales posteriores, sin atribuirles validación desplegada.

### Diagnóstico y decisión

1. El fallo de `visualSlots.split_reverse` se reproduce con Zod instalado: el
   record de claves enum era exhaustivo, mientras los templates declaran slots
   solo para algunos layouts. Se usa partialRecord con el mismo enum y el mismo
   schema de arrays/slots; no se admiten claves arbitrarias ni se retira ningún QA.
2. El presupuesto anterior era por petición: 240 s, con hasta tres intentos
   y dos modelos por petición (withTextModelFallback captura cualquier error).
   El máximo compuesto era 3 × 2 × 240 s = 1440 s, mayor que los 900 s de caducidad.
   No había deadline conjunto ni señal de cancelación. Es una causa estructural
   confirmada por código y reproducción local de proveedor colgado. No se dispone
   de logs operativos filtrados que acrediten la fase exacta de los cuatro jobs
   históricos: no se atribuye sin evidencia su atasco a OpenAI, CSS o configuración.
3. La lectura solo proyectaba FAILED; no invocaba el cierre atómico. El estado
   persistido se corregía únicamente al reintentar o si llegaba un worker tardío.

Se limita configuración/proveedor/respaldo/reparaciones a doce minutos y, si queda
menos, al tiempo restante desde la reserva menos treinta segundos para cerrar.
AbortSignal llega al SDK Responses; se comprueba antes de fallback/reparación y
tras recibir la respuesta. La expiración devuelve issues design_deadline_exceeded,
conserva el spec anterior y no acepta contenido tardío.
El wrapper y el despacho local intentan persistir fallos con design_worker_failed.
Se añaden marcadores de fase, IDs y estado/modelo, sin instrucciones ni HTML.

La consulta autenticada autoriza la conversación y concilia el último PENDING
caducado con el RPC vigente; conserva actor original desde la fila confiable,
organización, jobId y CAS. Vuelve a leer el mensaje tras el cierre. No se crea
otro trabajo, ni se cambian cuotas, firmas o permisos. No requiere migración.
Es conciliación al consultar, no un barrido periódico. Si el proceso muere y
nadie lo consulta, puede permanecer PENDING hasta recuperar el estudio. Si la
BD o el bootstrap no están disponibles, no se finge un cierre exitoso.

### Verificación local ejecutada

- test:slide-template-import: 79/79, código 0. Incluye GET con estado persistido,
  timeout/cancelación, respuestas tardías, configuración sin presupuesto,
  wrapper idempotente y guardas de rol/tenant; proveedores simulados.
- test:course-delivery: 253/253, código 0. Incluye compilación de importada con
  mapa parcial, QA PASS y cero imágenes planificadas; las guardas previas siguen.
- test:slide-template-design-sql: PGlite aislado, 7/7, código 0. No hay SQL remoto.
- Smoke del fixture SofLIA_en_vivo.html: Chromium local, código 0, 13 diseños;
  métricas exactas y compuerta completa se incorporan al terminar su revisión.

Durante el desarrollo se corrigió una alteración de codificación introducida al
editar un test (rediseñar frente a rediseÃ±ar). Un nuevo fixture insuficientemente
desarrollado falló con insufficient_slide_explanation; se amplió solo ese texto
ficticio para probar el caso válido, conservando el QA de mínimo 60 caracteres.
También se corrigió TS7006 en el callback del test nuevo. Ninguno de esos fallos
se ocultó bajando aserciones, budgets de calidad o tipos.

Logs locales: .tmp/slide-review/repair-import-final.log,
repair-delivery-final.log, repair-sql.log, repair-fidelity.log y
repair-verify-pr.log. Los dos primeros y SQL ya terminaron con código 0;
la compuerta completa se registra al concluir. Los logs iniciales fallidos no
se presentan como pruebas finales satisfactorias.

Se actualizan diseño, escenarios, tareas y arquitectura. No se archiva OpenSpec.
Solo las tareas locales comprobadas se marcan; las pruebas reales siguen pendientes.

### Revisión adversarial y límite del diagnóstico operativo

Revisión del mismo agente (no independiente): se comprobaron rol ADMIN/SUPERADMIN,
scoping de conversación/mensajes por organización, actor original desde BD y CAS
del RPC. Un rol lector no concilia. El wrapper no acepta payload sin firma, y el
cierre no inserta una versión ni sobrescribe DONE/FAILED o un job sustituto.
Se mantuvieron los tests de rechazo de HTML oculto, citas, capacidad y copy breve;
la nueva regresión rechaza layouts desconocidos y valores de slot inválidos.
No se retiraron aserciones para conseguir PASS.

Se intentó consultar la función slide-template-design-background en una sesión
Netlify ya abierta, con el filtro exclusivo del job 49b166b8-7978-42c1-8112-9b283cbe8aab.
El panel no respondió después de aplicar el filtro y no se obtuvo un resultado
legible. No se inspeccionaron logs amplios, secretos ni env. No se infiere de ese
bloqueo que el proveedor causara el atasco. Para confirmar la causa operativa
histórica hacen falta logs filtrados por job/correlación; los nuevos marcadores
de fase solo estarán disponibles tras un despliegue autorizado posterior.

### Cierre de la verificación local — 2026-12-24

Se recogió la salida del proceso completo: `npm run verify:pr`, código **0**,
«Compuerta completada.». El log declara 1426 pruebas en 62 resúmenes de Node,
sin fallos; los scripts posteriores de API, revisión integrada y UI también
terminan PASS. Ese total es la suma de resúmenes del log, no un conteo de casos
únicos deduplicados. Incluye 79 pruebas de plantillas y 253 de sesiones.

| Comprobación | Resultado |
|---|---|
| verify:pr | 0; compuerta completa |
| test:slide-template-import | 0; 79/79 |
| test:course-delivery | 0; 253/253 |
| test:slide-template-design-sql | 0; 7/7 en PGlite aislado |
| Fidelidad SofLIA_en_vivo.html, Chromium | 0; diseño 1: 0,033 %; diseños 2–13: 0 %; errors vacío |
| Lint dentro de verify:pr | 0 errores; 542 warnings; 0 diferencias del baseline |
| Tipos dentro de verify:pr | 0 |
| Grafo dentro de verify:pr | 2594 módulos, 10465 aristas, 0 ciclos, 0 sin resolver |
| docs:check | 0; 723 documentos |
| openspec:validate | 0; 106 elementos |
| git diff --check del alcance propio | 0 |

Las pruebas de API conservan QA bloqueante: el diagnóstico se mantiene y no se
permite utilizar ni descargar un deck rechazado. El cambio no modifica prompts,
fuentes aprobadas ni los validadores de HTML, respaldo o densidad. Las pruebas
locales usan proveedores simulados y no acreditan éxito del proveedor real.

No hubo commit, push, deploy, migración remota ni llamadas de pago. Los archivos
ajenos bajo archive no se modificaron. La última lectura del log quedó bloqueada
momentáneamente por la cuota de revisión automática; al reanudar se recogió la
salida del proceso ya terminado y se verificó el diff sin eludir permisos.

Resultado: correcciones locales verificadas. Sigue pendiente, antes de declarar
resuelta la incidencia desplegada, obtener logs históricos filtrados o verificar
las nuevas fases en un despliegue autorizado y repetir los casos reales fallidos.
No está confirmada la fase exacta donde se atascaron los cuatro jobs históricos.
La recuperación de PENDING abandonado es al consultar el estudio autorizado;
no hay barrido periódico y una BD indisponible impide confirmar FAILED.

Nota de ejecución: un lint focal adicional lanzado desde la raíz terminó con código 2 porque allí no existe eslint.config; la configuración del producto vive en apps/web. Se corrigió el directorio de ejecución, sin añadir configuración ni omitir reglas. El lint de verify:pr ya había terminado con código 0.
Lint focal final desde apps/web: código 0 en wrapper, deadline, servicio de jobs y consulta de conversaciones. Diff --check final: código 0.

## Publicación autorizada y bloqueo de continuidad — 2026-12-24

Se creó el commit `cfb774075583b93c29a75d49e84b2f7cb414f49c` en main,
«Corrige slots parciales y recuperación del diseño de plantillas IA».
Incluye 21 archivos; los dos archivos ajenos del archive quedaron fuera.
La validación local previa sigue siendo la registrada en el cierre anterior.

Se inició `git push origin main`. El proceso sigue esperando la ventana Git
Credential Manager «Select an account» (confirmado por título del proceso).
Todavía no se confirma el push ni el despliegue del commit nuevo. La consulta
pública de Netlify aún muestra publicado `6705b382`, deploy
`6b2d3e892af5ace847833b9a`, ready.

El acceso al navegador local no está disponible en esta conversación. No se
iniciaron generaciones con IA, no se regeneró BaseSofLIA y no hay capturas nuevas
que mostrar. Para continuar se necesita completar la selección de cuenta de Git
y recuperar Chrome. La autorización de publicar y probar ya está concedida;
no se solicita de nuevo, solo se requiere resolver estas condiciones de acceso.

### Integración con main remoto — 2026-12-24

El push pendiente terminó rechazado (fetch first), no publicado: main remoto
había avanzado con 9067a222 y c37ad478. Se descargaron y se integraron mediante
merge sin conflictos, sin force push ni reescritura de cfb77407. El nuevo HEAD
es 2aa38405 y contiene la corrección cfb77407 y los commits remotos.
Se inició verify:pr de la integración, log .tmp/slide-review/merged-verify-pr.log.
Los cambios ajenos sin commit del archive se conservan fuera de la integración.

Chrome volvió a responder «Local browser access is unavailable for this chat»
aunque el usuario indicó haberlo habilitado. No se iniciaron generaciones ni
se usaron capturas anteriores como evidencia nueva. La continuidad de la prueba
requiere acceso autenticado efectivo al navegador.

## Continuación: publicación y nuevas pruebas reales — 2026-12-24

### Integración y despliegue comprobados

Se recogió el log `.tmp/slide-review/merged-verify-pr.log` del proceso ya terminado,
sin repetir la suite: finaliza con «Compuerta completada.», 1426 pruebas declaradas
en 62 resúmenes, cero resúmenes con fallos y scripts de integración PASS. El script
`scripts/quality/run-gate.mjs` solo imprime ese cierre cuando el estado es cero.
No quedaban procesos Node activos. Esto acredita la integración `2aa38405`,
separada del PASS previo al merge; no se recuperó el código de salida del proceso
original desde esta conversación.

`git push origin main` terminó con código 0: `c37ad478..2aa38405 main -> main`.
El primer intento en sandbox falló por DNS; el mismo push con red autorizada
publicó el merge sin force push. HEAD y origin/main contienen la corrección
`cfb774075583b93c29a75d49e84b2f7cb414f49c` y los commits remotos integrados.

La API pública de Netlify confirmó:

- Deploy: `6b2d5bd6f46856840d4c930b`, contexto `production`, rama `main`.
- Commit: `2aa3840543dba9476a1b1be0b7507897cec7ae62`.
- Estado `ready`, `plugin_state: success`.
- Publicado: `2026-12-24T17:53:55.056Z`; build de 90 segundos.
- Se conservó el build configurado en `netlify.toml`; no se leyeron secretos ni env.

Fuente: [metadatos públicos del despliegue](https://api.netlify.com/api/v1/sites/5e614982-274c-4299-8ee1-039935bbbb66/deploys?per_page=1).

### Sesión de QA y conciliación

Chrome está disponible en esta conversación. Las pestañas anteriores pertenecían
a otra sesión de automatización, por lo que se abrieron pestañas nuevas en el
mismo navegador autenticado. Las pruebas comenzaron después de confirmar `ready`
y recargar la aplicación con la nueva versión. Se usaron controles de la UI; CDP
se empleó para observar respuestas y estados de esas acciones, sin extraer
cookies/tokens ni invocar operaciones con credenciales alternativas.

La consulta autorizada de los estudios devuelve los cuatro jobs históricos en
`FAILED`, todos con issues «El trabajo superó el plazo de 15 minutos.»:
`49b166b8-7978-42c1-8112-9b283cbe8aab`,
`16f19523-37f9-4deb-aef9-536ecafa3595`,
`c4ef9041-04df-4cbb-a31e-7a08324c545b` y
`bd6d487c-d4fc-4c5f-bff7-4e2f27247b80`.
Se acredita el estado devuelto por el servidor tras conciliar; no se ejecutó SQL
directo para comprobarlo.

### Intentos nuevos y bloqueos

Se conservaron curso, sesión, lección 14/componente y materiales aprobados,
revisión 20. No se regeneró BaseSofLIA, no se reimportó la plantilla ni se
cambiaron fuentes, copy, prompts o código para conseguir un PASS.

| Plantilla | Flujo | Identidad del intento nuevo | Resultado | Páginas/imágenes nuevas | Modelo ejecutado acreditado |
|---|---|---|---|---|---|
| SofLIA en vivo | Hub | asset determinista `0df6f764-bf6b-5766-a9f8-144b2fab2e74`; QA `2026-12-24T17:56:37.242Z` | `QA_FAILED`, 6 errores | 10 páginas compiladas; 0 planificadas/READY/fallidas | No acreditado: `fit:null`, composición de materiales existentes |
| SofLIA en vivo | Academy | job `662cf113-22df-42a0-896e-923110cbe0ee` | `FAILED`, `ImportedLayoutFitError` | Sin deck nuevo utilizable; 0 imágenes nuevas acreditadas | `modelExecuted:true`, `usedFallback:true`; nombre final `batched-visible-copy-with-fallback`, sin modelo concreto confirmado |
| QA Editorial oscuro | Hub | diseño previo necesario: job `42947042-2158-4ebd-a16f-9965358fdc02` | Bloqueado: sin spec | Sin deck ni imágenes | No acreditado; fallo de arranque del worker |
| QA Editorial oscuro | Academy | mismo job de diseño | Bloqueado: sin spec | Sin deck ni imágenes | No acreditado |
| QA Minimalista pastel | Hub | diseño previo necesario: job `4094045e-dd3b-496c-af72-5f6c3a1f79f4` | Bloqueado: sin spec | Sin deck ni imágenes | No acreditado; fallo de arranque del worker |
| QA Minimalista pastel | Academy | mismo job de diseño | Bloqueado: sin spec | Sin deck ni imágenes | No acreditado |

**Hub importada.** El POST respondió 200: el rechazo de esquema ya no se produce.
El ID del asset coincide con el de Base porque depende de la identidad de los
materiales; no demuestra reutilización de su QA. Las opciones nuevas incluyen
`slideTemplateRunId:9afa245d-31b2-58f3-aefb-770e41408479`, título SofLIA en vivo,
10 páginas y un QA nuevo FAIL. Los seis findings `insufficient_slide_explanation`
afectan a `session_slide_2_1_p1`, `session_slide_2_1_p2`,
`session_slide_2_2_p1`, `session_slide_2_2_p2`,
`session_slide_4_1_p2` y `session_slide_4_2_p2`.
El mínimo de explicación visible es 60 caracteres. El diagnóstico bloquea
preview y descarga; no se eludió. `fit:null`: no se observó `PREPARING` ni ajuste
IA en este intento. `visuals:{status:NONE,planned:0,ready:0,failed:0}` es esperado
para esta plantilla sin huecos. No hubo `imported_layout_overflow` en estos findings.

**Academy importada.** Solicitud 202 a las `17:57:03.459Z`, worker autorizado para
el job y componente correctos. Terminó FAILED a las `17:58:48.425Z`:
«La diapositiva 1 (“Contrastar los resultados con la regla”) no cabe en la
plantilla: tiene 0 textos de contenido y el diseño más cercano (“Título de
muestra”) admite 1». `slideIds:[cover]`. No es un overflow de caracteres por campo:
es incompatibilidad de cardinalidad; no se inventa un finding
`imported_layout_overflow` que el sistema no emitió.
El registro de síntesis informa `appliedSlideCount:20`, `modelExecuted:true`,
`provider:deterministic_fallback`, `usedFallback:true`, `warningPresent:true`.
No acredita una salida íntegra sin fallback ni identifica el modelo concreto.
La UI conserva el asset/preview anterior de 21 páginas y su QA PASS del
`2026-12-24T01:18:20.034Z`: ambos quedan expresamente excluidos del resultado nuevo.
La repetición automática observada del worker fue rechazada por `nonce_consumido`;
no se lanzó un segundo intento desde la UI.

**Diseños IA.** Se reutilizaron las conversaciones existentes y las instrucciones
exactas del encargo. Nuevas reservas 202 a las `17:55:51.575Z` (editorial) y
`17:56:03.842Z` (pastel). Los logs de `slide-template-design-background` muestran
`Uncaught Exception`/`INIT_REPORT ... Status:error` en esos minutos y el reintento
de plataforma a las 11:57 locales: falta `soflia-deck.skill-manifest.json` bajo
ambas rutas `/var/task/src/...` y `/var/task/apps/web/src/...`.
La traza termina en `readTemplateJsonAsset` durante carga del módulo, antes del
handler. El código lo respalda: `slide-template-ai-design-job.server.ts` importa
`slide-template-package.service.ts`, cuyas constantes de módulo leen los manifests
y el ejemplo desde disco. `netlify.toml` no declara esos assets para este worker.
Los logs muestran las invocaciones `4ffd3fd3` y `ddaa03dd`; la relación individual
con cada job se infiere por tiempo, pues el fallo de inicio impide emitir jobId.
Esto confirma un fallo de arranque nuevo observado; no prueba retroactivamente la
fase de los cuatro jobs históricos. No hay respuesta de proveedor ni spec nuevo
que permita guardar biblioteca o generar los cuatro decks dependientes.

No se hicieron reintentos manuales adicionales. Rediseñar, ajustar textos y
estilos, guardar y reabrir quedan pendientes por ausencia de una plantilla IA válida.

### Evidencia visual y límites

Artefactos nuevos bajo
`C:/Users/Lordg/.codex/visualizations/2026/12/24/01a2a92d-86d2-7890-8f1c-587e487e35d5/slide-qa/`:

- `hub-importada-qa.json` y `hub-importada-qa.jpg`.
- `academy-importada-fallo.json` y `academy-importada-fallo.jpg`.
- `design-worker-init-errors.txt` y `academy-worker-log.txt` (sin secretos ni PII).
- `diseno-editorial-jobs.json` y `diseno-pastel-jobs.json` (solo jobs/issues/specCount).
- `lado-a-lado-importada-bloqueos.jpg`: capturas nuevas y etiquetas de flujo/plantilla;
  compara diagnósticos, no diapositivas aprobadas. La etiqueta aclara que el badge
  QA PASS visible en Academy corresponde al deck anterior.

No se puede certificar contenido desarrollado/fiel, geometría, propósitos de todas
las páginas, fuentes/CSP de preview o descarga para los decks nuevos bloqueados.
La consola del panel del curso no devolvió errores al consultarla, pero eso no
acredita las fuentes/CSP del deck que QA impide abrir. No se muestran capturas
anteriores como nuevas. Las tareas de aceptación permanecen abiertas y no se
archiva OpenSpec. Los dos archivos ajenos del archive no se leyeron ni modificaron.

## Corrección del arranque del worker de diseño — 2026-12-24

Autorizada por el usuario tras el bloqueo anterior. Causa confirmada en código:
`slide-template-package.service.ts` leía con `readFileSync`, al cargar el módulo,
`soflia-deck.skill-manifest.json`, `soflia-deck.template-manifest.json` y
`examples/soflia-course-lesson.deck.json` relativos a `process.cwd()`. La función
`slide-template-design-background` importa ese módulo (vía
`slide-template-ai-design-job.server.ts` → `parseSlideTemplateAgentSpec`) y
`netlify.toml` no declara esos archivos para ella, de modo que fallaba antes del handler.

Cambio: los tres JSON se importan de forma estática y quedan dentro del bundle de
cada consumidor. No cambia su contenido ni el contrato del spec. La lectura asíncrona
de `soflia-deck.skill.md` y `example.html` se mantiene: solo la usa
`buildSlideTemplatePackageZip`, que el worker de diseño no invoca.
Sin migraciones, prompts, copy ni cambios de autorización.

Verificación local:

- Reproducción: bundle esbuild de la función (node20, cjs, paquetes externos)
  con el código anterior, cargado desde un directorio sin fuentes:
  «No se pudo leer soflia-deck.skill-manifest.json: ENOENT», igual que en Netlify.
  Con la corrección carga y expone el handler; el bundle no contiene `readFileSync`.
- Prueba de regresión nueva en `slide-template-ai-design.test.ts`: recarga el módulo
  con el directorio de trabajo en una carpeta temporal vacía. Falla con el código
  anterior (79/80) y pasa con el nuevo: `test:slide-template-import` 80/80.
- `tsc --noEmit` de apps/web: código 0.
- `verify:pr` completo, código 0, «Compuerta completada.»: 1427 pruebas declaradas en
  62 resúmenes, ninguno con fallos; lint 0 errores, 542 warnings, 0 diferencias con
  baseline. Un primer intento se detuvo en lint por un `require()` en la prueba nueva;
  se sustituyó por `createRequire` antes de repetir la compuerta.

Pendiente tras desplegar: repetir con IA real un diseño por estilo (editorial y
pastel) y, si hay spec válido, guardar biblioteca y generar Hub + Academy. Los fallos
de la importada (Hub `insufficient_slide_explanation`; Academy portada sin textos de
contenido, `ImportedLayoutFitError`) no se tocan en este cambio.
