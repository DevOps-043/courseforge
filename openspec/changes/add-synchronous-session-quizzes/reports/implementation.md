# Implementación de quizzes síncronos · 14 de diciembre de 2026

Estado: implementación, compuerta de PR y despliegue de staging aprobados. El piloto autenticado sigue pendiente; no se archiva el cambio.

## Cambios

- Generación obligatoria de 1–20 preguntas de elección única; esquema histórico opcional sin defaults que alteren hashes de contenido.
- Identidad única por sesión, bloque existente, fuentes aprobadas, límites compatibles y respuesta correcta desde índice cero.
- Editor de preguntas con fuentes por título, opciones, respuesta y explicación reservada. Permite guardar borradores sin preguntas, pero aprobación y entrega exigen completarlas.
- Versión de entrada `session-quizzes-v1` y prompt predeterminado `code-3`; selección de sesiones pendientes incluye contenido histórico sin preguntas. Los planes no cambian de versión.
- Constructor compartido con UUID determinista por sesión/pregunta para preparación individual y publicación híbrida. Conserva instrumentos y prácticas. No incorpora explicaciones ni referencias privadas al manifiesto de quizzes.
- Proyecciones y exportaciones del participante excluyen claves y explicación. Los lectores privados del instructor conservan su revisión.
- Snapshot de autoría agrega solo ID, título y lección de fuentes aprobadas para seleccionar su respaldo. Se mantienen los controles de identidad, rol y organización existentes.

No se requieren tablas ni migración SQL: workspace, snapshots y RPC existentes guardan el documento JSON completo. No se modificaron Academy, Hub, secretos ni configuración de conexiones.

## Verificación ejecutada

- `npm run typecheck`: código 0.
- `npm run verify:pr` fuera del sandbox: código 0. Incluye arnés, enlaces, OpenSpec, tooling, lint, tipos, grafo y suites de producto. Lint: 0 errores, 558 warnings, sin diferencias frente al baseline. Grafo: 2495 módulos y 0 ciclos. La suite final de sesiones pasó 122/122.
- `npm run test:course-delivery` con salida generada limpia: compilación correcta, 121/122 dentro del sandbox. La prueba MP4 falló por restricciones del entorno; al ejecutar la misma prueba y después la suite compilada fuera del sandbox pasaron 1/1 y 122/122. No se cambió esa prueba ni su implementación.
- La primera ejecución también recogió JS compilado de otra rama que no existe en staging. Se eliminó únicamente el directorio generado `apps/web/.tmp/course-delivery-tests`, verificando su destino absoluto, y se recompiló antes de obtener los resultados anteriores.
- `node scripts/sync-live-preparation-contract.mjs --check` con `LEARNING_CHECKOUT` al checkout local de Academy: código 0. No se modificó el contrato transportado.
- `node scripts/qa-session-quizzes.cjs` fuera del sandbox: código 0. Componentes reales con API simulada y datos sintéticos: aviso histórico, rechazo local de preguntas incompletas, índice cero, retirada de opción, fallo de guardado que conserva borrador, reintento, retirada de última pregunta, teclado, radios independientes entre sesiones y móvil de 375 px sin desbordamiento. Capturas en `.tmp/session-quizzes-qa/`; se inspeccionaron escritorio y móvil. No certifica fuentes de Next ni sesión autenticada.
- Las ocho regresiones específicas cubren lectura histórica sin cambio de hash, límites y duplicados, bloques/fuentes, ambas vías, IDs estables, privacidad, edición y aprobación, selección de pendientes y permisos. Los emisores reales también afirman que el paquete contiene preguntas, además del fixture contractual.
- Build local: se intentó `npm run build -w apps/web` con el manifiesto de despliegue preparado según el procedimiento del proyecto y heap de 4 GiB. Tanto dentro como fuera del sandbox permaneció en `Creating an optimized production build` sin nuevo avance; se interrumpieron los intentos. No se declara build local aprobado ni se atribuye una causa no demostrada. Se comprobará por separado el build Linux de staging en Netlify. El archivo generado de despliegue se restauró a sus bytes de HEAD y queda fuera del cambio.

## Compatibilidad entre repositorios: contraste inicial y corrección

Comando reproducible, sin servidores ni credenciales:

```powershell
node scripts/qa-session-quizzes-contracts.cjs "D:/Pulse Hub/SofLIA-Learning" "D:/Pulse Hub/SofLIA-HUB"
```

El paquete real del fixture de Architect pasa el receptor de Academy. Su reducer importa la pregunta sin publicarla, permite publicación manual y respuesta con índice cero, oculta la clave al participante, rechaza reimportar después de respuestas y permite agregar otro quiz. El snapshot del instructor y el del participante tras publicar pasan el contrato actual de Hub.

La primera ejecución devolvió **código 1** por una incompatibilidad de los checkouts locales: `projectStudioState` de la rama histórica de Academy incluía preguntas sin publicar, mientras Hub las rechazaba. El contraste posterior identificó que ese checkout estaba en una rama del 30 de noviembre, no en el commit publicado. Se descarta ese bloqueo para producción: el SHA `6d036fa54` que Netlify muestra publicado sí filtra por pregunta activa y reconoce la cabecera de quizzes. La comprobación ampliada por SHA devuelve **código 0**; consultar [evidencia del contraste publicado](deployed-contract-contrast.md). No se rebajó la validación ni se modificó Academy/Hub.

## Revisión adversarial y reversión

Revisión realizada por el mismo agente, sin atribuir independencia. Se revisaron ambas entradas de entrega, autorización existente, ausencia de claves en proyecciones, hashes, faltantes históricos, reintentos, cuotas y reemplazo de colecciones. Se detectó y corrigió la colisión de grupos radio entre sesiones con el mismo ID de pregunta; la QA cubre ese caso. El fixture que cambiaba la lección de cobertura ahora cambia también su fuente, porque las nuevas preguntas exigen pertenencia a esa cobertura.

El lector anterior era estricto y no admite el campo `quizzes`. Una reversión operativa debe conservar el lector compatible y retirar solamente generación y entrega nuevas; no revertir íntegramente al esquema anterior después de guardar preguntas. La importación de Academy sustituye colecciones antes de iniciar actividad: avisar al instructor y conservar las guardas de trabajo previo. No se ensayó rollback remoto ni se eliminaron datos.

El contraste del contrato publicado quedó cerrado. Las tareas de piloto y aceptación con cuentas reales siguen pendientes en [tasks.md](../tasks.md).

## Publicación de staging

Implementación publicada en `origin/staging` con commit `bf7b6930aeb01fffd86ab07f7286364b097e00eb`, desde la base del plan `9e628457`. Se verificó la referencia remota después del push. No se integraron cambios exclusivos de main. Netlify confirmó el inicio de un **Branch Deploy de staging** para ese SHA el 14 de diciembre a las 15:17, hora de Ciudad de México; producción sigue en main. El resultado final del despliegue se agrega tras observarlo.

Resultado observado: **Your deploy completed successfully**, compilación de 1 min 21 s y despliegue total de 1 min 22 s, terminado a las 15:18:48. [Detalle de Netlify](https://app.netlify.com/projects/soflia-coursegen/deploys/6b205ce5d5056af2efea9a22) · [Despliegue inmutable](https://6b205ce5d5056af2efea9a22--soflia-coursegen.netlify.app) · [Architect staging](https://staging--soflia-coursegen.netlify.app/).

Se abrió la URL de rama y se comprobó la página de Architect con acceso a **Iniciar sesión**. No hay sesión autenticada en esa rama y no se generaron cursos ni se enviaron paquetes remotos. Las capturas locales usan componentes reales con datos sintéticos. La incompatibilidad de snapshots se descartó después al contrastar el SHA publicado de Academy; sigue pendiente el piloto autenticado. Los commits posteriores de evidencia documental utilizan `[skip netlify]`; el SHA del código validado por este despliegue sigue siendo `bf7b6930`.
