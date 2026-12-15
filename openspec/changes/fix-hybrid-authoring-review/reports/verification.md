# Comprobaciones locales del 15 de diciembre

## Alcance por hallazgo

- H-01 y H-04. El flujo híbrido omite portada en el contrato actual. Se explica en creación y se separa guardar de iniciar IA.
- H-02, H-03 y H-06. Captura documental editable, revisión y recuperación de la etapa. Actualizar estado confirma hora o error de consulta.
- H-07 y H-08. El editor de temarios generados permite ordenar, rechazar e iterar. Los temarios suministrados conservan la revisión de importación.
- H-05 y H-09 a H-12. Aviso de requisitos, acceso a los tramos añadidos y distribución por módulo. La programación se realiza tras publicar. Cupo y sede se coordinan con la organización.
- H-13 a H-15. Learning 07c2f12e orienta sobre publicación y activación, agrupa documentos y enlaza alumnos y asignación según permisos. El informe no acredita que el curso se enviara.
- H-16. Advertencia del navegador para cambios de creación, borrador, ajustes, edición del temario, recorrido y programación de ediciones.

## Ejecución

- npm run verify:pr salió con 1 por advertencias de React. Tras corregirlas y retirar dos tolerancias obsoletas, salió con 0, incluidas las pruebas de seguridad y 120 de impartición.
- npm run test:course-sources -w apps/web y npm run test:syllabus-duration -w apps/web salieron con 0. Se probaron escritura y reintento sin generación, organización ajena, revisión obsoleta, identidad y límite de lecciones.
- Tras los últimos ajustes de bloqueo durante el guardado, agrupación y comprobación de propósito, se repitieron test:course-sources (87), lint y typecheck con salida 0. Lint informó 556 advertencias previas sin incremento.
- Ejercicio local temporal con React y JSDOM y servicios simulados, salida 0. Se rechazó un temario y se regeneró con respuesta directa. Una segunda petición pendiente no inició sondeo prematuro y, al responder en segundo plano, se cargó la nueva versión. La vista guardó los movimientos por arrastre de módulo y lección y por botón.
- En Learning pasaron 23 pruebas Vitest de hybrid-publication-workspace, instructor-workspace y hybrid-course-tenant-scope, además de ESLint en los archivos modificados. Se comprobó el enlace administrativo, su ausencia para instructores y la advertencia al recargar una programación modificada.

Sin despliegue, generación pagada, publicación, SQL remoto, build, QA visual ni sesión real en Hub. Las pruebas locales no acreditan el estado del curso del informe en producción.
