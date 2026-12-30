## Diagnóstico

Estado: Entrega 0 implementada localmente; diseño del panel pendiente. El prototipo
8e295cfa sigue en prototype/workflow-errors. Véanse la
[revisión de Fase 0](phase-0-review.md) y el [plan ajustado](implementation-plan.md).

Se encontraron 32 consumidores de Sonner sin un contenedor global montado,
estados locales de error dentro del scroll y un aviso de Base con temporizador.
La inspección y cobertura quedan en el inventario enlazado desde docs/README.md.

## Decisiones para el diseño futuro

El registro identificará recurso, operación y ocurrencia. Se descarta deduplicar
solo contexto/texto o reflejar errores locales mediante useEffect por defecto.
Se reporta en catch/rama de error, con excepciones justificadas individualmente.
El panel será el único destino de errores del alcance habilitado, sin escape a
Sonner para opciones/JSX. Sonner conserva éxito, información y carga.

Los errores de sondeo usan la regla aprobada: una emisión por racha, guarda al
emitir, reinicio tras consulta correcta e id estable del recurso. No se cambia
el sondeo para evitar spam. Un fallo de transporte no demuestra ausencia de
efecto; el plan documenta contratos P1 y redacción neutral donde falta evidencia.

Entrega 0 solo monta Sonner en el proveedor raíz. El portal/popover y CSS podrán
reutilizarse selectivamente del prototipo, sujetos a revisión de capas,
accesibilidad y limpieza por identidad. No están implementados en esta rama.

## Impacto y límites

Cambios mecánicos pequeños en consumidores de UI; sin cambios HTTP, permisos,
datos, reintentos ni publicación. No se conserva un historial al recargar ni se
añade telemetría remota. Los checks editoriales y estados vacíos no son errores
operativos. El alcance no acredita todos los fallos posibles de proveedores.

## Validación y recuperación

Pruebas del registro, QA de componentes reales con HTTP simulado, responsive,
temas, teclado, overlays y diálogo nativo; suites existentes y gate del proyecto.
Reversión mediante retirada de conexiones/host, sin migraciones. El informe de
verificación conserva resultados y fallos reales.
