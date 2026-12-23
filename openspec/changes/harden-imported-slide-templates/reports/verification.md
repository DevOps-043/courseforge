# Verificación

Fecha: 2026-12-23. Entorno local con Supabase, almacenamiento y proveedores
simulados. No se llamó a OpenAI ni se escribió en Supabase remoto.

## Comandos (apps/web)

| Comando | Resultado |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` | sin errores, incluye funciones Netlify |
| `npm run test:slide-template-import` | 53 pasan, 0 fallan |
| `npm run test:course-delivery` | 244 pasan, 0 fallan |
| `npm run test:coverage-gaps` | todas las suites pasan |
| `npm run test:remotion` | todas las suites pasan |
| `npm run test:slide-source-refs` | 10 pasan |
| `npm run test:auth-bridge` | 0 fallan |
| ESLint sobre los archivos modificados | sin hallazgos |
| `import-slide-template-fidelity.smoke.mjs` con `SofLIA_en_vivo.html` | 13 diseños; 0 % de diferencia en 2–13; sin errores |

La smoke usa Chromium de Playwright 1.60
(`SLIDE_IMPORT_QA_BROWSER_CHANNEL=chromium`) por el fallo de Chrome del sistema
descrito en el [diagnóstico](diagnostico-soflia-en-vivo.md).

## Qué cubren las pruebas nuevas

Archivo `imported-slide-layout-selection.test.ts`, sobre la plantilla real con
los límites de la ficha:

- Los 13 diseños infieren `cover`, `agenda`, `section`, `statement`,
  `explanation`, `concepts`, `comparison`, `process`, `data`, `case`,
  `question`, `activity` y `closing`.
- El contenido general nunca cae en diseños semánticos.
- Ningún diseño elegido deja campos de contenido vacíos ni excede máximos.
- La paginación es determinista, conserva el texto íntegro y numera las páginas.
- El QA emite `imported_layout_overflow` y no aplica los presupuestos de la base.
- El render coloca cada texto en su campo, sin texto de muestra.
- El ajuste con IA (proveedor simulado):
  - reescribe solo lo que no cabe;
  - no consulta al modelo si el deck ya cabe;
  - reintenta con correcciones;
  - informa sin truncar;
  - una respuesta inválida no modifica el deck.

En `session-deck-visuals.test.ts`, el flujo del Hub con una plantilla estrecha:

- `PREPARING` sin HTML;
- fallo explícito sin clave;
- el reintento vuelve a despachar;
- el ajuste simulado deja el deck `READY` con `fit: DONE` y sin texto de muestra.

El primer intento dejó a la vista un caso real: viñetas de 51 caracteres en total
no superan la regla de explicación mínima (60). Ahora el deck ajustado se guarda
con su diagnóstico de QA en lugar de un mensaje genérico.

Las pruebas existentes de importación se adaptaron al contrato exacto:

- la diapositiva de ejemplo y la comprobación del editor llenan cada campo;
- el fixture de dos columnas recibe dos textos.

## Pendiente

- Importar «SofLIA en vivo» en la organización, con el subtítulo de Apertura y
  los máximos de la ficha.
- Generar con proveedor real un deck de Academy y uno de sesión con la plantilla.
  El ajuste con IA solo se probó con proveedor simulado.
- `npm run verify:pr` completo no se ejecutó.
