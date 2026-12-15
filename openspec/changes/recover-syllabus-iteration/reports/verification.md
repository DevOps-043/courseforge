# H-08 · Evidencia local

En el navegador se compararon los componentes de HEAD y los corregidos con cuatro módulos y cinco objetivos. La prueba demoró la aceptación del POST 850 ms, devolvió una lectura antigua y simuló un fallo de la segunda iteración. El contenedor anterior consultó antes de la reserva y regresó a 1/5. El corregido mostró el bloqueo de aprobación simulado, confirmó el rechazo, ofreció iteración, deshabilitó el botón durante la espera y llegó a 2/5 con el diagnóstico y los cuatro módulos. Se usaron respuestas de red simuladas y estilos reducidos. Después se ajustaron las dependencias de los efectos y la ubicación de errores del rechazo. No se repitió la visita tras esos ajustes.

- `npm run test:syllabus-duration --workspace=apps/web` pasó 40 pruebas.
- `npm run test:syllabus-import-flow --workspace=apps/web` pasó 39 pruebas.
- Compilación de tsconfig.auth-bridge-test.json y ejecución de syllabus-authority-http.test.js desde apps/web con Node. Pasaron 14 pruebas, incluidos rechazo autorizado, denegación y conflicto durante generación.
- Pasaron typecheck, OpenSpec, docs:check y git diff --check. ESLint focalizado detectó dos advertencias previas sobre dependencias de efectos. Se corrigieron, se retiraron las dos tolerancias y la comprobación focalizada posterior salió limpia.

No se ejecutaron verify:pr completo, build ni generación pagada. No se modificó producción. La reproducción controlada demuestra el defecto de sincronización, pero no identifica la respuesta HTTP del curso original del tester.
