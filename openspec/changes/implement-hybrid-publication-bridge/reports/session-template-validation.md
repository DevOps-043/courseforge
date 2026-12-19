# Validación temprana de la plantilla de Hub

El taller «Prospección para abuelo» tenía dos incompatibilidades con el contrato de Academy. Al combinar la consigna con la plantilla, la primera práctica de la sesión 1 sumaba 2.260 caracteres frente al límite de 2.000. Un título de concepto de la sesión 3 tenía 165 caracteres frente al límite de 160 para encabezados.

Se corrigieron ambos textos en Architect y se volvieron a aprobar los materiales. En el reenvío, Architect registró el acuse de Academy y mostró que la aprobación seguía pendiente. No se programaron sesiones ni se aprobó en Academy.

El cambio local valida el texto combinado con el límite del contrato y comprueba la plantilla de entrega completa durante generación, QA y envío. El diagnóstico identifica la ubicación que requiere corrección. La generación inválida conserva el material previo y el editor avisa si la consigna y la plantilla superan el límite. El contrato de Academy conserva sus límites originales.

## Verificación local

- `npm run typecheck` y validación estricta del cambio OpenSpec completados.
- `npm run test:course-delivery` aprobó 149 de 150 pruebas, incluidas las regresiones de 2.000/2.001 caracteres para prácticas y 160/161 para encabezados.
- La prueba de carga TUS de un MP4 grande falló también al repetirla en aislamiento. El código de transferencia quedó fuera del cambio.
- El acuse real se obtuvo con los materiales corregidos en la versión desplegada. La validación preventiva sigue pendiente de despliegue.
