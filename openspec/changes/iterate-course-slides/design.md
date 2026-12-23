# Diseño

El control compartido `SlideIterationControl` recoge hasta 2000 caracteres y
evita envíos simultáneos. Se integra en la presentación de sesión y en la tarjeta
HTML de Academy. Conserva las indicaciones tras un error y comunica el estado.

Academy mantiene `POST /api/production/slides/generate`, su reserva y consulta de
jobs. Añade `iterationInstructions`, con `forceRegenerate` y un identificador
estable de solicitud. Un spec preparado vigente puede usarse como borrador para
la misma síntesis editorial; si cambian sus fuentes o plantilla se vuelve al
planeamiento del componente. El asset se reemplaza después del QA existente y
el ensamble se marca para revisión, como en la regeneración anterior.

Hub añade el comando `ITERATE_SLIDES` a la API de impartición. Conserva identidad,
rol, organización, revisión optimista y reserva exclusiva del curso. Reserva una
operación `MATERIALS` con `slideIteration` dentro del snapshot JSON, sin migración.
Solo la unidad elegida queda pendiente. El worker lee sus materiales vigentes y
omite la generación general: transforma únicamente las diapositivas con el
orquestador compartido. Conserva conceptos, actividades, quizzes y notas.
La comprobación documental y el commit atómico siguen siendo obligatorios.
La síntesis recibe también los extractos de las fuentes aprobadas de esa sesión,
deduplicados por ID y filtrados por las referencias autorizadas. Así puede
desarrollar las cifras del caso aunque los conceptos remitan a una resolución
reservada. Se aplica el límite de contexto antes de llamar al modelo y no se
transportan las respuestas privadas como evidencia.

Un resultado nuevo invalida la aprobación de Materiales y se revisa antes de
producir o entregar la presentación. Un fallo no escribe el borrador. La
reparación editorial acotada, los reintentos de unidad, las pausas y la
cancelación utilizan los mecanismos existentes. El botón se bloquea durante una
ejecución activa; el progreso y la recuperación permanecen en Materiales.

La petición del autor se aplica dentro del contrato visual y de las fuentes;
no concede autoridad para leer respuestas reservadas o recursos ajenos.

El cargador de Academy consulta también la política documental. Para cursos
documentales usa `course_source_all_material_context`, el mismo contrato de texto
completo que alimenta los snapshots de Hub. Reutiliza las comprobaciones de
disponibilidad, schema y presupuesto del dominio de fuentes. Valida organización
y alcance de lección en servidor y vuelve a comprobar el contexto antes de
persistir. Una lectura rechazada no se convierte en un paquete vacío ni cae en
curación web. Los cursos sin política documental conservan el cargador previo.
