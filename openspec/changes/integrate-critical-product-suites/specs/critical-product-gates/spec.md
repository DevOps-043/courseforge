## ADDED Requirements

### Requirement: Suites críticas de autoría y publicación en la compuerta de producto

La compuerta `verify` SHALL ejecutar las suites completas de Auth Bridge, curación,
generación de materiales y publicación en el workspace web, además de conservar las
comprobaciones de producto existentes. CI y `verify:pr` SHALL reutilizar esa compuerta.

#### Scenario: Una suite crítica detecta una regresión

- **WHEN** cualquiera de las cuatro suites devuelve un código distinto de cero
- **THEN** la compuerta de producto termina con fallo y la ejecución de CI falla

#### Scenario: Una suite crítica se retira de verify

- **WHEN** se elimina una de las cuatro invocaciones de `verify`
- **THEN** el arnés detecta la omisión y falla en CI

#### Scenario: Cobertura SQL aislada de impartición

- **WHEN** CI verifica la entrega de producto
- **THEN** conserva la ejecución de las pruebas SQL aisladas de impartición
