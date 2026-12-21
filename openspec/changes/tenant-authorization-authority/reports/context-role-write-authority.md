# Seguimiento de TD-26: escritura de roles de organización

Fecha: 2026-12-21. HEAD inicial `d184ae03`, rama `main`.

## Diagnóstico comprobado

La migración `20260621123000_create_organization_user_roles.sql` define
políticas INSERT/UPDATE cuyo único predicado es igualdad con
`get_active_org_id()`. Se aplicó esa migración y el helper real en PGlite
con roles y grants de navegador declarados en una fixture. Un `authenticated`
con rol `CONSTRUCTOR` y organización activa propia logró actualizar su fila a
`ADMIN`. Esta reproducción exige que el rol de navegador pueda escribir la
tabla; los privilegios efectivos remotos no se consultaron.

Los escritores encontrados en el código son la sincronización del login
(`upsertOrganizationPlatformRole`) y `/api/admin/users`, ambos con cliente de
servicio. Los lectores de autorización también usan el cliente de servicio.
La ruta administrativa comprueba pertenencia del destinatario a la organización
antes de actualizar el perfil y su rol local.

## Corrección y compatibilidad

- `20261221010000_protect_organization_role_writes.sql` retira privilegios DML,
  `TRUNCATE` y `TRIGGER` a PUBLIC, anon y authenticated. Elimina las políticas
  permisivas históricas de escritura y añade restricciones explícitas para
  INSERT/UPDATE/DELETE. La lectura conserva su política por organización.
- Se otorgan SELECT/INSERT/UPDATE al service_role para preservar los escritores
  existentes. La migración no edita filas ni altera el catálogo de roles.
- `/api/admin/users` exige igualdad entre el actor autenticado y el actor
  del tenant antes de consultar la membresía o crear clientes privilegiados.
- `test:tenant-authority-sql` se incorpora a CI después de instalar PGlite.
  El arnés comprueba que las pruebas SQL de impartición y roles se ejecutan
  después de preparar el runtime aislado.

La migración es repetible; requiere los objetos y roles definidos previamente
en el esquema. REVOKE y las políticas cambian metadatos de permisos dentro de
una transacción; no hacen backfill. Antes de aplicarla, contrastar los escritores
externos autorizados y los grants efectivos. Una corrección hacia adelante debe
conservar la prohibición de escritura desde el navegador y la lectura vigente;
restaurar las políticas inseguras reabriría la elevación reproducida.

## Evidencia dirigida

`npm run test:tenant-authority-sql`: exit 0, 4/4. Cubre la reproducción anterior,
los privilegios retirados, la escritura denegada con grants y una política
permisiva reintroducidos, y el upsert de backend con lectura tenant. La fixture
usa roles reales de PostgreSQL y datos sintéticos, no un esquema desplegado.

`tsc -p tsconfig.auth-bridge-test.json` y `node --test`, dirigidos al archivo
`authorization-http.test.js` compilado desde web: exit 0, 15/15. Dos escenarios
nuevos cubren actor/rol inválido antes de efectos y asignación autorizada solo a
un destinatario con membresía vigente, usando clientes simulados.

## Mutaciones

| Regresión temporal | Prueba | Resultado |
| --- | --- | --- |
| Sustituir la revocación SQL por un grant | Privilegios de escritura | Exit 1, 0/1, `anon conserva INSERT` |
| Permitir UPDATE en la política restrictiva | Reaparición de grants y política permisiva | Exit 1, 0/1, la fila se modificó |
| Neutralizar la congruencia de actor en `/api/admin/users` | Actor inválido | Exit 1, 0/1, 500 en lugar de 403 |
| Retirar el paso SQL de roles de CI | Canario de arnés | Exit 1, 0/1, suite ausente |

Las cuatro mutaciones se revirtieron por restauración de los bytes originales.
Se repitieron las pruebas: SQL 4/4, caso de actor 1/1 y canario de CI 1/1,
exit 0. Todos los fallos fueron de aserción.

## Compuertas

| Comando | Exit | Resultado |
| --- | --- | --- |
| `npm run verify:harness` | 0 | 41/41 pruebas, OpenSpec 90/90, documentación y adaptadores aprobados |
| `npm run verify` | 0 | 1 270/1 270 pruebas y nueve grupos API/UI; 691 pruebas Auth Bridge |
| `npm run test:coordinated-materials` | 0 | 257/257 |
| `npm run test:delivery-sql` | 0 | 33/33 |
| `npm run test:tenant-authority-sql` | 0 | 4/4 |
| `npm run docs:check` | 0 | 602 documentos |

`verify` tardó 287,35 s; lint conservó 555 advertencias, cero errores y cero
diferencias con la línea base. Tipos aprobados; grafo de 2 545 módulos y
10 171 aristas, cero ciclos y cero referencias sin resolver. El control de
240 archivos SQL aprobó con las colisiones históricas congeladas.

La aplicación de esta migración y la comprobación de permisos efectivos en
Supabase desplegado permanecen pendientes. No se ejecutaron SQL remoto,
despliegues ni servicios reales. La ampliación de CI queda pendiente de su
primera ejecución Linux cuando el usuario autorice subir.
