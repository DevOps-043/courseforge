# Verificación local — 2026-12-28

## Diagnóstico
Reporte: «el flujo de generación de contenido a partir de documentos no me deja generar el temario». Causa confirmada en código, no en datos de producción: Temario aplicaba el contexto directo de 120,000 unidades a todas las fuentes READY. Base admite hasta 1,200,000 mediante lotes. Ver [design.md](../design.md).

## Resultados
| Comando | Resultado |
| --- | --- |
| `npm run test:course-sources -w apps/web` | 132/132 |
| `syllabus-authority-http.test.js` (dentro de `test:auth-bridge`) | 15/15 |
| `npx tsc --noEmit -p apps/web/tsconfig.json` | sin errores |
| `eslint` sobre los archivos modificados | sin hallazgos |
| `npm run openspec:validate` | 109/109 |
| `npm run docs:check` | 791 documentos verificados |
| `npm run verify:pr` | compuerta completada (lint, typecheck, `db:migrations:check`, auth-bridge y suites de producto) |

Durante la implementación, la primera ejecución de `test:course-sources` falló en 10 pruebas del worker de Base. El schema de evidencia se evaluaba al cargar el módulo y esa prueba sustituye `course-source-base-batches`. Se corrigió construyéndolo al usarse.

## Escenarios cubiertos
- Fuente larga con lectura completa de Base: contexto = citas, manifiesto completo en el snapshot, sin nuevos lotes ni llamadas al modelo.
- Sin lectura completa, revisión distinta, cita ausente del fragmento y respuesta malformada: 409 sin snapshot.
- Fuente corta: contexto directo sin consultar la RPC.
- Comprobación previa: WEB_ONLY sin consultas, 409 sin fragmentos o sin evidencia, 413 con más de 1000 fragmentos y parámetros de tenant correctos.
- POST: el rechazo previo devuelve 409 sin `update`/`insert` en `syllabus`.
- RPC ausente: 503 que nombra la migración pendiente.

## Revisión adversarial (propia)
- Tenancy: la RPC es `security definer`, solo `service_role`, y comprueba `artifacts.organization_id` y `course_source_settings` por organización. Las ejecuciones de lotes se filtran por curso, organización y revisión. Los llamadores ya autorizan (ruta) o verifican la firma (worker).
- Vigencia: la revisión de la RPC se compara con la política leída. Las citas se revalidan contra el texto actual antes del snapshot, y `assertCourseGenerationCurrent` se ejecuta antes de devolver el contexto.
- Sin texto privado en logs: el nuevo `warn` registra solo `artifactId` y `status`.

## Pendiente (requiere autorización)
- La SQL de la migración no se ejecutó contra ninguna base de datos. Solo pasó la comprobación de historial de migraciones.
- Aplicar `20261228130000_syllabus_documentary_evidence.sql`, desplegar aplicación y worker y hacer el piloto con un curso de más de 120,000 unidades.
- Los cursos que ya agotaron sus 5 iteraciones requieren descartar el temario (si hay módulos) o una intervención autorizada. No se modificaron datos.
- Plan instruccional mantiene el mismo límite.
