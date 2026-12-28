## ADDED Requirements

### Requirement: El historial de versiones conserva lo restaurable y poda el resto

El sistema SHALL conservar, para cada curso, las 20 versiones más recientes del taller y todas las versiones con plan y materiales aprobados. SHALL podar las demás al crear cada versión nueva, sin conceder permisos de borrado a los roles de servidor ni de navegador. La restauración SHALL seguir aceptando las mismas versiones que antes del cambio.

#### Scenario: Muchos guardados sin aprobación
- **WHEN** un curso acumula más de 20 versiones sin plan y materiales aprobados
- **THEN** solo se conservan las 20 más recientes

#### Scenario: Versión aprobada antigua
- **WHEN** una versión con plan y materiales aprobados queda fuera de las 20 más recientes
- **THEN** la versión se conserva y sigue pudiendo restaurarse

#### Scenario: Cursos independientes
- **WHEN** se poda el historial de un curso
- **THEN** las versiones de los demás cursos no cambian

#### Scenario: Revisión podada
- **WHEN** un revisor pide restaurar una revisión que ya no se conserva
- **THEN** recibe un error que explica qué revisiones se conservan

#### Scenario: Permisos
- **WHEN** se aplica la retención
- **THEN** ningún rol de servidor ni de navegador obtiene permiso para borrar versiones directamente
