# Verificación local de sincronización

Rama `feat/workflow-errors-phase-1`. Sin commits, push, SQL remoto, despliegues
ni generación pagada. La regeneración anterior de Base, Temario y Plan fue
confirmada por la persona responsable; el error que la provocó sigue sin atribuirse.

## Cambios comprobados

- Inicialización y reintento reconcilian la lección con el plan aprobado.
- Reconciliación y guardado comparan paquete/versión, lección/iteración y plan.
- El cambio de quiz conserva otros componentes, IDs y MP4; el cambio de objetivo
  deja pendiente el contenido afectado sin eliminar sus archivos.
- La marca pendiente sobrevive al reintento hasta guardar una sustitución.
- Los tipos retirados de una lección quedan fuera de snapshots activos,
  validación y publicación, conservando sus registros. La poda existente de
  lecciones completas fuera del plan no se modifica en este cambio.
- `MATERIAL_PLAN_CHANGED` y `MATERIAL_PLAN_SYNC_SCHEMA` reemplazan el mensaje
  genérico para estos conflictos y no exponen textos privados.
- Se conserva `ERR-MAT-08` en el inventario de errores sin conectar nuevos
  consumidores del panel ni alterar la aprobación pendiente de sus fases.

## Comprobaciones ejecutadas

| Comando | Resultado observado |
| --- | --- |
| `npm run test:materials-generation -w apps/web` | 56 pruebas: 39 de generación, 6 de recuperación y 11 de reintento; todas aprobadas. Incluye la regresión documental con objetivo y tipos del plan anterior y la conservación del diagnóstico global. |
| `npm run test:material-plan-sync` | 8 pruebas SQL aprobadas con PGlite, migración aplicada dos veces en cada fixture. Repetidas tras ajustar el orden de locks para la invalidación desde Plan. |
| `npm run test:delivery-sql` | 56 pruebas aprobadas, incluidas las 8 nuevas. El comando existente de CI las incorpora. |
| `npm run test:publication -w apps/web` | 5 pruebas aprobadas; la exclusión del video retirado se comprueba además con el lector real y fronteras simuladas en la suite de Materiales. |
| `npm run test:course-delivery -w apps/web` | 359 pruebas aprobadas después de corregir el filtrado de QA híbrido. |
| `npm run typecheck` | La ejecución inicial detectó el callback de flatMap que recibía el índice como segundo argumento. Corregido mediante callback explícito; la ejecución posterior dentro de verify aprobó. |
| Lint dentro de `npm run verify` | 0 errores y 0 diferencias frente al baseline; 542 warnings existentes. No se cambió la tolerancia. |
| `npm run architecture:cycles` final | 2625 módulos, 10585 aristas, 0 ciclos y 0 referencias sin resolver. |
| Migraciones dentro de `npm run verify` | 252 archivos SQL; control aprobado sin modificar las colisiones históricas. |
| `npm run docs:check` y `npm run openspec:validate` | Aprobados durante la compuerta; el nuevo cambio OpenSpec está incluido. |
| `git diff --check` | Aprobado en la revisión local. |

## Incidencia del entorno de pruebas

La ejecución separada de `npm run verify` detectó una regresión introducida en
`assertAcademyMaterialsCurrent`: filtrar solo con los tipos persistidos ocultaba
un componente que el plan vigente seguía exigiendo y cambiaba el diagnóstico de
QA. La selección usa ahora la unión de requisitos persistidos y del plan antes
de comprobar estado y distribución. Se conservó la aserción original y pasaron
las 359 pruebas de la suite afectada. La compuerta completa posterior incluye
esta corrección.

El primer `npm run verify:pr` se detuvo en
`scripts/capture-background-deployment.test.mjs`: faltaba el manifiesto de la
fixture bajo el directorio temporal virtualizado del sandbox (`ENOENT`). No hay
cambios en ese test, su script consumidor ni netlify.toml. La ejecución focalizada
reprodujo el fallo; con TEMP y TMP del proceso apuntando a
`.tmp/material-plan-harness-temp` pasaron las cuatro pruebas sin modificar código.

La segunda ejecución completa utilizó esa misma carpeta temporal del proceso y
conservó todos los pasos de `verify:pr`: **código 0, compuerta completada**.
Su salida está en `.tmp/material-plan-verify-pr.log` (artefacto local ignorado).
El arnés conserva una prueba omitida porque el entorno no permite enlaces
simbólicos; no se modificó ni se amplió esa condición.

La revisión final añadió la conservación del diagnóstico curricular al fallar la
inicialización global, además del fallo individual. Después se repitieron las
56 pruebas de Materiales, lint y el análisis completo del grafo con resultado
aprobado por la dependencia adicional del clasificador. No se cambiaron pruebas
para omitir la condición ni se relajaron aserciones o el baseline.

## Límites de la evidencia

Los RPC se ejecutaron en PostgreSQL efímero PGlite con esquema y fixtures locales;
no se ha comprobado la migración en el servidor desplegado. El caso de selección
activa de publicación simula las guardas previas de fuentes, sin afirmar que
valide de nuevo toda su semántica. Las llamadas del proveedor son simuladas.
No se hizo build de release ni QA visual con una aplicación desplegada corregida.

Para registros legacy sin snapshot no se reconstruyen resúmenes anteriores.
Las comprobaciones vigentes de contrato, fuentes y distribución pueden exigir
regeneración adicional; conservar assets no acredita validez curricular.
Los intentos y límites se conservan, sin aumentarlos ni devolverlos implícitamente.

Antes de recuperar el curso en producción se requiere aplicar la migración de
Architect y desplegar el consumidor en ese orden, con autorización específica.
Revisar actividad de workers y bloqueos al programar la migración; preferir
corrección hacia adelante y nueva QA. El error inicial y la posible invalidación
por guardar la misma política siguen fuera de esta corrección de sincronización.
