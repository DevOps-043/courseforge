# Tareas

## 1. Prompt

- [x] 1.1 Quitar `outputContract` del payload de `generateDeliveryUnit` en las tres
  operaciones, sin cambiar el `schema` que recibe `generateObject`.
- [x] 1.2 Añadir `lib/delivery-session-context.ts` con `deliverySessionContext`
  (temario relevante, esquema compacto de la agenda y sesiones adyacentes).
- [x] 1.3 Usar ese contexto en `PLAN` y `MATERIALS`; `AGENDA` conserva temario y
  agenda completos.

## 2. Pruebas

- [x] 2.1 Escenarios 1–7 de la sección «Verificación» del diseño.
- [x] 2.2 Escenario 8: tamaño antes y después con la fixture grande.
- [x] 2.3 Regresión de las suites de generación, presupuesto, fuentes y materiales.
- [x] 2.4 Sembrar y revertir una regresión (por ejemplo, omitir las lecciones de
  `allowedLinks` en `PLAN` híbrido) y comprobar que la suite la detecta.

## 3. Documentación y evidencia

- [x] 3.1 Registrar en `reports/verification.md` el total y el desglose del prompt
  antes y después, y los comandos de las compuertas con sus códigos de salida.
- [x] 3.2 Actualizar `docs/operations/synchronous-hybrid-courses.md` con las
  secciones nuevas de `prompt_medido`.
- [x] 3.3 Añadir a TD-33 en `docs/technical-debt/findings.md` que se eliminó el
  contrato duplicado y se compactaron temario y agenda, que las fuentes siguen
  dominando y que el presupuesto sigue provisional.
- [x] 3.4 Revisión adversarial: equivalencia de las secciones no tocadas, lecciones
  necesarias que falten, premisa del modo estricto y efecto en `AGENDA`.
- [x] 3.5 Archivar el cambio después de integrarlo en la rama objetivo.
