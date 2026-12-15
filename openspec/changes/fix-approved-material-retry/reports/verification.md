# Verificación local · reintento de Diálogo con SofLIA

Fecha: 10 de diciembre de 2026, CDMX. Repositorio `courseforge`, base `e754b586`,
rama `codex/qa-architect-dialogue-retry`, cambios sin commit. Checkout limpio al
iniciar; se trabaja allí por instrucción explícita de AGENTS.md. Sin despliegue,
SQL remoto, generación pagada, publicación ni cambios en credenciales.
Entorno comprobado: Windows, Node `v24.19.0`, npm `11.19.0`.

## Diagnóstico demostrado

Con la función anterior de `20261121010000`, un paquete PHASE3_APPROVED con
lección APPROVABLE rechaza la reserva con MATERIAL_RETRY_CONFLICT. Cambiar solo
la lección a NEEDS_FIX también falla. El test ejecuta ambas situaciones contra
la definición SQL anterior. La nueva migración permite la corrección deliberada
y retira QA en la misma transacción. El error exacto de producción del taller
no se consultó y sigue pendiente; esta reproducción local no lo confirma.

## Evidencia ejecutada

| Comando | Resultado observado |
|---|---|
| `node --test scripts/test-coordinated-material-retries.mjs` | 12/12, SQL real en PGlite; migraciones repetidas, reproducción anterior, reserva, marcado, guardas, permisos, preservación y cierre. Última pasada incluida en test:coordinated-materials con la migración final. |
| `npm run test:materials-generation --workspace=apps/web` | Última pasada 49/49: generación 34, recuperación 5, acciones/permisos/QA 10. Incluye snapshot padre/lección de la misma lectura autorizada y marcado sin guardas denegado. Proveedor, Next y transporte simulados. |
| `npm run qa:material-lesson-retry` | Código 0 fuera del sandbox: modal/hook reales, selección DIALOGUE, doble envío prevenido, nueva QA, guardia de proceso, foco con teclado y móvil 375 px con botón alcanzable. Capturas inspeccionadas. |
| `npm run lint` | Código 0; 0 errores, 558 warnings existentes y 0 diferencias con baseline. |
| `npm run typecheck` | Código 0. Repetido tras el último ajuste de snapshot autorizado; también lint final con código 0 y baseline sin diferencias. |
| `npm run test:coordinated-materials` | Código 0 fuera del sandbox: 119/119 impartición, 47/47 materiales de esa pasada y 12/12 SQL. Tras la revisión final, materiales se repitió y amplió a 49/49. |
| `npm run verify:pr` | Código 0 fuera del sandbox: adaptadores, arnés, docs, OpenSpec (76 elementos), canarios y verificación de producto completos. Incluye tipos/lint/grafo/migraciones/seguridad/audio/cobertura/impartición. Ningún test fallido u omitido en la pasada final. |
| `npm run docs:audit` | Intentos en sandbox y host interrumpidos al no completar su recorrido recursivo de dependencias/salidas. Inventario alternativo terminado con código 0 mediante `.tmp/qa-material-retry-audit.mjs`: 2705 fuentes, 168 rutas, 31 funciones y 138 nombres de variables, excluyendo dependencias y generados. Contraste con README y system-context registrado en `docs/documentation-audit.md` (ignorado por Git). |

Los logs completos de ejecución permanecen en `.tmp/qa-dialogue-*.log`; no se
presentan como resultados de producción. El navegador del sandbox no arrancó;
Chrome headless fuera del sandbox aprobó con solicitudes externas bloqueadas.

La primera pasada amplia en sandbox falló en la carga MP4 por loopback (118/119,
reproducido aisladamente) y en el canario de manifiesto que usaba un temporal
virtual con `#!sandbox` (37 aprobados, 1 fallido, 1 omitido). Fuentes de esos casos
sin cambios respecto a HEAD; ambos pasan fuera del sandbox. Una pasada intermedia
se detuvo en el enlace a este reporte aún no creado; se corrigió y la compuerta
completa posterior pasó. No se relajó ningún verificador.

Capturas locales con datos sintéticos:

- [Selección del diálogo en escritorio](dialogue-selected-desktop.png).
- [Formulario y botón alcanzable en móvil](dialogue-selected-mobile.png).
- [Lección en proceso sin otro formulario de iteración](dialogue-generating.png).

## Casos y límites

- Reserva desde paquete aprobado/listo para QA y lección lista/generada, así
  como desajuste histórico NEEDS_FIX bajo aprobado. Solo una iteración avanza;
  preserva versión, videos y tres lecciones ajenas a la corrección.
- SQL rechaza clientes anon/authenticated; la acción autentica antes del acceso
  privilegiado y el lector de lección filtra organización activa y reautoriza
  el artefacto. La generación solo se despacha tras reserva confirmada.
- Marcado retira aprobación sin consumir iteraciones, no cancela otra generación
  y rechaza sobrescribir una reserva ya avanzada.
- La nueva decisión QA compara versión, estado y fecha; conflicto no devuelve
  éxito. La distribución antigua sigue fallando y un recorrido cambiado durante
  generación impide guardar; no se altera ningún hash para evitar el control.
- Fallo inmediato de despacho recupera la iteración; la recuperación diferida
  existente despierta la cola. Respuesta incierta requiere refrescar antes de
  repetir. No hay garantía de entrega exactamente una vez del proveedor.
- PGlite serializa solicitudes en una instancia: las pruebas de dos reservas
  demuestran guardas e intentos, no contención de conexiones PostgreSQL reales.
- La prueba SQL conserva referencias sintéticas a MP4 y asignaciones, no lee ni
  reproduce archivos reales. No acredita reproducción ni las cuatro asignaciones
  reales del taller. El piloto remoto y la habilitación real de Publicar siguen
  pendientes de autorización operativa.

## Revisión adversarial

Realizada por el mismo agente tras las pruebas; **no es una revisión independiente**.

Hallazgos relacionados corregidos: marcado aislado que conservaba QA; aprobación
sin guarda concurrente; mensaje que atribuía todos los conflictos a una migración;
relectura del worker que podía aplicar un marcado a una iteración posterior;
combinación de lección anterior con versión del padre leída después de un reinicio.
Ambas guardas se capturan ahora en la consulta autorizada y se conservan hasta
SQL/despacho. La prueba ofrece una lectura posterior con versión 99 y exige usar
la versión autorizada 7. El DoD respeta NOT NULL y queda PENDING con errores vacíos.

Diff revisado: firma RPC de reserva compatible, nuevas funciones con search_path
vacío, revocación pública y grants mínimos dentro de una transacción; sin cambios
de tablas, políticas RLS, secretos, dependencias, archivos MP4 ni asignaciones.
No se cambió el control de distribución/linaje ni la aprobación de publicación.
`git diff --check` aprobado. Las verificaciones finales de tipos, lint y las 49
regresiones de materiales cubren el último ajuste posterior al inicio del gate.

No quedan hallazgos relacionados abiertos en esta revisión. Persisten los límites
de PostgREST/proveedor, contención real, piloto del taller y revisión independiente
indicados arriba. No se archiva el cambio ni se declara cerrado el QA de producción.
