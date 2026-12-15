## ADDED Requirements

### Requirement: Recuperar la iteración
La interfaz MUST conservar la ejecución aceptada y mostrar el resultado de la revisión.

#### Scenario: Lectura anterior
- **WHEN** una consulta devuelve una iteración anterior a la reservada
- **THEN** el temario anterior no se presenta como resultado nuevo

#### Scenario: Fallo con contenido
- **WHEN** la generación falla con módulos previos
- **THEN** se conservan los módulos y el diagnóstico visible

#### Scenario: Rechazo
- **WHEN** un revisor rechaza un temario generado
- **THEN** se confirma el rechazo y se permite solicitar por separado otra iteración si queda cuota
