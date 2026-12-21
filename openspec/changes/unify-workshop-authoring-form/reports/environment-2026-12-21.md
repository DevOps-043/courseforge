# Regresión manual híbrida y hallazgo AMB-HYB-02

- **Fecha:** 2026-12-21.
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`,
  [deploy](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).
- **Organización y curso autorizados:** `pulsehub`, «Productividad y Gestión del
  Tiempo», `8a400bd5-afda-4541-b742-0df2f5417823`. El usuario permitió cualquier
  curso en esa organización. Se usó el contenido existente; no se regeneró ni aprobó.
- **Esperado:** recorrer Base → Temario → agenda → plan → materiales → aprobación;
  observar el diagnóstico de publicación híbrida `publicationModeBlock`.
- **Pasos y resultados observados:**

| Etapa | Resultado literal o visible |
|---|---|
| Base | `Modalidad actual: Híbrido`, `Fase 1 Aprobada`, cuatro objetivos visibles |
| Temario / agenda | `Agenda de sesiones`, cuatro módulos, 16 lecciones compartidas, 0 sin asignar |
| Recorrido guardado | `360 min` Hub, `240 min` Academy, `600 min` total, ocho tramos alternados |
| Plan | Cuatro planes de sesiones con estado `Generado`; `Aprobado y vigente.` |
| Materiales Hub | `Generación síncrona en pausa`, `1 de 4 sesiones guardadas`, `1 con error` |
| Materiales Academy | `6 generadas · 0 con error · Generando` en el corte observado |
| Aprobación | `Aprobar materiales de Hub y Academy` deshabilitado; `3 pendientes` |
| Producción / publicación | `Produccion`, `Ensamble` y `Publicar` deshabilitados |

Mensaje observado en materiales:

> Generación de contenido · TIMEOUT: El proveedor no completó la respuesta dentro
> de 180 segundos. Reanuda para volver a intentar la unidad pendiente.

Segunda sesión:

> Generación · TIMEOUT: Se agotó el tiempo disponible. Se conserva el progreso confirmado.

La primera sesión conserva `Guardado · Intentos: 1/4`; la segunda muestra
`Requiere atención · Intentos: 1/4`; tercera y cuarta quedan pendientes.
La UI mantiene disponibles los controles de reanudar/cancelar/reintentar y los
requisitos pendientes, pero no se accionaron.

## Hallazgo AMB-HYB-02

- **Prioridad:** media, bloqueo operativo del recorrido QA observado.
- **Reproducción del estado:** abrir
  [el curso de Pulsehub](https://soflia-coursegen.netlify.app/pulsehub/admin/artifacts/8a400bd5-afda-4541-b742-0df2f5417823),
  pulsar Materiales y seleccionar `Síncronos · Hub`. Inspeccionar la segunda
  sesión y el panel de aprobación.
- **Ejecución observada:** `70654818-0f08-4c66-ab00-442dd7e817b1`, MATERIALS.
  Inicialmente estaba RUNNING; posteriormente la UI mostró pausa y TIMEOUT.
- **Impacto comprobado:** aprobación conjunta y acceso a Producción bloqueados;
  el avance confirmado de la primera sesión permanece visible.
- **Causa:** la UI informa timeout del proveedor a 180 s. No se confirmó su causa
  subyacente ni se atribuye a una regresión de código. La ejecución ya existía
  antes de esta sesión QA; no se reprodujo iniciando una generación nueva.
- **Siguiente paso:** el responsable QA debe revisar el timeout y decidir la
  recuperación del curso; después repetir el recorrido hasta aprobación. No se
  modifican límites ni se reanuda la ejecución en esta sesión.

**Veredicto del recorrido: Falla**, por bloqueo operativo observado; no acredita
una regresión funcional introducida por este commit. La creación de Base/Temario,
generación de agenda/plan/materiales y aprobación nuevas están **no ejecutadas**.
La comprobación visual de `publicationModeBlock` está **no ejecutada**: la fase
Publicar permanece deshabilitada y no se invocaron rutas de publicación con
la migración TD-28 ausente. No se considera el botón deshabilitado evidencia
del diagnóstico específico. No se activó `HYBRID_PUBLICATION_ENABLED`.

## Continuación después del postflight

Fecha: 2026-12-21; commit desplegado `5d306333`.
Se volvió a inspeccionar Materiales del mismo curso. **Observado literal:**
`Síncronos · Hub 1 guardadas · 1 con error · En pausa`, segunda sesión con
`Intentos: 2/4`, y `Asíncronos · Academy 16 generadas · 0 con error · Disponible`.
El panel muestra ahora `2 pendientes`, `Listo para revisión QA` en Academy,
pero Hub continúa incompleto. `Aprobar materiales de Hub y Academy`, Producción
y Publicar siguen deshabilitados. No se reanudó ni canceló esa ejecución.

Para H-04 se generó un único plan de una sesión en otro curso QA de Pulsehub,
`8d35b434-2115-4b08-8b12-ad684789942c`. La revisión pasó de 7 a 8, el run
`065080cc-11cb-4445-9c8d-6a1ecafd3301` completó y el plan quedó `Generado`,
con siete bloques. Los logs incluyen `respaldo_iniciado`; no se presenta ese
resultado como aprobación de calidad. El plan se dejó pendiente de revisión,
sin aprobarlo ni regenerar materiales para forzar el acceso a Producción.

**Veredicto de la regresión completa:** continúa **Falla por bloqueo operativo
AMB-HYB-02** en el curso original. No se completó una nueva secuencia de creación
y aprobación. La comprobación específica de `publicationModeBlock` permanece
**No ejecutado** porque el acceso a Publicar del híbrido no está habilitado.
El envío NEXUS de QA autorizado para TD-28 no equivale a esa comprobación y no
activa la publicación híbrida.
