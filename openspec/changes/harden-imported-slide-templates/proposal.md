# Plantillas importadas: propósitos, ajuste exacto y capacidad

La plantilla «SofLIA en vivo» del equipo se importa con fidelidad, pero al generar
con ella el contenido caía en diseños elegidos por rotación: comparaciones con un
lado vacío, preguntas para contenido general y campos con texto de muestra. Los
párrafos de sesión excedían los límites de la ficha y la generación fallaba sin
alternativa. El QA de densidad aplicaba además los presupuestos de la base SofLIA
a diseños de varios campos.

Este cambio:

- añade propósitos semánticos por diseño, inferidos al importar y editables;
- exige que cada texto ocupe exactamente un campo de contenido;
- pagina de forma determinista y, si aún excede, ajusta el texto con IA;
- hace que el QA use la capacidad de la plantilla.

Integra la plantilla del equipo como fixture de QA.

Fuera de alcance: espacios de imagen en plantillas importadas (plan 2) y la
importación real en el entorno de la organización, que hace una persona.
