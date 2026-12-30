# Fase 1 — Parada por precondición de identidad cliente

## Desbloqueo autorizado (2026-12-30, persona responsable)

Se aprueba la opción 2 acotada: los seis layouts de admin, architect y builder,
globales y tenant, entregan usuario y organización verificados a una frontera
cliente. Tenant usa tenant.userId/organizationId de resolveTenantContext. Global
valida cf_active_org en servidor con resolveTenantContextByOrganizationId; ausencia,
inaccesibilidad o error produce organizationId=null sin romper el layout.
Platform queda fuera de v1. No se modifican cookies, Auth Bridge, sesión HTTP,
organizationStore ni OrganizationSwitcher. El informe inferior conserva la parada
histórica y no describe un bloqueo vigente tras esta autorización.

## Hallazgo PREEXISTENTE fuera de alcance

La divergencia de organizationStore y tenant de ruta documentada abajo se conserva;
la nueva frontera no la corrige. Consumidores existentes de useOrganizationStore:

Rutas relativas a apps/web/src, comprobadas con rg (ocho consumidores; el archivo
core/stores/organizationStore.ts contiene la definición, no otro consumidor):

- components/OrganizationSwitcher.tsx.
- features/auth/hooks/useAuth.ts.
- domains/materials/components/composition-editor/NativeCompositionPreview.tsx.
- domains/materials/components/composition-editor/CompositionHtmlHistoricalPublicationPanel.tsx.
- domains/materials/components/composition-editor/CompositionHtmlEditorialInspector.tsx.
- domains/materials/components/composition-editor/CompositionNarrativeExtractionHost.tsx.
- domains/materials/components/composition-editor/CompositionHtmlRecoveryCenter.tsx.
- domains/materials/components/composition-editor/CompositionHtmlSnapshotRecoveryPanel.tsx.

## Registro histórico de la parada anterior

Rama: feat/workflow-errors-phase-1, creada desde 7bad1631. Paso 0 completado
en aae7cee4: ocho decisiones aprobadas registradas y plan/tareas alineados.

La instrucción 1.2 exige detenerse si no existe una fuente fiable ya disponible
de userId y organizationId del cliente. Hay usuario verificado, pero no se encontró
un contexto compartido que garantice el tenant vigente en los puntos de entrada
revisados. No se implementaron store/panel ni consumidores. GlobalToaster, APIs,
stores de sesión, package.json y CI no se modificaron.

## Evidencia primaria

| Fuente | Hecho comprobado | Consecuencia |
| --- | --- | --- |
| [authStore.ts](../../../../apps/web/src/core/stores/authStore.ts), [session.client.ts](../../../../apps/web/src/features/auth/session.client.ts), [session.contract.ts](../../../../apps/web/src/features/auth/session.contract.ts) | Usuario obtenido de /api/auth/session y validado por esquema. El contrato solo proyecta usuario, sin organizationId. | Hay userId, pero no el par completo de identidad requerido. |
| [organizationStore.ts](../../../../apps/web/src/core/stores/organizationStore.ts), líneas 69–91 | Intenta leer cf_active_org desde document.cookie; usa cf_last_org de localStorage o la primera organización como fallback. | Puede seleccionar una organización distinta del tenant efectivo de la ruta. |
| [auth-bridge-helpers.ts](../../../../apps/web/src/app/login/auth-bridge-helpers.ts), líneas 172–178 | cf_active_org se establece con httpOnly:true. | El cliente no puede leerla con document.cookie; el fallback no verifica la selección activa del servidor. |
| [switch-organization/route.ts](../../../../apps/web/src/app/api/auth/switch-organization/route.ts), líneas 119–137; organizationStore.ts:134 | El cambio explícito valida en servidor y actualiza el store tras respuesta correcta. | Es una ruta fiable puntual, pero no garantiza la inicialización o navegación directa entre tenants. |
| [OrganizationSwitcher.tsx](../../../../apps/web/src/components/OrganizationSwitcher.tsx), líneas 34–54 | Prefiere routeOrg según pathname y persiste cf_last_org, sin escribir routeOrg en activeOrganizationId. | El selector y el store pueden mostrar identidades distintas. |
| [tenant-context.ts](../../../../apps/web/src/lib/server/tenant-context.ts), líneas 119–143 y 151–167 | Resuelve tenant por slug/membresías, o por cookie activa en la ruta predeterminada. | El servidor no utiliza el fallback localStorage del cliente como tenant efectivo. |
| [layout tenant admin](../../../../apps/web/src/app/[empresaSlug]/admin/layout.tsx), [AdminLayoutClient.tsx](../../../../apps/web/src/app/admin/AdminLayoutClient.tsx) | El servidor resuelve tenant, pero pasa basePath, perfil y email; no entrega userId/organizationId a un contexto cliente compartido. | Obtener el par desde ese límite requeriría una integración nueva. |

Los IDs cliente son para aislamiento de UI, no autorización. Este hallazgo no
demuestra fuga de datos ni acceso indebido del servidor. La parada responde al
contrato solicitado para el panel.

## Contraejemplo local

Se ejecutó organizationStore.ts real transpilado, con Zustand, cookies y
localStorage simulados, sin red. La cookie legible contenía membresías A y B; no
había localStorage ni cookie activa visible, como corresponde a HttpOnly. El
store eligió A. Una ruta válida /b/admin puede resolverse en servidor como B; el
selector reconoce B por la ruta, pero no sincroniza el store que quedó en A.

Ejecutor local: .tmp/phase1-client-identity-check.cjs. Solo identificadores
sintéticos; no se leyeron cookies reales, credenciales o .env. Es una divergencia
posible demostrada en el cliente, no un incidente reproducido en producción.

## Opciones para desbloquear — pendientes de autorización

1. Proyectar un contexto cliente mínimo desde sesión/tenant verificados y
   sincronizarlo con navegación, cambio de organización y logout. Si se usa
   /api/auth/session, revisar su contrato y compatibilidad por separado.
2. Proporcionar el par verificado desde layouts de tenant a un proveedor cliente,
   cubriendo rutas globales y limpieza al salir. Es una integración nueva, no una
   fuente que ya pueda consumirse sin cambios.

No convertir el slug aislado en organizationId, leer tokens, volver legible una
cookie HttpOnly ni aceptar la primera organización como solución implícita.
No se modifica Auth Bridge ni se inventa una fuente en esta tarea.

## Revisión y límites de validación

Se aplicaron adversarial-review y verify-change: lectura de fuentes reales,
contraejemplo mínimo y comprobación documental proporcional. Revisión del mismo
agente; no se afirma independencia. Las pruebas de UI, capturas, lint, typecheck
y verify:pr de Fase 1 no se ejecutan para un panel que no se implementó.
La aceptación en staging corresponde a Fase 2 y sigue pendiente; no se desplegó.

Comandos y resultados ejecutados en esta solicitud:

- git switch feat/visible-workflow-errors: exit 0; base limpia en 7bad1631.
- git switch -c feat/workflow-errors-phase-1: exit 0.
- Commit de decisiones aae7cee4: exit 0; 3 archivos, 75 inserciones y 45 eliminaciones.
- node .tmp/phase1-client-identity-check.cjs: exit 0; storeOrganization=org-a,
  possibleVerifiedRouteTenant=org-b, mismatchDemonstrated=true.
- npm run docs:check: exit 0; 811 documentos con enlaces locales verificados.
- npm run openspec:validate: exit 0; 111 elementos aprobados, 0 fallidos.
- git diff --check: exit 0.
- git diff --name-only feat/visible-workflow-errors -- apps/web package.json .github:
  sin salida. No hubo cambios de implementación respecto a la rama de partida.
- Referencias preservadas: main=55d513f6, feat/visible-workflow-errors=7bad1631 y
  prototype/workflow-errors=8e295cfa. No se alteraron esas ramas.
