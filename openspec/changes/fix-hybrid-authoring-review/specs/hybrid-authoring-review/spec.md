## ADDED Requirements

### Requirement: Autoría híbrida recuperable
El sistema SHALL conservar los campos del borrador documental, controlar cambios concurrentes y distinguir guardar de generar.

#### Scenario: Retomar la creación
- **WHEN** el autor abre un borrador guardado
- **THEN** puede editar los datos sin generar y una revisión obsoleta no sobrescribe cambios

#### Scenario: Reordenar e iterar
- **WHEN** el autor mueve una lección o solicita una iteración
- **THEN** el movimiento conserva los identificadores y la iteración espera la respuesta de inicio antes de consultar el estado

#### Scenario: Preparar la entrega
- **WHEN** el autor organiza la agenda
- **THEN** identifica destinos por módulo y distingue la programación posterior en Academy
