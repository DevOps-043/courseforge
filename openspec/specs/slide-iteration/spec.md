# slide-iteration Specification

## Purpose
Permitir mejoras dirigidas de las diapositivas de Hub y Academy mediante la síntesis compartida, conservando la versión anterior cuando la IA no completa la iteración.
## Requirements
### Requirement: Iterar diapositivas en ambos destinos

El sistema SHALL ofrecer un control de iteración con indicaciones del autor para
las presentaciones de sesión y de Academy, reutilizando la síntesis editorial.

#### Scenario: Iterar una sesión

- **WHEN** un autor solicita una iteración de una sesión del curso con revisión vigente
- **THEN** se reserva únicamente esa unidad, se generan solo sus diapositivas y se revisa su respaldo antes de guardar
- **AND** los demás materiales se conservan y el resultado nuevo requiere aprobación

#### Scenario: Iterar Academy

- **WHEN** el autor solicita una iteración de una presentación Academy
- **THEN** las indicaciones llegan al sintetizador mediante la cola de slides y se conserva el resultado anterior hasta superar el QA

#### Scenario: Error o cancelación

- **WHEN** la nueva generación falla o pierde su reserva por cancelación
- **THEN** no sustituye el material anterior y el autor puede consultar el diagnóstico y recuperar la ejecución

#### Scenario: El proveedor no completa la iteración

- **WHEN** la síntesis no aplica contenido nuevo a todas las diapositivas solicitadas
- **THEN** la iteración falla y conserva el deck anterior aunque ese deck pase QA
- **AND** el saldo agotado detiene la síntesis tras la primera llamada sin intentar otro modelo

#### Scenario: Fuentes documentales de Academy

- **WHEN** se genera una presentación de un curso con política documental
- **THEN** se carga el texto completo del conjunto validado del curso y su lección mediante el contrato canónico de fuentes
- **AND** una fuente ausente, ajena, inválida o modificada antes de guardar bloquea la generación sin debilitar el QA

#### Scenario: Petición inválida o ajena

- **WHEN** la petición contiene instrucciones vacías, más de 2000 caracteres, una sesión ajena o una revisión obsoleta
- **THEN** se rechaza sin iniciar generación para un recurso no autorizado

