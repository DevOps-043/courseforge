# Diseño

## Preparación compartida

- `resolveSlideTemplateDesignSystem` y `applySlideTemplateToDeck` viven en
  `slides/templates/slide-template-design-system.server.ts`. El route de Academy
  y el deck de sesión usan la misma resolución (organización + `PACKAGED`) y la
  misma fusión de tokens.
- `planDeckVisualAssets` es genérico para decks de componente y de sesión. Acepta
  los tipos en español de sesión (`concepto`, `ejemplo`, `ejercicio`), que siguen
  visibles como kicker del deck.

## Producción síncrona

1. `POST .../deck` acepta `revision`, `slideTemplateRunId` (uuid o null) y
   `generateVisuals`; el schema sigue siendo estricto.
2. El texto se compila de forma determinista. La plantilla se aplica y las
   hojas/fuentes externas se descartan porque la CSP no las admite.
3. El asset `SLIDE_DECK_HTML` guarda un snapshot `session-deck-v5`: spec, HTML,
   checksum, QA, opciones y estado de imágenes. Repetir con las mismas opciones
   devuelve el snapshot; otras opciones reemplazan el deck de la misma revisión.
4. Si hay imágenes planificadas, se despacha `session-deck-visuals-background`
   con un sobre firmado `{assetId, artifactId, organizationId, checksum}`.

## Imágenes en segundo plano

La función genera en paralelo con el modelo `SLIDES_IMAGE_GENERATION`, guarda en
`production-assets/slides/sessions/{org}/{sesión}/visuals/{propósito}/{id}.png`
y reutiliza por ruta determinista. Recompila y reemplaza el deck solo si el
checksum sigue siendo el despachado. Sin clave, sin imágenes o con QA `FAIL`,
conserva el deck anterior y registra el motivo. Un `PENDING` de más de 15 min
se proyecta como fallido para reintentar.

Las sesiones no tienen componente de materiales, así que no se crean
`production_jobs` ni filas `SLIDE_IMAGE_SET`: las referencias viven en el
snapshot.

## Decisiones respecto al plan

- Las imágenes se sirven desde el storage público del proyecto y no como
  `data:`. Siete PNG de 1536×1024 incrustados excederían el tamaño razonable del
  contenido JSON del asset. La CSP admite solo ese origen además de `data:`.
- La generación no ocurre en la petición síncrona: excedería el tiempo de una
  función síncrona de Netlify.
- Sin plantilla elegida se usa la base SofLIA. Una nueva revisión propone las
  opciones del último deck de la sesión.

## Reversión

Revertir el commit restaura `session-deck-v4`. Los snapshots v5 dejan de
coincidir con la identidad y se vuelven a producir. Las imágenes guardadas
quedan sin referencia y no afectan otros flujos.


## Correcciones de la auditoría (2026-12-23)

Cada producción guarda un backgroundJobId aleatorio en el snapshot y su metadata.
El despacho firmado lleva ese jobId, además del checksum. Tanto lectura como
actualización condicional del worker exigen la identidad del trabajo. Así se
distinguen dos snapshots con HTML vacío o el mismo contenido visual pero opciones
diferentes. Una actualización sin fila confirmada devuelve SKIPPED. Los despachos
anteriores sin jobId se rechazan; los snapshots terminados siguen legibles y los
pendientes antiguos se recuperan produciendo de nuevo tras su caducidad.

El fixture de integración implementa order/limit y el upsert vigente; desactiva
imágenes en las pruebas locales y conserva todas las aserciones de QA, acceso,
integridad y concurrencia. La etiqueta de iteración se busca por su for/id,
porque ahora hay otras etiquetas para seleccionar la plantilla y las imágenes.
