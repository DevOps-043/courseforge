# Evidencia de implementación

La extensión a lecciones del flujo de documentos conserva su
[evidencia específica](documentary-lessons.md), con QA de ocho combinaciones,
185 pruebas específicas aprobadas y compuerta completa de PR exitosa.

Estado: implementación y verificación local completadas. Fecha: 2026-12-29.

- Tipos: npm run typecheck, exitoso en la comprobación final y en verify:pr.
- Lint: npm run lint, 0 errores, 542 warnings existentes y 0 diferencias con baseline.
- QA de controles: 4 combinaciones light/dark a 1280/320 px, exitosas; fuentes
  reales locales, contraste, teclado, loading, disabled, atributos, eventos y screenshots.
- Revisión visual de capturas claro/escritorio y oscuro/móvil: se corrigieron
  separación de ayuda/error del selector y ancho de campos de duración en móvil.
- QA ampliada de acceso/registro: 4 formularios reales (2 temas × 2 pantallas)
  con navegación/HTTP locales simulados; conserva payloads, límites y navegación,
  alterna visibilidad de contraseña y bloquea el reenvío durante carga. Exit 0.
- QA existente EngineSelect: claro/oscuro × 1365/390 px, exit 0.
- Assets: 4 fuentes y 3 licencias iguales byte a byte a los archivos de Academy.
- verify:pr con temporal predeterminado: adapta arnés/documentación/OpenSpec
  (109 elementos) correctamente, pero test:harness termina con 43 pass, 1 fail,
  1 skip. El fallo ENOENT de capture-background-deployment.test.mjs:40 se
  reproduce aislado, en archivos sin cambios; pasa aislado usando TEMP/TMP
  bajo `.tmp/frontend-test-temp`, sin cambiar pruebas ni validadores.
- Repetición completa con temporal dentro del workspace: `npm run verify:pr`,
  exit 0, «Compuerta completada». Incluye adaptadores, arnés, documentación (798
  documentos), OpenSpec (109 elementos), harness (44 pass, 0 fail, 1 skip),
  lint, tipos, grafo, tooling, inventario SQL, branding, seguridad, Auth Bridge,
  curación, materiales, publicación, audio, cobertura adicional, integridad de
  vídeo y producción híbrida. La última suite de entrega registró 359 pruebas aprobadas.
- Log completo: `.tmp/frontend-verify-pr-workspace-temp.log` (local, no versionado).
- QA final ampliada: exit 0 después del ajuste de placeholders; resultados y
  capturas en `apps/web/.tmp/frontend-standard-qa/`. Motor Chrome local con
  Playwright ya instalado en SofLIA-Learning; sin nuevas dependencias del producto.
- Revisión final: `git diff --check` sin errores de whitespace. Sin cambios a
  manifests de dependencias, archivos de bloqueo ni scripts de compuertas.
- Auditoría documental estándar: recorrido sin completar de dependencias, interrumpido;
  sustitución acotada con rg, sin leer secretos; evidencia en docs/documentation-audit.md.

## Revisión adversarial propia

No es una revisión independiente. Se revisan cambios en eventos/valores, ref,
IDs/labels/errores, tipo de botón, bloqueo de reenvíos, portales y alcance CSS.
Se preserva el selector existente y su contrato; no se importan dependencias
React de Academy. Las fonts se copian con sus licencias.

Hallazgos corregidos durante revisión: separación visual de ayuda/error en el
selector, borde de error, campos numéricos de duración apilados bajo 640 px,
outline independiente de las sombras y prioridad de aria-busy durante loading.
Se verificó que los atributos numéricos y handlers se conservan en inspectores.
El placeholder claro original daba 4,34:1 sobre la superficie del campo;
se separó su rol y se ajustó a 4,91:1, con aserción en la QA.

No hay efectos externos ni migraciones. No se certifica accesibilidad de todo
el producto ni conversión exhaustiva de sus controles especializados. La QA de
componentes aislados no reemplaza revisión autenticada de todas las pantallas.
No se ejecutó build de Next.js, empaquetado ni despliegue; las pruebas HTTP de
acceso/registro usan respuestas simuladas y no crean sesiones reales.

## Reproducción de la compuerta en este entorno Windows

El ajuste sólo se aplicó al proceso de comprobación, sin cambiar configuración
global, aserciones ni validadores:

```powershell
New-Item -ItemType Directory -Path .tmp/frontend-test-temp -Force | Out-Null
$env:TEMP = (Resolve-Path .tmp/frontend-test-temp).Path
$env:TMP = $env:TEMP
npm run verify:pr
```

La QA del estándar se ejecutó con:
`node apps/web/tools/qa/frontend-standard.smoke.mjs 'D:/Pulse Hub/SofLIA-Learning/node_modules'`.
La QA existente del selector usó el mismo runtime mediante
`node apps/web/tools/qa/engine-select.smoke.mjs 'D:/Pulse Hub/SofLIA-Learning/node_modules'`.
