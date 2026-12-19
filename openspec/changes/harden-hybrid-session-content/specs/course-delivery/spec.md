## ADDED Requirements

### Requirement: Sesión híbrida ejecutable
El servidor SHALL validar tiempos, referencias y entregables antes de entregar.

#### Scenario: Revisión de material
- **WHEN** el material contiene alertas o preguntas incompletas
- **THEN** el editor informa el defecto y se impide aprobarlo

#### Scenario: Guía y presentación
- **WHEN** se consulta la guía
- **THEN** se agrupan preparación, bloques y cierre sin exponer soluciones en la presentación

### Requirement: Coherencia de la proyección por audiencia
La guía SHALL mantener la solución en su bloque sin repetirla en la rúbrica.
La presentación SHALL preferir cortes entre oraciones cuando la distribución
completa respete los límites del diseño.

#### Scenario: Caso con varias oraciones y una tasa
- **WHEN** una oración con una cifra puede trasladarse íntegra a la siguiente lámina
- **THEN** se conserva la cifra junto a su contexto y no se pierde ninguna palabra

#### Scenario: Mismo texto de solución en el instrumento y la actividad
- **WHEN** se prepara la guía
- **THEN** se muestra una sola vez y se conserva el resto de la retroalimentación

### Requirement: Acceso al proveedor de generación
La generación de impartición SHALL detener el lote si falta la credencial compartida o el proveedor devuelve 401.

#### Scenario: Credencial rechazada durante Materiales
- **WHEN** OpenAI rechaza la autenticación de la primera unidad pendiente
- **THEN** se conserva el progreso sin probar el mismo acceso con otro modelo ni avanzar a otra sesión
- **AND** el diagnóstico permite revisar el entorno sin exponer la respuesta del proveedor

### Requirement: Prioridad de la ficha y numeración curricular
El generador SHALL respetar la duración aprobada aunque la plantilla heredada solicite otro rango.

#### Scenario: Taller de una hora con plantilla para sesiones largas
- **WHEN** la ficha híbrida indica 60 minutos
- **THEN** la salida estructurada exige tres o cuatro bloques y la consigna no contiene claves del quiz ni intervalos inferiores a cinco minutos

#### Scenario: Lección vinculada con UUID
- **WHEN** se cita por número una lección en el plan o material
- **THEN** se contrasta su posición actual con el identificador vinculado en Academy

### Requirement: Reconciliación explícita de un recorrido híbrido
El editor SHALL permitir revisar el recorrido guardado tras un cambio del temario si las referencias y la cobertura siguen siendo válidas.

#### Scenario: Se recupera el orden original tras asignar identificadores a los módulos
- **WHEN** el temario aprobado tiene otra versión y el recorrido sigue siendo compatible
- **THEN** se puede abrir el recorrido como borrador sin regenerar sesiones
- **AND** guardar exige una acción explícita y la comprobación de la versión actual por el servidor
