# Autoridad del panel y del perfil del portal heredado

Eran los dos últimos consumidores de `getActiveOrganizationId()` en `apps/web/src`.

- **Panel `/admin`.** Sin organización activa contaba usuarios y artefactos de
  toda la plataforma, con el texto «En toda la plataforma». El layout de
  `/admin` admite los cuatro roles de autoría, así que cualquier usuario con
  rol global podía ver métricas de todas las organizaciones.
  - Ahora `loadLegacyAdminDashboard` resuelve la membresía y el rol vigentes de
    la organización activa antes de crear el cliente.
  - Sin ellos, no consulta y la página redirige a `/login?error=unauthorized`.
  - Si el resolver no está disponible, la página muestra
    `TenantLookupUnavailable`, como las páginas con empresa.
  - Las métricas se acotan siempre a la organización verificada.
- **Perfil.** Contaba los cursos propios con la organización recibida o la de la
  cookie, sin verificar la membresía, y en todas las organizaciones si no había
  ninguna.
  - Ahora `countOwnArtifactsInVerifiedOrganization` solo cuenta dentro de una
    organización cuya membresía vigente pertenece al mismo actor autenticado.
  - En cualquier otro caso el conteo es cero y no consulta.

Ambos conservan el cliente de sesión, sin ampliar privilegios. Las pruebas de
`artifact-authority.test.ts` se ejecutan en `test:auth-bridge` con dobles
locales.

| Comando | Código de salida | Evidencia |
| --- | ---: | --- |
| `npm run test:auth-bridge -w apps/web` | 0 | 702/702 pruebas, incluidas las dos de esta unidad |
| `npm run verify` | 0 | 1.283/1.283 pruebas. ESLint registró 555 advertencias existentes y cero diferencias con la línea base; grafo sin ciclos |
| `npm run test:coordinated-materials` | 0 | 259/259 pruebas |
| `npm run test:delivery-sql` | 0 | 33/33 pruebas en PGlite local |
| `npm run verify:harness` | 0 | Arnés y OpenSpec completados |
| `npm run docs:check` | 0 | 616 documentos comprobados |

## Mutaciones de regresión

1. **Filtro del panel.** Se retiró el filtro de organización del conteo de
   usuarios del panel. `test:auth-bridge` salió con código 1, sin errores de
   compilación, por `AssertionError` en el caso del panel.
2. **Actor del perfil.** Se neutralizó la comprobación de mismo actor del
   perfil. La suite salió con código 1, sin errores de compilación, por
   `AssertionError` en el caso del perfil.

Tras restaurar ambos archivos (comprobado con `cmp`), la suite pasó con código
0 (702/702).

## Límites

- **`getAdminDashboardData`:** sigue aceptando `organizationId` nulo, y entonces
  no filtra. Hoy ningún consumidor le pasa nulo.
- **Layout de `/admin`:** valida el rol global del perfil, no la membresía. Queda
  como consumidor pendiente.
- **Ambiente:** no se contrastaron las políticas RLS efectivas ni la navegación
  con datos reales.
