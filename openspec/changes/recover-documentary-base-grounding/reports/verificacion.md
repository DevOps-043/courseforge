# Fase 1 · Recuperación de Base

Base local 15628a7f. H1 y huecos de H-02. No se conoce el código del curso del tester. No se consultó producción.

## Evidencia local

Antes del arreglo fallaron seis casos de servicio, worker y edición. El renderizado de la ficha también falló al esperar el diagnóstico específico.

- Pasaron 97 pruebas con `npm run test:course-sources --workspace=apps/web`. El worker ejecutó el servicio de revisión con el proveedor y Supabase simulados. Una cita inexacta seguida de una válida produjo un recibo y guardó Base. Dos rechazos dejaron ESCALATED sin guardar la salida. Se verificaron el límite temporal, la revisión obsoleta, los campos de autoría con plantilla anterior y la generación web.
- Pasó `npm run typecheck`. Pasó `npm run lint` con 556 advertencias de la línea base y cero diferencias.
- Pasaron `npm run openspec:validate` (83 elementos), `npm run docs:check` (561 documentos) y `git diff --check`.
- Inspección visual en Chrome del HTML generado por React con datos ficticios y estilos del proyecto, a 900 px y en un contenedor de 390 px. El aviso y los cuatro campos se ven completos. La navegación y la configuración avanzada se simularon. No se probó una sesión autenticada.

## Confirmación del tester

1. Abrir un borrador documental con Base fallida y comprobar el mensaje, los cuatro campos y «Reintentar Base».
2. Editar los campos, guardar sin IA y recargar. Confirmar que la versión anterior en otra pestaña no permite sobrescribir ni generar.
3. En un entorno autorizado con presupuesto, reintentar con los documentos originales y comprobar el resultado. Para verificar reutilización de lotes mantener título, propósito y fuentes. En caso de fallo, recoger solo el código de diagnóstico.

La validación con Supabase y modelos reales corresponde a la fase 5. Sin publicación, despliegue ni SQL remoto.

## Verificación de integración local

Pasó `npm run verify:pr` con código 0, incluidas las 133 pruebas de impartición. La primera ejecución en sandbox falló al buscar el manifiesto en una ruta temporal. Se reprodujo con `node --test scripts/capture-background-deployment.test.mjs` y pasó fuera de la sandbox sin modificar el verificador. También pasó ESLint focalizado sobre la prueba ampliada del worker.

## Reproducción con proveedor real (18 de diciembre de 2026)

Se creó el curso híbrido «QA H1 — Gestión de solicitudes internas» (`940df7d1-1e20-42cd-af62-890e3e02ccd6`) en Architect. El TXT ficticio `manual-qa-h1.txt` mostró «Texto disponible» con la política «Solo mis archivos». La generación de Base terminó en `ESCALATED` con el mensaje de respaldo insuficiente. Tras reintentar, Architect volvió a mostrar el rechazo.

El esquema anterior pedía afirmar por qué el curso era único comparado con otros y resultados transformacionales, aunque la política documental restringe las afirmaciones a las fuentes. Es una incompatibilidad comprobable en el contrato de generación. El detalle de la afirmación concreta rechazada por el proveedor no está disponible en la interfaz, por lo que la causa exacta de esa ejecución sigue sin confirmarse.

Se alinearon el esquema de Base documental, las reglas del generador, las del auditor y la reescritura acotada. Se mantienen los campos, las citas literales obligatorias, los límites de recuperación y el rechazo de afirmaciones sin respaldo. Las 101 pruebas de fuentes del workspace web pasaron, incluida la selección de esquema documental frente al web y la validación del rechazo. El cambio es local y debe comprobarse nuevamente con el mismo curso y proveedor tras su despliegue autorizado.

## Segunda iteración con despliegue autorizado

Netlify publicó el commit `a3aff0df` (despliegue `6b256bcd16f295b57bf5a20c`). El mismo curso, con el mismo manual, pasó de `ESCALATED` a `GENERATING` y volvió a `ESCALATED` por respaldo insuficiente. Temario permaneció deshabilitado.

Se comprobó que la regeneración desechaba la explicación del auditor, reutilizaba la plantilla inicial y forzaba el modelo que había generado la salida rechazada. El nuevo intento utiliza una instrucción documental específica, la salida anterior y la explicación acotada del auditor como datos no confiables, e intenta primero otro modelo configurado. La revisión posterior conserva todos los controles originales. La prueba simula una promesa cuantitativa sin respaldo, exige que la corrección reciba el motivo y verifica que ni el texto rechazado ni el diagnóstico se persistan.

Pasaron las 101 pruebas de fuentes del workspace web, `npm run typecheck`, ESLint de los archivos modificados, `npm run openspec:validate` (87 elementos) y `git diff --check`.

Netlify publicó el commit `a30e3426` (despliegue `6b256d9e1360276b114a2e52`). Se reintentó Base del mismo curso en producción sin cambiar el manual ni su propósito. Se observó `GENERATING` y posteriormente `APPROVED`. Tras recargar, persistieron tres propuestas de título, cinco objetivos y una descripción acordes al manual; la ficha mostraba «Fase 1 Aprobada», «Continuar a Estructura» y Temario habilitado. Esta aceptación verifica la generación documental real hasta Base. No se inició otra etapa ni se publicó el curso.
## H17 · Edición de una Base aprobada

Se creó el curso híbrido documental «QA H17 — Edición de Base documental» (`835828b0-f3eb-4e31-89ba-08a2911b1230`) con el mismo manual ficticio de H1. La generación de Base se aprobó, pero reformular el primer objetivo no persistía. Se confirmó que la acción de servidor rechazaba cualquier edición documental y recomendaba regenerar incluso cuando la Base ya estaba aprobada.

La edición utiliza una nueva revisión completa de las fuentes, validación estructural compartida con la generación, recibo de contenido exacto y escritura condicionada a la versión leída. La interfaz conserva la edición y muestra el error cuando la revisión falla. Se ejecutaron 106 pruebas de fuentes, incluidas las de respaldo aceptado, rechazado y conflicto de versión.

Netlify publicó `bc7a67e8` (despliegue `6b25a98c42e93f9947ace8d4`). Se reformuló el primer objetivo en el mismo curso, se guardó con la revisión documental, se recargó y se comprobó que el texto nuevo permanecía y Base seguía `APPROVED`. Se abrió Temario y se confirmó que la lista de objetivos mostraba el texto editado y que «Generar Temario con IA» estaba habilitado. H17 queda verificado en producción para la edición de objetivos del curso documental de prueba.

## H1 y H17 · Revisión local de generación y navegación

Se aplicó la selección por índice al único reintento por afirmación ausente de Base. La sección del rechazo procede de una etiqueta restringida y el mensaje público es fijo. La navegación aprobada se separó de las acciones de revisión y sigue bloqueada mientras se edita o guarda.

Pasaron 112 pruebas web de fuentes, 35 pruebas de migraciones en PGlite, docs:audit y verify:pr. La primera ejecución de verify:pr falló en tres pruebas de inicialización por una importación nueva en la acción. Se trasladó el diagnóstico al error de dominio y la repetición completa pasó, incluidas 170 pruebas de entrega. No se usaron servicios de IA reales ni se desplegó. Pendiente comprobar con el material original la generación, la edición y el paso a Estructura.

## H1 · Discrepancia de afirmación en Base

La captura muestra el aviso de CLAIM_NOT_IN_OUTPUT de la revisión dddbbff9, que seguía en main remoto al consultar Git. No se verificó el despliegue. Ahora Base numera las frases citables desde la primera revisión. Con una fuente ficticia de ventas B2B se verificó la selección literal en una llamada simulada y el rechazo tras dos índices inválidos. Pasaron 113 pruebas web de fuentes, typecheck, ESLint de los archivos modificados, docs:check y openspec:validate. Pendiente repetir con las fuentes reales tras desplegar.

## H1 · Despliegue 7ec4d1e3 y corrección de pasajes

Netlify publicó 6b2966486222ee323ec11423. Con la fuente original de Ventas 101, las dos ejecuciones terminaron en ESCALATED por fuente fuera de contexto y cita no literal. Se añadió selección de pasajes numerados con reconstrucción en servidor. Pasaron 114 pruebas web de fuentes, TypeScript y ESLint de los archivos cambiados.
