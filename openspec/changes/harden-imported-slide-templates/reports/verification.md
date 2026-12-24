# Verificación

Fecha: 2026-12-23. Entorno local con Supabase, almacenamiento y proveedores
simulados. No se llamó a OpenAI ni se escribió en Supabase remoto.

## Comandos (apps/web)

| Comando | Resultado |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` | sin errores, incluye funciones Netlify |
| `npm run test:slide-template-import` | 53 pasan, 0 fallan |
| `npm run test:course-delivery` | 244 pasan, 0 fallan |
| `npm run test:coverage-gaps` | todas las suites pasan |
| `npm run test:remotion` | todas las suites pasan |
| `npm run test:slide-source-refs` | 10 pasan |
| `npm run test:auth-bridge` | 0 fallan |
| ESLint sobre los archivos modificados | sin hallazgos |
| `import-slide-template-fidelity.smoke.mjs` con `SofLIA_en_vivo.html` | 13 diseños; 0 % de diferencia en 2–13; sin errores |

La smoke usa Chromium de Playwright 1.60
(`SLIDE_IMPORT_QA_BROWSER_CHANNEL=chromium`) por el fallo de Chrome del sistema
descrito en el [diagnóstico](diagnostico-soflia-en-vivo.md).

## Qué cubren las pruebas nuevas

Archivo `imported-slide-layout-selection.test.ts`, sobre la plantilla real con
los límites de la ficha:

- Los 13 diseños infieren `cover`, `agenda`, `section`, `statement`,
  `explanation`, `concepts`, `comparison`, `process`, `data`, `case`,
  `question`, `activity` y `closing`.
- El contenido general nunca cae en diseños semánticos.
- Ningún diseño elegido deja campos de contenido vacíos ni excede máximos.
- La paginación es determinista, conserva el texto íntegro y numera las páginas.
- El QA emite `imported_layout_overflow` y no aplica los presupuestos de la base.
- El render coloca cada texto en su campo, sin texto de muestra.
- El ajuste con IA (proveedor simulado):
  - reescribe solo lo que no cabe;
  - no consulta al modelo si el deck ya cabe;
  - reintenta con correcciones;
  - informa sin truncar;
  - una respuesta inválida no modifica el deck.

En `session-deck-visuals.test.ts`, el flujo del Hub con una plantilla estrecha:

- `PREPARING` sin HTML;
- fallo explícito sin clave;
- el reintento vuelve a despachar;
- el ajuste simulado deja el deck `READY` con `fit: DONE` y sin texto de muestra.

El primer intento dejó a la vista un caso real: viñetas de 51 caracteres en total
no superan la regla de explicación mínima (60). Ahora el deck ajustado se guarda
con su diagnóstico de QA en lugar de un mensaje genérico.

Las pruebas existentes de importación se adaptaron al contrato exacto:

- la diapositiva de ejemplo y la comprobación del editor llenan cada campo;
- el fixture de dos columnas recibe dos textos.

## Pendiente

- Importar «SofLIA en vivo» en la organización, con el subtítulo de Apertura y
  los máximos de la ficha.
- Generar con proveedor real un deck de Academy y uno de sesión con la plantilla.
  El ajuste con IA solo se probó con proveedor simulado.
- `npm run verify:pr` completo no se ejecutó.

## Auditoría local de dd11893b — 2026-12-23

Revisión sobre main `bbdf93c6`, sin correcciones de producto ni proveedores reales.
Resultados comunes, acceso a BD y pendientes en
[la verificación conjunta](../../generate-slide-templates-with-ai/reports/verification.md).
Las skills aplicadas y los logs temporales se identifican allí.

### Comprobaciones ejecutadas

- `npm run test:slide-template-import`: código 0; 65 pruebas pasan.
- `npm run test:course-delivery`: código 0; 250 pruebas pasan.
- `npm run test:coverage-gaps`: código 0; 118 pruebas pasan en 10 ejecuciones.
- `npm run test:auth-bridge`: código 0; 709 pruebas pasan (15 + 694).
- Fidelidad con Playwright 1.60.0 / Chromium 1223: código 0; diseño 1 al 0,033 %,
  diseños 2–13 al 0 %; sin errores de página. Cumple los valores solicitados.
- Chrome del sistema: código 1, `locator.waitFor: Target page, context or browser has been closed`;
  se completó la alternativa Chromium sin cambiar la smoke ni el umbral.
- `npm run verify:pr`: código 1; falla el fixture de integración en scripts/test-session-decks.cjs:60, introducido por 324c8d0a. Las 1409 pruebas declaradas de Node pasan; atribución y salida exacta en la verificación conjunta.

### Hallazgos confirmados

**P1 — El ajuste con IA puede cambiar hechos aprobados y aun obtener QA PASS.**
`apps/web/src/domains/production/slides/import/imported-slide-fitting-ai.server.ts:91`
acepta la propuesta cuando cabe. En el Hub, después de `fitImportedDeckWithModel`,
`delivery-deck.server.ts:297` solo compila y ejecuta QA visual; no vuelve a validar
el respaldo del texto contra los materiales aprobados. El sourceHash conserva
la identidad de los materiales anteriores aunque el contenido reescrito cambie.
Reproducción local con el fixture de sesión: proveedor simulado sustituye puntos
por «La eficacia aumenta siempre un 99 %.». La ejecución termina con fit DONE,
QA PASS y ese dato inventado en el HTML guardado. Esto permite usar un deck que
ya no es fiel al material aprobado. El prompt pide no inventar, pero no es una
guarda de aceptación. Introducido por la reescritura de dd11893b.

**P1 — Un worker anterior puede sobrescribir otro deck pendiente de ajuste.**
`apps/web/src/domains/course-delivery/services/delivery-deck.server.ts:322`
condiciona el reemplazo solo al checksum del HTML. Todos los snapshots que
necesitan ajuste tienen HTML vacío y, por tanto, el mismo checksum. La identidad
del asset no incluye opciones de plantilla. Reproducción: producir con plantilla
A, pausar su proveedor, volver a producir la misma revisión con plantilla B y
liberar A. A sobrescribe B y devuelve sus opciones antiguas. La verificación del
checksum no distingue ambas producciones. Introducido al admitir snapshots sin
HTML en dd11893b sobre el reemplazo por checksum de 324c8d0a.

Ambas reproducciones se ejecutaron llamando a los servicios reales con fixtures
de Supabase/proveedor: `.tmp/slide-review/session-repro.cjs` y su log. Resultado:

```json
{"case":"snapshot_pendiente_reemplazado","emptyHtmlChecksum":"e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855","overwroteNewOptions":true,"fit":"DONE","qa":"PASS","inventedContentPublished":true}
```

El nombre `inventedContentPublished` del probe significa contenido presente en
el snapshot/HTML simulado; no hubo publicación ni escritura remota.

### Pendientes

Ingeniería debe confirmar las correcciones antes de implementarlas. QA y un
operador autorizado deben completar generación con proveedor real en Academy y
Hub; la fidelidad del fixture no sustituye esa prueba. No se archivó el cambio.


## Correcciones autorizadas y cierre local — 2026-12-23

Los hallazgos anteriores se corrigieron. El detalle de los seis casos, la
migración local y todos los comandos/códigos están en
[la verificación conjunta final](../../generate-slide-templates-with-ai/reports/verification.md).

- verify:pr: código 0, compuerta completa; 1417 pruebas declaradas sin fallos y
  scripts posteriores de revisión integrada/producción híbrida en PASS.
- Plantillas final: 72 pasan; sesiones: 252 pasan; cobertura final: 125 pasan;
  Auth Bridge dentro de la compuerta: 709 pasan. SQL aislado: 7 pasan.
- Mismo fixture y umbral: 0,033 % de diferencia en diseño 1; 0 % en diseños 2–13.
- Tipos finales, lint focal, docs:check (724 documentos), openspec:validate
  (106 elementos) y revisión del diff propio: sin errores.
- El ajuste exige revisión de respaldo con citas y rechaza cifras nuevas;
  la producción comprueba checksum y jobId al actualizar. Un resultado antiguo
  no sustituye las opciones nuevas, ni un dato inventado se guarda con QA PASS.
- El mock conserva todas las aserciones y cubre el contrato actual y la etiqueta
  accesible de iteración aunque existan otros labels.

No hubo commit, push, despliegue, SQL remoto ni llamadas pagadas. La migración
20261223200000 sigue pendiente de aplicación autorizada antes de publicar.
Las pruebas con proveedor real, la BD remota y la aceptación visual del contenido
real continúan pendientes. No se archiva el cambio ni se toca el trabajo ajeno.

## Validación manual desplegada: importación bloqueada — 2026-12-24

Se retomó el alcance pendiente sin repetir BaseSofLIA ni las suites locales ya
validadas. Se leyeron las instrucciones, las tres propuestas/diseños/tareas y la
ficha del fixture. Git conserva únicamente los dos archivos ajenos del archivo de
iteración antes de esta anotación; no se modificaron.

En Chrome se abrió Admin > Plantillas > Importar HTML. Se solicitó la selección
de `apps/web/tools/qa/fixtures/SofLIA_en_vivo.html` mediante el selector de archivos
documentado. La operación no terminó con confirmación y la sesión de control
caducó. Al recuperar la pestaña, el modal seguía en Archivo HTML: no se observaron
análisis, campos ni una plantilla nueva en la biblioteca. No se repitió la carga.
La guía de recuperación de la extensión indica comprobar «Allow access to file
URLs»; ese permiso todavía no se verificó y no se afirma que sea la causa raíz.

Resultado: importación pendiente, sin identificador nuevo. No se marcaron tareas
completadas ni se inició generación pagada. Pendientes también los decks de esta
plantilla, los dos diseños IA y sus decks, la revisión de descarga/CSP/fuentes y
la comprobación opcional de BD. Se requiere completar la selección del archivo o
habilitar la carga en la extensión para continuar desde el modal abierto. No hubo
cambios de código/prompts/datos para pasar QA, commit, push, despliegue ni archivo.

## Importación completada y pruebas reales — 2026-12-24

El usuario completó la carga en Chrome. Se guardó la plantilla con run
`9afa245d-31b2-58f3-aefb-770e41408479`, conversación
`1d7687e0-afef-55ba-a961-46e1d502ed1d`: 13 diseños, 0 scripts y 0 recursos
retirados. Se revisaron los 13 propósitos, se asignó subtitle al segundo campo de
Apertura y se aplicaron todos los máximos de la ficha. No quedó decoración.
La muestra de Apertura carga sus fuentes incrustadas (Newsreader, Inter Tight,
IBM Plex Sans; document.fonts.status loaded) sin errores/warnings de consola
observados. Esto acredita la muestra, no la CSP ni la geometría del deck de Hub.

| Prueba | ID | Resultado | QA nueva | Páginas nuevas | Imágenes nuevas |
|---|---|---|---|---|---|
| Hub con importada | plantilla 9afa245d-31b2-58f3-aefb-770e41408479 | POST deck HTTP 422 | No disponible | 0 | 0 |
| Academy con importada | c42bc460-67ad-4608-a656-a869fd7b939a | solicitud 202; trabajo FAILED | No disponible | 0 | 0 |

**P1: producción bloqueada para la plantilla importada sin slots.** Hub responde
«El contenido no se pudo componer con la plantilla seleccionada. Elige otra
plantilla o revisa los títulos y puntos en Materiales.» Conserva el deck anterior
BaseSofLIA; su QA PASS no pertenece a esta prueba. No se alcanzó PREPARING.
Academy devuelve ZodError: expected array, received undefined, path
`designSystem.visualSlots.split_reverse`. No se reintentó ni se cambiaron materiales.

Código: `slides/specs/course-deck.schema.ts:178` usa z.record con claves enum;
`slides/templates/slide-template-design-system.server.ts:66` construye slots desde
los layouts declarados y `:131` los incorpora. Un mapa parcial no satisface el
contrato exhaustivo. Hub valida el deck compuesto en `delivery-deck.ts:80` y
oculta la excepción con el 422 de `delivery-deck.server.ts:168`. La coincidencia
con el fallo de Hub es una inferencia del código; la traza exacta solo se obtuvo
de Academy. Propuesta pendiente de autorización: definir explícitamente el mapa
parcial permitido, manteniendo la validación de cada slot y rechazando claves
ajenas; añadir regresión de plantilla sin imágenes por ambos consumidores.

La ausencia intencionada de imágenes no se considera fallo visual. El rechazo de
esquema impide verificar selección semántica, paginación/ajuste, overflow por
campo, preview/descarga nuevos y CSP del deck. No se certifica esa aceptación.
Evidencia local en `template-qa-20261224/` bajo la carpeta de visualizaciones de
esta sesión: import-review.json y plantilla-importada-muestra.jpg (solo muestra,
no salida nueva del caso denso). No hubo commit, push, deploy ni cambios de QA.

Comprobación adicional acotada (sin repetir suites): Node + Zod instalado,
`z.record(z.enum(["split","split_reverse"]),z.array(z.string()))` con
`{split:[]}` devuelve `success:false`, issue invalid_type esperado array en
split_reverse. Código de salida 0. Confirma la semántica exhaustiva de la
biblioteca instalada; no es por sí sola una reproducción íntegra del POST Hub.
No se modificó el contrato para conseguir un PASS.

Los dos diseños IA y sus reintentos también caducaron sin spec. No se pudo
extender la aceptación real a sus decks. Estados, issues, distinción entre fallo
proyectado y PENDING persistido, y siguientes pasos en
[el cierre de las pruebas IA](../../generate-slide-templates-with-ai/reports/verification.md).
Las tareas de generación/preview/descarga real continúan abiertas; no se archivó.

## Corrección local posterior a QA — 2026-12-24

Se admite el mapa parcial de slots mediante partialRecord, conservando enum,
schema de slots, límites y todo el QA. Regresiones Academy/Hub con importada sin
imágenes: compilan y mantienen QA. Plantillas 79/79, sesiones 253/253 y SQL
aislado 7/7 pasan. Presupuesto del worker, conciliación de estado, fallos iniciales
y límites en [la evidencia conjunta](../../generate-slide-templates-with-ai/reports/verification.md).
La aceptación desplegada con importada y diseños IA sigue abierta: no hubo
commit, push, deploy ni nuevas llamadas de pago en esta corrección.

### Cierre local de la compuerta — 2026-12-24

verify:pr terminó con código 0 y «Compuerta completada.»: 1426 pruebas declaradas
en 62 resúmenes y scripts de integración en PASS. Plantillas 79/79, sesiones
253/253, SQL aislado 7/7. Fidelidad: 0,033 % en diseño 1 y 0 % en 2–13, sin errores.
Docs:check 723 documentos, OpenSpec 106 elementos y diff --check: código 0.
Detalle, fallos iniciales, diagnóstico de presupuesto y limitación de logs
históricos en [la evidencia conjunta](../../generate-slide-templates-with-ai/reports/verification.md).
No hubo commit, push, deploy ni nuevas llamadas de pago; aceptación desplegada pendiente.

## Nueva prueba tras publicación — 2026-12-24

El merge `2aa3840543dba9476a1b1be0b7507897cec7ae62`, que contiene `cfb77407`,
se publicó en main. La compuerta integrada termina con «Compuerta completada.»
(1426 pruebas declaradas en 62 resúmenes, sin fallos). Netlify confirmó deploy
`6b2d5bd6f46856840d4c930b`, `ready`, publicado `2026-12-24T17:53:55.056Z`.
Las pruebas siguientes usaron esa versión y los materiales aprobados revisión 20.

| Flujo | Intento nuevo | Resultado real |
|---|---|---|
| Hub | SofLIA en vivo; QA generado `17:56:37.242Z`, asset `0df6f764-bf6b-5766-a9f8-144b2fab2e74` | POST 200, 10 páginas, `QA_FAILED`: seis `insufficient_slide_explanation`; 0 imágenes previstas, esperado; preview/descarga bloqueados |
| Academy | Lección 14, componente `a0395945-4e5f-46ec-8772-f1cb2793ad0b`, job `662cf113-22df-42a0-896e-923110cbe0ee` | `FAILED`: portada `cover` sin textos de contenido frente a un campo obligatorio del diseño «Título de muestra»; `ImportedLayoutFitError` |

El error de slots anterior no reapareció. Hub no necesitó ajuste (`fit:null`):
no se acredita una llamada IA nueva ni PREPARING. Academy registró ejecución de
síntesis, pero con fallback parcial/final (`modelExecuted:true`, `usedFallback:true`,
`provider:deterministic_fallback`), sin modelo concreto confirmado en la traza.
No se atribuye a este intento el badge QA PASS ni el preview Base anterior de
21 páginas que Academy mantiene en UI. Tampoco el ID determinista de Hub permite
confundir su nuevo QA FAIL con el PASS anterior.

No hubo `imported_layout_overflow` por campo: Hub emitió insuficiencia de
explicación y Academy una cardinalidad incompatible en portada. Se preservaron
los diagnósticos originales sin reclasificarlos. No se editaron materiales,
plantilla, fuentes ni prompts; tampoco se reimportó SofLIA en vivo ni se regeneró
BaseSofLIA. La aceptación real, revisión de páginas y descarga permanece abierta.

Capturas nuevas lado a lado de los bloqueos, jobs, logs de worker y resultados de
los dos diseños IA constan en [la evidencia conjunta](../../generate-slide-templates-with-ai/reports/verification.md#continuación-publicación-y-nuevas-pruebas-reales--2026-12-24).
Es una comparación de diagnósticos del caso denso, no de decks aprobados nuevos.
No se archivó OpenSpec ni se marcaron tareas de aceptación incumplidas.

## Portadas con huecos en plantillas importadas — 2026-12-24

Autorizada por el usuario tras reproducir en Hub el mismo fallo que Academy:
«La diapositiva 1 (“Conservar cada numerador junto a su denominador”) no cabe en la
plantilla: tiene 0 textos de contenido y el diseño más cercano (“Título de muestra”)
admite 1». Causa: el origen considera válida una portada con solo título
(`coverLeadFromContent` devuelve vacío si no hay texto inicial en las fuentes),
mientras que `importedLayoutValues` exigía un texto por campo y
`paginateForImportedDesign` excluye las portadas.

Cambio (`imported-slide-layout-selection.service.ts`, `imported-slide-renderer.service.ts`):

- Los diseños con propósito `cover` aceptan menos textos que campos de subtítulo y
  contenido, nunca más. El resto de propósitos conserva la coincidencia exacta.
- A igual propósito se elige el diseño con menos campos vacíos.
- El renderer elimina del HTML los campos de subtítulo o contenido vacíos, de modo que
  no quedan marcadores «de muestra» ni bloques en blanco.
- No se inventa texto, no cambian prompts, copy, materiales ni el QA de explicación.

Verificación local:

- Prueba nueva con la fixture SofLIA en vivo: portada con solo título → diseño de
  portada, sin misfits, título renderizado, campos vacíos eliminados y sin «de muestra».
  Con el código anterior falla con el mismo `ImportedLayoutFitError` observado.
- Prueba nueva: la portada sigue rechazando textos sobrantes.
- La prueba previa «ningún diseño deja campos vacíos» se acota a los tipos que no son
  portada. `test:slide-template-import` 82/82.
- `verify:pr` completo, código 0, «Compuerta completada.»: 1429 pruebas declaradas en
  62 resúmenes, ninguno con fallos; lint 0 errores, 542 warnings, 0 diferencias.

No resuelve el QA FAIL de Hub por `insufficient_slide_explanation` (seis páginas por
debajo de 60 caracteres de explicación), que sigue pendiente. La comprobación con IA
real tras el despliegue requiere navegador.
