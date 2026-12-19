# Verificación local

Se contrastaron los hallazgos con la autoría de sesiones, el generador de
guiones, el editor, las exportaciones, el paquete híbrido y la migración
`20261026160000_synchronous_course_delivery.sql`. El plan y los materiales se
guardan en el documento JSONB versionado. La revisión deriva las advertencias
de los datos vigentes y de las fuentes de la sesión. Las ejecuciones conservan
sus errores por unidad fuera del documento. No se cambió la base de datos.

## Pruebas

- `npm run test:course-delivery` · 146 pruebas aprobadas. Incluyen agendas
  fragmentadas, densidad, revisión del cierre, alertas, lecciones ajenas,
  ausencia de ayuda, notas por bloque, opciones incompletas, reparación
  aislada, aprobación, permisos y destinos Hub y Academy.
- `npm run test:materials-generation -w apps/web` · 49 pruebas aprobadas en
  tres grupos de 34, 5 y 10.
- `node scripts/qa-session-quizzes.cjs` · código 0. Chrome local, borrador
  histórico, cuatro opciones, guardado fallido y reintento, navegación por
  teclado, radios independientes, pre-sesión, consola con notas desplegables,
  cierre y vista de participante sin solución. Capturas locales en
  `.tmp/session-quizzes-qa`. Se revisó la consola a 375 píxeles.
- `npm run verify:pr` · código 0 en `.tmp/hybrid-final.log` y en la repetición final `.tmp/hybrid-delivery.log`. Incluyó 238
  migraciones, cero diferencias en lint y cero ciclos. En pasadas previas se
  corrigieron un acceso a un esquema Zod envuelto y un ciclo de tipos entre
  exportación y vista previa. El ensayo visual inicial esperaba dos opciones
  por pregunta y se actualizó para comprobar cuatro.
- `npm run docs:check` y `npm run openspec:validate` · código 0, 580 documentos y 87 elementos.
- `git diff --check` · sin errores de espacios.

## Alcance y límites

Se usaron datos sintéticos, contratos locales y dobles para servicios externos.
No se generó contenido de pago, no se aplicó SQL remoto y no se publicó.
La calidad narrativa, el uso exacto de cifras y la duración efectiva de las
tareas necesitan contraste humano. El control de densidad usa cinco minutos
por tarea compleja declarada. La reparación aislada admite un reactivo de
opciones incompletas en un objeto legible. Una respuesta cortada o con varios
defectos se rechaza y conserva el flujo de recuperación por unidad. No se ha
medido el porcentaje de reducción con los documentos originales.
