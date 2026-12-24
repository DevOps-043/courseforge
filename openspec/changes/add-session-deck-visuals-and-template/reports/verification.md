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
