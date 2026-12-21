# Evidencia — sesiones de Hub legibles

Fecha: 2026-12-19. Base `12463589`, `main`, sin commits nuevos.

## Diagnóstico corroborado
- `session-quality.ts#displayText` eliminaba UUID sin contexto y dejaba `[; ]`, `[]` y conectores sin objeto. Lo usan la vista previa, la guía y la exportación.
- `DeliveryContentEditor` mostraba en los `textarea` el valor guardado sin transformar, con IDs incluidos.
- La generación híbrida rechazaba IDs mediante `sessionReviewIssues`, pero las versiones históricas los conservaban. En modo síncrono no se revisaban.
- `h1, h2` usan la fuente display con `!important` (`engine-design-system.css`). La biblioteca usaba `var(--font-sans)`, que no está definida.
- Tailwind 4 usa `currentColor` como borde por defecto y `globals.css` no lo redefinía. En tema oscuro, cada `border` sin color dibujaba un marco blanco.

## Comprobaciones ejecutadas
- `npm run typecheck`: pasó.
- `npm run lint`: 0 errores, 555 warnings, 0 diferencias con la línea base.
- `npm run architecture:cycles`: 0 ciclos, 0 referencias sin resolver.
- `npm run test:course-delivery --workspace=apps/web`: 170/170. Incluye 5 pruebas nuevas en `delivery-readable-text.test.ts`.
- `git diff --check`: sin errores.
- `npm run docs:check`: pasó (592 documentos).
- `openspec validate fix-hub-session-readability --strict --no-interactive`: válido.

## Límites
- No se ejecutó QA visual en navegador ni capturas: requiere sesión autenticada y un curso híbrido con datos.
- No se ejecutó `verify:pr` completo.
- El texto ya guardado con IDs se corrige al abrir y guardar la sesión. No hay migración de datos.
