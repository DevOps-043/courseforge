# H-03 · Verificación local

Se probó el panel de Base con el controlador real, respuestas HTTP simuladas y componentes secundarios sustituidos. Una consulta demorada de 2,2 segundos con un evento de foco mantuvo el botón deshabilitado y produjo una sola solicitud manual. Con la misma revisión apareció la hora. Ante un 503 se conservó la modalidad híbrida y el reintento mostró la nueva modalidad síncrona. En otra ejecución se simuló un fallo inicial y se recuperó el panel sin recargar.

La primera ejecución de test:course-delivery falló en la carga de video por partes. Con acceso al servidor de prueba local pasaron las 122 pruebas. El script test-hybrid-materials-qa.cjs pasó siete escenarios. Pasaron también OpenSpec y docs:check. Tras la prueba visual se ajustó el manejo asíncrono del controlador para resolver una advertencia de React. TypeScript, ESLint con cero advertencias permitidas en los dos archivos y git diff --check focalizado terminaron con código 0.

No se ejecutó el flujo contra producción ni una compilación completa. La prueba visual cubrió el panel aislado antes del último ajuste asíncrono.
