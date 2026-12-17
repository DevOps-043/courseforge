# Verificación local de la agenda

- Arquitectura y antecedentes en docs/operations/synchronous-hybrid-courses.md. La operación GENERATE admite locked como lista opcional de UUID pertenecientes a la revisión. SEND_AGENDA transmite una proyección de la agenda sin notas ni respuestas mediante la firma de preparación.
- npm run verify:pr verificó los adaptadores, arnés, documentación, OpenSpec, lint, tipos, grafo y pruebas previas a la suite de impartición fuera del aislamiento. El arnés de procesos temporales falló dentro del aislamiento. En la ejecución externa falló la carga de la nueva dependencia en la prueba de entrega. Se actualizó la prueba para usar el proyector real y la fuente correspondiente al quiz.
- npm run test:course-delivery --workspace=apps/web pasó después de la corrección con 145 pruebas, incluida la selección de destino inequívoco, cobertura, protección, revisión, aprobación y contenido mínimo enviado a Academy. Se repitieron npm run typecheck y npm run lint tras incorporar el envío directo. No se repitió la compuerta completa de principio a fin después de corregir la prueba.
- El piloto requiere la migración de la bandeja privada y la guarda de horarios de Learning, las credenciales de servidor ya configuradas en ambos entornos y una cuenta con permiso de autoría y docencia. No se ejecutaron generación pagada, llamadas externas reales, despliegues ni migraciones remotas.


## Seguimiento de H-12

En Academy se consultó una edición existente de un taller aprobado. La plantilla conservó los 90 minutos de Architect y el formulario mostró fecha y hora local junto con la zona del dispositivo. El detalle de la edición mostró los instructores, los participantes y el acceso a Hub. La consulta mantuvo la edición intacta.

En Architect, la guía se muestra junto a «Añadir sesión en Hub». En Chrome se abrió una sesión del editor real con datos de prueba y se comprobó que la guía sigue visible a 390 y 1100 px.
