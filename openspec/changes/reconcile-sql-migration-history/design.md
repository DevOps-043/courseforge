# Conciliación del historial SQL

## Contrato del inventario local

`npm run db:migrations:check` valida que cada grupo ambiguo conserva sus archivos
y huellas, y que solo aparecen los volcados registrados. Las nuevas migraciones
pueden introducir versiones únicas. Se calcula SHA-256 del texto UTF-8 con
saltos CRLF normalizados a LF para obtener la misma huella en Windows y Linux.
Los cambios intencionales del historial exigen evidencia explícita de
conciliación y revisión de la línea base.

`npm run --silent db:migrations:inventory` produce JSON con `version`, `archivo`,
`sha256`, `versionAmbigua` y la lista `volcadosExcluidos`. Se omite el contenido
SQL en la salida. Una verificación fallida produce error y código 1 antes de
emitir el inventario. El único volcado presente es `BD.sql`. Las excepciones
`BDSoflia.sql` y `BD_target.sql` del control anterior quedaron retiradas porque
esos nombres ya no están en `main`.

## Mapa de dependencias para revisar por ambiente

| Versión | Archivos | Prerrequisitos y huellas de esquema que se deben contrastar |
| --- | ---: | --- |
| `20240117` | 7 | `auth.users`, perfiles y roles, artefactos, temario, plan, prompts y almacenamiento. Verificar referencias, restricciones de estado, triggers y RLS. `20240117000000` referencia `artifacts` y ordena antes de su creación en `20240117000001`. |
| `20260721120000` | 2 | Versiones de plantillas Remotion y configuración de modelos. Revisar columnas de capas, restricciones y defaults de curación. |
| `20260825120000` | 2 | Identidad de ensamble y soporte de importación/render. Revisar tablas, buckets, `private.hyperframes_render_imports`, límites y políticas. |
| `20260826120000` | 2 | Automatización de producción y RPC de actualización de assets. Revisar tablas, relación con componentes, firma y permisos de la RPC. |

El primer SQL cronológico falló con `42P01` en PGlite vacío por la referencia a
`artifacts`. Esta evidencia muestra una dependencia insatisfecha para ese punto
de arranque. El inventario por versiones sirve para contrastar estados y requiere
una línea base antes de usarse para reconstruir.

## Procedimiento por ambiente

1. Generar el inventario con la revisión Git que se quiere contrastar. Guardar
   el JSON junto con el commit y la fecha del cotejo.
2. Usar un canal autorizado para obtener solo `version` y `name` de la tabla de
   historial, según [la consulta de solo lectura](reports/inspect-migration-history.sql).
   Adjuntar un catálogo de esquema sin filas ni credenciales que incluya tipos,
   constraints, funciones, triggers, índices, RLS, grants y Storage relevantes.
3. Comparar versiones y nombres. Para una versión ambigua, cotejar cada archivo
   con las definiciones efectivas y la evidencia histórica de aplicación. Una
   coincidencia de versión sola no acredita todos los archivos del grupo.
   Clasificar cada archivo como aplicado con evidencia, ausente con evidencia o
   ambiguo. Para divergencias, conservar el objeto, firma y definición que las
   sustentan y comprobar migraciones posteriores que puedan reemplazarlos.
4. Elegir con esa matriz una línea base verificable y validar en una instancia
   descartable el arranque, la actualización desde un snapshot y los contratos
   de pertenencia, roles y concurrencia. Aprobar de forma explícita la estrategia
   por ambiente antes de cualquier reparación o renumeración.

El control no modifica datos ni archivos SQL históricos. Se revierte junto
con sus pruebas y manifiesto mediante su commit sin tocar el historial real.
