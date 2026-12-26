# Tareas

## 1. Repositorio

- [x] 1.1 Extraer de `readDeliveryContext` los lectores `assertDeliveryArtifact`,
  `readDeliveryCurriculum`, `readDeliveryNexus` y `readDeliverySources`, sin cambiar
  su resultado ni el orden de autorización.
- [x] 1.2 Añadir `readDeliveryRunInputs` y el tipo `DeliveryRunInputs` con las
  lecturas por operación del diseño.
- [x] 1.3 Ajustar los tipos de `sessionPlanInputHash`, `sessionMaterialInputHash` y
  `UnitStep.context` al subconjunto que usan.

## 2. Job

- [x] 2.1 Sustituir `readDeliveryContext` por `readDeliveryRunInputs` en el bucle de
  `executeDeliveryRun`, conservando las comparaciones de huellas.
- [x] 2.2 Leer el workspace completo en la primera unidad de la invocación, conservar
  el documento confirmado en memoria y comprobar solo la revisión en las siguientes.
- [x] 2.3 Registrar `entradas_leidas` con `documento` y `durationMs`.

## 3. Pruebas

- [x] 3.1 Escenarios 1–7 de la sección «Verificación» del diseño.
- [x] 3.2 Regresión de las suites de generación existentes.
- [x] 3.3 Sembrar y revertir una regresión (por ejemplo, partir del documento sin la
  última unidad confirmada) y comprobar que la suite la detecta.

## 4. Documentación y evidencia

- [x] 4.1 Registrar en `reports/verification.md` las consultas y bytes leídos por
  unidad antes y después con la fixture del dominio, como evidencia estructural.
- [x] 4.2 Actualizar `docs/operations/synchronous-hybrid-courses.md` si describe las
  lecturas del job, e indicar el evento `entradas_leidas`.
- [x] 4.3 Ejecutar las compuertas del diseño y registrar comandos y códigos de salida.
- [x] 4.4 Revisión adversarial: equivalencia de huellas, documento en memoria
  desfasado, aislamiento por organización y detección de cambios a mitad de ejecución.
  Ejecutada; RA-01 de prioridad baja corregido por decisión del supervisor, con evidencia
  en `reports/verification.md`.
- [x] 4.5 Archivar el cambio después de integrarlo en la rama objetivo.
