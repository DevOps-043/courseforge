# Parada solicitada en B3: activación del Toaster global

Registro histórico de la parada anterior. Se conserva sin presentarla como un
bloqueo actual: el usuario autorizó posteriormente la mitigación por racha y
continuar con Entrega 0. Véase la [evidencia de continuación](delivery-0.md).

## Estado

Se detuvo el trabajo de implementación antes del commit de la Entrega 0 porque
la inspección del código confirmó una fuente de avisos repetidos sin límite
de intentos ni deduplicación. No se modificaron consumidores para corregirla.
El bloque C no se inició y la Fase 1 no se implementó.

## Bloque A completado

- Rama inicial: `main`, HEAD `55d513f651a0637755384c7e535f978aed42f9bc`.
- `git status --porcelain=v1 --untracked-files=all`: 101 modificados y 16 nuevos,
  todos del prototipo/documentación revisados; índice inicialmente vacío.
- Los 108 archivos de código/configuración coincidían con la huella de la revisión
  anterior: `be8ae9879eb7247d3771c13587effab0477fc202a84dea99587d36c7ec1e7d85`.
- `git switch -c prototype/workflow-errors`: exit 0.
- Preparación con manifiesto NUL y `git --literal-pathspecs add`: exit 0.
  La comparación final del índice contra el manifiesto aprobó los 117 archivos
  exactos. Una comprobación inicial se adelantó a la finalización de git add;
  se repitió correctamente después de que terminó.
- `git diff --cached --check`: exit 0.
- `git commit --file=.tmp/workflow-errors-prototype-commit.txt`: exit 0,
  commit `8e295cfa`, «Guarda el prototipo no aceptado de avisos de error»;
  117 archivos, 1535 inserciones y 66 eliminaciones.
- El mensaje referencia `openspec/changes/visible-workflow-errors/implementation-plan.md`
  y termina con `Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>`.
- `git switch main`: exit 0. Después, `git status --short` no produjo salida y
  `git rev-parse --short HEAD` devolvió `55d513f6`.
- `git show --stat --oneline prototype/workflow-errors`: confirmó los 117 archivos.
  Una comparación de nombres del commit con el manifiesto también aprobó.

## Bloque B parcial

- `git switch -c feat/visible-workflow-errors`: exit 0, desde main limpio.
- Único cambio de producto pendiente: `apps/web/src/app/providers.tsx`,
  con un `GlobalToaster` dentro de ThemeProvider, tema según useTheme,
  posición superior derecha, closeButton y etiquetas en español.
- Diff observado: 1 archivo, 17 inserciones y 1 eliminación.
- No se trajeron store, hooks, fachadas ni consumidores del prototipo.
- No hay commit de Entrega 0. Lint, typecheck y smoke no se ejecutaron porque
  la condición de parada ocurrió en B3, antes de B4.

## Inventario B3: hallazgo verificado que activa la parada

Esta es la evidencia que obligó a detener la auditoría; no se presenta como
inventario exhaustivo de las 32 importaciones de Sonner.

| Emisión | Activación automática | Repetición y guardas |
| --- | --- | --- |
| `apps/web/src/domains/curation/hooks/useCuration.ts:91`, `toast.error(error.message o fallback)` dentro de `fetchCurationData` | `useEffect` en línea 125 y `usePolling` en líneas 97, 109 y 118. | 3000 ms durante generación/validación y 5000 ms en los otros dos estados habilitados. El catch genérico no detiene el polling ni deduplica el aviso. |

Cadena de ejecución comprobada:

1. `fetchCurationData` llama `getCurationSnapshotAction` en la línea 46.
2. Un resultado fallido distinto de Unauthorized lanza Error en la línea 59.
3. El catch genérico llega al toast de la línea 91. No cambia las condiciones
   de habilitación del sondeo ni lleva contador o identificador de ocurrencia.
4. `apps/web/src/shared/hooks/usePolling.ts` usa `window.setInterval` en la línea 43;
   después de resolver la llamada permite una nueva ejecución. Su guardia inFlight
   impide solapamiento, pero no evita repetir avisos en llamadas sucesivas.

Condición concreta: si la lectura sigue devolviendo un error genérico, cada
consulta posterior emite otro toast sin id explícito. Esto incluye el caso de
carga inicial fallida: rows comienza vacío y curation es null, por lo que el
sondeo de 5000 ms puede continuar habilitado. Un fallo tras un estado previamente
cargado también conserva las condiciones de sondeo existentes.

Las ramas Unauthorized de líneas 52 y 83 usan toast.warning con una guarda
hasShownAuthToast y deshabilitan la actualización. No se confunden con el fallo
genérico de línea 91 y no son la causa de esta parada.

La conclusión procede de inspección estática; no se provocaron errores en servicios
externos ni se afirma haber observado spam real en producción.

## Decisiones pendientes

1. Resolver cómo evitar los avisos repetidos de curación antes de confirmar la
   Entrega 0. B2 prohíbe modificar consumidores; no se amplía ese alcance por cuenta propia.
2. Completar el inventario de emisiones desde efectos/intervalos/sondeos una vez
   resuelta la parada. Una emisión dentro de una función no implica por sí sola
   que se ejecute en cada sondeo; deben comprobarse llamadores y guardas.
3. El bloque C y su revisión de Fase 0 siguen pendientes, incluidos agrupación,
   cierre, contexto del recurso, limpieza por identidad y validaciones.
4. Tampoco se decidió ni implementó un contrato nuevo, la migración de toast.error,
   cambios HTTP o la aceptación humana posterior al piloto.

## Ramas al detenerse

`git log --oneline -3 prototype/workflow-errors`:

```text
8e295cfa Guarda el prototipo no aceptado de avisos de error
55d513f6 Permite eliminar cursos documentales con el taller avanzado
b4c9a748 feat: implement SofLIA frontend design system and component primitives
```

`git log --oneline -3 feat/visible-workflow-errors`:

```text
55d513f6 Permite eliminar cursos documentales con el taller avanzado
b4c9a748 feat: implement SofLIA frontend design system and component primitives
7a2fa732 Retira las lecciones fuera del plan vigente al reiniciar Materiales
```

`main` permanece en `55d513f6`. La rama activa al detenerse es
`feat/visible-workflow-errors`, con providers.tsx modificado sin commit.
No se ejecutaron push, merge, deploy, reescrituras de historia, reset --hard,
stash drop ni borrados manuales de archivos del prototipo.
