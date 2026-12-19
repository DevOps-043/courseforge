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

## Piloto local de cinco sesiones · Decisiones operativas con IA

Por elección del usuario se creó el contenido directamente con Codex y se
procesó con los esquemas, las proyecciones y los exportadores de Architect. El
cliente de desarrollo carecía de proveedor local y la consulta de modelos
desde Netlify devolvió 401. No se usaron expedientes reales, cuentas de
alumnos, aprobaciones, publicación ni generación pagada.

El curso usa cinco casos simulados originales, una lección previa de diez
minutos por sesión y bloques de 10, 25, 15 y 10 minutos. En la primera pasada
el control técnico de las presentaciones pasó, pero la lectura detectó un
denominador separado de su oración, cuatro respuestas repetidas por sesión,
numeración doble y criterios públicos que adelantaban la elección. Se
corrigieron la proyección, la paginación y la redacción. La versión v3 de
presentaciones distingue el nuevo resultado de los archivos previos.

- Se procesaron las cinco sesiones con validación de plan, revisión de material,
  construcción de plantilla y exportación por audiencia. Se obtuvieron 14
  documentos por plantilla, 25 láminas en total con QA aprobado y cero
  respuestas modelo duplicadas en las guías del piloto.
- Se rechazaron 16 alteraciones por sesión, 80 en total. Incluyeron referencias
  ajenas, caso pendiente, tiempos, ayudas, respuestas expuestas y metatexto.
  En la variante asíncrona se verificó la ausencia del quiz en las tres vistas
  de sesión y en la plantilla del aula. Las pruebas del paquete comprueban
  por separado el destino en la lección.
- Se revisaron en Chrome local las tres vistas por sesión y audiencia del
  paquete interactivo, en 1280 y 375 píxeles, sin desbordamiento horizontal.
  Se contrastaron las claves, los cálculos y los guiones. La carpeta local
  ignorada `.tmp/piloto-cinco` conserva los resultados y las comprobaciones.
- `npm run verify:pr` y `npm run test:course-delivery` pasaron con 150 pruebas
  de impartición. Cero diferencias de lint y cero ciclos. Los resultados
  locales quedan en `.tmp/piloto-cinco/verify-final.log` y `test3.log`.

La revisión pedagógica avala un piloto facilitado. Falta observar participantes
reales, verificar tiempos y medir transferencia. Los filtros deterministas
identifican copias directas de soluciones, no toda paráfrasis. Los guiones son
texto breve para estudio, sin producción de vídeo.

## Prueba de Architect publicado del 19 de diciembre de 2026

La consulta local de modelos devolvió 401. En la instancia publicada hubo 21 operaciones de IA exitosas para el borrador de prueba entre Base, Temario y Plan, incluidas dos ejecuciones de cinco sesiones. No se modificaron secretos ni la plantilla compartida.

El primer temario estimó 695 minutos. Tras iteración y edición se comprobaron cinco módulos con tiempos de 10, 25 y 35 minutos, cinco preparaciones en Academy y cinco sesiones de una hora en Hub. El primer plan produjo cinco solicitudes de aclaración por la plantilla de 90 a 180 minutos. Al confirmar la excepción en las fichas, los cinco planes distribuyeron 10, 25, 15 y 10 minutos. Se recuperó la secuencia original tras una reordenación. Cambiaron los identificadores de módulo y quedó pendiente reconciliar la agenda.

Se ejecutaron los validadores locales sobre los cinco planes reales de la versión publicada, sin copiar registros al repositorio.

| Incidencia | Resultado observado |
| --- | --- |
| Separación de QA | Los cinco planes contenían identificadores en texto. Falta revisar los documentos finales. |
| Coherencia | Se reprodujo el conflicto de duración. Falta contrastar los casos con Materiales. |
| Viabilidad | Las cinco sumas son correctas. Hay intervalos demasiado cortos en nueve bloques de las sesiones 2, 3 y 5. |
| Guía y redundancia | Pendiente de generar y abrir las guías de esta ejecución. |
| Narrativa y quizzes | Hay detalles técnicos de preguntas en consignas. No se generaron aún los guiones ni los quizzes definitivos. |
| Currículo y entregables | Los nueve vínculos estructurados respetan el recorrido. Las menciones 4.3 y 5.2 corresponden a ejercicios en vivo. Ninguno de los planes antiguos reservó minutos estructurados para el quiz. Falta verificar ayudas y plantillas. |

La progresión va de diferenciar hechos e hipótesis a defender una decisión ante objeciones. Para revisar respuestas, el primer cambio equivale a seis puntos, Delta lidera en tasa y Norte en volumen, Azul duplica la tasa de Verde sin acreditar una mejora de 30 %, Brisa excede el límite de daños y la ventaja de cuatro puntos de Áurea está confundida por zona. No se evaluaron resultados de participantes. El borrador no se aprobó para impartición.

## Reconciliación del recorrido híbrido

Con el editor real y el temario sintético, `node scripts/test-hybrid-assignment-ui.cjs` comprobó que la opción de revisión aparece al cambiar la versión, se deshabilita sin aprobación y desaparece al retirar una lección necesaria. La versión sin cambios no ofrece reconciliación. El guardado queda bloqueado hasta abrir o editar el borrador.

## Integración previa a producción

Se integraron la propuesta de agenda con LIA, la validación del paquete y la vista del instructor de la rama principal. Se corrigieron dos advertencias de lint de esa rama y se retiró una excepción obsoleta. La segunda validación documental del plan usa el inventario de lecciones actual.

Pasaron `verify:pr` (164 pruebas de impartición), `verify:harness` contra la base principal, las 109 pruebas de fuentes, las pruebas de asignación, de revisión de producción y de presentaciones y la QA de quizzes con datos sintéticos. La comprobación de licencias pasó con los bytes LF de Git. El checkout Windows convierte la licencia a CRLF y cambia su huella local. No se modificó la licencia en Git.
