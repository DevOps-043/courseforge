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

## Continuación tras aplicar las migraciones

Fecha: 2026-12-21; mismo commit desplegado `5d306333`. El postflight de catálogo
y permisos de TD-26/TD-28 aprobó, pero no concede aprobación de materiales.
Para buscar otro candidato de QA se ejecutó:

```sql
select a.id, w.revision, w.document->'config'->>'mode' as modalidad
from public.artifacts a
join public.course_delivery_workspaces w on w.artifact_id=a.id
where a.organization_id in ('550e8400-e29b-41d4-a716-446655440000',
                            'd82656f8-f0d2-4ab2-bc5a-58930d387647')
  and w.document->'config'->>'mode' in ('HYBRID','SYNCHRONOUS')
  and coalesce(w.document->'materialsApproval','null'::jsonb)<>'null'::jsonb
order by a.id;
```

**Observado:** tres filas. Se contrastaron las tres pantallas de Pulsehub:

| Curso | Revisión SQL | Modalidad | Producción en UI |
|---|---:|---|---|
| `8d35b434-2115-4b08-8b12-ad684789942c` | 7 | HYBRID | Deshabilitada |
| `dca8d686-2c8a-413f-b4a6-5b1e4b187547` | 9 | HYBRID | Deshabilitada |
| `f34e83d5-355f-4805-bbe5-1e57299306bc` | 32 | HYBRID | Deshabilitada |

El primer curso mostró `Requiere revisión` y
`Pendiente de revisión o reconciliación.` en Plan. La presencia histórica de
`materialsApproval` no certifica vigencia ni aprobación de ambos destinos.
No se aprobaron materiales o planes sin revisar ni se eludieron requisitos.

**Veredicto actualizado: No ejecutado.** No se cargaron archivos B-roll cercanos
o superiores a 100 MiB; no hay HTTP de validación ni mediciones remotas de memoria
o temporales. La migración faltante ya no es un bloqueo de catálogo, pero siguen
pendientes un curso QA apto y observabilidad del temporal remoto. TD-34 no cambia
a «verificado en ambiente».
