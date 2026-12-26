## MODIFIED Requirements

### Requirement: Ejecución se recupera por unidad y versión

El sistema SHALL guardar progreso por sesión o lección, limitar concurrencia, controlar duplicados y rechazar escrituras obsoletas sin perder resultados aprobados. La generación de planes de sesión SHALL continuar sin intervención cuando se agota el presupuesto de una invocación y SHALL procesar las demás sesiones cuando una falla por causas recuperables.

#### Scenario: Fallo de una sesión
- **WHEN** falla una unidad y las demás tienen resultados válidos
- **THEN** el reintento técnico procesa las unidades pendientes o fallidas con la configuración fijada, conservando las válidas

#### Scenario: Resultado tardío
- **WHEN** llega un resultado de una revisión anterior o de una ejecución cancelada
- **THEN** no sobrescribe la revisión actual ni se incorpora al paquete aprobado

#### Scenario: Presupuesto agotado durante la generación de planes
- **WHEN** una ejecución de planes guarda al menos una sesión y el presupuesto de la invocación no alcanza para la siguiente
- **THEN** la ejecución vuelve a la cola con la misma configuración fijada y continúa con las sesiones pendientes sin que la persona la reanude
- **AND** el panel sigue mostrando el progreso mientras continúa

#### Scenario: Ejecución de planes cancelada o sustituida antes de continuar
- **WHEN** la ejecución se cancela, otra edición guarda el curso o vence su reserva antes de volver a la cola
- **THEN** no vuelve a la cola ni genera más sesiones

#### Scenario: Fallo recuperable de una sesión de plan
- **WHEN** la generación, validación o respaldo de una sesión de plan falla y quedan otras sesiones pendientes
- **THEN** la sesión registra su error y la ejecución continúa con las siguientes
- **AND** la ejecución termina como fallida si alguna sesión quedó sin guardar
- **AND** el panel de Plan muestra qué sesiones se guardaron y cuáles requieren atención

#### Scenario: Fallo que detiene el lote de planes
- **WHEN** falla el acceso al proveedor, la preparación, el guardado o cambian las entradas del curso
- **THEN** la ejecución se detiene sin intentar las sesiones siguientes y conserva las sesiones ya guardadas

#### Scenario: Sesión fallida en la continuación automática
- **WHEN** la ejecución de planes vuelve a la cola después de que una sesión falló
- **THEN** la continuación automática no vuelve a generar esa sesión
- **AND** solo «Reanudar pendientes», solicitado por la persona, la procesa de nuevo
