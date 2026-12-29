# Revisión adversarial de retain-delivery-versions

Estado: revisión local completada en los cuatro focos de 4.3. **Sin hallazgos
bloqueantes en el alcance revisado.** La hizo el agente implementador con la
skill `ai-specs/skills/adversarial-review/SKILL.md`; no es independiente.
Resultados completos de las compuertas: [verification.md](verification.md).

La migración fue aplicada manualmente según confirmación del usuario. No se
reaplicó ni se inspeccionó ninguna base remota en esta revisión. El archivo
aplicado conserva el SHA-256 registrado antes de esta continuación:
`8370F0B728AB5C6147B4F67D09C86D691286D7DCE2917BF0F8FDB29A6D562C78`.
No fue necesario crear una migración correctiva.

## 1. Poda de una versión restaurable

Una revisión aceptada por `previewDeliveryRestore` necesita `planApproval` y
`materialsApproval` coherentes y no nulos, ambos objetos del documento validado.
Por ello pertenece al superconjunto marcado `approved = true`. El trigger y el
relleno usan el mismo `COALESCE` autorizado: claves ausentes o una aprobación
aislada no producen NULL, y ambas como objetos producen true sin replicar en
SQL la validación de modalidad o coherencia del dominio.

Ambas podas incluyen `NOT approved`. Las pruebas conservan una aprobada antigua
fuera de la ventana, validan el relleno antes de podar y comprueban los diez
documentos en inserción y relleno. La mutación sin ese filtro elimina la versión
aprobada y es detectada por la aserción de conservación. La retención puede
conservar versiones no restaurables, lo cual es deliberado y no debilita los
validadores del dominio.

Se comparó `delivery-commands.ts` completo con HEAD, normalizando únicamente
saltos de línea: solo difiere la cadena del mensaje autorizado. No se movieron
comprobaciones ni se cambió la consulta, sus filtros o el criterio de restauración.
La prueba nueva exige el mensaje exacto y ausencia de guardado, y las anteriores
siguen cubriendo permisos, revisión futura, temario y aprobaciones incoherentes.

## 2. Poda entre cursos

El trigger limita la poda por `artifact_id = OLD.artifact_id` y revisión. La
poda inicial agrupa el máximo por curso y enlaza el DELETE con ese mismo ID.
La clave primaria `(artifact_id, revision)` mantiene separadas las identidades
históricas de cada curso. No se introduce un umbral global.

La prueba de aislamiento conserva todo el historial de un segundo curso de
otra organización mientras se actualiza el primero; la poda inicial también
prueba dos máximos diferentes y repetición. La variante que elimina el filtro
por curso hace fallar esa comprobación. Las RPC existentes siguen validando
la relación curso/organización y no se modificaron.

## 3. Privilegios de la función

Se revisaron SECURITY DEFINER, propietario esperado `postgres`, `search_path = ''`,
referencias a tablas calificadas con `public.` y revocación de EXECUTE para
PUBLIC, anon y authenticated. La migración no contiene GRANT de DELETE ni cambia
RLS o permisos de tablas. El trigger permanece enlazado a la función existente.

PGlite comprueba que `service_role` no es superusuario, carece de DELETE directo
y sigue pudiendo guardar y confirmar unidades. Comprueba también que los roles
de navegador no ejecutan la función. La fixture con ACL permisivas previas hace
observable la falta del REVOKE sin debilitar los permisos reales. Las variantes
SECURITY INVOKER y sin REVOKE fallan en sus comprobaciones correspondientes.

Esto valida el esquema local mínimo y el SQL versionado; no acredita propietario,
ACL o estado del entorno aplicado. Esa evidencia pertenece al supervisor en 4.4.

## 4. Coste de la poda por guardado

La condición usa el prefijo de la clave primaria `(artifact_id, revision)` y el
booleano `approved`. No necesita examinar documentos grandes para decidir cada
borrado. La inserción sigue copiando OLD y calculando la marca, como exige el
diseño. No hay un trabajo programado ni un índice adicional.

Se inspeccionó el plan en una fixture PGlite con 21 versiones conservadas, una
aprobada antigua, mediante EXPLAIN JSON **sin ANALYZE**; no ejecuta el DELETE.
El plan observado fue:

```text
ModifyTable (Delete)
  Index Scan: course_delivery_versions_pkey
  Index Cond: artifact_id = curso sintético AND revision <= 14
  Filter: NOT approved
```

Índice observado: `CREATE UNIQUE INDEX course_delivery_versions_pkey ON
public.course_delivery_versions USING btree (artifact_id, revision)`.
La revisión local también comprobó que los validadores del servicio no cambian
y que el archivo aplicado mantiene su huella. Comando ejecutado con salida 0:
`node .tmp/retain-delivery-review.mjs`; salida en `.tmp/retain-delivery-review.log`.

Este plan sintético no es un benchmark ni garantiza el plan de producción.
Las aprobadas antiguas son ilimitadas y pueden aumentar las entradas recorridas
en cada guardado; no hay garantía de coste constante. El relleno y la poda
inicial recorren historial y requieren evaluar coste, locks y respaldo al operar
una base real. No se afirma una latencia o ahorro remoto sin medición.

## Evidencia y límites

La consulta de operación se ejecuta literalmente desde la documentación en dos
transacciones READ ONLY de PGlite, antes y después de la migración sintética.
Conserva las dos aprobadas y pasa de 58 a 42 filas en la fixture. Los bytes JSONB
no equivalen al tamaño total de tablas e índices ni a espacio devuelto al SO.
No se reconstruye una medición anterior a la aplicación manual.

Se preservaron los cambios ajenos de branding y el otro cambio OpenSpec. No se
alteraron migraciones, UI, RPC, permisos, validadores o configuración local en
esta continuación, salvo el mensaje autorizado del servicio. No hubo SQL remoto,
generación con proveedores, despliegues, commits, pushes ni archivo del cambio.
La revisión no sustituye un postflight remoto o una auditoría independiente.
