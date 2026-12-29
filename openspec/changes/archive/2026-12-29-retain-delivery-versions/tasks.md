# Tareas

## 1. Migración

- [x] 1.1 Añadir la columna `approved` y rellenarla para las filas existentes.
- [x] 1.2 Redefinir `preserve_course_delivery_version` con la marca `approved` y la
  poda por curso, como `security definer` con `search_path = ''`, y revocarla para
  `public`, `anon` y `authenticated`.
- [x] 1.3 Poda inicial repetible de las versiones existentes.

## 2. Aplicación

- [x] 2.1 Mensaje de revisión no disponible en `previewDeliveryRestore`.

## 3. Pruebas

- [x] 3.1 Escenarios 1–8 de la sección «Verificación» del diseño, en una suite SQL
  incluida en `test:delivery-sql`.
- [x] 3.2 Escenario 9 en las pruebas del dominio.
- [x] 3.3 Regresión de `test:delivery-sql`, `test:course-delivery` y
  `test:security-boundaries`.

## 4. Documentación y evidencia

- [x] 4.1 Actualizar `docs/operations/synchronous-hybrid-courses.md`: regla de
  retención, consulta de medición, aplicación manual y efecto irreversible.
- [x] 4.2 Registrar en `reports/verification.md` las pruebas, las mutaciones, los
  comandos y sus códigos de salida.
- [x] 4.3 Revisión adversarial: poda de una versión restaurable, poda entre cursos,
  privilegios de la función y coste de la poda por guardado.
- [x] 4.4 Aplicar manualmente la migración, con autorización, y registrar la
  medición antes y después.
- [x] 4.5 Archivar el cambio después de integrarlo en la rama objetivo.
