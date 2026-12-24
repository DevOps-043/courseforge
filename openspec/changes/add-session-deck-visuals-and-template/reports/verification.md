# Verificación

Fecha: 2026-12-23. Entorno local, sin proveedores reales.

| Comando | Resultado |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` (apps/web) | sin errores |
| `npm run test:course-delivery` | 243 pass, 0 fail (6 pruebas nuevas) |
| `npm run test:remotion` | todas las suites en pass |
| `npm run test:slide-source-refs` | 10 pass |
| `npm run test:slide-template-import` | 44 pass |
| `npm run test:auth-bridge` | 694 pass |

Pruebas nuevas: `session-deck-visuals.test.ts` (composición con plantilla,
planificación, generación/reutilización/fallo de imágenes, snapshot íntegro,
despacho obsoleto, plantilla ajena, HTML alterado) y dos casos en
`delivery-deck-route.test.ts` (CSP y schema del POST).

Pendiente: producción con proveedor real de imágenes y revisión visual.

## Auditoría local de 324c8d0a — 2026-12-23

Revisión sobre main `bbdf93c6`, junto con dd11893b y a3bac9e4, sin cambios de
implementación ni proveedores reales. Véanse
[comandos, BD y revisión conjunta](../../generate-slide-templates-with-ai/reports/verification.md)
y [hallazgos del ajuste y snapshots pendientes](../../harden-imported-slide-templates/reports/verification.md).

- `test:course-delivery`: código 0, 250 pruebas pasan, incluidas rutas/CSP,
  composición, imágenes simuladas, snapshots y ajuste importado.
- `test:slide-template-import`: código 0, 65 pruebas pasan.
- `test:coverage-gaps`: código 0, 118 pruebas pasan.
- `test:auth-bridge`: código 0, 709 pruebas pasan (15 de contrato + 694 restantes).
- La smoke de importación del fixture cumple: 0,033 % en diseño 1 y 0 % en 2–13
  con Chromium 1223. No acredita imágenes generadas por un proveedor real.
- `verify:pr`: código 1; falla el fixture de integración en scripts/test-session-decks.cjs:60, introducido por 324c8d0a. Las 1409 pruebas declaradas de Node pasan; atribución y salida exacta en la verificación conjunta.

No se confirmó un bypass del aislamiento ni de la CSP en la revisión de código.
La organización de la plantilla se resuelve desde la sesión autorizada. La ruta
mantiene origen opaco (`sandbox allow-scripts`, sin `allow-same-origin`), recursos
cerrados por defecto, fuentes data y el origen de Supabase para imágenes; el
iframe añade su propio sandbox. Se verificaron los contratos mediante las
pruebas, no mediante generación desplegada.

La combinación con dd11893b permite una carrera: el checksum del HTML vacío no
distingue dos producciones pendientes con distintas plantillas. Detalle y
reproducción en el informe enlazado; no se corrigió sin confirmación.

Pendiente para QA y operador autorizado: deck real síncrono con base e importada,
imágenes, preview y descarga; comprobación remota de configuración por un
administrador Supabase. Se conservaron abiertos los tres cambios y los archivos
ajenos indicados; no hubo commit, push ni despliegue.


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

## Prueba real desplegada — 2026-12-24

Commit 52968ddf desplegado en main. Hub completó el caso denso con gpt-6.2-sol,
aprobó por UI y produjo 6 páginas Base SofLIA con QA PASS, 4 imágenes READY y 0
fallidas. Academy completó 21/21 con IA real gpt-6.1-terra, sin fallback, QA PASS.
Mismo dossier e instrucción; granularidad y modelos propios de cada flujo.
Se revisaron las 27 páginas: sin texto fuera del lienzo, viñetas vacías ni residuos
entre páginas. Hub separa por líneas «6 %» en una viñeta: mejora tipográfica pendiente.
Los intentos anteriores fallidos, recuperación y capturas reales lado a lado se
conservan en [la evidencia conjunta](../../generate-slide-templates-with-ai/reports/verification.md).
No se validó aún generación real con plantilla importada ni dos estilos de plantilla
IA, por lo que esos pendientes no se marcan como completados ni se archiva OpenSpec.

## Continuación de QA manual — 2026-12-24

La plantilla importada se guardó (run 9afa245d-31b2-58f3-aefb-770e41408479), pero
la producción real quedó bloqueada: Hub HTTP 422 y Academy job
c42bc460-67ad-4608-a656-a869fd7b939a FAILED por ZodError en
`designSystem.visualSlots.split_reverse`. No hay QA ni páginas nuevas de esos
intentos; los PASS anteriores de BaseSofLIA no se atribuyen a la plantilla.
Escenario, referencias y propuesta sin aplicar en
[la evidencia de importación](../../harden-imported-slide-templates/reports/verification.md).
La tarea de aceptación real con importada permanece abierta.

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

## Nueva prueba de sesión con importada tras publicación — 2026-12-24

Se publicó main `2aa38405` con `cfb77407`; Netlify confirmó el commit completo en
deploy `6b2d5bd6f46856840d4c930b`, estado `ready`, a las `17:53:55.056Z`.
Se recogió el PASS de verify:pr integrado desde su log terminado, sin repetirlo:
1426 pruebas declaradas en 62 resúmenes y cierre «Compuerta completada.».

La nueva producción de la sesión `9f81d773-f5dd-47f8-b467-0a1ce64debb1`, con
SofLIA en vivo y materiales aprobados revisión 20, respondió 200. Compiló 10 páginas
y produjo QA FAIL a las `17:56:37.242Z`, con seis findings
`insufficient_slide_explanation`. El asset determinista mantiene ID
`0df6f764-bf6b-5766-a9f8-144b2fab2e74`, pero opciones, plantilla y QA nuevos son
distintos de Base: no se reutiliza su PASS. `fit:null`, sin ajuste IA ni PREPARING
acreditados; `visuals:NONE`, 0 planificadas/READY/fallidas, esperado al no haber huecos.

QA bloqueó preview y descarga. No se eludió ese control ni se modificaron
materiales, copy, fuentes o prompts. BaseSofLIA no se regeneró. La prueba de Academy
con la misma importada falló en la portada; los dos diseños IA siguen sin spec por
fallo de arranque del worker. No hay cuatro decks IA dependientes que revisar.

Resultados, identidades, límites de modelos, logs y comparación nueva lado a lado
de los diagnósticos del caso denso en [la evidencia conjunta](../../generate-slide-templates-with-ai/reports/verification.md#continuación-publicación-y-nuevas-pruebas-reales--2026-12-24).
No se presenta esa comparación como salida visual aprobada ni se reutilizan
capturas anteriores. La aceptación con importada, CSP/fuentes de preview y descarga
continúa pendiente; las tareas permanecen abiertas y OpenSpec no se archiva.
