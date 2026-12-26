# Verificación de lighten-delivery-run-input-reads

## Punto de control 1

Estado: completadas 1.1–1.3 y las pruebas de equivalencia y aislamiento exigidas
en este punto. Implementación detenida antes de 2.1–2.3 para revisión del
supervisor. No se ha sustituido todavía la lectura del bucle ni se ha añadido
el documento en memoria o el evento `entradas_leidas`.

Se releyó el diseño actualizado tras la aclaración de tipos. `DeliveryRunInputs`
usa el Pick de modules, lessons, syllabusHash y sources, más nexusHash y
sourcesHash como string o null. Las huellas del contexto completo siguen siendo
string; solo la lectura nueva de PLAN y AGENDA devuelve null para esos dos campos.

### Cambios por archivo

- `apps/web/src/domains/course-delivery/services/delivery-repository.ts`:
  extrae los cuatro lectores privados compartidos. La lectura completa conserva
  las proyecciones originales, el material completo y el estado de curación.
  El lector de fuentes recibe la curación ya leída para evitar duplicarla en
  ese camino; el camino nuevo de MATERIALS consulta únicamente su id. La lógica
  de filtrado, el orden por id, las filas completas y el cálculo de huellas se
  conservan. La pertenencia del artefacto se verifica antes de las demás tablas.
  Las proyecciones de los lectores distinguen el contexto completo del ligero:
  el job no selecciona `idea_central`, estados, ni el paquete de materiales.
- El cálculo de lecciones dentro del lector de currículo se difiere mediante
  un getter privado para conservar la prioridad de errores de la lectura
  completa: primero se comprueban las restantes lecturas y fuentes, como antes.
  El contexto público construye sus campos con valores normales, sin getters.
  Dos pruebas comparadas con la referencia anterior cubren esa prioridad.
- `apps/web/src/domains/course-delivery/services/delivery-readiness.ts`:
  se limitan únicamente los tipos de entrada de `sessionPlanInputHash` a
  `Pick<DeliveryContext, "syllabusHash">` y de `sessionMaterialInputHash` a
  `Pick<DeliveryContext, "sources">`. Los cuerpos de las funciones no cambian.
- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`:
  cambia solo el tipo importado y `UnitStep.context` a `DeliveryRunInputs`.
  El bucle sigue llamando a `readDeliveryContext` y `readDeliveryWorkspace`
  en cada unidad; no se modificaron continuación, reintentos ni cierre.
- `apps/web/src/domains/course-delivery/__tests__/delivery-context-reference.fixture.ts`:
  referencia congelada del lector completo anterior, copiada de la revisión
  `aa05c5cd3c5b77863a49fb58eabf83a05fe99bcb`. No comparte los lectores extraídos
  y permite comparar el resultado completo, no solo los campos del job. Las
  pruebas no necesitan invocar Git para usar esa referencia.
- `apps/web/src/domains/course-delivery/__tests__/delivery-run-inputs.test.ts`:
  añade 20 pruebas. El doble aplica filtros, proyecciones y orden, y registra
  consultas y RPC. Se comparan todos los campos de la lectura completa y sus
  consultas con la referencia anterior; las huellas y fuentes de MATERIALS
  también se comparan con esa lectura completa.
- `apps/web/src/domains/course-delivery/__tests__/hybrid-route.test.ts`:
  se elimina un cast de una fixture que infería el contexto común de plan y
  materiales desde el parámetro del hash de plan. Ese parámetro ahora contiene
  solo syllabusHash, aunque la fixture tiene también sources. Se conserva el
  objeto original y todas las aserciones; no se cambian consumidores de producto.
- `tasks.md`: se marcan exclusivamente 1.1–1.3. La tarea 3.1 permanece pendiente
  porque todavía faltan sus escenarios del bucle.

### Cobertura de este punto

| Escenario o contrato | Evidencia ejecutada |
| --- | --- |
| 1: equivalencia web y documental | Políticas ausente, WEB_ONLY, DOCUMENTS_ONLY y DOCUMENTS_AND_WEB; lectura completa idéntica campo por campo a la referencia y mismos filtros, proyecciones y RPC |
| 1: MATERIALS devuelve huellas string | Aserciones explícitas `typeof entradas.nexusHash === "string"` y `typeof entradas.sourcesHash === "string"` en las cuatro políticas y con datos vacíos |
| Orden y filas completas | Se conservan las seis filas de allSources, incluidas las rechazadas y columnas adicionales; tres fuentes web filtradas en orden por id y dos documentales en su orden original |
| Fuentes documentales | La respuesta documental completa se conserva para sourcesHash; sus fuentes sustituyen las web como en el lector anterior |
| Ausencias | Currículo, plan Nexus, materiales y curación ausentes; título predeterminado, fuentes vacías y hashes de null y array vacío iguales a la referencia |
| 2, comprobación parcial | PLAN y AGENDA solo consultan artifacts con id/organización y syllabus.modules, sin RPC; MATERIALS no consulta materials ni estados de curación; curation_rows conserva select("*") |
| 7: TD-32 | Contexto completo, AGENDA, PLAN y MATERIALS rechazan otra organización con el mismo error antes de consultar cualquier otra tabla o RPC |
| Mensajes y prioridad de errores | Siete fallos aislados de lectura o RPC y dos combinaciones con temario malformado mantienen los mensajes del lector anterior |
| Regresión existente | Se ejecutó la suite completa, incluidas generación, continuación de PLAN, materiales, planes híbridos y aislamiento TD-32 previo, sin omisiones |

La prueba de proyecciones usa la política DOCUMENTS_ONLY para PLAN y AGENDA y
comprueba que aun así no se lee la biblioteca ni la evidencia documental. El
contexto completo mantiene string para ambas huellas y conserva sus campos de
aprobación y UI. El cambio de tipo no modifica `DeliveryContext` ni sus cálculos.

### Comandos y resultados reales

Comandos ejecutados desde la raíz. Cada ejecución capturó `$LASTEXITCODE` tras
npm y conservó la salida completa en el archivo indicado.

| Comando | Ejecución | Código de salida | Pruebas aprobadas | Fallidas | Omitidas | Registro local |
| --- | --- | --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | 1 | 2 | No iniciadas: falló compilación | No aplica | No aplica | `.tmp/lighten-delivery-run-input-reads-checkpoint-1.log` |
| `npm run test:course-delivery` | 2 | 2 | No iniciadas: falló compilación | No aplica | No aplica | `.tmp/lighten-delivery-run-input-reads-checkpoint-1-2.log` |
| `npm run test:course-delivery` | 3 | 2 | No iniciadas: falló compilación | No aplica | No aplica | `.tmp/lighten-delivery-run-input-reads-checkpoint-1-3.log` |
| `npm run test:course-delivery` | 4 | 0 | 302 de 302 | 0 | 0 | `.tmp/lighten-delivery-run-input-reads-checkpoint-1-4.log` |
| `git diff --check` | Revisión del diff | 0 | No aplica | No aplica | No aplica | Sin salida |

Los primeros intentos detectaron inferencias de Supabase sobre selects dinámicos
(`GenericStringError` y `ParserError`), la fixture de hybrid-route cuyo cast ya
no incluía sources y una inferencia del título como unknown que afectaba a dos
consumidores. Se corrigió la extracción usando selects literales y una rama de
artefacto con título cuya inferencia conserva el contrato previo. Los dos
consumidores de producto no requirieron cambios. No se ampliaron excepciones ni
se debilitaron aserciones o verificadores.

Salida final:

```text
tests 302
suites 0
pass 302
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 33704.4683
```

### Desviaciones, límites y pendientes

La contradicción inicial del alias de tipos se resolvió con la confirmación
explícita del supervisor y su actualización del diseño. No quedan otras
contradicciones encontradas ni desviaciones funcionales en este punto. Los
parámetros privados de proyección permiten conservar el título y estados en la
lectura completa sin consultarlos en la ligera.

No se modificaron SQL, RPC, permisos, contratos HTTP, huellas, filtro de fuentes,
la atestación, `prepareCourseGeneration`, el cuerpo de `deliveryReadiness`,
continuación de planes ni cola o cierre de materiales. Se preservó el cambio
anterior archivado. No se hicieron llamadas a proveedores ni operaciones remotas,
ni se leyeron o modificaron secretos o configuración local.

La evidencia es local y estructural; todavía no acredita reducción de consultas
en el job, porque su bucle aún no usa el lector nuevo. Los conteos y bytes por
unidad antes/después de la integración se registrarán en 4.1. Faltan 2.1–2.3,
completar 3.1–3.3 y 4.1–4.3. No se ejecutaron las compuertas globales de 4.3 ni
la regresión sembrada reservada al segundo punto de control. La revisión
adversarial 4.4 queda para cuando la solicite el supervisor, y 4.5 exige integración.
No se creó rama, worktree, commit ni push. Trabajo detenido para revisión.

## Punto de control 2

Estado: completadas 2.1–2.3 y 3.1–3.3. El worker ya usa las entradas ligeras y el
documento confirmado en memoria. La regresión sembrada fue detectada y revertida;
la suite completa recompilada tras restaurar aprobó 317 pruebas. Trabajo detenido
antes de 4.1–4.3 para revisión del supervisor.

### Cambios por archivo

- `apps/web/src/domains/course-delivery/services/delivery-generation.ts`:
  `executeDeliveryRun` usa `readDeliveryRunInputs` por unidad, conservando las tres
  comparaciones, sus condiciones por operación y el mensaje de entradas cambiadas.
  Lee el workspace completo en la primera unidad y conserva su documento y revisión.
  En las siguientes comprueba `readDeliveryRevision` con el mismo mensaje de edición
  sustituida. Solo un commit confirmado con la revisión esperada actualiza el
  documento vigente; se usa el mismo objeto parseado enviado a la RPC. Cada nueva
  invocación empieza sin caché. El evento `entradas_leidas` registra unitId,
  operation, documento y durationMs tras las lecturas y comprobaciones correctas,
  sin contenido. Se conservaron la sobrescritura existente de fuentes documentales,
  preparación, atestación, cola, continuación y cierre.
- `apps/web/src/domains/course-delivery/__tests__/delivery-input-reads.fixture.ts`:
  se extrae el doble de lecturas del primer punto para reutilizarlo con el worker.
  Se añaden updates filtrados, la guarda de lease y el alias de modalidad de la
  lectura de revisión. Sigue aplicando las proyecciones, filtros y orden reales.
- `apps/web/src/domains/course-delivery/__tests__/delivery-run-inputs.test.ts`:
  sus veinte pruebas se conservan, importando ahora el doble compartido.
- `apps/web/src/domains/course-delivery/__tests__/delivery-run-cache.test.ts`:
  quince pruebas nuevas ejecutan el worker y los lectores reales con el doble
  de Supabase. Cuentan tablas, proyecciones y RPC; verifican progreso acumulado,
  la salida del parser, cambios de entradas/revisión, unidad fallida, aislamiento,
  huellas null en MATERIALS y reinicio de la caché tras redespacho. Preparación,
  atestación y síntesis se simulan; no se llama a proveedores ni servicios remotos.
- `apps/web/src/domains/course-delivery/__tests__/delivery-generation.test.ts`:
  se cambia el nombre del lector simulado y se incorpora la lectura de revisión
  al doble de planes, usando la revisión que actualiza su commit existente.
  El escenario de entradas cambiadas sigue alterando la misma fixture y mantiene
  sus aserciones. Los dobles de materiales cambian únicamente el nombre del lector.
- `apps/web/src/domains/course-delivery/__tests__/delivery-plan-generation.test.ts`:
  se actualiza exclusivamente el nombre del lector simulado de plan y agenda.
- `tasks.md`: se marcan 2.1–2.3 y 3.1–3.3; las tareas de evidencia estructural,
  documentación operativa y compuertas finales permanecen pendientes.

### Escenarios y evidencia ejecutada

| Escenario del diseño | Comprobación |
| --- | --- |
| 1: equivalencia | Se conservan las pruebas del primer punto: cuatro políticas, datos ausentes, orden y huellas iguales, ambas huellas string en MATERIALS |
| 2: lecturas por operación | Conteos por tabla y RPC en ejecuciones reales del worker de tres sesiones de PLAN y MATERIALS; sin consultas a materials, ni Nexus/curación/fuentes en PLAN |
| 3: documento | En ambas operaciones: una proyección completa y dos de revisión; los documentos enviados a cada commit acumulan todas las sesiones guardadas anteriores |
| 3: salida parseada | El doble del parser introduce una normalización controlada y la siguiente unidad debe conservarla; se comprueba identidad del objeto parseado con el argumento de la RPC |
| 4: cambios de entradas | Cambios de temario en PLAN/MATERIALS y de Nexus/fuentes en MATERIALS detienen la siguiente unidad con INPUT_CHANGED; una modificación de una fila de fuente rechazada también cambia su huella |
| 5: revisión sustituida | Una edición después del primer commit cambia la revisión; la segunda unidad falla antes de llamar al modelo y solo existe un commit |
| 6: unidad fallida | En PLAN y MATERIALS, la segunda unidad falla en respaldo; la tercera conserva lo confirmado en la primera y la versión anterior de la segunda, sin guardar el borrador rechazado |
| 7: aislamiento | Se conservan los cuatro casos TD-32 del lector y se añaden dos del worker: otra organización impide leer currículo/workspace y generar |
| 8: regresión existente | Se ejecuta la suite completa, sin retirar pruebas ni debilitar aserciones de generación, continuación, reanudación, materiales o planes híbridos |
| Comprobaciones adicionales | MATERIALS con cualquiera de las dos huellas null falla por INPUT_CHANGED antes de generar; cada invocación reencolada empieza con lectura completa |
| Observabilidad | Los tres eventos de lectura por ejecución tienen etiquetas completo/revision/revision y exactamente los cuatro campos previstos; duración comprobada con reloj fijo, sin esperas reales |

Conteos observados para tres sesiones con política WEB_ONLY, excluidas las
escrituras directas al run y separando las RPC:

| Consulta o RPC | PLAN | MATERIALS |
| --- | --- | --- |
| Reserva de ejecución: select | 1 | 1 |
| artifacts | 3 | 6 |
| syllabus | 3 | 3 |
| instructional_plans | 0 | 3 |
| materials | 0 | 0 |
| curation | 0 | 3 |
| curation_rows | 0 | 3 |
| course_source_settings | 0 | 3 |
| Workspace con documento | 1 | 1 |
| Workspace con revisión/modalidad | 2 | 2 |
| claim_course_delivery_run | 1 | 1 |
| commit_course_delivery_unit | 3 | 3 |
| take_delivery_material_retry | 0 | 4 |
| finish_delivery_material_run | 0 | 1 |
| read_course_source_delivery_evidence | 0 | 0 |

Las seis lecturas de artifacts en MATERIALS incluyen la verificación adicional
que ya realiza `readCourseSourcePolicy`; esa función no se cambia. Las cuatro
consultas de reintentos corresponden a las tres unidades y la comprobación final
de cola vacía, conservando el bucle existente. Estos conteos aíslan el worker y
el lector con la fixture; no incluyen las dependencias simuladas ni acreditan
latencia o coste en producción. La comparación de bytes antes/después queda en 4.1.

### Comandos y resultados reales

Comandos desde la raíz, con salida completa en el registro local indicado y
`$LASTEXITCODE` capturado después de npm.

| Comando | Ejecución | Código de salida | Aprobadas | Fallidas | Omitidas | Registro local |
| --- | --- | --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | Primer montaje | 2 | No iniciadas: compilación | No aplica | No aplica | `.tmp/lighten-delivery-run-input-reads-checkpoint-2.log` |
| `npm run test:course-delivery` | Primera ejecución de las pruebas | 1 | 311 de 317 | 6 | 0 | `.tmp/lighten-delivery-run-input-reads-checkpoint-2-2.log` |
| `npm run test:course-delivery` | Dobles corregidos | 0 | 317 de 317 | 0 | 0 | `.tmp/lighten-delivery-run-input-reads-checkpoint-2-3.log` |
| `npm run test:course-delivery` | Regresión sembrada | 1, esperado | 312 de 317 | 5 | 0 | `.tmp/lighten-delivery-run-input-reads-cache-regression.log` |
| `npm run test:course-delivery` | Fuente corregida restaurada | 0 | 317 de 317 | 0 | 0 | `.tmp/lighten-delivery-run-input-reads-checkpoint-2-restored.log` |
| `git diff --check` | Revisión del diff | 0 | No aplica | No aplica | No aplica | Sin salida |

La compilación inicial exigió importar assert al extraer el doble, evitar un
nombre de parámetro que se refería a sí mismo en su anotación y anotar workspace
explícitamente por la inferencia circular de su actualización en el bucle.
Después, seis pruebas detectaron dos errores del nuevo doble: el cierre de
materiales no persistía p_error y el commit devolvía la revisión después de la
edición simulada, no la que había confirmado. Se corrigió el doble para reflejar
las RPC existentes, conservando todas las aserciones. No se modificó SQL.

### Regresión sembrada 3.3

Se sustituyó temporalmente solo la asignación después del commit confirmado:

```ts
// Correcta:
workspaceVigente = { ...workspace, document: documentoConfirmado, revision };
// Regresión: conserva la revisión nueva pero vuelve a usar el documento anterior.
workspaceVigente = { ...workspace, revision };
```

La suite devolvió 1 y detectó cinco fallos: acumulación de documentos en PLAN y
MATERIALS, conservación de la salida del parser y continuación después de una
unidad fallida en ambas operaciones. Las pruebas no se modificaron durante el
ensayo. La restauración se ejecutó en finally, reponiendo los bytes anteriores y
comprobando su hash SHA-256. El archivo
`.tmp/lighten-delivery-run-input-reads-cache-restore.log` contiene:

```text
Fuente de caché restaurada byte por byte: True
```

Se recompiló y ejecutó después la suite completa sobre la fuente restaurada:

```text
tests 317
suites 0
pass 317
fail 0
cancelled 0
skipped 0
todo 0
duration_ms 23640.5992
```

### Desviaciones, límites y pendientes

Sin desviaciones funcionales del diseño ni contradicciones nuevas encontradas.
La revisión final del diff conserva las comparaciones y mensajes originales,
el cálculo de huellas y la lógica de continuación, reintentos y cierre. Los
ajustes de dobles anteriores se limitan a los lectores invocados; la semántica
de las RPC se simula en el nuevo doble y no se modifica en producto.

Pendientes 4.1–4.3: evidencia estructural con bytes antes/después, documentación
operativa y compuertas globales. La revisión adversarial 4.4 queda para cuando
el supervisor la solicite; 4.5 exige integración. No se ejecutaron proveedores,
SQL remoto, despliegues ni publicaciones. No se leyeron o modificaron secretos
ni configuración local. No se creó commit, push, rama ni worktree. Trabajo
detenido en el segundo punto de control para revisión.

## Punto de control final: 4.1–4.3

Estado: completadas 4.1–4.3. Las ocho compuertas del diseño y `git diff --check`
aprobaron. La evidencia estructural y la documentación operativa se completaron
sin nuevos cambios al código de producto del punto 2. El trabajo queda detenido
para revisión, sin commit ni push.

### Método reproducible

Se añadió [measure-input-reads.cjs](measure-input-reads.cjs). Tras compilar la
suite, ejecuta el worker anterior de la revisión
`aa05c5cd3c5b77863a49fb58eabf83a05fe99bcb`, obtenido con `git show` y transpilado
en memoria, y el worker actual compilado. Ambos usan las mismas dependencias
instaladas, lectores y fixtures; la equivalencia del lector completo frente a
esa revisión está cubierta por las pruebas del punto 1. No se reemplaza la
fuente actual ni se cambia el checkout para ejecutar el código anterior.

```powershell
npm run test:course-delivery
node --test openspec/changes/lighten-delivery-run-input-reads/reports/measure-input-reads.cjs
```

Se reutiliza `prepararJob`, movido sin cambios de comportamiento a
`delivery-run-job.fixture.ts` para servir a las pruebas y a esta medición.
`delivery-input-reads.fixture.ts` registra al resolver cada SELECT su tabla,
proyección y `Buffer.byteLength(JSON.stringify(data), "utf8")`, atribuidos a la
sesión indicada por `unidad_iniciada`. La lectura de la fila de ejecución se
registra aparte. La preparación, atestación, síntesis y generación usan los
mismos dobles en ambas ejecuciones.

Los dos escenarios emplean tres sesiones y política WEB_ONLY. Se comprueba que
los tres documentos enviados a commit sean idénticos entre versiones, que las
cantidades de escrituras y RPC no cambien, que desaparezca la lectura del
paquete materials y que haya una lectura completa del workspace y dos de revisión.
Las seis comprobaciones del script aprobaron (dos escenarios y sus cuatro
ejecuciones antes/después), con código 0 y sin omisiones.

### Consultas SELECT y bytes del JSON de respuesta por unidad

Tabla actualizada tras corregir RA-01, con las proyecciones compartidas indicadas
por el supervisor. La referencia anterior a la optimización no cambia.

| Operación | Sesión | SELECT antes | SELECT después | Bytes antes | Bytes después |
| --- | --- | --- | --- | --- | --- |
| PLAN | 1 | 9 | 3 | 5792 | 1927 |
| PLAN | 2 | 9 | 3 | 5713 | 375 |
| PLAN | 3 | 9 | 3 | 6072 | 375 |
| MATERIALS | 1 | 9 | 8 | 6433 | 4542 |
| MATERIALS | 2 | 9 | 8 | 8022 | 2349 |
| MATERIALS | 3 | 9 | 8 | 9883 | 2349 |

Totales por invocación, con lectura inicial de la fila de ejecución:

| Operación | SELECT antes → después | Bytes antes → después | Fila de ejecución, antes y después | Escrituras directas antes → después | RPC antes → después |
| --- | --- | --- | --- | --- | --- |
| PLAN | 28 → 10 | 24538 → 9638 | 1 SELECT, 6961 bytes | 4 → 4 | 4 → 4 |
| MATERIALS | 28 → 25 | 31945 → 16847 | 1 SELECT, 7607 bytes | 3 → 3 | 9 → 9 |

Desglose por tabla para la misma invocación de tres sesiones:

| Tabla o proyección | PLAN antes → después | MATERIALS antes → después |
| --- | --- | --- |
| course_delivery_runs (lectura de reserva) | 1 → 1 | 1 → 1 |
| artifacts | 6 → 3 | 6 → 6 |
| syllabus | 3 → 3 | 3 → 3 |
| instructional_plans | 3 → 0 | 3 → 3 |
| materials | 3 → 0 | 3 → 0 |
| curation | 3 → 0 | 3 → 3 |
| curation_rows | 3 → 0 | 3 → 3 |
| course_source_settings | 3 → 0 | 3 → 3 |
| Workspace completo | 3 → 1 | 3 → 1 |
| Workspace solo revisión/modalidad | 0 → 2 | 0 → 2 |

Las RPC permanecen iguales: PLAN reclama una vez y confirma tres unidades;
MATERIALS reclama una vez, consulta cuatro veces la cola, confirma tres unidades
y cierra una vez. Las escrituras directas del run también se conservan.

Los resultados completos se guardaron en
`.tmp/lighten-delivery-run-input-reads-structure.json` y la salida de las seis
comprobaciones en `.tmp/lighten-delivery-run-input-reads-structure.log`.

### Alcance de la medición y documentación operativa

Los bytes son del JSON `data` de las respuestas SELECT del doble, con proyecciones
aplicadas; no son bytes de red medidos en PostgreSQL o Netlify. Excluyen cabeceras,
compresión, envoltorio HTTP, respuestas/payloads de escrituras y RPC y las
dependencias simuladas. La lectura inicial del run sí está incluida y su tamaño
no cambia. La creación previa del snapshot queda fuera de esta invocación.
Se trata de evidencia estructural con la fixture, sin extrapolar mejora de
latencia, carga o coste a producción ni ejecutar proveedores reales.

`docs/operations/synchronous-hybrid-courses.md` documenta ahora la comprobación
por unidad, los datos leídos por operación, la lectura completa inicial y el
documento confirmado, y los campos de `entradas_leidas`. El evento permite medir
la duración de las lecturas en un ambiente autorizado; este cambio no ejecuta
ese ensayo en remoto.

### Compuertas finales y comandos ejecutados

Todos los comandos se ejecutaron desde la raíz y conservaron su salida completa
en el archivo indicado. Se capturó `$LASTEXITCODE` después de cada comando. No
se sustituyeron scripts, filtraron pruebas ni ampliaron excepciones.

| Comando | Código de salida | Pruebas o elementos aprobados | Fallidos | Omitidos | Registro local |
| --- | --- | --- | --- | --- | --- |
| `npm run test:course-delivery` | 0 | 317 pruebas | 0 | 0 | `.tmp/lighten-delivery-run-input-reads-final-domain.log` |
| `npm run test:delivery-sql` | 0 | 33 pruebas | 0 | 0 | `.tmp/lighten-delivery-run-input-reads-final-sql.log` |
| `npm run test:security-boundaries` | 0 | 110 pruebas en 20 procesos Node | 0 | 0 | `.tmp/lighten-delivery-run-input-reads-final-security.log` |
| `npm run lint` | 0 | No aplica: 0 errores, 0 diferencias con baseline | 0 errores | No aplica | `.tmp/lighten-delivery-run-input-reads-final-lint.log` |
| `npm run typecheck` | 0 | No aplica: comprobación global web sin diagnósticos | 0 errores | No aplica | `.tmp/lighten-delivery-run-input-reads-final-typecheck.log` |
| `npm run architecture:cycles` | 0 | No aplica: 2604 módulos y 10501 aristas | 0 ciclos y 0 referencias sin resolver | No aplica | `.tmp/lighten-delivery-run-input-reads-final-cycles.log` |
| `npm run openspec:validate` | 0 | 107 elementos, incluido lighten-delivery-run-input-reads | 0 | No aplica | `.tmp/lighten-delivery-run-input-reads-final-openspec.log` |
| `npm run docs:check` | 0 | 745 documentos | 0 enlaces rechazados | No aplica | `.tmp/lighten-delivery-run-input-reads-final-docs.log` |
| `npm run docs:check` tras actualizar tareas y evidencia | 0 | 745 documentos | 0 enlaces rechazados | No aplica | `.tmp/lighten-delivery-run-input-reads-final-docs-close.log` |
| `git diff --check` | 0 | No aplica | 0 errores de whitespace | No aplica | Sin errores |
| `node --test openspec/changes/lighten-delivery-run-input-reads/reports/measure-input-reads.cjs` | 0 | 6 comprobaciones | 0 | 0 | `.tmp/lighten-delivery-run-input-reads-structure.log` |

El conteo de seguridad suma los veinte resúmenes finales de tests/pass/fail de
sus veinte procesos Node: 110 tests, 110 pass, 0 fail, 0 skipped y 0 cancelled.
El último proceso por separado reporta 31 pruebas; no se confundió ese subtotal
con el total del comando. Dominio reportó `duration_ms 45600.4437`, SQL
`duration_ms 30353.0491` y el script estructural `duration_ms 4892.8537`.

Lint conserva 542 warnings con cero diferencias frente al baseline existente;
no se modificaron reglas ni tolerancias. Su diagnóstico queda en
`apps/web/.tmp/lint/latest.json`. El grafo clasifica las mismas dos referencias
de bundler justificadas, server-only y tailwindcss, y conserva el reporte en
`.tmp/module-graph/latest.json`. Tipos terminó sin diagnósticos.

### Revisión final del alcance y estado de entrega

Los cambios de esta etapa se limitan a instrumentación y reutilización de
fixtures de pruebas, script de medición, guía operativa, tareas y evidencia.
Se movió el montaje de `delivery-run-cache.test.ts` a la fixture compartida para
evitar duplicarlo en el script estructural. Las quince pruebas del worker y
las veinte del lector siguen ejecutándose, con las mismas aserciones. No hubo
fallos nuevos en esta ronda de compuertas ni cambios adicionales de producto.

La comparación antes/después conserva los tres documentos de commit y las
cantidades de RPC y escrituras en ambos escenarios. El diff mantiene las
comparaciones de huellas, los mensajes y la lógica de cierre, reintentos y
continuación aprobados en el punto 2; no incluye SQL, migraciones, cambios de
permisos, contratos HTTP o dependencias nuevas. Las pruebas usan PGlite local
y dobles de proveedores, sin SQL remoto, generación pagada, despliegues ni
publicaciones. No se leyeron ni modificaron secretos o configuración local.

Esta evidencia no acredita producción, CI completo, build, compliance, audit ni
`verify:pr`; se ejecutaron las compuertas concretas del diseño. No se observan
desviaciones nuevas o bloqueos en ellas. La latencia real se medirá mediante
`entradas_leidas` en un ambiente autorizado, fuera de esta ejecución local.

Quedan sin completar 4.4, revisión adversarial cuando la solicite el supervisor,
y 4.5, archivo después de integrar. No se creó rama, worktree, commit ni push.
El cambio permanece en el checkout para revisión en el punto de control final.

## Revisión adversarial 4.4

Revisión realizada por el mismo agente que implementó el cambio: **no es una
revisión independiente**. Se aplicó `ai-specs/skills/adversarial-review/SKILL.md`
al diff, al diseño, a los escenarios y a los registros locales. Esta sección
actualiza el estado anterior: 4.4 está ejecutado; 4.5 sigue pendiente. Se detiene
el trabajo para revisión del supervisor, sin archivar, integrar, commit ni push.

### RA-01 — Cambio no autorizado del contrato inferido de DeliveryContext

**Prioridad baja; confirmado y corregido por decisión del supervisor.** La
descripción siguiente conserva la reproducción original; la corrección y sus
salidas actuales están al final de este informe. En la versión revisada antes
de corregir,
`apps/web/src/domains/course-delivery/services/delivery-repository.ts:61`, la
expresión condicional sobre `state` infiere `unknown`. Al devolverla en la línea
106 y definir `DeliveryContext` mediante `ReturnType` en la línea 109,
`DeliveryContext.nexusState` cambia de `any` a `unknown`. El diseño y la
confirmación del supervisor exigen conservar `DeliveryContext`.

Se reprodujo con el TypeChecker del TypeScript instalado y el mismo tsconfig de
la suite del dominio. La referencia congelada del lector anterior devuelve
`nexusState: any`; el lector actual devuelve `nexusState: unknown`. Los otros
doce campos tienen la misma representación de tipo. Como comprobación de una
diferencia observable para un consumidor, el estado anterior es asignable a
`string` y el actual no. Esto restringe los consumidores del tipo público, aunque
los usos existentes por igualdad siguen compilando. No se atribuye a este
hallazgo una pérdida de datos, exposición entre organizaciones ni una regresión
de ejecución: las pruebas de igualdad de valores pasan.

Reproducción persistente:

```powershell
node openspec/changes/lighten-delivery-run-input-reads/reports/adversarial-context-type.cjs
```

Salida **1**, por la aserción de igualdad del contrato; registro completo en
`.tmp/lighten-delivery-run-input-reads-adversarial-types.log`, con ambos objetos
de tipos y `estadoAsignableAString: false` frente a `true`. La sonda tiene un
fallo esperado mientras RA-01 permanezca abierto; no se incluye en las
compuertas aprobadas de 4.3 ni se oculta como éxito. Recomendación: conservar el
tipo previo durante la extracción, o aprobar expresamente esta restricción de
contrato y verificar sus consumidores. No se modificó código de producto al
realizar la revisión.

### Intentos de refutación y evidencia funcional adicional

El script persistente `reports/adversarial-input-reads.cjs` usa los lectores y
worker compilados de producción y las fixtures del dominio; no reimplementa sus
comparaciones. Sus **13 pruebas pasan**, sin omitidos ni cancelados:

- Cuatro comparaciones con el lector anterior: política documental y fila de
  settings con `policy: null`, con y sin curación. Este `null` es una fila
  existente, distinta de la ausencia de settings ya cubierta por la suite. Se
  conserva el resultado completo, las fuentes y las tres huellas; MATERIALS
  devuelve ambas huellas adicionales como `string`.
- Ocho ejecuciones (PLAN y MATERIALS): tras el primer commit, se simulan error de
  lectura de revisión, workspace eliminado, workspace de otra organización y
  cambio de organización del artefacto. Todas fallan con una sola llamada al
  generador y un solo commit. Las lecturas de revisión mantienen filtros de
  artefacto y organización. Cuando el artefacto deja de pertenecer a la
  organización, no se consultan otras tablas de contenido en la siguiente unidad.
- Una ejecución MATERIALS con evidencia documental cuya revisión cambia tras el
  primer commit: termina FAILED con `INPUT_CHANGED`, antes del segundo generador,
  conservando el único documento confirmado.

La primera ejecución de estas sondas tuvo 12 aprobados y un fallo de montaje:
al activar la política documental, el generador de la fixture seguía citando
fuentes web que se habían sustituido por IDs documentales diferentes; fallaba
con `INVALID_OUTPUT` antes del primer commit. Se corrigió solo la sonda para
mantener las fuentes referenciadas al cambiar la política y mutar después la
revisión documental. La segunda ejecución pasa las 13 aserciones. Registros:
`.tmp/lighten-delivery-run-input-reads-adversarial.log` (salida 1 inicial) y
`.tmp/lighten-delivery-run-input-reads-adversarial-restored.log` (salida 0).

La revisión del diff confirma que las tres comparaciones de huellas, sus
mensajes y la sustitución de `snapshot.context.sources` se conservan. La caché
solo adopta el objeto parseado enviado a la RPC después de recibir la revisión
esperada; cada borrador usa `structuredClone`. Los casos de documento acumulado,
salida parseada, unidad fallida seguida de otra correcta y nueva invocación
están cubiertos por las quince pruebas de caché. La regresión sembrada en 3.3
detectó cinco fallos al dejar la caché sin el documento confirmado; su evidencia
y restauración están registradas arriba. No fue necesario repetir esa mutación.

### Límites y estado para revisión

Comprobaciones ejecutadas de nuevo en 4.4:

| Comando | Salida | Resultado | Registro local |
| --- | --- | --- | --- |
| `npm run test:course-delivery` | 0 | 317 aprobados, 0 fallidos/omitidos/cancelados; `duration_ms 66813.0155` | `.tmp/lighten-delivery-run-input-reads-review-domain.log` |
| `npm run test:delivery-sql` | 0 | 33 aprobados, 0 fallidos/omitidos/cancelados; `duration_ms 31023.6528` | `.tmp/lighten-delivery-run-input-reads-review-sql.log` |
| `node --test openspec/changes/lighten-delivery-run-input-reads/reports/adversarial-input-reads.cjs` | 0 | 13 aprobados, 0 fallidos/omitidos/cancelados | `.tmp/lighten-delivery-run-input-reads-adversarial-restored.log` |
| `node openspec/changes/lighten-delivery-run-input-reads/reports/adversarial-context-type.cjs` | 1 | Diferencia de contrato reproducida, RA-01 abierto | `.tmp/lighten-delivery-run-input-reads-adversarial-types.log` |
| `npm run docs:check` | 0 | 745 documentos; enlaces locales verificados | `.tmp/lighten-delivery-run-input-reads-review-docs.log` |
| `git diff --check` | 0 | Sin errores de whitespace en el diff; aviso LF/CRLF preexistente de la guía operativa | Sin errores |

Se inspeccionaron además `save_course_delivery` y `commit_course_delivery_unit`
en `supabase/migrations/20261026160000_synchronous_course_delivery.sql:69` y
`:116`: guardan `p_document`, incrementan revisión y comprueban organización y
revisión; el commit comprueba también estado, token y vencimiento de la reserva.
La suite SQL local vuelve a comprobar los rechazos de revisión, permisos y
cancelación. No se alteraron SQL ni compuertas. Las demás compuertas de 4.3 no
se repitieron porque en 4.4 solo se añadieron sondas y evidencia, sin cambiar
código de producto ni las pruebas del dominio.

Las sondas usan dobles de persistencia y proveedores; no prueban concurrencia de
red ni servicios remotos. La coherencia de la caché depende de que las escrituras
del agregado incrementen su revisión mediante las RPC establecidas. Una escritura
directa que altere el documento sin incrementar revisión queda fuera de ese
contrato; no se encontró un escritor de ese tipo en el diff. La comprobación
previa al modelo detecta cambios entre unidades; no se presenta como una
transacción que congele todas las entradas durante la generación.

No se encontraron otros defectos nuevos confirmados en las cuatro áreas de 4.4.
Esto no equivale a ausencia de regresiones. Los límites de medición estructural,
ausencia de ensayo remoto y alcance de las compuertas de 4.3 siguen vigentes.
Al cerrar la revisión original, RA-01 quedaba abierto para el supervisor; 4.4 completado significa revisión
ejecutada, no aprobación para integrar. No se corrigieron hallazgos ni se
ejecutó 4.5.

## Corrección de RA-01 por decisión del supervisor

**RA-01 corregido.** Se eliminaron `conTitulo` y `conEstado`. Los lectores
compartidos seleccionan siempre `id,organization_id,idea_central`, `modules,state`
y `lesson_plans,state`. Los estados se obtienen directamente mediante
`syllabus.data?.state` y `nexus.data?.state`, sin comprobaciones `"state" in …`.
La sonda TypeScript compara otra vez los trece campos del contexto con la
referencia anterior: son iguales, `nexusState` vuelve a ser `any` y ambos estados
son asignables a `string`. No se añadieron casts ni se debilitó esa sonda.

AGENDA y PLAN siguen consultando únicamente artefacto y temario; las aserciones
de proyecciones reflejan las columnas autorizadas y siguen comprobando la lista
exacta de tablas y ausencia de RPC. MATERIALS conserva NEXUS y fuentes, sin leer
materiales. El doble ya aplica las proyecciones, por lo que no necesitó cambios.
Se actualizaron el diseño y la excepción de `idea_central` del prompt para
reflejar esta decisión, y el estado de RA-01 en tareas. No se modificó el worker,
las huellas, la caché, las RPC, SQL, permisos ni la referencia congelada.

### Actualización de evidencia estructural 4.1

Se repitió `reports/measure-input-reads.cjs` con la suite recién compilada. Sus
seis comprobaciones pasan y los tres documentos confirmados coinciden con los
del worker anterior a la optimización en ambas operaciones. Las tablas y
totales de 4.1 contienen ahora los bytes actuales; el JSON se actualizó en
`.tmp/lighten-delivery-run-input-reads-structure.json`. La salida de esta ronda
queda en `.tmp/lighten-delivery-run-input-reads-ra01-structure.log`.

Respecto a la medición previa a esta corrección, PLAN añade 57 bytes por sesión
(título y estado de temario), 171 por invocación: 9467 → 9638. MATERIALS añade
81 por sesión (también estado NEXUS), 243 por invocación: 16604 → 16847.
La referencia previa a la optimización sigue en 24538 y 31945 bytes. Los
conteos SELECT siguen siendo PLAN 28 → 10 y MATERIALS 28 → 25; no cambian
cantidades de escrituras ni RPC. Se conservan los límites de medición: JSON de
respuesta del doble, sin acreditar tráfico de red, latencia o coste real.

### Comandos ejecutados para la corrección

| Comando desde la raíz | Salida | Resultado | Registro local |
| --- | --- | --- | --- |
| `npm run test:course-delivery` | 0 | 317 aprobados, 0 fallidos/omitidos/cancelados; `duration_ms 26265.3125` | `.tmp/lighten-delivery-run-input-reads-ra01-domain.log` |
| `npm run typecheck` | 0 | Tipos globales web sin diagnósticos | `.tmp/lighten-delivery-run-input-reads-ra01-typecheck.log` |
| `npm run docs:check` | 0 | 745 documentos con enlaces locales verificados | `.tmp/lighten-delivery-run-input-reads-ra01-docs.log` |
| `npm run lint` | 0 | 0 errores, 542 warnings, 0 diferencias con baseline | `.tmp/lighten-delivery-run-input-reads-ra01-lint.log` |
| `node openspec/changes/lighten-delivery-run-input-reads/reports/adversarial-context-type.cjs` | 0 | Contratos inferidos iguales, incluido `nexusState: any` | `.tmp/lighten-delivery-run-input-reads-ra01-types-probe.log` |
| `node --test openspec/changes/lighten-delivery-run-input-reads/reports/adversarial-input-reads.cjs` | 0 | 13 aprobados, 0 fallidos/omitidos/cancelados | `.tmp/lighten-delivery-run-input-reads-ra01-input-probe.log` |
| `node --test openspec/changes/lighten-delivery-run-input-reads/reports/measure-input-reads.cjs` | 0 | 6 comprobaciones aprobadas, 0 fallidos/omitidos/cancelados | `.tmp/lighten-delivery-run-input-reads-ra01-structure.log` |

`git diff --check` terminó con salida 0, sin errores de whitespace; conserva el
aviso LF/CRLF de la guía operativa. Todas las comprobaciones solicitadas para
esta corrección terminaron con salida 0. Los registros anteriores con salida 1
se conservan como evidencia histórica de RA-01, ahora resuelto. El trabajo se
detiene para revisión: 4.5 sigue pendiente, sin archivo, commit ni push.

## Archivo (2026-12-26)

El cambio se integró en `main` con el commit `00f02240` y se archivó con
`openspec archive lighten-delivery-run-input-reads --yes`. La CLI añadió el
requisito «El job comprueba entradas por unidad sin lecturas innecesarias» a
`openspec/specs/synchronous-hybrid-authoring/spec.md`; se eliminó la línea en
blanco final que dejó la CLI.

Al moverse a `archive/`, las sondas quedaron un nivel más abajo: se corrigió su
raíz relativa de `'../../../..'` a `'../../../../..'` en los tres scripts. Tras
`npm run test:course-delivery` (317/317, salida 0), las tres sondas salen 0:
`adversarial-context-type.cjs`, `adversarial-input-reads.cjs` y
`measure-input-reads.cjs`. Validación posterior: `openspec:validate` y
`docs:check` con salida 0; `git diff --check` con salida 0. Sin push.
