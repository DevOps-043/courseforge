# Autoridad del listado de artefactos

El cargador `loadArtifactsPageData`, compartido por los seis listados de
artefactos de los tres portales, tenía dos problemas:

- Usaba la organización activa de la cookie y, si no la encontraba, consultaba
  artefactos sin filtro de organización.
- Tomaba el actor de la sesión GoTrue, con Auth Bridge solo como respaldo.

Ahora resuelve la membresía y el rol vigentes con el resolver de servidor:
por organización explícita en las rutas con empresa y por organización activa
en las rutas heredadas. Lo hace antes de crear el cliente de consulta.

- **Sin autoridad:** si faltan la membresía o el rol, devuelve un listado vacío
  sin actor y no consulta nada. El portal de constructor redirige a `/login`,
  como ya hacía sin actor.
- **Con autoridad:**
  - la consulta filtra siempre por la organización verificada;
  - el filtro de autoría usa el actor del mismo contexto;
  - los perfiles y materiales solo se consultan para los identificadores ya
    acotados.

El cargador conserva el cliente de sesión, sin ampliar privilegios.

Las pruebas de `artifact-authority.test.ts` se ejecutan en `test:auth-bridge`.
Cubren:

- contexto ausente, organización ajena y rol ausente, sin crear cliente ni
  consultar;
- los filtros de organización y autoría con el actor del contexto;
- las consultas derivadas;
- el filtro en las rutas sin organización explícita.

Usan dobles locales y no llaman a proveedores.

| Comando | Código de salida | Evidencia |
| --- | ---: | --- |
| `npm run test:auth-bridge -w apps/web` | 0 | 700/700 pruebas, incluidas las tres del listado |
| `npm run verify` | 0 | 1.281/1.281 pruebas. ESLint registró 555 advertencias existentes y cero diferencias con la línea base; grafo sin ciclos |
| `npm run test:coordinated-materials` | 0 | 259/259 pruebas |
| `npm run test:delivery-sql` | 0 | 33/33 pruebas en PGlite local |
| `npm run verify:harness` | 0 | Arnés y OpenSpec completados, tras crear este informe enlazado |
| `npm run docs:check` | 0 | 615 documentos comprobados |

## Mutación de regresión

Se retiró temporalmente el filtro de organización de la consulta del listado.
`test:auth-bridge` salió con código 1, sin errores de compilación, por
`AssertionError` en dos casos:

- «lista solo artefactos de la organización vigente con el actor del contexto»;
- «las rutas sin organización explícita filtran por la organización activa
  verificada».

Tras restaurar el archivo (comprobado con `cmp`), la suite pasó con código 0
(700/700).

## Límites

- **RLS:** no se contrastaron con un ambiente las políticas RLS efectivas sobre
  `artifacts`, `profiles` y `materials` para el cliente de sesión.
- **Navegación:** no se probó con datos reales.
- **Consumidores restantes:** `apps/web/src/app/admin/page.tsx` y
  `apps/web/src/app/admin/profile/page.tsx` siguen usando `getActiveOrganizationId()`.
