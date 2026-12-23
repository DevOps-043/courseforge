# Verificación

Fecha: 2026-12-23. Entorno local, sin proveedores reales.

| Comando | Resultado |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` (apps/web) | sin errores |
| `npm run test:course-delivery` | 243 pass, 0 fail (6 pruebas nuevas) |
| `npm run test:remotion` | todas las suites en pass |
| `npm run test:slide-source-refs` | 10 pass |
| `npm run test:slide-template-import` | 44 pass |
| `npm run test:auth-bridge` | 694 pass |

Pruebas nuevas: `session-deck-visuals.test.ts` (composición con plantilla,
planificación, generación/reutilización/fallo de imágenes, snapshot íntegro,
despacho obsoleto, plantilla ajena, HTML alterado) y dos casos en
`delivery-deck-route.test.ts` (CSP y schema del POST).

Pendiente: producción con proveedor real de imágenes y revisión visual.
