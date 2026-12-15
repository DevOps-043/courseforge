# Roadmap: hallazgos de Architect, sesión 2

Fecha: 2026-12-15. Base analizada: `main` en `15628a7f`.
Destinatario: el agente que implementará los cambios en este repositorio.

## Objetivo

Cerrar los hallazgos de la sesión 2 del tester. El commit `9fa62e41` solo corrigió H-02, H-03 y H-08. Los demás siguen abiertos o se marcaron como resueltos sin un cambio que los resuelva.

Los hallazgos con guion (H-01 a H-16) son de la primera sesión. H1, H2 y H3, sin guion, son nuevos de la segunda. No los confundas: H-02 y H2 son problemas distintos.

## Reglas de ejecución

1. Lee `AGENTS.md` y sigue su orden de carga antes de tocar código.
2. Trabaja una fase a la vez, en orden. Al terminar cada una, informa del resultado y espera confirmación.
3. Crea el cambio en `openspec/changes/<nombre>/` antes de implementar. Archívalo solo después de integrarlo en la rama objetivo.
4. Comprueba que el código citado sigue igual. Los números de línea son orientativos.
5. Escribe primero una prueba que falle por el defecto y después la corrección.
6. No hagas push, despliegue, SQL remoto, publicación de cursos ni generación pagada sin autorización explícita.
7. No leas `.env` ni secretos. No crees worktrees.
8. Distingue lo probado con datos simulados de lo probado en un entorno real. No marques como verificado lo que no ejecutaste.

## Estado de partida

| Hallazgo | Estado real | Fase |
|---|---|---|
| H1 Base con fuentes propias falla | Abierto, bloquea el flujo documental | 1 |
| H-02 Borrador | Corregido en código; faltan dos huecos y la prueba real | 1 y 5 |
| H3 Destino de cada lección | Abierto, causa probable identificada | 2 |
| H2 Agenda manual | Abierto | 2 |
| H-05, H-09, H-10, H-11, H-12 Agenda | Abiertos | 2 |
| H-16 Formulario se borra al recargar | Abierto, aunque el tester lo marcó resuelto | 3 |
| H-04 Textos de «Preparar documentos» | Parcial | 3 |
| H-07 Reordenar módulos y lecciones | Abierto, función inexistente | 4 |
| H-06 Parpadeo al recargar | Abierto | 4 |
| H-08 Iterar y Rechazar | Corregido en código; falta la prueba real | 5 |
| H-13 Curso ausente en Academy | Bloqueado hasta publicar un curso | 5 |
| H-14, H-15 Panel del instructor | Abiertos, en otro repositorio | 6 |
| H-01 Portada | Por diseño se sube al publicar; falta alinear la guía de pruebas | 5 |
| H-03 Actualizar estado | Cerrado | Ninguna |

---

## Fase 1. Base con fuentes propias (H1 y huecos de H-02)

Cambio sugerido: `recover-documentary-base-grounding`.

### Qué ocurre

- `apps/web/src/domains/course-sources/course-source-generation.service.ts`, función `attestCourseGeneration`: si una cita de la revisión no coincide literalmente, el error se lanza de inmediato. El reintento de la revisión solo existe para `context.stage === "MATERIALS"`.
- `apps/web/netlify/functions/generate-artifact-background.ts`: Base se genera y se revisa una sola vez. Si la revisión devuelve `UNSUPPORTED_OUTPUT`, no hay reescritura.
- El usuario siempre ve «La salida no superó la revisión de respaldo y citas…», sea cual sea el motivo.
- `markArtifactGenerationFailed` ya guarda el motivo en `validation_report.diagnostics.groundingReason`, pero la interfaz no lo muestra.

Falta saber qué motivo tuvo el curso del tester. Pide al usuario ese valor o autorización para consultarlo. No bloquees la fase por ello: ambos caminos necesitan recuperación.

### Tareas

- [ ] Extender la corrección de citas a `BASE`, `SYLLABUS` y `PLAN`, con un máximo de un reintento y dentro de `deadlineMs`. Aplica a todos los motivos menos `UNSUPPORTED_OUTPUT`.
- [ ] Ante `UNSUPPORTED_OUTPUT` en Base, regenerar una vez con una instrucción de corrección y volver a revisar, solo si queda presupuesto antes de `jobDeadline`. Referencia: el manejo de `MATERIAL_GROUNDING_CORRECTION` en `delivery-generation.ts`.
- [ ] Mostrar en Base el motivo con `groundingRejectionDiagnostic` (`apps/web/src/lib/grounding-rejection-diagnostic.ts`) y un siguiente paso útil. Un fallo de citas debe sugerir reintentar, no cambiar las fuentes.
- [ ] Permitir editar el borrador completo cuando Base falla. Hoy `ArtifactBaseStage.tsx` muestra `DocumentaryDraftEditor` solo en `DRAFT`; en `ESCALATED` queda únicamente el propósito. `saveDraft` en `course-source.repository.ts` también exige `DRAFT`. Conserva el control de revisión y los lotes reutilizables.
- [ ] Incluir `targetAudience` y `expectedResults` en el prompt de Base. Hoy se guardan, pero el prompt solo recibe título y descripción. Los prompts personalizados por organización también deben recibirlos, sin romper los que no usen las variables nuevas.

### No hacer

- No relajar `validateSourceGrounding` ni aceptar citas aproximadas.
- No mostrar ni registrar citas, texto privado o la explicación libre del revisor.

### Aceptación

- Una cita inexacta seguida de una revisión válida termina con Base guardada y un solo reintento.
- Dos rechazos seguidos dejan el curso en `ESCALATED` con el motivo visible.
- Sin presupuesto restante no se inicia otra llamada.
- Tras un fallo se pueden editar título, descripción, público y resultados, y reintentar.
- El flujo sin documentos se comporta igual que antes.

Pruebas: `npm run test:course-sources --workspace=apps/web`, en especial `course-source-generation-worker.test.ts`.

---

## Fase 2. Agenda de sesiones (H2, H3, H-05, H-09 a H-12)

Cambio sugerido: `redesign-hybrid-agenda`. Todo ocurre en la misma pantalla, así que se aborda junto.

### Archivos

En `apps/web/src/domains/course-delivery/`: `components/HybridRouteEditor.tsx`, `components/HybridLessonAssignments.tsx`, `components/DeliveryStagePanel.tsx`, `components/DeliveryAgendaEditor.tsx`, `lib/hybrid-lesson-assignment.ts`, `lib/hybrid-route.ts`, `lib/delivery-policy.ts` y `types/delivery.schemas.ts`.

### Qué ocurre

- **H3:** `assignLessonDestination` lanza un error si no existe una sesión de Hub o un tramo de Academy. El selector vuelve a su valor y el error se pinta al final de la página, fuera de la vista. Reproducido en la lógica, no en pantalla. El usuario confirmó que H3 se refiere a «Destino de cada lección».
- **H2:** «Proponer agenda» respeta el número de sesiones, pero solo crea sesiones de Hub. No crea tramos de Academy ni reparte lecciones. «Añadir sesión en Hub» solo hereda los minutos.
- **H-12:** la fecha y la hora se programan en Academy, pero Architect no lo explica.
- **H-05:** el aviso de aprobar el temario es un elemento de lista sin énfasis.

### Decisión de producto confirmada

El usuario aceptó el 2026-12-15 que, en «Taller complementario» (`COMPLEMENTARY`), las lecciones sean **compartidas** por defecto: todas en Academy, y cada sesión de Hub trabaja las de su grupo. Implica preparar contenido para ambos destinos; indícalo en la pantalla. El usuario puede cambiar el destino de cada lección antes de guardar.

La decisión no cubre «Versión en vivo de la clase» (`CLASS_VERSION`). Lee `lib/delivery-field-help.ts`, propón una regla coherente con su significado y consúltala en el plan de la fase.

### Tareas

- [ ] Crear una función pura, sin IA, que proponga agenda y recorrido a partir de `config` y las lecciones: número de sesiones (una por módulo si está vacío), minutos, sesiones de Hub, tramos de Academy y reparto. Usarla para rellenar el borrador del editor.
- [ ] No sobrescribir un recorrido guardado ni cambios sin guardar. Pedir confirmación para volver a proponer.
- [ ] Mostrar los valores heredados de Base en un resumen, sin pedirlos otra vez, con acceso para cambiarlos.
- [ ] Al asignar una lección a un destino sin sesión o tramo, crearlo automáticamente. Si no es posible, mostrar el error junto a esa lección.
- [ ] Agrupar las lecciones por módulo, con asignación para el módulo completo y excepción por lección.
- [ ] Separar la pantalla en tres zonas: resumen heredado, reparto y recorrido resultante. No repetir la lista completa de lecciones en cada zona.
- [ ] Explicar Solo Hub, Solo Academy y Compartida con una frase y un ejemplo breve.
- [ ] Al añadir un tramo, llevar el foco a él y ofrecer «Deshacer» junto a los botones de añadir.
- [ ] Mostrar el aviso de aprobar el temario como alerta destacada, con una acción para ir a esa revisión.
- [ ] Indicar que fecha, hora, participantes e instructor se configuran en Academy después de publicar. Comprueba en Academy qué campos existen antes de redactarlo.

### Restricciones

- Respeta los mínimos del esquema: toda sesión necesita al menos una lección, un objetivo y una evidencia, y todo tramo de Academy necesita al menos una lección.
- Guarda con el comando existente `SAVE` / `HYBRID_ROUTE`. No añadas fecha, hora o cupo a Architect.
- Conserva la invalidación de planes y materiales de `editDelivery`.
- Incluye el modo `SYNCHRONOUS`, que usa `DeliveryAgendaEditor`.

### Aceptación

- Con 4 sesiones de 90 minutos en Base, la agenda propone 4 sesiones de 90 minutos sin captura manual.
- La propuesta pasa `agendaIssues` y `hybridRouteIssues`, o indica exactamente qué falta completar.
- Cambiar el destino de una lección siempre produce un cambio visible o un error junto a ella.
- Un recorrido guardado se mantiene tras recargar y no se sustituye solo.
- Se prueba con más sesiones que módulos, con menos, y con un solo módulo.
- El recorrido completo funciona con teclado.

Pruebas: `npm run test:course-delivery --workspace=apps/web` y revisión visual en escritorio y móvil.

---

## Fase 3. Formulario de creación (H-16 y H-04)

Cambio sugerido: `protect-course-creation-form`.

### Qué ocurre

`apps/web/src/domains/artifacts/components/ArtifactCreationForm.tsx` conserva los datos solo en memoria. Recargar los borra sin aviso. El guardado de H-02 solo protege a quien pulsa antes «Guardar borrador».

### Tareas

- [ ] Avisar antes de recargar o cerrar con cambios sin guardar. No avisar si el formulario está vacío, tras guardar o tras iniciar la generación.
- [ ] Cubrir también la navegación interna, si la versión actual de Next.js lo permite sin soluciones frágiles. Si no, documentar el límite.
- [ ] Aplicar el mismo aviso a `DocumentaryDraftEditor` cuando haya cambios pendientes.
- [ ] Hacer visible la opción de guardar borrador fuera del desplegable de documentos.
- [ ] Reescribir el título y el texto de `CourseSourceDraft.tsx` para dejar una sola idea: guarda el borrador y añade documentos; nada se genera hasta pulsar «Generar Base».

No guardes los datos del curso en `localStorage`: en equipos compartidos pueden quedar visibles para otra persona u organización.

### Aceptación

- Recargar con datos capturados muestra la advertencia del navegador.
- Guardar el borrador y recargar conserva todos los campos.
- No aparecen avisos falsos tras guardar o generar.

---

## Fase 4. Temario y recarga (H-07 y H-06)

Son dos cambios independientes: `reorder-syllabus` y `restore-workflow-step`.

### H-07: reordenar

`SyllabusViewer.tsx` y `SyllabusModuleCard.tsx` no tienen ninguna forma de reordenar. `SyllabusImportOutlineEditor.tsx` ya tiene botones Subir y Bajar para temarios importados.

- [ ] Añadir arrastre de módulos, y de lecciones dentro de su módulo y entre módulos.
- [ ] Añadir botones Subir y Bajar como alternativa por teclado.
- [ ] Guardar con `onSave` / `updateModules` y restaurar el orden anterior si falla.
- [ ] Conservar los ID. `curriculumLessons` crea ID por posición cuando una lección no tiene uno; mover esas lecciones podría cambiar sus referencias. Cubre este caso con una prueba.
- [ ] Avisar de que reordenar un temario con agenda o planes obliga a revisarlos, porque cambia `syllabusHash`.

Evita añadir una dependencia si el navegador y los botones bastan. Si hace falta, justifícala en el diseño.

### H-06: parpadeo

`apps/web/src/hooks/useArtifactWorkspacePreferences.ts` empieza siempre en el paso 1. Restaura el paso guardado cuando responde la consulta de impartición, que llega después.

- [ ] Exponer si el paso ya fue restaurado y mostrar un indicador de carga neutro hasta entonces en `ArtifactClientView.tsx`.
- [ ] No mostrar Base como contenido provisional ni causar errores de hidratación.
- [ ] Si la consulta falla, terminar la carga y mostrar un paso accesible.

### Aceptación

- El orden nuevo se conserva tras recargar, con ratón y con teclado.
- Recargar en Temario con red lenta nunca muestra Base.

Pruebas: `npm run test:syllabus-duration --workspace=apps/web`, `npm run test:syllabus-import-flow --workspace=apps/web` y `npm run test:artifact-workspace --workspace=apps/web`.

---

## Fase 5. Validación real y cierre

Requiere autorización del usuario, un entorno con Supabase y worker reales, y presupuesto para generación. El agente prepara los pasos; no los ejecuta por su cuenta.

- [ ] H-02: crear un borrador híbrido, recargar, abrirlo desde la lista y generar Base.
- [ ] H-08: borrar un módulo, rechazar, iterar y recargar durante la generación.
- [ ] H1: generar Base con los documentos del tester.
- [ ] Repetir con el tester las fases 2, 3 y 4.
- [ ] Publicar un curso de prueba completo y comprobar que aparece en Academy con el instructor correcto (H-13). Academy lista los cursos por `instructor_id`.
- [ ] Corregir la guía de pruebas: la portada se sube en la publicación (H-01), y la fecha y la hora se definen en Academy (H-12).
- [ ] Completar las tareas abiertas de `resume-documentary-draft` y `recover-syllabus-iteration`, y archivarlas.

---

## Fase 6. Panel del instructor en Academy (H-14 y H-15)

Se ejecuta en otro repositorio: `SofLIA-Learning`. Sigue sus propias instrucciones. La copia local estaba en una rama de noviembre; el análisis usó `origin/main` del 14 de diciembre. Actualiza antes de empezar y conserva el trabajo existente.

### H-14: documentos de preparación

`apps/web/src/features/live/hybrid-workshops/SessionTemplate.tsx` muestra hasta 14 documentos en una lista plana.

- [ ] Agruparlos, por ejemplo: imprescindibles (ficha de conducción, guía del ponente, plan de sesión, presentación), para participantes y de apoyo. Valida los grupos con el usuario.
- [ ] Mostrar primero un resumen de lo que el ponente debe revisar.
- [ ] Mejorar el formato de la guía del ponente, que hoy se muestra como texto corrido.
- [ ] Mantener los 14 tipos del contrato y la separación entre contenido público y privado.

### H-15: alumnos y gestión

`features/instructor/course-details/CourseLearners.tsx` solo muestra progreso. Los participantes de sesión se gestionan en In Live.

- [ ] Confirmar con el usuario si un instructor puede inscribir alumnos o si es tarea de un administrador.
- [ ] Según la respuesta, añadir la acción o explicar quién la realiza.
- [ ] Enlazar desde la ficha del curso con sus sesiones, participantes y taller híbrido.

---

## Cierre de cada fase

Ejecuta las pruebas de la fase y después:

```powershell
npm run typecheck
npm run lint
npm run openspec:validate
npm run docs:check
npm run verify:pr
```

Entrega un informe breve con:

1. Archivos modificados y motivo.
2. Comandos ejecutados y resultado real.
3. Lo que no se pudo probar.
4. Pasos para que el tester lo confirme.

## Decisiones del usuario

Confirmadas el 2026-12-15:

- Las lecciones de «Taller complementario» son compartidas por defecto (fase 2).
- H3 se refiere a «Destino de cada lección» (fase 2).

Pendientes:

1. Reparto por defecto en «Versión en vivo de la clase» (fase 2).
2. Entorno y presupuesto para la validación real (fase 5).
3. Grupos de documentos del ponente y quién puede inscribir alumnos (fase 6).
