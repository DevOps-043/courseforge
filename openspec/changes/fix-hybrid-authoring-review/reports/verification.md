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

## Seguimiento de la segunda sesión

- H1. La prueba del auditor de Base reproduce una primera cita sin coincidencia, confirma un solo recibo después de corregirla y conserva el rechazo sin recibo cuando falta respaldo. El worker deja ESCALATED y no escribe contenido rechazado. Sin documentos ni diagnóstico de la ejecución concreta no se puede clasificar el rechazo original.
- H2, H3 y H-09 a H-11. Se comprobó la propuesta inicial, la revisión de huella tras cambiar el temario y la persistencia de destinos. Prueba temporal de React con JSDOM, con controlador simulado, de creación y retirada cercana de ambos tipos de tramo, cambio de destino, guardado y reapertura. El primer intento de prueba accionó el filtro general. Corregido el selector de la prueba, pasó.
- H3 también se cubrió en Producción. Se verificaron 50 pruebas de la ruta de automatización, incluida la herencia sin borrar clips y el bloqueo previo a la escritura de una aprobación incompleta.
- H-06 y H-07. Pruebas temporales de React con JSDOM para pasos 2 a 8, cambio de curso, arrastre nativo, toque simulado y flechas. El identificador implícito se materializa antes de desplazar la lección. Los temarios importados conservan su proceso de confirmación.
- H-13 a H-15. Academy 3e1b289b. Pasaron 50 pruebas de acciones del curso, taller, aislamiento y decisión de publicación, además de ESLint de los archivos TypeScript cambiados. type-check:features salió con 2 por diez errores en componentes compartidos, administración, autenticación, landing y personalización fuera de los archivos de instructor y sesiones. Se conserva la portada disponible. La evidencia local no confirma el envío real del curso del informe.
- Architect. Salida 0 en test:course-sources (88), test:course-delivery (126), test:syllabus-duration, test:hyperframes, typecheck y ESLint de las últimas ediciones. El comando adicional test:auth-bridge salió con 1. Se compararon los nombres de los quince fallos con una copia aislada de las fuentes de 16fe7018, con los mismos quince resultados fallidos. La prueba específica de automatización pasó en ejecución independiente.
- No se usaron credenciales, documentos privados de producción, IA de pago, despliegues, ni una cuenta autenticada de Academy. No se hizo prueba física en un dispositivo táctil.
- verify:pr salió inicialmente con 1 por ausencia de @netlify/zip-it-and-ship-it. Se instaló la versión 16.6.0 del lock en scripts/node_modules. Pasaron test:video-integrity-dispatch y la repetición completa de verify:pr con código 0. test:remotion salió con 1 por la instalación local 4.0.484 y pasó tras instalar la versión declarada 4.0.547 en apps/web/.tmp/remotion-tests. Sin cambios en los manifiestos o lockfiles. La copia de contraste de autenticación quedó en .tmp/qa-16fe7018-base al bloquearse su limpieza automática.

## Integración con main 15628a7f

Se conservan el editor documental, la actualización de estado, las reservas de iteración y las preguntas de sesión de main. La agenda se actualiza al guardar y revisar el temario. Pasaron verify:pr, las 134 pruebas de impartición, 89 de fuentes y 5 de duración del temario. No se realizó un despliegue.
