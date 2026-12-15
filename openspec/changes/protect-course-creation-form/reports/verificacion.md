# Fase 3 · Protección de creación y edición

## Comparación previa con codex/reuse-hybrid-workshop

Se comprobó con git ls-remote que la punta remota y origin/codex/reuse-hybrid-workshop coinciden en 3dcd578c. El ancestro común con main es 15628a7f. Hay cuatro commits adicionales y 35 archivos distintos frente a main. La revisión fue de lectura sin cambiar de rama ni fusionarla.

- Base. Hay instrucciones de auditoría específicas para Base y un reintento de revisión. La rama no modifica generate-artifact-background.ts para reescribir una Base sin respaldo. Su mensaje de cita inexacta puede sugerir reemplazar el archivo. Se conserva la recuperación de la fase 1.
- Agenda. initialAgenda agrupa por título de módulo. En COMPLEMENTARY puede separar estudio y práctica. En CLASS_VERSION manda todas las lecciones a Academy. Esto difiere de las dos decisiones de producto. La rama coloca syllabusHash dentro del valor híbrido, mientras que el cambio local lo recibe en SAVE para ambos modos. No intercambiar clientes y servidores parciales. Se conserva la fase 2.
- Captura. useUnsavedWarning aparece en preferencias, agenda y temario. La punta de la rama no lo aplica a ArtifactCreationForm ni a DocumentaryDraftEditor. Se adapta el hook al alta y a la edición, con cancelación de enlaces laterales y cambios de etapa.
- Fase 4. Aprovechar reorder-syllabus.ts, SyllabusModuleCard, SyllabusViewer, onSyllabusSaved y la restauración por artefacto en useArtifactWorkspacePreferences y ArtifactClientView. Verificar IDs posicionales, límites al trasladar entre módulos, guardado fallido, aviso sobre planes y agenda, teclado, error de carga y red lenta antes de incorporarlos. La rama también contiene cambios de automatización ajenos a la fase 3.

## Evidencia local

Antes de implementar, el test de renderizado detectó el botón dentro de details y Chrome no canceló el evento beforeunload después de escribir un título.

- Pasaron 99 pruebas con `npm run test:course-sources --workspace=apps/web`, incluido el ciclo del aviso y la cancelación del enlace. Pasaron `npm run typecheck`, `npm run lint` con 556 advertencias existentes y cero diferencias, `npm run openspec:validate` con 85 elementos y `git diff --check`.
- Chrome y Playwright con React en una página temporal local, a 1110 y 390 px. El diálogo nativo permitió cancelar la recarga sin perder la captura en ambos editores. Las peticiones, la navegación del router, los servicios de almacenamiento y la generación se simularon. Se comprobó la salida sin aviso al abrir, revertir, guardar o confirmar generación y el aviso al fallar guardado o generación. Se recuperaron título, descripción, público y resultados al recargar el editor con el registro simulado.
- Next instalado 16.4.6 admite onNavigate en Link. Se cubren enlaces del menú lateral y perfil, y cambios desde el selector de etapas. No se intercepta el historial interno, enlaces de otros componentes o navegación programática general. El navegador decide si muestra el aviso nativo. Sin escritura de datos del curso en localStorage.

## Confirmación del tester

1. Abrir creación vacía y recargar sin aviso. Escribir título, descripción, público y resultados. Cancelar una recarga y una salida por el menú lateral.
2. Pulsar «Guardar borrador» sin abrir opciones. Recargar la ficha y comprobar todos los valores con sesión autorizada.
3. Editar y cancelar la recarga. Restaurar el valor previo y comprobar que desaparece el aviso. Volver a editar, guardar y recargar.
4. Con presupuesto autorizado en fase 5, confirmar que el inicio exitoso de generación no presenta un aviso. No se probó Supabase real, navegación autenticada ni generación de pago.

## Cierre local

Pasaron `npm run docs:check` con 573 documentos y `npm run verify:pr` con código 0 fuera de la sandbox, incluidas las 141 pruebas de impartición. El cambio permanece abierto en OpenSpec hasta integrarse.
