# Seguimiento de TD-26: frontera de publicación

Fecha: 2026-12-21. HEAD inicial `cdd0cdd4`, rama `main`.

## Evidencia y alcance

Antes de resolver la carrera de TD-28, la lectura `getPublicationData` estaba
expuesta desde un módulo `use server`. Creaba un cliente service-role y filtraba
el artefacto por la organización recibida como argumento o por la cookie de
navegación; sin organización, omitía el filtro. Se constató el patrón en la
fuente. No se probó acceso real ni explotación HTTP.

El mismo módulo exportaba `savePublicationDraft`, un escritor sin consumidor
actual que no exigía rol revisor y no respetaba las guardias de publicación de
la ruta HTTP. La búsqueda de referencias en `apps/web` y `scripts` identificó
el guardado del formulario mediante `/api/save-draft` y el único uso vigente
de acciones en el cliente: `refreshProductionVideos`.

Se trasladó la lectura de paquetes y de videos al dominio `publication`.
Las rutas HTTP verifican identidad, congruencia de actor, rol revisor explícito
y propiedad del artefacto antes de usar el cliente devuelto por autorización.
El lector interno comprueba organización antes de cualquier lectura derivada.
La preparación híbrida utiliza su propio cliente y tenant ya autorizados por
`requireDeliveryAccess`. Se retiraron las dos exportaciones anteriores del
módulo `use server`. El refresco conserva su contrato de miembro autorizado.

TD-28 conserva el pendiente de escritura atómica y snapshot de borrador. El
cierre de esta unidad no cubre los otros consumidores ni RLS real de TD-26.

## Verificación dirigida

- Rechazo de rol, actor incongruente y artefacto ajeno sin efectos privilegiados.
- Fuente del lector real con DB simulada: filtro obligatorio y defensa ante
  respuesta de otra organización; escenario autorizado conserva el contrato.
- Server Actions: única exportación de refresco de videos y autorización previa.
- `npm run test:auth-bridge --workspace=apps/web` antes de completar los dos
  últimos escenarios: exit 0, 687/687 (15 de contrato y 672 de autoridad).
- Compilación `tsc -p tsconfig.auth-bridge-test.json` y ejecución desde web de
  `node --test .tmp/auth-bridge-tests/app/login/__tests__/authorization-http.test.js`:
  exit 0, 13/13, cinco escenarios nuevos.
- Mutar el rol de `publish/route.ts` a `REVIEWER_ROLE_SET.has('ADMIN')` provoca
  un 500 en lugar de 403 al aceptar un actor constructor y consultar el recurso
  (exit 1, 0/1 por aserción). Sustituir el filtro de organización del lector por
  un filtro repetido de ID también hace fallar la aserción (exit 1, 0/1).
  Ambos archivos se restauraron desde los bytes originales. La repetición del
  archivo dirigido pasó 13/13, exit 0. El cargador ejecuta las fuentes reales.

## Compuertas

| Comando | Exit | Resultado |
| --- | --- | --- |
| `npm run verify` | 0 | 1 268/1 268 pruebas, nueve grupos API/UI; Auth Bridge 689/689 |
| `npm run test:coordinated-materials` | 0 | 257/257, incluidas 12 pruebas SQL aisladas |
| `npm run docs:check` | 0 | 602 documentos |
| `npm run openspec:validate` | 0 | 90/90 elementos |

Duración de `verify`: 525,57 s. Lint 0 errores, 555 advertencias sin diferencias
con la línea base; TypeScript aprobado; grafo 2 545 módulos, 10 171 aristas,
0 ciclos y 0 referencias sin resolver. Control de 239 migraciones aprobado.
Las compuertas se ejecutaron fuera del sandbox por el servidor HTTP local de
pruebas. No se modificó SQL, por lo que no se repitió `test:delivery-sql` en esta
unidad; no hubo SQL remoto, proveedores reales, despliegue ni publicación.
