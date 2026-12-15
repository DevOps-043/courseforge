# Vigencia de materiales de Academy en la aprobación conjunta

## Diagnóstico

El panel deriva «Listo» del estado de la lección y «QA aprobado» del estado de
Academy. El comando conjunto también comprueba que la última iteración de cada
tipo guardado corresponda al recorrido vigente. El worker anterior podía dar por
válidos los componentes reutilizados en una regeneración parcial sin comprobar
esa procedencia. Se reprodujo el mensaje original con un componente de otra
distribución y la lección en estado `APPROVABLE`.

La generación comprueba la vigencia del recorrido antes de llamar al
repositorio. El repositorio añade la huella a cada fila emitida. El RPC
`commit_material_generation` verifica la versión y la iteración reservadas,
y guarda por lección y tipo. El reintento anterior buscaba huellas antiguas en
todas las filas que recibía, aun si ya había una iteración vigente del mismo tipo.

La causa exacta en producción queda pendiente de un extracto de solo lectura
limitado al artefacto QA. Se necesitan, por lección, el estado, los tipos exigidos
por el plan y por la ficha, y el tipo, iteración y resultado de comparación de la
huella de cada componente. Basta indicar coincidencia, ausencia o diferencia.

## Verificación local

- La prueba de aprobación conjunta usa cuatro lecciones sintéticas con cinco
  componentes cada una. Comprueba el guardado de la aprobación y el cambio de
  `materialsReady`. Mantiene el rechazo por falta de un tipo requerido por el
  plan, falta de validación o huella ausente o distinta en la última iteración.
- El reintento sintético guarda únicamente el ejercicio afectado, con huella
  vigente, y conserva el componente de video y su ruta interna de MP4.
- `test:course-delivery` compiló la suite. Las 119 pruebas pasaron al habilitar
  el acceso al servidor local de la prueba de MP4. Bajo el sandbox, esa prueba
  había fallado por `EACCES` en loopback.
- `test:materials-generation` pasó las 38 pruebas. `typecheck`,
  `openspec:validate`, `docs:check` y `git diff --check` pasaron.

## Comprobación tras un despliegue autorizado

Recargar el artefacto, abrir **Materiales → Revisión QA de materiales** y pulsar
**Aprobar materiales de Hub y Academy**. Confirmar «Materiales de ambos destinos
aprobados y vigentes» y que el paso **Publicar** queda habilitado. Si se rechaza,
registrar la lección, el tipo y la condición que muestra la alerta. Verificar
las cuatro asignaciones de video en la revisión de publicación y detenerse
antes de confirmar cualquier envío.

El trabajo se verificó localmente. Se preservan el artefacto remoto, su revisión
histórica y la sesión histórica.
