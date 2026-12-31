## Trabajo local previo a la aclaración de alcance

Registro histórico del prototipo; estas casillas no equivalen a aceptación del
plan posterior ni autorización para continuar implementando.
- [x] Inventariar superficies de error y documentar cobertura y límites.
- [x] Montar avisos globales y conectar errores contextuales de los flujos.
- [x] Verificar persistencia, deduplicación, teclado, overlays y responsive.
- [x] Ejecutar tipos, validadores y gate; registrar resultados reales.

## Documentación posterior de la localización

- [x] Consolidar casos por flujo, condición, mensaje y archivo con IDs documentales.
- [x] Separar validaciones, fallos y diagnósticos de incidentes reales de producción.
- [x] Conservar el índice técnico y distinguirlo de la implementación local previa.
- [x] Validar enlaces y comprobar que esta ampliación no cambió código.

## Planificación posterior

- [x] Priorizar flujos por impacto y riesgo, sin atribuir frecuencia no medida.
- [x] Preparar fases, alcance, criterios de aceptación y validación futura.
- [x] Validar los enlaces del plan y comprobar que la planificación no cambió código.

## Entrega 0 de la rama feat/visible-workflow-errors

- [x] Guardar el prototipo no aceptado en prototype/workflow-errors, separado de main.
- [x] Completar el inventario B3 y contrastar guardas, llamadores y frecuencia.
- [x] Aplicar mitigaciones aprobadas de una emisión por racha, sin cambiar sondeos/textos.
- [x] Ejecutar pruebas focalizadas, lint, tipos, suite de curación y smoke local simulado.
- [x] Guardar el Toaster revisado en un commit exclusivo de providers.tsx.
- [x] Traer solo documentación de planificación; excluir código e informes de implementación del prototipo.
- [x] Ajustar plan, contratos P1 y revisión verificada del prototipo.
- [x] Validar documentación/evidencia final y preparar el commit documental local.

## Ejecución futura del plan

- [x] Fase 0: revisión documental y ocho decisiones aprobadas por la persona responsable (2026-12-30).
- [x] Paso 0: crear feat/workflow-errors-phase-1 desde 7bad1631 y registrar las decisiones aprobadas.
- [x] Precondición 1.2: frontera cliente con identidad verificada desde seis layouts,
  autorizada el 2026-12-30; ver [registro de identidad](reports/phase-1-identity-stop.md).
- [x] Fase 1: contrato, store, panel y capas desde cero, sin consumidores.
- [x] Fase 1: pruebas de identidad/rachas y fixture Chrome a 320/1280 en claro/oscuro.
- [x] Fase 1: script test:workflow-errors en verify y smoke separado en CI.
- [x] Fase 1: arquitectura y delta de especificación actualizados.
- [x] Fase 1: cerrar revisión adversarial y verificación final con evidencia real;
  verify:pr termina con código 0 y el piloto de Fase 2 sigue pendiente.
- [x] Preparar [revisión previa de Fase 2](reports/phase-2-review.md), sin código:
  mapear consumidores, efectos no confirmados y lectura inicial de diagnósticos.
- [ ] Fase 2: resolver las decisiones de la revisión e integrar y aceptar el piloto de Creación/Base.
- [ ] Registrar aceptación humana al cerrar Fase 2 antes de continuar con HeyGen/Publicación.
- [ ] Fase 3: aceptar HeyGen, Publicación y guardado crítico en unidades separadas.
- [ ] Fase 4: completar las etapas del curso.
- [ ] Fase 5: completar sesiones, importaciones, producción y herramientas auxiliares.
- [ ] Fase 6: cerrar evidencias y comprobaciones de la entrega local.

## Incidencia de Materiales revisada el 2026-12-31

- [x] Registrar `ERR-MAT-08`: divergencia de lecciones frente al plan y causa
  reemplazada por `GENERATION_FAILED`; separar evidencia de la hipótesis de política.
- [x] Implementar sincronización y clasificación con conservación selectiva y pruebas;
  ver [cambio funcional y verificación pendiente](../sync-material-lessons-with-plan/tasks.md).
