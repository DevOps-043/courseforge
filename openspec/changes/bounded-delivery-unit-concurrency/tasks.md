# Tareas

## 1. Preparación

- [ ] 1.1 Comprobar la premisa del diseño: ninguna validación de plan ni de
  materiales lee planes o materiales de otras sesiones. Registrar la evidencia.
- [ ] 1.2 Añadir `DELIVERY_LIMITS.unitConcurrency` con `PLAN: 3` y `MATERIALS: 2`.
- [ ] 1.3 Añadir `applyUnitWrites` con las escrituras por operación del diseño.
- [ ] 1.4 Dejar de mutar `run.snapshot.context.sources`: vista de la ejecución por
  unidad.

## 2. Job

- [ ] 2.1 Sección serie para `persistUnits`, la comprobación de revisión y el guardado.
- [ ] 2.2 Ranuras con estado local por unidad y contador de unidades procesadas.
- [ ] 2.3 Detención del lote: cancelación compartida, parámetro `signal` en
  `generateDeliveryUnit` y descarte de las unidades en curso sin consumir intento.

## 3. Pruebas

- [ ] 3.1 Escenarios 1–11 de la sección «Verificación» del diseño.
- [ ] 3.2 Regresión de las suites existentes del job, de materiales y de fuentes.
- [ ] 3.3 Sembrar y revertir dos regresiones (guardar sobre la base de la unidad en
  lugar del último confirmado, y comprobar la revisión fuera de la sección serie) y
  comprobar que la suite las detecta.

## 4. Documentación y evidencia

- [ ] 4.1 Registrar en `reports/verification.md` las pruebas, la regresión sembrada,
  los comandos y sus códigos de salida.
- [ ] 4.2 Actualizar `docs/operations/synchronous-hybrid-courses.md`: concurrencia
  por operación, efecto de la detención del lote y cómo volver a la ejecución en
  serie.
- [ ] 4.3 Revisión adversarial: pérdida de resultados entre guardados, falsos
  conflictos de revisión, unidades duplicadas, cancelación y consumo de intentos.
- [ ] 4.4 Archivar el cambio después de integrarlo en la rama objetivo.
