## ADDED Requirements

### Requirement: Citas documentales del plan de Academy
El sistema SHALL vincular las afirmaciones indexables del plan a pasajes del contexto vigente sin pedir al modelo que copie los identificadores.

#### Scenario: Referencia corregida
- **WHEN** el revisor corrige un índice inválido en el único reintento permitido
- **THEN** se valida el texto original y se conserva la fuente correspondiente

#### Scenario: Referencia desconocida
- **WHEN** persiste una referencia fuera de rango
- **THEN** se rechaza la revisión sin recibo y se orienta al usuario para reintentar
