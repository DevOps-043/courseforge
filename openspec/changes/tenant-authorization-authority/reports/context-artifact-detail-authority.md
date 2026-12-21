# Autoridad del detalle de artefactos

El cargador de detalle reutiliza la autoridad de membresías y roles de servidor.
Las páginas con organización explícita vuelven a resolver su pertenencia. Las
páginas heredadas resuelven la organización activa con el mismo resolver. Tras
validar el rol, la consulta privilegiada comprueba identificador y organización.
Solo entonces se consultan curación, materiales, publicación y perfil. El rol
que usa la interfaz procede del contexto vigente del mismo actor.

La prueba local cubre contexto y rol ausentes, pertenencia vigente, el filtro
de organización, el perfil del actor y el rechazo de un registro legado sin
organización. Usa dobles locales para observar las consultas y evita llamadas
a proveedores.

| Comando | Código de salida | Evidencia |
| --- | ---: | --- |
| `npm run test:auth-bridge -w apps/web` | 0 | 697/697 pruebas, incluidas las tres del detalle |
| `npm run verify` | 0 | 1.278/1.278 pruebas. ESLint registró 555 advertencias existentes y cero diferencias con la línea base; grafo sin ciclos |
| `npm run test:coordinated-materials` | 0 | 259/259 pruebas |
| `npm run test:delivery-sql` | 0 | 33/33 pruebas en PGlite local |
| `npm run docs:check` | 0 | 614 documentos comprobados |
| `npm run verify:harness` | 0 | Arnés y OpenSpec completados |

## Mutación de regresión

Se retiró temporalmente el filtro de organización de la consulta principal.
El caso `carga detalle y dependencias con un artefacto de la organización
vigente` falló por aserción del filtro con código 1. Al restaurar el filtro,
las tres pruebas enfocadas pasaron con código 0. Una segunda ejecución sobre `test:auth-bridge` lo
confirmó: con la mutación salió con código 1 por `AssertionError` en ese caso;
tras restaurar, 697/697 con código 0.

## Límites

Quedan por comprobar los permisos efectivos del ambiente y la navegación
con datos reales. El cargador rechaza cursos históricos sin organización asignada.
