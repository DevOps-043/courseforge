# Verificación local del historial de migraciones

El inventario generado con `npm run --silent db:migrations:inventory` salió con
código 0. Contiene 240 migraciones, 231 versiones, cuatro grupos ambiguos con
13 archivos en total y un volcado excluido. Las 13 huellas del manifiesto
coincidieron con los archivos versionados en la revisión de partida. El cálculo
normaliza los saltos de línea CRLF a LF.

| Comando | Código de salida | Evidencia |
| --- | ---: | --- |
| `node --test scripts/quality/migration-history.test.mjs` | 0 | 4/4 pruebas |
| `npm run db:migrations:check` | 0 | 241 archivos SQL comprobados |
| `npm run verify:harness` | 0 | 45/45 pruebas, 92 elementos OpenSpec válidos y 612 documentos comprobados |
| `npm run verify` | 0 | 1.273/1.273 pruebas y nueve grupos de aceptación. Lint registró 555 advertencias existentes y cero diferencias con la línea base |
| `npm run test:coordinated-materials` | 0 | 257/257 pruebas |
| `npm run test:delivery-sql` | 0 | 33/33 pruebas |
| `npm run docs:check` | 0 | 613 documentos comprobados |

## Mutación de regresión

Se sustituyó temporalmente la comparación de la huella calculada por una
comprobación del tipo de la huella registrada. La prueba `tolera CRLF, pero
rechaza cambios de contenido en migraciones ambiguas` falló con código 1 y la
aserción `0 !== 1`. Tras restaurar la comparación, la suite pasó 4/4.

## Comprobaciones de esquema con PGlite

Se ejecutaron dos comprobaciones aisladas con `node --input-type=module`. La
primera ejecutó `20240117000000_create_syllabus_table.sql` sobre una base vacía,
confirmó el código SQLSTATE `42P01` por la referencia a `artifacts` y verificó
que `syllabus` seguía ausente. La segunda creó un historial sintético con
versiones, nombres y sentencias, y comprobó que la consulta de inspección
devuelve únicamente `version` y `name`. Los procesos terminaron con código 0.

## Evidencia pendiente de ambiente

Faltan el historial y catálogo efectivos por ambiente, la conciliación de los
cuatro grupos y la validación del arranque y actualización sobre la línea base
en PostgreSQL descartable. La consulta de inspección se ejecutó únicamente
sobre el historial sintético local.
