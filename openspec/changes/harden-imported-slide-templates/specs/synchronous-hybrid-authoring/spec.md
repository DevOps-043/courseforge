## ADDED Requirements

### Requirement: Ajuste de la presentación de sesión a plantillas importadas

El sistema SHALL ajustar en segundo plano el texto de una presentación de sesión que no cabe en la plantilla importada elegida, sin servir un deck incompleto.

#### Scenario: Ajuste pendiente
- **WHEN** se produce la presentación con una plantilla importada y alguna diapositiva no cabe tras paginar
- **THEN** el deck queda en preparación sin HTML, la vista previa y la descarga no se sirven y el ajuste se despacha en segundo plano

#### Scenario: Ajuste completado
- **WHEN** el ajuste con IA logra que todas las diapositivas quepan
- **THEN** se compila y valida el deck y se reemplaza el guardado solo si sigue siendo la versión despachada

#### Scenario: Ajuste fallido
- **WHEN** no hay proveedor configurado, el trabajo no responde o quedan diapositivas que no caben
- **THEN** se informa qué diapositivas no caben y volver a producir lo reintenta

#### Scenario: Fuentes de la plantilla
- **WHEN** se previsualiza un deck con una plantilla importada
- **THEN** la CSP admite sus fuentes incrustadas `data:` y ningún origen externo
