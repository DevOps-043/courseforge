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

#### Scenario: Revisar a partir del temario anterior
- **WHEN** el autor solicita una iteración de un temario generado
- **THEN** la generación toma como referencia el temario anterior si cabe en el presupuesto y usa los comentarios disponibles dentro del alcance de las fuentes vigentes
- **AND** la reescritura tras un rechazo documental conserva el contexto de iteración y el resultado debe superar las mismas validaciones antes de guardarse

#### Scenario: Recuperación de respaldo documental
- **WHEN** el auditor documental rechaza un temario generado con fuentes vigentes
- **THEN** el generador puede reescribirlo una vez con el diagnóstico, el temario rechazado y las fuentes, usando otro modelo disponible y conservando la estructura, las duraciones calculadas y el alcance documental
- **AND** solo se guarda la reescritura si supera las validaciones estructurales y documentales con citas literales; el texto rechazado y el motivo detallado de auditoría se conservan exclusivamente en memoria durante la recuperación

#### Scenario: Referencias exactas de Temario
- **WHEN** una solicitud válida genera módulos con fuentes documentales
- **THEN** el auditor selecciona afirmaciones y pasajes numerados y se verifican contra los módulos y fuentes originales antes de guardar
- **AND** el cliente identifica los campos inválidos antes de solicitar la generación sin sustituir la validación del servidor

#### Scenario: El autor vacía el último objetivo
- **WHEN** se guarda una Base o se abre una Base histórica con cuatro objetivos y una fila vacía
- **THEN** ambas rutas generan y validan contra cuatro objetivos, sin alterar el orden ni aceptar cambios concurrentes de contenido
- **AND** se impide guardar una lista vacía y se conserva el mínimo documental

#### Scenario: Rango de edición de objetivos
- **WHEN** el autor edita los objetivos de cualquier Base
- **THEN** puede añadir o quitar filas entre 3 y 8, y solo se guardan listas con 3 a 8 objetivos no vacíos de hasta 1000 caracteres
