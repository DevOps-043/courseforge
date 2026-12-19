## ADDED Requirements

### Requirement: Ejecutar modelos OpenAI en Architect

Architect SHALL usar OpenAI para las nuevas llamadas de generación, búsqueda y agentes.

#### Scenario: Configuración histórica

- **WHEN** una configuración activa contiene un ID de otro proveedor
- **THEN** la siguiente petición usa un modelo OpenAI de la misma capacidad y el historial sigue disponible

#### Scenario: Configuración nueva

- **WHEN** un administrador selecciona o guarda un modelo
- **THEN** el sistema solo admite modelos OpenAI compatibles con esa capacidad

### Requirement: Configurar modelos de texto GPT-6

Los selectores y las escrituras de modelos de texto de Architect SHALL limitarse al catálogo general vigente de GPT-6. El catálogo se comparte entre la configuración por fase, la configuración síncrona y el estudio de video.

#### Scenario: Selección de modelos de texto

- **WHEN** se abre un selector de modelos de texto
- **THEN** ofrece GPT-6 Luna, GPT-6.1 Terra, GPT-6.2 Sol y GPT-6.3 Astra
- **AND** el servidor rechaza al guardar los IDs de texto fuera del catálogo

#### Scenario: Configuración histórica y generación

- **WHEN** un modelo principal o de respaldo guardado ya no figura en el catálogo
- **THEN** la lectura y las nuevas solicitudes usan la versión vigente de la misma familia si está definida o el predeterminado de esa posición
- **AND** los respaldos resueltos son distintos del principal cuando están habilitados

#### Scenario: Esfuerzo de razonamiento heredado

- **WHEN** una fase usa el nivel de razonamiento heredado mínimo
- **THEN** la petición de texto usa un esfuerzo compatible con GPT-6
