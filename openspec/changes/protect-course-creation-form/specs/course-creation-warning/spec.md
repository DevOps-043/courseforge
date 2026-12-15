## ADDED Requirements

### Requirement: Proteger la captura
Architect SHALL advertir al salir con cambios sin guardar y permitir guardar el borrador sin generar.

#### Scenario: Salida
- **WHEN** se intenta recargar, cerrar o seguir un enlace lateral con cambios pendientes
- **THEN** el usuario puede cancelar la salida

#### Scenario: Guardado o inicio confirmado
- **WHEN** se guarda el borrador o se confirma la generación
- **THEN** se retira el aviso hasta la siguiente edición

#### Scenario: Formulario inicial
- **WHEN** se abre el alta vacía
- **THEN** guardar borrador es visible y no se advierte al salir
