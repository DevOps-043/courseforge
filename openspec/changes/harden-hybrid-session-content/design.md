# Diseño

Conservar el documento JSONB versionado y derivar incidencias en el editor. Separar lectura histórica y aprobación. Reutilizar la ruta para el orden de estudio y el plan para caso, tiempos y asignación del quiz en Hub. Generar una sola vista por audiencia para HTML y pantalla. No modificar permisos ni aplicar SQL. Una reversión debe preservar el lector de campos opcionales nuevos.

## Política de edición y entrega

El plan conserva el caso simulado opcional y el tiempo disponible para cada
actividad. Los materiales se producen juntos sobre ese plan. Las notas y los
conceptos usan el identificador del bloque. El servidor calcula
`content_payload` y `qa_metadata` al revisar materiales. Se evita una segunda
copia persistida del estado de aprobación. Los avisos deterministas bloquean
la aprobación y el envío. El editor permite corregir los borradores previos.

El modo de quiz se incluye en la configuración y por tanto en la huella del
plan. Ausencia de valor conserva el destino en vivo. Academy requiere una
lección explícita del recorrido, usa el umbral estándar de evaluación y recibe
las preguntas solo al publicar el paquete. No se amplía el contrato del aula.
