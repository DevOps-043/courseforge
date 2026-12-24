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
