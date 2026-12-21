# H-08 · Evidencia local

En el navegador se compararon los componentes de HEAD y los corregidos con cuatro módulos y cinco objetivos. La prueba demoró la aceptación del POST 850 ms, devolvió una lectura antigua y simuló un fallo de la segunda iteración. El contenedor anterior consultó antes de la reserva y regresó a 1/5. El corregido mostró el bloqueo de aprobación simulado, confirmó el rechazo, ofreció iteración, deshabilitó el botón durante la espera y llegó a 2/5 con el diagnóstico y los cuatro módulos. Se usaron respuestas de red simuladas y estilos reducidos. Después se ajustaron las dependencias de los efectos y la ubicación de errores del rechazo. No se repitió la visita tras esos ajustes.

- `npm run test:syllabus-duration --workspace=apps/web` pasó 40 pruebas.
- `npm run test:syllabus-import-flow --workspace=apps/web` pasó 39 pruebas.
- Compilación de tsconfig.auth-bridge-test.json y ejecución de syllabus-authority-http.test.js desde apps/web con Node. Pasaron 14 pruebas, incluidos rechazo autorizado, denegación y conflicto durante generación.
- Pasaron typecheck, OpenSpec, docs:check y git diff --check. ESLint focalizado detectó dos advertencias previas sobre dependencias de efectos. Se corrigieron, se retiraron las dos tolerancias y la comprobación focalizada posterior salió limpia.

No se ejecutaron verify:pr completo, build ni generación pagada. No se modificó producción. La reproducción controlada demuestra el defecto de sincronización, pero no identifica la respuesta HTTP del curso original del tester.

## Reproducción documental del 18 de diciembre de 2026

En el curso híbrido «QA H1 — Gestión de solicitudes internas» (`940df7d1-1e20-42cd-af62-890e3e02ccd6`), la Base estaba aprobada y `manual-qa-h1.txt` mostraba texto disponible bajo «Solo mis archivos». La primera generación de Temario terminó con «La salida no superó la revisión de respaldo y citas» y Plan deshabilitado.

La generación original validaba la estructura antes de una única auditoría documental, sin reescribir cuando esta encontraba afirmaciones sin respaldo. Tanto el worker como la ruta síncrona ahora utilizan el conjunto documental vigente, aclaran la naturaleza curricular de títulos, estimaciones y actividades, y pueden reescribir una vez con la explicación del auditor y el modelo alterno. La versión reescrita debe superar de nuevo estructura y respaldo antes de persistirse. La prueba cubre recuperación, rechazo reiterado y estructura inválida, sin recibo para las salidas rechazadas.

Tras publicar `03f8a17e` en Netlify (despliegue `6b25889580fb5dc7635754e4`), el mismo curso generó cinco módulos y 15 lecciones con «Validación OK». Se aprobó Fase 2 y se abrió «Fase 3 de 8: Plan». La generación de planes de Hub quedó pendiente de guardar la agenda y el recorrido híbrido. Pasaron 103 pruebas de fuentes, la suite de Temario y Plan, TypeScript, ESLint focalizado y OpenSpec.

## Rechazo e iteración en el curso QA H17

- Architect confirmó «Temario rechazado. Se conservaron los módulos y los comentarios». La acción del panel inició la iteración 2/5. La auditoría documental rechazó la nueva salida y la interfaz conservó los cuatro módulos anteriores y mostró el motivo.
- El botón superior inició la iteración 3/5. Terminó con «Validación OK» y la recarga conservó la versión nueva. Ambas acciones respondieron y la recuperación fue posible sin descartar el temario.
- El código de iteración incorporó el temario anterior como contexto de revisión y conserva los comentarios durante la reescritura documental. Una prueba comprueba ese contexto en ambos prompts y que solo el resultado válido recibe un comprobante documental.
- Pasaron `test:course-sources` (109 pruebas), `test:syllabus-duration`, `typecheck`, `openspec:validate` y `git diff --check`.

### Validación en producción de H-08

Netlify publicó `a1bc1999` en el despliegue `6b26b70be1f2406ae71a1db6`. En «QA H17 — Edición de Base documental», se rechazó la versión 3/5 con un comentario que pedía cambiar el título de la lección 1.2. Architect confirmó el rechazo y conservó el temario. La acción «Iterar temario con los comentarios actuales» completó la versión 4/5 con «Validación OK» y el título «Cuándo asignar el estado Por aclarar». Una recarga completa conservó ambos y la versión quedó disponible para revisión.

## Ventas 101 · Primera iteración

Con ff635296 en producción, Base pasó a APPROVED y conservó tres títulos y cinco objetivos al recargar. La solicitud de Temario con IA fue aceptada. No se reprodujo el error HTTP de la captura. El trabajo de la iteración 1/5 se detuvo por respaldo y citas. Se extendió a Temario la revisión por pares de índices y se validó en el cliente el mismo contrato del servidor. Pasaron 115 pruebas de fuentes, test:syllabus-duration, typecheck y ESLint de los archivos modificados.

## Objetivo vacío en cursos de comunicación

Con cuatro objetivos y una quinta fila vacía, el contrato anterior rechazaba la solicitud completa. La prueba de cada ruta valida que tanto la petición del cliente como la de segundo plano envían cuatro objetivos al generador. Se comprobó la eliminación al guardar, la preservación del mínimo documental y el rechazo de cambios de texto concurrentes. Pasaron test:course-sources del workspace web (117 pruebas), test:syllabus-duration (47), test:course-delivery (170), typecheck y lint sin diferencias de línea base. Las pruebas no consumen IA ni modifican cursos reales.

## Límites de edición

Se verificaron en servidor ambos tipos de Base con 2, 3, 8 y 9 objetivos, más una fila vacía. Se comprobó en la interfaz el recuento de cuatro objetivos con cinco filas y los controles deshabilitados en los extremos. Pasaron las 119 pruebas de fuentes web, las 170 de entrega, test:syllabus-duration, typecheck y lint sin diferencias de línea base.
