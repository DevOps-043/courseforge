# Diseño

## Propósitos

`IMPORTED_LAYOUT_PURPOSES` sustituye el enum genérico del contrato y del blueprint
de bases. Los valores anteriores (`cover`, `content`, `summary`, `any`…) siguen
siendo válidos, así que los paquetes guardados no cambian. El análisis infiere el
propósito del `id` de la sección y después de sus clases. El `id` tiene prioridad
porque «SofLIA en vivo» usa la clase `portada` también en el cierre.

## Selección exacta

`importedSlidePurposes` ordena los propósitos aceptables por tipo, con tipos en
inglés y en español. Los semánticos solo se usan cuando el tipo los pide.
`importedLayoutValues` asigna los textos:

- si el diseño no tiene subtítulo, el de la diapositiva pasa al primer texto;
- si el diseño tiene subtítulo y la diapositiva no, este toma el primer texto.

Un diseño es apto si el número de textos coincide exactamente con sus campos y
ninguno excede su máximo. La rotación anterior solo se conserva dentro del mejor
rango apto.

La comprobación de compatibilidad con el editor y el ejemplo del paquete usan
`importedSampleSlide`, que llena cada campo con un tipo acorde al propósito.

## Capacidad

1. `paginateForImportedDesign`: divide por oraciones y reparte los textos en
   tamaños disponibles mediante programación dinámica. Es todo o nada por
   diapositiva y conserva el texto íntegro.
2. `fitImportedDeckWithModel`: reescribe solo las diapositivas que no caben,
   apuntando al diseño apto de capacidad más cercana. Hace dos intentos con
   correcciones y nunca trunca. El proveedor por defecto usa el modelo
   `visibleCopy` de la organización con OpenAI (`json_object`) y no registra
   cuerpos del proveedor.
3. QA: `validateTextDensity` emite `imported_layout_overflow` por diapositiva y,
   con plantilla importada, omite los presupuestos de la base.

## Academy

`prepareSpec` pagina después de aplicar la plantilla. La síntesis de copy visible
describe una posición por campo y valida contra la plantilla en su bucle de
reparación.

## Hub

`prepareSessionDeck` compone el deck y pagina. Si aún hay diapositivas que no
caben, devuelve `pendingFit`: el snapshot queda con `fit: PENDING`, sin HTML ni QA.
La ruta responde 409 a la vista previa y la descarga mientras tanto.

La función `session-deck-visuals-background` ejecuta
`completeSessionDeckBackground`:

- vuelve a resolver la plantilla con sus recursos;
- ajusta con IA, compila y planifica imágenes si corresponde;
- reemplaza el deck solo si el checksum sigue vigente.

Un deck ajustado que no supera el QA se guarda con su diagnóstico y no genera
imágenes. Sin clave, o si quedan diapositivas, `fit` pasa a `FAILED` con mensajes
por diapositiva, y volver a producir lo reintenta. Un trabajo sin respuesta en
15 min se proyecta como fallido.

La CSP añade `font-src data:`. `qa_status` usa `PENDING`, ya permitido por la
restricción de `production_assets`.

## Desviaciones del plan

- La ficha pide límites por campo; se configuran en el diálogo al importar. No se
  aplican desde el código para no acoplar el importador a un archivo.
- El límite de 80 runs de `slide-template-library.actions.ts` se revisó y no se
  cambia aquí. Cuenta runs de cualquier estado, así que en una organización con
  más de 80 ejecuciones las plantillas antiguas no aparecen en los selectores.
  Una plantilla ya elegida se sigue resolviendo por id en servidor, y el deck de
  sesión la muestra como «Plantilla guardada». Filtrar por `PACKAGED` en la
  consulta queda como seguimiento.


## Correcciones de la auditoría (2026-12-23)

El ajuste no acepta una reescritura solo porque quepa. La redistribución literal
conserva el respaldo; cualquier cambio de texto necesita una petición de revisión
separada que comprueba todas las afirmaciones contra la diapositiva aprobada.
Se reutiliza validateSourceGrounding para validar supported, fuente, citas
literales y claims; además cada campo modificado debe estar citado y se rechazan
cifras nuevas antes de consultar al auditor. Un auditor ausente, una respuesta
inválida, citas incompletas o un rechazo mantienen la diapositiva original y el
ajuste falla explícitamente tras los intentos. No se rebaja el QA visual.

El proveedor predeterminado usa el modelo configurado y un request separado de
revisión; las pruebas inyectan ambos resultados. No se ejecutó proveedor real.
La semántica de una paráfrasis depende también del auditor; la aceptación real
con fuentes y configuraciones de la organización continúa pendiente.

## Corrección local posterior a QA desplegado

El contrato visual admite un mapa parcial de slots de layouts conocidos; ausencia de un layout no obliga a declarar un array vacío. Se mantienen las restricciones de cada slot y todo el QA de contenido, respaldo y desbordamiento.
