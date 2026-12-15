## Purpose

Permitir corregir componentes de una lección revisada sin bloquear la reserva ni conservar una aprobación que ya no representa sus materiales.

## ADDED Requirements

### Requirement: Reserva y reapertura coherente
El sistema SHALL permitir a un usuario autorizado de la organización activa reservar un reintento de una lección generada, lista, bloqueada o en corrección dentro de un paquete elegible, incluido aprobado o listo para QA. SHALL retirar la aprobación y el resultado de validación de la lección en la misma operación y exigir nueva validación y revisión QA.

#### Scenario: Diálogo de lección lista en paquete aprobado
- **WHEN** se solicita regenerar solo DIALOGUE de la lección 1.1 con intentos disponibles
- **THEN** se reserva una iteración y el paquete deja de estar aprobado, sin cambiar su versión ni modificar videos, MP4, asignaciones u otras lecciones

#### Scenario: Marcado previo para corrección
- **WHEN** el usuario marca una lección lista o generada para corrección
- **THEN** lección y paquete quedan coherentes, se retira QA anterior y no se consume una generación

### Requirement: Límites y concurrencia
El sistema MUST rechazar intentos agotados, lecciones en generación o validación, paquetes en validación o borrador, relación padre ajena, versiones e iteraciones obsoletas y más de dos lecciones activas. Una solicitud rechazada SHALL preservar estado, intentos, aprobación y componentes.

#### Scenario: Dos solicitudes sobre la misma iteración
- **WHEN** se intenta reservar dos veces desde el mismo estado observado
- **THEN** solo una reserva consume un intento y la otra informa conflicto recuperable

#### Scenario: Sin capacidad
- **WHEN** hay dos lecciones activas y se solicita corregir otra
- **THEN** se informa que debe terminar una lección, sin retirar la aprobación ni consumir intentos

### Requirement: Acceso y diagnóstico seguro
El sistema MUST comprobar identidad y acceso por organización en servidor antes de reservar o despachar. Usuarios anónimos y autenticados sin autoridad privilegiada MUST NOT ejecutar directamente las operaciones SQL. Los errores SHALL distinguir conflicto, capacidad e infraestructura con mensajes seguros y referencias de soporte.

#### Scenario: Organización ajena
- **WHEN** el recurso no pertenece a la organización activa
- **THEN** se deniega sin reservar, modificar datos ni despachar generación

#### Scenario: RPC no disponible
- **WHEN** la operación de reserva no está disponible en la infraestructura
- **THEN** se comunica indisponibilidad con referencia de soporte sin revelar SQL ni consumir intentos

### Requirement: Regeneración selectiva y validación vigente
El sistema SHALL conservar los componentes no seleccionados y validar el resultado completo con la distribución vigente antes de habilitar QA y publicación. MUST NOT dar por válido un diálogo de otra distribución ni alterar su linaje para superar la validación.

#### Scenario: Reparación selectiva
- **WHEN** se genera un diálogo válido para la distribución actual
- **THEN** se guarda su nueva iteración conservando IDs, contenido y assets ajenos a DIALOGUE y se permite continuar por validación y QA

#### Scenario: Resultado obsoleto
- **WHEN** el diálogo regenerado conserva otra distribución o la versión cambió durante la generación
- **THEN** se rechaza como vigente y la publicación permanece bloqueada
