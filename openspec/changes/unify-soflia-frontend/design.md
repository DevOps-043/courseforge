# Diseño

Se mantienen `--engine-*` como fuente de verdad y alias públicos de Tailwind
compatibles; nuevas clases semánticas consumen esos tokens. Acción navy/blanco en
claro y aqua/navy en oscuro. Foco sólido independiente de las sombras y tonos
de texto de estado distintos de los colores base. Las fuentes Newsreader,
Inter Tight e IBM Plex Sans se distribuyen localmente con licencias de Academy.

El Button público conserva su import y variante outline; incorpora loading,
iconos y tamaño standard/compact. Input y TextArea preservan atributos/ref/eventos
nativos; TextField ofrece label, ayuda y error asociados por id. EngineIcon usa
imports Lucide explícitos y trazo 1,75. EngineSelect conserva teclado, popover,
opciones y callback, añadiendo ayuda/error y dimensiones compartidas.

Se migran consumidores representativos sin cambiar sus handlers ni valores.
No se reescriben todos los componentes del producto ni se fuerzan estilos dentro
de previews/iframes o fuentes seleccionadas por la organización. La biblioteca
es local a CourseForge, compatible con React 19 y Tailwind 4.

Las lecciones documentales comparten presentación en DocumentLesson.module.css.
El editor de importación y el inventario de evidencias conservan IDs, handlers,
confirmaciones, límites y filtros por política/lección. La revisión histórica
reutiliza EngineSelect; los estilos legacy de fuentes excluyen controles engine
para no sobreescribir sus variantes. La subida conserva su zona nativa de arrastre,
formatos y payload; las acciones normales usan Button e iconos compartidos.

Verificación: tipos, lint, compuerta disponible y fixture React con CSS real,
temas, dos densidades, teclado, loading, disabled, ids/errores, 320 px y movimiento
reducido. La QA usa navegador local sin credenciales ni peticiones de producto.
Reversión: revertir archivos de UI y sus consumidores; no hay migración de datos.
