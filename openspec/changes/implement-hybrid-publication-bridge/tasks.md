## 1. Contrato y fronteras del receptor

- [x] 1.1 Diagnosticar emisor/receptor y registrar plan, límites y aceptación.
- [x] 1.2 Implementar contrato portable de identidad, currículo y recorrido v2 con fixtures.
- [x] 1.3 Rechazar versiones/metadatos incompatibles en recepción, aprobación e importador legacy antes de escribir.
- [x] 1.4 Verificar paridad Zod 3/4, regresiones v1 y rechazos sin efectos secundarios.

## 2. Persistencia y aprobación de Academy

- [x] 2.1 Diseñar migraciones aditivas de identidad externa, revisiones, recorrido y plantillas con RLS y restricciones.
- [x] 2.2 Incorporar el snapshot completo de preparación y archivos al contrato v2, reutilizando los validadores existentes.
- [x] 2.3 Implementar recepción idempotente por organización/artefacto/revisión y confirmación de entrega.
- [x] 2.4 Implementar aprobación transaccional y vínculo por identidad estable, sin borrar progreso ni reasignarlo por orden.
- [x] 2.5 Probar PostgreSQL aislado: rollback, tenants, versiones obsoletas, duplicados, reordenación y progreso.

## 3. Emisión y experiencia

- [x] 3.1 Construir paquete desde aprobaciones vigentes y negociar capacidad del receptor en servidor.
- [x] 3.2 Conectar outbox al receptor v2 y separar confirmaciones de recibido/aprobado/rechazado en UI.
- [x] 3.3 Ampliar preview administrativo y programación de plantillas aprobadas, sin inventar fechas.
- [ ] 3.4 Habilitar híbrido únicamente después de comprobar contratos y permisos de ambos extremos.

## 4. Verificación y activación

- [x] 4.1 Ejecutar pruebas dirigidas y compuertas proporcionales en ambos repositorios.
- [x] 4.2 Completar revisión adversarial y documentación operativa/recuperación.
- [x] 4.3 Preparar migraciones y despliegue revisables; solicitar autorización final si no está cubierta.
- [ ] 4.4 Verificar taller recibido, aprobado y asignado y paneles reales de instructor/participante en Hub.

- [x] Mostrar el rechazo de envío híbrido junto al estado y conservar el ID de solicitud para soporte. Distinguir la autorización de vínculo o revisor de la habilitación del instructor y mantener el reintento.
- [x] Comprobar el puente desde Base al elegir modalidad híbrida y conservar la validación del instructor en Publicar.
- [x] Auditar el ciclo de vida del vínculo y los cambios del destino en Academy. Verificar cruces de tenant, cambio de slug, inactividad y retiro con PostgreSQL aislado.
- [x] Normalizar videos de YouTube y Vimeo en el emisor híbrido y conservar la custodia de MP4 y adjuntos. [Ver evidencia](reports/hosted-videos.md).
- [x] Permitir que el publicador envíe a revisión el MP4 final interno de la lección cuando su integridad haya sido verificada. [Ver evidencia](reports/internal-render-custody.md).

- [x] H-01. Subir una portada opcional desde Publicar, entregarla en la revisión híbrida y conservarla al aprobar en Academy.

- [x] H-13. Validar el texto combinado de las prácticas durante edición y validar la plantilla de entrega de Hub durante generación, aprobación y envío. Cubrir los límites de las prácticas y los encabezados con pruebas. [Evidencia](reports/session-template-validation.md).

Las tareas 3.4 y 4.4 requieren el entorno autorizado del piloto y evidencia
de la entrega real de «Gestión del tiempo y priorización de tareas».
