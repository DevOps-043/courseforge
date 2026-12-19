# Diseño

## Decisión de integración

La matriz siguiente conecta los comandos completos existentes de web con el
flujo verificado. `verify` de la raíz los invoca mediante el workspace correcto,
en serie y con propagación del código de salida de cada suite. `verify:pr` y el
workflow `quality.yml` ya invocan `verify`; utilizan esa misma secuencia.

| Flujo | Suite completa | Entrada en la compuerta |
| --- | --- | --- |
| Identidad, organización, recursos y autorización HTTP | `test:auth-bridge` | `verify` → web |
| Validación, cobertura y búsqueda de fuentes | `test:curation` | `verify` → web |
| Generación, recuperación, QA y reintentos de material | `test:materials-generation` | `verify` → web |
| Reconciliación de videos y contrato del cliente de publicación | `test:publication` | `verify` → web |
| Impartición y producción híbrida | `test:hybrid-production` | `verify`, existente |
| RPC, tenant, claims, concurrencia y retención de impartición | `test:delivery-sql` | CI, PostgreSQL aislado con PGlite, existente |

Las cuatro suites de producto se conservan completas; ninguna se excluye por
equivalencia. El arnés comprueba su presencia una vez por compuerta y el contrato
de CI sigue exigiendo ambas invocaciones, `verify:harness` y `verify`.

## Duración y operación

La medición independiente inicial en Windows y Node 24.19.0 suma 121,56 s,
incluidas compilación y pruebas; Auth Bridge tenía 15 fallos. El reintento
corregido tarda 54,67 s. Las mediciones son locales. CI instala dependencias,
verifica otros flujos y ejecuta build y QA visual; mantiene el presupuesto de
20 minutos hasta poder contrastarlo con su duración real.

## Fixtures de Auth Bridge

Las simulaciones conservan la fuente de los contratos y clases de error reales.
Se alinea la relación de materiales con `version`, la prevalidación Academy de
HeyGen, la reserva y compensación de cola de slides y los imports de publicación,
modelos de generación e inspección multimedia. Los proveedores y la persistencia
permanecen simulados. No se cambian las rutas ni los servicios de producto.

## Reversión y límites

Una reversión del commit recupera la selección anterior de compuertas. Revisar
el resultado de CI antes de afirmar el cierre operativo. Las pruebas PGlite
usan esquemas fixture y dejan pendiente la validación del esquema Supabase
completo con permisos efectivos y migraciones de un entorno desplegado.
