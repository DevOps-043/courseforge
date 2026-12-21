# TD-34 — verificación desplegada pendiente

- **Fecha:** 2026-12-21.
- **Commit desplegado:** `5d3063334bd538cba56c9b388c1eb5c91169d5c1`,
  [deploy](https://app.netlify.com/projects/soflia-coursegen/deploys/6b2970007c8fc93b87fce103).
- **Pasos realizados:** abrir el curso autorizado de Pulsehub
  `8a400bd5-afda-4541-b742-0df2f5417823`; comprobar disponibilidad de Producción;
  entrar en Materiales para identificar el requisito pendiente.
- **Pasos de carga previstos:** subir un B-roll válido cercano a 100 MiB y
  después uno superior al límite o con descarga lenta. Medir memoria e inspeccionar
  ausencia de `session-broll-*.mp4` en el temporal de la invocación remota.
- **Esperado:** validación sin agotar memoria; ningún temporal residual;
  error explícito por tamaño o timeout de 45 s, sin éxito parcial.
- **Observado literal de la precondición:** `Produccion` está deshabilitado;
  `Aprobar materiales de Hub y Academy` está deshabilitado. Materiales muestra
  `Generación síncrona en pausa`, `1 de 4 sesiones guardadas` y
  `Generación de contenido · TIMEOUT: El proveedor no completó la respuesta
  dentro de 180 segundos. Reanuda para volver a intentar la unidad pendiente.`
  No se dispone de inspección del sistema de archivos efímero remoto en las
  herramientas conectadas. Los logs de duración/memoria del handler no prueban
  ausencia de archivos temporales.
- **Resultado de las cargas:** **no ejecutado**. No se generaron ni subieron
  fixtures, no hubo reserva ni confirmación de B-roll ni códigos HTTP de carga.
  No se eluden los requisitos de aprobación para acceder a Producción.
- **Veredicto:** **No ejecutado**. TD-34 conserva «resuelto pendiente de verificación».
- **Siguiente paso:** disponer de un curso QA apto para Producción y de evidencia
  operativa de memoria y limpieza del temporal de la invocación; ejecutar ambas
  cargas y correlacionar reserva, validación, error y limpieza. No inferir limpieza
  remota a partir de pruebas locales o inspección del disco del agente.

El bloqueo de materiales se registra como AMB-HYB-02 en la
[regresión manual](../../unify-workshop-authoring-form/reports/environment-2026-12-21.md).
