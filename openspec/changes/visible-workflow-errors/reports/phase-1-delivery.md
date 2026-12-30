# Fase 1 — Base compartida de avisos

Rama: feat/workflow-errors-phase-1. Solo commits locales, sin push, merge ni
deploy. Fase 2 no iniciada. Ningún flujo de negocio usa la API nueva.

Entorno local: Node v24.19.0 y npm 11.19.0. CI conserva Node 22; no se ejecutó
ese job remoto. El runner de avisos enumera explícitamente los tres archivos de
pruebas para evitar depender de la expansión de comodines del shell.

La autorización de identidad, la exclusión de platform y el hallazgo preexistente
de organizationStore están en [registro de identidad](phase-1-identity-stop.md).
Contrato, integración futura y límites en
[arquitectura](../../../../docs/architecture/workflow-error-notifications.md).

## Implementación y correcciones

Se entregan identidad verificada desde servidor, aislamiento en memoria,
ocurrencias por recurso/operación, contador, supresión tras cierre, reinicio por
éxito o attempt nuevo, texto neutral, panel en portal/popover y cierre por teclado.
GlobalToaster conserva su función; providers solo añade import y componente hermano.
No se modificaron organización activa, sesión, cookies ni contratos de dominio.

El primer commit de identidad dejó dos comprobaciones fuera del cuerpo de los
layouts globales architect y builder. Typecheck lo detectó; el commit correctivo
e3469ab6 las coloca dentro y normaliza finales de línea mezclados. No se reescribió
historia. La primera ejecución de lint encontró un warning nuevo en el test de
cookies, corregido sin cambiar baseline. El validador de arnés exigía mantener
literalmente la entrada de verify en CI; se conserva y el smoke se añade aparte.

## Evidencia visual ejecutada

Fixture local compilada con esbuild: componentes y store reales, datos ficticios,
sin rutas de producción, proveedores ni llamadas a servicios. Chrome instalado;
Playwright 1.60.0 disponible en SofLIA-Learning, indicado mediante variable de QA.

| Tema | Ancho | Resultado | Captura |
| --- | --- | --- | --- |
| Claro | 320 | PASS Chrome light 320px | [PNG](captures/phase1-light-320.png) |
| Claro | 1280 | PASS Chrome light 1280px | [PNG](captures/phase1-light-1280.png) |
| Oscuro | 320 | PASS Chrome dark 320px | [PNG](captures/phase1-dark-320.png) |
| Oscuro | 1280 | PASS Chrome dark 1280px | [PNG](captures/phase1-dark-1280.png) |

En las cuatro variantes se verificaron HTML literal, contador sin nuevas altas,
foco conservado también dentro de modal, cierre por Enter, los dos órdenes de
apertura de diálogos, cierre y eliminación del anfitrión, ausencia de anuncios
antiguos al cambiar de capa, desmontaje/restauración, cambio de tenant/usuario,
rechazo de respuesta tardía, cierre total, recarga y scroll propio con 32 tarjetas.
No hubo errores de página. [Resultados estructurados](captures/phase1-smoke.json).
Se inspeccionaron las capturas locales; no se probó locución con lector de pantalla.

## Fronteras revisadas

| Layout bajo apps/web/src/app | Línea del montaje | Fuente |
| --- | --- | --- |
| admin/layout.tsx | 85 | Usuario del layout y cookie validada en servidor |
| architect/layout.tsx | 58 | Usuario del layout y cookie validada en servidor |
| builder/layout.tsx | 60 | Usuario del layout y cookie validada en servidor |
| [empresaSlug]/admin/layout.tsx | 90 | tenant.userId y tenant.organizationId |
| [empresaSlug]/architect/layout.tsx | 65 | tenant.userId y tenant.organizationId |
| [empresaSlug]/builder/layout.tsx | 67 | tenant.userId y tenant.organizationId |

Platform no monta frontera. No hay imports de reportWorkflowFailure ni
resolveWorkflowOccurrence fuera de shared/notifications en src. El montaje global
no migra consumidores ni cambia la función GlobalToaster.

## Revisión adversarial del autor

Se aplicaron tenant-security-change, adversarial-review y verify-change del
repositorio. Revisión realizada por el mismo agente, no independiente:

- Verificados los seis diffs de layouts y el resolver existente: la membresía se
  resuelve en servidor antes de usar organización; el helper comprueba el usuario.
  No hay nueva operación privilegiada, credencial, log de IDs ni escritura remota.
- Los cambios de contexto invalidan reportes y resoluciones tardías; se probó
  también A→B→A y la coexistencia de fronteras durante navegación.
- Claves independientes del texto, cierres conservados durante la racha y
  attempt distinto reiniciado. El canal accesible solo emite altas nuevas.
- GlobalToaster sin modificaciones; ningún dominio, sesión, organizationStore,
  OrganizationSwitcher, cookies o API de autenticación modificados.
- CI conserva verify, añade el smoke separado y prepara Playwright de QA con
  versión fija en .tmp; no se añadió dependencia de producto ni cambió lockfile.

Límites: el observador no puede reconstruir el orden histórico de diálogos que
ya estuvieran abiertos antes de montarlo; usa el foco como ayuda inicial. Se
verificaron ambos órdenes de apertura posteriores al montaje. No se ejecutó la
fixture dentro de una sesión real autenticada ni un lector de pantalla. El nuevo
workflow de CI está configurado, pero no se ha ejecutado en GitHub.

## Verificación

Las siete pruebas node --test pasaron, y lint informó 0 errores, 542 warnings y
0 diferencias con baseline. Typecheck pasó tras la corrección de layouts.
La primera compuerta completa se detuvo en test:harness (43 pasan, 1 falla, 1
omitida). La prueba capture-background-deployment no encontró su manifiesto bajo
la ruta temporal especial del sandbox; sus fuentes están sin cambios frente a
0ed5760c. Fuera del sandbox la misma compuerta pasó, incluido el arnés: no se
modificó esa prueba ni se debilitó el gate. No se investigó más la causa de esa
diferencia de ejecución. Una ejecución intermedia detectó el enlace
al presente informe cuando aún no se había escrito; queda resuelto al crearlo.

Salidas reales conservadas con finales de línea y espacios finales normalizados,
y EXIT_CODE añadido por el runner cuando se usó redirección. El log de typecheck
conserva stdout/stderr; su código 0 fue devuelto
por la herramienta de ejecución.

| Comando ejecutado desde la raíz | Código | Salida final observada |
| --- | --- | --- |
| npm run test:workflow-errors | 0 | tests 7; pass 7; fail 0 |
| npm run lint | 0 | Lint: 0 errores, 542 warnings detectados, 0 diferencias con baseline. |
| npm run typecheck | 0 | tsc -p apps/web/tsconfig.json --noEmit --pretty false; sin diagnósticos |
| npm run docs:check | 0 | Enlaces locales verificados: 813 documentos; catálogo canónico y enlaces nuevos. |
| npm run openspec:validate | 0 | Totals: 111 passed, 0 failed (111 items) |
| git diff --check | 0 | Sin errores; avisos de conversión LF/CRLF de Git |
| node apps/web/tools/qa/workflow-errors.smoke.mjs | 0 | PASS Chrome light 320px; PASS Chrome light 1280px; PASS Chrome dark 320px; PASS Chrome dark 1280px |
| npm run verify:pr (fuera del sandbox) | 0 | Compuerta completada. |
| npm run db:migrations:check (dentro de verify) | 0 | Control de migraciones aprobado (251 archivos SQL; colisiones históricas intactas). |
| npm run test:auth-bridge -w apps/web (dentro de verify) | 0 | tests 696; pass 696; fail 0 |

Comando PowerShell exacto del smoke local:

```powershell
$env:WORKFLOW_ERRORS_PLAYWRIGHT='D:/Pulse Hub/SofLIA-Learning/node_modules/playwright'
node apps/web/tools/qa/workflow-errors.smoke.mjs
```

Salidas completas: [suite](phase-1-commands/tests.txt),
[lint](phase-1-commands/lint.txt), [tipos](phase-1-commands/types.txt),
[documentación](phase-1-commands/docs.txt), [OpenSpec](phase-1-commands/openspec.txt),
[diff](phase-1-commands/diff.txt), [Chrome](phase-1-commands/smoke.txt) y
[compuerta completa](phase-1-commands/verify-pr.txt). Esta última ejecutó la suite
de avisos con seis casos; el séptimo caso de regresión se añadió durante esa
ejecución y pasó en el comando focalizado posterior, con el runner explícito.
Lint final también pasó después de ampliar esa prueba. Las salidas del gate
incluyen logs de fixtures de dominios existentes, no incidentes de producción.

Se verificó además mediante comparación de la sección de código original:
«GlobalToaster: función idéntica a 0ed5760c.». El diff acumulado de providers.tsx
tiene únicamente dos líneas nuevas: import y componente hermano.

No se ejecutaron build completo, audit, compliance ni otros jobs extra de CI
fuera de verify:pr. No se ejecutaron push, merge, despliegue o SQL remoto.

Ampliaciones defensivas del contrato: resolveWorkflowOccurrence acepta contexto
y attempt opcionales para evitar resolver otra operación desde una respuesta
tardía. La redacción unconfirmed se fuerza al texto neutral aprobado, en lugar de
aceptar mensajes arbitrarios de ese tipo. La generación de identidad también
descarta respuestas de un contexto previo cuando la identidad vuelve a A tras B.
No se modificó la semántica de los sondeos ni se migraron flujos.
