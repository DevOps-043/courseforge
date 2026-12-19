# Tareas

## 1. Servidor

- [ ] 1.1 Añadir `deliveryProgress(artifactId)` en `delivery-api.ts`: `requireDeliveryAccess`,
  revisión y modalidad por proyección, ejecución más reciente con las columnas actuales.
- [ ] 1.2 Atender `view=progress` en el GET de la ruta; conservar `progress=1` y el GET completo.
- [ ] 1.3 Pruebas de servicio: forma, filtros por artefacto y organización, `NEXUS`,
  curso sin revisión y ausencia de lecturas de documento y contexto.
- [ ] 1.4 Pruebas de ruta: acceso denegado, 503 reintentable, `no-store` y compatibilidad de `progress=1`.

## 2. Cliente

- [ ] 2.1 Extraer la regla de recarga como función pura en `lib/` y probarla:
  misma revisión, revisión distinta, otra ejecución, ejecución terminada y carrera de `expected_revision`.
- [ ] 2.2 Usar `view=progress` en `useCourseDelivery` y aplicar la regla, conservando la
  prioridad de la consulta manual y el descarte de respuestas obsoletas.

## 3. Evidencia y documentación

- [ ] 3.1 Comparar localmente el tamaño de ambas respuestas con la fixture del dominio y
  registrarlo en `reports/verification.md` como evidencia estructural.
- [ ] 3.2 Actualizar `docs/operations/synchronous-hybrid-courses.md` (consulta de progreso,
  compatibilidad y retirada futura de `progress=1`).
- [ ] 3.3 Ejecutar `test:course-delivery`, `lint`, `typecheck`, `architecture:cycles`,
  `test:security-boundaries` y `test:hybrid-production`, y registrar códigos de salida.
- [ ] 3.4 Revisión adversarial: permisos, respuestas obsoletas, carrera de revisión y
  compatibilidad durante el despliegue.
