# Plantillas de diapositivas diseñadas con IA

«Crear plantilla con IA» no usaba IA. Con la base predeterminada se aplicaba un
generador determinista con 6 paletas fijas y fondo claro forzado. La única
llamada a un modelo solo podía editar textos y añadir CSS a una base importada.
Las plantillas resultantes conservaban siempre la estética SofLIA.

Este cambio:

- permite describir una estética y obtener un deck HTML completo diseñado por
  IA, con la base SofLIA solo como referencia técnica;
- valida el resultado con el mismo pipeline que una plantilla importada;
- permite rediseñarla o ajustarla por iteraciones y guardarla en la biblioteca.

El generador determinista queda como opción «sin IA».

Fuera de alcance: espacios de imagen en las plantillas, y fuentes empaquetadas,
que siguen siendo pilas del sistema.
