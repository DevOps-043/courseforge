# Fase 1 · Recuperación de Base

Base local 15628a7f. H1 y huecos de H-02. No se conoce el código del curso del tester. No se consultó producción.

## Evidencia local

Antes del arreglo fallaron seis casos de servicio, worker y edición. El renderizado de la ficha también falló al esperar el diagnóstico específico.

- Pasaron 97 pruebas con `npm run test:course-sources --workspace=apps/web`. El worker ejecutó el servicio de revisión con el proveedor y Supabase simulados. Una cita inexacta seguida de una válida produjo un recibo y guardó Base. Dos rechazos dejaron ESCALATED sin guardar la salida. Se verificaron el límite temporal, la revisión obsoleta, los campos de autoría con plantilla anterior y la generación web.
- Pasó `npm run typecheck`. Pasó `npm run lint` con 556 advertencias de la línea base y cero diferencias.
- Pasaron `npm run openspec:validate` (83 elementos), `npm run docs:check` (561 documentos) y `git diff --check`.
- Inspección visual en Chrome del HTML generado por React con datos ficticios y estilos del proyecto, a 900 px y en un contenedor de 390 px. El aviso y los cuatro campos se ven completos. La navegación y la configuración avanzada se simularon. No se probó una sesión autenticada.

## Confirmación del tester

1. Abrir un borrador documental con Base fallida y comprobar el mensaje, los cuatro campos y «Reintentar Base».
2. Editar los campos, guardar sin IA y recargar. Confirmar que la versión anterior en otra pestaña no permite sobrescribir ni generar.
3. En un entorno autorizado con presupuesto, reintentar con los documentos originales y comprobar el resultado. Para verificar reutilización de lotes mantener título, propósito y fuentes. En caso de fallo, recoger solo el código de diagnóstico.

La validación con Supabase y modelos reales corresponde a la fase 5. Sin publicación, despliegue ni SQL remoto.

## Verificación de integración local

Pasó `npm run verify:pr` con código 0, incluidas las 133 pruebas de impartición. La primera ejecución en sandbox falló al buscar el manifiesto en una ruta temporal. Se reprodujo con `node --test scripts/capture-background-deployment.test.mjs` y pasó fuera de la sandbox sin modificar el verificador. También pasó ESLint focalizado sobre la prueba ampliada del worker.
