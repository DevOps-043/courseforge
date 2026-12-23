# Diagnóstico: plantilla «SofLIA en vivo»

Fecha: 2026-12-23. Archivo: `apps/web/tools/qa/fixtures/SofLIA_en_vivo.html`
(1 221 982 bytes) y su ficha `Ficha_SofLIA_en_vivo.md`.

## Contrato de importación

- 13 `section.slide`, sin anidar, sin scripts, sin URL externas, sin animaciones
  ni `:hover`. Tres `@font-face` (Newsreader, Inter Tight, IBM Plex Sans) y 28
  imágenes, todas como `data:`.
- Preparación: 13 144 bytes de HTML preparado, 11 recursos únicos (490 715
  bytes), respuesta de análisis de 785 363 bytes. Todo dentro de los límites.
- Paquete guardado, ZIP recargado y hashes verificados (almacenamiento simulado).

## Fidelidad visual

`import-slide-template-fidelity.smoke.mjs` con Chromium de Playwright 1.60
(revisión 1223). Chrome del sistema se cierra con `site_instance_impl` FATAL en
este equipo; no es un defecto de la plantilla.

La primera ejecución dio 99 % de diferencia en los 7 diseños claros. La causa
era la prueba: la referencia supone un deck que oculta las diapositivas sin
`.active`, y este archivo las apila. Se añadió a la referencia
`.slide:not(.active){display:none}`. Con eso:

| Diseño | 1 | 2–13 |
|---|---|---|
| Píxeles distintos | 0,033 % | 0 % |

## Campos detectados frente a la ficha

Los 13 diseños detectan exactamente los campos de la ficha (3, 6, 2, 2, 4, 7, 9,
9, 4, 4, 2, 7, 3), con un `title` cada uno y ningún `decoration`. Diferencias
que la ficha ya prevé como revisión manual:

- El subtítulo de Apertura se detecta como `body`; debe pasar a `subtitle`.
- Todos los límites salen genéricos (`title` 180, `body` 240). La ficha
  recomienda entre 6 y 200 caracteres por campo.
- Todos los propósitos salen `any`. La ficha pide un uso «en vivo» que el
  importador no ofrece.

## Riesgos al generar con esta plantilla

1. `selectImportedLayout` elige por rotación entre todos los diseños donde el
   contenido cabe y deja vacíos los `body` sobrantes. Una diapositiva de dos
   puntos puede caer en Comparación con un lado vacío, o en Pregunta.
2. Con los límites de la ficha, un párrafo de sesión de 160–210 caracteres
   (presupuesto por defecto: 210) solo cabe en «En la práctica». La generación
   falla con «no cabe en los campos de la plantilla importada».
3. La plantilla no declara espacios para imágenes generadas: el símbolo y las
   marcas son identidad visual, no contenido.
