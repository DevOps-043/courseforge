# Materiales desactualizados frente al plan vigente

Estado: diagnóstico y revisión documental. Rama `feat/workflow-errors-phase-1`.
La corrección funcional se desarrolla por separado en
[sincronización de Materiales](../../sync-material-lessons-with-plan/design.md).
Esta ficha no acredita nuevos consumidores del panel.
Caso documental: `ERR-MAT-08` en el
[inventario](../../../../docs/research/workflow-error-inventory.md).

## Evidencia observada

Las consultas de la investigación anterior se ejecutaron con `BEGIN READ ONLY`
en el SQL Editor autorizado de Supabase. No se modificaron datos del curso ni
se iniciaron generaciones. Se consultaron los registros de Netlify existentes.

- Artefacto `7b560c46-1364-4d7a-8109-7504026ff9ee`; paquete de Materiales
  `4d4ae3d9-d0a9-4056-a979-0ebd950c54a0`.
- Temario y Plan en `STEP_APPROVED`; 12 lecciones en el plan.
- Las 12 lecciones persistidas satisfacen la condición de incompatibilidad de
  la guarda: objetivos con texto distintos del plan vigente. También aparecen
  componentes fuera del plan en varias lecciones.
- En la primera lección, el objetivo almacenado comienza con «Recordar el
  propósito de SofLIA»; el plan vigente comienza con «Analizar el propósito de
  SofLIA y diferenciarlo». No se atribuye retrospectivamente quién hizo el cambio.
- Política `DOCUMENTS_ONLY`, revisión 3 y `approved_revision: null`; 53 fragmentos
  READY con 102609 caracteres. El flujo de conjunto completo no exige aprobación
  manual de asociaciones: ese null no acredita la causa del fallo.
- Netlify: petición `90e5878a`, modo `single-lesson`, inicio 09:28:49 y fallo
  09:28:51 según el horario mostrado por la consola; duración 2637,23 ms.
  Se registra `GENERATION_FAILED`, sin registrar el comienzo de llamada al modelo.
  La preparación documental creó un snapshot a las 15:28:51.627559 UTC.

## Cadena comprobable en el código

1. [generateLessonMaterials](../../../../apps/web/netlify/functions/shared/materials-generation-runtime.ts)
   prepara contexto documental y compara el objetivo y los tipos esperados con
   el plan. Si son incompatibles lanza: «El plan de esta lección cambió. Actualiza
   sus materiales antes de regenerar componentes documentales.».
2. [findOrCreateMaterialLesson](../../../../apps/web/netlify/functions/shared/materials-generation-helpers.ts)
   devuelve la lección existente sin reconciliar su objetivo, componentes ni
   especificación del quiz. Reiniciar la tanda puede conservar la incompatibilidad.
3. [materialGenerationError](../../../../apps/web/src/lib/material-generation-error.ts)
   no reconoce esa excepción como conflicto de entradas: la expresión existente
   reconoce «cambiaron» y «recorrido cambió», pero no el mensaje de esta guarda.
   Se pierde la causa bajo `GENERATION_FAILED`, con `retryable: true`.
4. El [handler](../../../../apps/web/netlify/functions/materials-generation-background.ts)
   guarda y registra únicamente ese diagnóstico traducido. Mostrar el mismo
   mensaje en el panel no recuperaría el motivo descartado.
5. La reserva de reintento consume una iteración antes del worker, según la
   [operación documentada](../../../../docs/operations/material-lesson-retry.md).
   La discrepancia determinista puede volver a consumir intentos sin llamar a IA.

La guarda protege contra generar con un objetivo obsoleto; no debe retirarse
como solución. El defecto está en la reconciliación y la clasificación del fallo.

## Hipótesis del guardado de política

La persona responsable confirmó que hubo un error anterior y tuvieron que
regenerar Plan, Temario y Base. La regeneración es un hecho informado por el
usuario, distinto de las diferencias verificadas en la base de datos. Sigue
pendiente identificar el error inicial y confirmar si guardar la política lo
desencadenó; no se atribuye esa causa por un timestamp aislado.

La [migración de política y revisión](../../../../supabase/migrations/20261106030000_course_source_policy_review.sql)
contiene un mecanismo compatible con esa hipótesis: `change_course_source_review`
incrementa la revisión para la acción `policy`, aun si el valor coincide con el
anterior. El trigger llama a `invalidate_course_source_dependents`: marca Base,
Temario, Plan y etapas posteriores; incrementa la versión de Materiales, pero no
sincroniza sus lecciones. No se ha contrastado en esta revisión la definición
remota de esa función ni se ha reproducido guardando una política real.

Conviene distinguir tres hechos: invalidar por un cambio efectivo de evidencia
puede ser correcto; guardar el mismo valor puede invalidar innecesariamente;
reutilizar las lecciones antiguas después de regenerar el plan produce el bloqueo
comprobado. El segundo no se declara causa histórica confirmada del tercero.

## Criterios de la corrección

- Sincronizar las entradas de cada lección con el plan aprobado antes de reservar
  o ejecutar generación; cubrir inicio, reanudación, reintento individual y parcial.
- Conservar identidad, contenido y assets de componentes aún válidos. No eliminar
  recursos retirados del plan como efecto implícito. Tampoco declararlos vigentes
  por conservar su tipo o por cambiarles el objetivo o la huella de fuentes.
- Comprobar contratos actuales, distribución y respaldo; distinguir un cambio de
  objetivo de uno de quiz o duración para invalidar solo lo afectado cuando exista
  evidencia suficiente. Los controles estructurales no prueban adecuación semántica.
- Mantener versión/iteración, autorización, aislamiento y protección contra un
  cambio concurrente del plan. Una ejecución anterior no debe escribir después
  de la reconciliación ni restaurar QA.
- Identificar el conflicto con código y mensaje seguros, etapa de preparación y
  recuperación explícita. No sugerir repetir la misma entrada incompatible ni
  atribuir el fallo a OpenAI. No exponer texto privado en logs o avisos.
- Añadir regresiones para plan iterado, componentes conservados, cambio parcial,
  fuentes cambiadas, reintentos y ejecución obsoleta. La eventual optimización de
  guardar la misma política requiere su propia comprobación de idempotencia.

Este caso pertenece al diagnóstico de Materiales y QA, previsto en Fase 4 del
[plan del panel](../implementation-plan.md). La reparación de sincronización es
un cambio funcional distinto: la autorización de corregir este incidente no
equivale a aceptar el piloto pendiente ni a adelantar todos los consumidores.

## Validación de esta revisión

Esta revisión documental pasó `npm run docs:check`, `npm run openspec:validate`
y `git diff --check` antes de añadir la corrección funcional. La implementación
y su validación posterior pertenecen al cambio de sincronización enlazado arriba.
Sin migraciones remotas, despliegues ni llamadas pagadas.
