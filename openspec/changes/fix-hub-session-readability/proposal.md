# Nombres legibles y diseño unificado en sesiones de Hub

## Why
El editor de materiales síncronos mostraba IDs internos (UUID de fuentes y lecciones, `lesson-1-1`) en campos como «Dónde profundizar». La vista previa los borraba, pero dejaba restos como `[; ]` y conectores sin objeto. El diseño de Hub, la biblioteca documental y el temario también se veían distintos de Academy: títulos en tipografía serif, `select` nativos, botones sin estilo, un selector de archivos nativo en inglés y marcos blancos.

## What Changes
- Normalizar referencias internas a nombres de lección y fuente en la generación, el editor, la vista previa y los documentos exportados. Las citas formadas solo por IDs se retiran porque la trazabilidad se conserva en `sourceRefs`.
- Rediseñar las tarjetas de sesión, los quizzes y la vista previa con el lenguaje visual de las lecciones de Academy: tarjeta con icono de estado, metadatos, píldoras, secciones plegables, `EngineSelect` y botones con icono.
- Reemplazar los marcos sin color: el borde por defecto de Tailwind 4 pasa a usar el token `--engine-border`.
- Biblioteca documental: tipografía del sistema, selector de archivos en español y herramientas de mantenimiento plegables.
- Temario: controles de reordenamiento compactos, con iconos y sin marcos.

## Capabilities
### Modified Capabilities
- `synchronous-hybrid-authoring`: el contenido visible de las sesiones usa nombres legibles.

## Impact
Frontend, presentación y normalización determinista del texto generado. Sin cambios de API, permisos, migraciones ni contratos de publicación. Los IDs estructurales (`id`, `blockId`, `lessonId`, `sourceRefs`, etc.) no se modifican.
