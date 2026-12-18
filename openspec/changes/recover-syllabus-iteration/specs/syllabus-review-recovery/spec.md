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

#### Scenario: Recuperación de respaldo documental
- **WHEN** el auditor documental rechaza un temario generado con fuentes vigentes
- **THEN** el generador puede reescribirlo una vez con el diagnóstico, el temario rechazado y las fuentes, usando otro modelo disponible y conservando la estructura, las duraciones calculadas y el alcance documental
- **AND** solo se guarda la reescritura si supera las validaciones estructurales y documentales con citas literales; el texto rechazado y el motivo detallado de auditoría se conservan exclusivamente en memoria durante la recuperación
