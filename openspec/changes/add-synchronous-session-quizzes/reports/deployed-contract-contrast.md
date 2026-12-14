# Contraste con la revisión publicada de Academy · 14 de diciembre de 2026

Resultado: la incompatibilidad de snapshots detectada inicialmente se descarta para la revisión publicada. El checkout de Academy seguía en `codex/academy-api-pagination`, commit `6cb292ee0` del 30 de noviembre. Comparar solamente ese worktree con el Hub reciente producía un fallo real de esas fuentes, pero no representaba producción.

## Identidad del código contrastado

| Plataforma | Evidencia |
| --- | --- |
| Architect staging | Código `bf7b6930`, desplegado correctamente en [Netlify](https://app.netlify.com/projects/soflia-coursegen/deploys/6b205ce5d5056af2efea9a22). |
| Academy publicada | Netlify muestra **Currently published**, rama main, commit `6d036fa54159014072765ee4a8c840ac1d9eae95`, publicado el 14 de diciembre a las 12:33, hora de Ciudad de México. [Detalle del despliegue](https://app.netlify.com/projects/soflia-learning/deploys/6b20357650dccf1e3c881930). El proyecto apunta al repositorio SofLIA-Academy y la referencia remota del checkout Learning resuelve al mismo SHA. |
| Hub inspeccionado | Contrato del commit `63cf3d78ab99664b05e45073623df90e6aa81c90`, paquete 1.0.1. `electron/learning-studio-access.ts` envía la cabecera de quizzes y `dist-electron/main.js` contiene tanto esa cabecera como su envío y la guarda de privacidad del snapshot. |

No se cambió la rama ni ningún archivo de Academy o Hub. El script lee los blobs del SHA solicitado mediante Git y resuelve sus dependencias al empaquetar la comprobación local; no usa el dominio obsoleto del worktree cuando se especifica revisión.

## Comprobación reproducible

```powershell
node scripts/qa-session-quizzes-contracts.cjs "D:/Pulse Hub/SofLIA-Learning" "D:/Pulse Hub/SofLIA-HUB" 6d036fa54159014072765ee4a8c840ac1d9eae95
```

Resultado ejecutado: **código 0**. Usa el constructor real de Architect con dos preguntas sintéticas, el contrato y reducer del SHA publicado de Academy y el validador de Hub. La proyección de respuesta negocia las capacidades que el cliente actual solicita, incluida `X-Soflia-Studio-Quiz: 1`.

- La preparación entra con dos preguntas y queda sin publicar.
- Instructor y participante reciben snapshots compatibles antes de publicar.
- Al publicar una pregunta, el participante recibe únicamente esa pregunta, sin la clave ni las otras preguntas preparadas.
- Se conserva la respuesta con índice cero; el duplicado se rechaza.
- Las identidades duplicadas del manifiesto, la importación por participante y el curso ajeno se rechazan.
- La reimportación después de recibir respuestas se rechaza.
- Se puede crear un quiz adicional en Hub sin invalidar el snapshot del participante.
- Cerrar el quiz deja un snapshot compatible sin preguntas publicadas y conserva la respuesta recibida.

La ruta publicada `apps/web/src/app/api/auth/live/studio/route.ts` reconoce la misma cabecera que envía Hub. La función publicada `projectStudioState` filtra por `active_quiz_id` para participantes y conserva todos los quizzes para el instructor. `projectStudioResponse` negocia las ampliaciones; no se debilitó la validación de ninguno de los clientes.

## Estado de las sesiones observadas

La página de Academy que estaba abierta muestra una sesión original finalizada. Su edición de las 13:15 muestra **Sin cierre registrado** y el aviso **La sesión ya registra actividad. Requiere revisión antes de editarla**. Se consultaron esas páginas sin abrir el aula ni modificar horarios, participantes, contenido o estado. No se copiaron sus participantes ni respuestas a este reporte.

Estas sesiones no deben usarse como destino de reemplazo de preparación: el flujo exige una sesión programada sin actividad. Agregar quizzes en Architect no transforma automáticamente el paquete histórico ya entregado. El piloto debe usar una sesión nueva de QA y preparación revisada y aprobada.

## Límite de la evidencia

Se confirmó el SHA publicado mediante la UI de Netlify y se ejecutó su código de contrato/proyección con datos sintéticos. No se enviaron solicitudes académicas autenticadas ni se generaron o publicaron cursos remotos. El sitio de staging de Architect estaba sin sesión iniciada. Por tanto, esta evidencia cierra el contraste de versiones y contratos; las tareas de piloto 6.2–6.5 y recuperación operativa siguen abiertas.
