# Autoridad de edición de artefactos

Crear cursos, regenerar su base y marcar activos usan la membresía y el rol
de plataforma resueltos en servidor para el mismo actor que inició la acción.
Cada consulta principal, recuperación de un identificador repetido, despacho
y registro de fallo de generación conservan la organización verificada. Se
mantienen los cuatro roles del portal de autoría, incluido `CONSTRUCTOR`, y
el cliente de sesión para persistir los cambios.

Las pruebas de inicialización verifican que la ausencia de contexto, un actor
diferente y un rol ausente rechazan las tres acciones antes de consultar
artefactos o despachar trabajo. También verifican la organización de la
creación, del reintento, de la regeneración y del marcado de activos.

| Comando | Código de salida | Evidencia |
| --- | ---: | --- |
| `npm run verify` | 0 | 1.275/1.275 pruebas y nueve grupos de aceptación. ESLint registró 555 advertencias existentes y cero diferencias con la línea base |
| `npm run test:coordinated-materials` | 0 | 259/259 pruebas |
| `npm run docs:check` | 0 | 613 documentos comprobados |
| `npm run openspec:validate` | 0 | 92 elementos válidos |

## Mutación de regresión

Se retiró temporalmente el filtro de organización de la consulta que recupera
una creación repetida. Se ejecutó con `node --test --test-name-pattern`
el caso de reintento de `delivery-initialization.test.ts`. La única prueba salió
con código 1, por la aserción del filtro ausente. Tras restaurar el archivo,
la misma prueba pasó con código 0 (1/1).

## Límites

Las pruebas usan dobles locales para las consultas y el despacho. Sigue
pendiente contrastar los permisos efectivos de artefactos y Storage, y completar
el inventario de consumidores de TD-26.
