## ADDED Requirements

### Requirement: Selección explícita del motor de avatar
El sistema SHALL ofrecer Avatar 6 y Avatar 6 Turbo y mantener Avatar IV como
valor inicial donde exista un valor predeterminado.

#### Scenario: Generación con un motor nuevo
- **WHEN** se elige Avatar 6 o Avatar 6 Turbo con un avatar compatible a 1080p
- **THEN** la API v3 recibe el identificador explícito del motor elegido

#### Scenario: Avatar incompatible en el catálogo
- **WHEN** el catálogo declara motores y el seleccionado no aparece entre ellos
- **THEN** el servidor rechaza la solicitud de avatar antes de generar su locución

### Requirement: Tarifas consistentes de generación
El sistema SHALL valorar los segundos de avatar por motor y tipo de avatar y
aplicar la tarifa de locución Starfish cuando corresponda.

#### Scenario: Saldo insuficiente para escenas
- **WHEN** el costo previsto supera el saldo de la cuenta en su unidad
- **THEN** se rechaza la solicitud antes de generar audio o video

#### Scenario: Locución reutilizable
- **WHEN** se puede reutilizar una locución válida de la escena
- **THEN** el control de saldo usa su duración si está disponible y no suma una locución nueva
