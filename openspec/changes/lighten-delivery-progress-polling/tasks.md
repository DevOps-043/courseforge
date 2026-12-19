# Tareas

## 1. Servidor

- [x] 1.1 Añadir `deliveryProgress(artifactId)` en `delivery-api.ts`: `requireDeliveryAccess`,
  revisión y modalidad por proyección, ejecución más reciente con las columnas actuales.
- [x] 1.2 Atender `view=progress` en el GET de la ruta; conservar `progress=1` y el GET completo.
- [x] 1.3 Pruebas de servicio: forma, filtros por artefacto y organización, `NEXUS`,
  curso sin revisión y ausencia de lecturas de documento y contexto.
- [x] 1.4 Pruebas de ruta: acceso denegado, 503 reintentable, `no-store` y compatibilidad de `progress=1`.

## 2. Cliente

- [x] 2.1 Extraer la regla de recarga como función pura en `lib/` y probarla:
  misma revisión, revisión distinta, otra ejecución, ejecución terminada y carrera de `expected_revision`.
- [x] 2.2 Usar `view=progress` en `useCourseDelivery` y aplicar la regla, conservando la
  prioridad de la consulta manual y el descarte de respuestas obsoletas.

## 3. Evidencia y documentación

- [x] 3.1 Comparar localmente el tamaño de ambas respuestas con la fixture del dominio y
  registrarlo en `reports/verification.md` como evidencia estructural.
- [x] 3.2 Actualizar `docs/operations/synchronous-hybrid-courses.md` (consulta de progreso,
  compatibilidad y retirada futura de `progress=1`).
- [x] 3.3 Ejecutar `test:course-delivery`, `lint`, `typecheck`, `architecture:cycles`,
  `test:security-boundaries` y `test:hybrid-production`, y registrar códigos de salida.
- [x] 3.4 Revisión adversarial: permisos, respuestas obsoletas, carrera de revisión y
  compatibilidad durante el despliegue.

## 4. Seguimiento TD-31

- [x] 4.1 Montar `useCourseDelivery` y `usePolling` reales con React y jsdom en
  `test:course-delivery`, con red y navegación simuladas.
- [x] 4.2 Cubrir el ciclo de sondeo, recarga, prioridad de la consulta manual,
  cambio de curso, detención y recuperación tras un error.
- [x] 4.3 Comprobar una regresión sembrada y revertida; registrar las compuertas.
