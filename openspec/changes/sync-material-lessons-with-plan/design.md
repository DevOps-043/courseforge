# Reconciliación por lección

El worker sincroniza también en reintentos individuales y parciales; no depende
solo de reiniciar toda la tanda. La inicialización reconcilia registros existentes
y devuelve los afectados a PENDING sin consumir una nueva iteración por esa
escritura. La reserva de generación mantiene los límites de intentos existentes.

La migración añade `material_lessons.plan_snapshot` y dos RPC `security invoker`
exclusivos de service_role. Identidad y tenant siguen comprobándose por el
llamador antes del job firmado. La sincronización compara paquete/versión,
lección/iteración y el JSON del plan aprobado cargado por el worker con el actual
en servidor. El guardado vuelve a comparar el plan antes de delegar en el commit
atómico existente. Se toma primero el lock del plan y después paquete y lección,
conservando el orden padre→hijo y evitando invertir el orden de la invalidación
desde Plan. Tras bloquear el padre se vuelve a verificar su relación con el
artefacto observado. No hay llamadas al proveedor dentro de la transacción.

Cambiar objetivo o título requiere regenerar los tipos activos. Con snapshot
anterior se compara también el contrato de cada componente; un cambio solo en
quiz afecta a QUIZ. La marca `assets.material_plan_requires_generation` sobrevive
al reintento y solo desaparece al guardar una sustitución confirmada. No se
declara validez semántica a partir de una coincidencia de tipos.

Los registros anteriores sin snapshot se comparan con los metadatos persistidos
disponibles. No se puede reconstruir un summary anterior que nunca se guardó.
La revisión de fuentes y distribución existente sigue siendo obligatoria y puede
exigir regeneración adicional aunque los metadatos curriculares coincidan.

Los tipos retirados permanecen almacenados y se filtran por expected_components
en snapshots, validación, Academy y publicación. La guarda documental SQL usa
la misma selección y rechaza marcas pendientes en tipos activos. No se borran
archivos, asignaciones ni trabajo de producción vinculado.

# Diagnóstico y alcance

`MATERIAL_PLAN_CHANGED` identifica preparación incompatible y exige actualizar y
sincronizar. `MATERIAL_PLAN_SYNC_SCHEMA` exige revisar el despliegue de la migración.
Ambos son no reintentables con la misma entrada y no exponen objetivos, documentos
ni respuestas del proveedor. Se reconoce el mensaje histórico de la guarda para
que tampoco caiga en el clasificador genérico. No se adelanta la integración del
panel de errores ni se modifica su contrato.

# Operación

Aplicar `20261231120000_synchronize_material_lesson_plan.sql` en Architect antes
del código consumidor. Requiere las tablas y los RPC de Materiales y fuentes
documentales existentes. La migración es reejecutable; solo añade una columna y
funciones y no hace backfill ni genera contenido. Los locks de DDL y la actividad
de los workers deben revisarse al programar su aplicación.

Revertir el consumidor conserva columna, snapshots y contenido; no reconstruye
QA anterior ni hace válidos componentes pendientes. No retirar la migración
mientras haya código que llame a sus RPC. La vuelta completa al comportamiento
anterior reintroduce el defecto; preferir corrección hacia adelante. No se ha
aplicado SQL remoto ni desplegado esta corrección.

# Validación

PGlite con SQL real y roles públicos: repetición, objetivo nuevo, quiz selectivo,
retención de IDs/MP4, guardado atómico, plan obsoleto, ownership y publicación de
tipos activos. Worker con proveedor simulado: conservación, selección, contrato
faltante y clasificación. Suites existentes, tipos y gate; evidencia en reports.
