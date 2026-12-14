## 1. Contrato y compatibilidad

- [ ] 1.1 Actualizar staging remoto y crear una rama codex desde esa base, sin incorporar cambios exclusivos de main.
- [ ] 1.2 Confirmar contrato desplegado de Academy/Hub y validar una pregunta sintética con el esquema receptor, sin datos reales.
- [ ] 1.3 Agregar pruebas y esquema de preguntas de autoría; lectura histórica sin defaults y nueva generación con 1–20 preguntas.
- [ ] 1.4 Verificar RPC y persistencia JSON; confirmar si se requiere migración y documentarlo antes de aplicar cambios de datos.

## 2. Generación, aprobación y recuperación

- [ ] 2.1 Actualizar prompt predeterminado, reglas protegidas y respaldo de fuentes para preguntas, opciones y explicación.
- [ ] 2.2 Validar unicidad, límites, índice correcto, bloque y fuentes aprobadas; cubrir rechazos.
- [ ] 2.3 Incluir versión del contrato generador en vigencia de materiales y seleccionar sesiones históricas sin preguntas como pendientes.
- [ ] 2.4 Bloquear nuevas aprobaciones y ambas entregas sin quizzes válidos, conservando lectura histórica y regeneración por sesión.
- [ ] 2.5 Probar invalidez de aprobación por edición, reintento, cancelación, concurrencia y conservación de otras unidades.

## 3. Revisión del autor y privacidad

- [ ] 3.1 Incorporar editor de preguntas con agregar/retirar, opciones y selector de respuesta correcta que admita índice cero.
- [ ] 3.2 Mostrar preguntas faltantes y errores accionables en español; comprobar teclado, etiquetas, carga y guardado fallido.
- [ ] 3.3 Excluir claves y explicaciones de proyecciones y exportaciones públicas, con pruebas negativas mediante centinelas.
- [ ] 3.4 Verificar permisos de edición y entrega por actor, organización y artefacto.

## 4. Entrega individual y publicación híbrida

- [ ] 4.1 Reemplazar quizzes vacíos con proyección tipada e IDs deterministas en el constructor compartido.
- [ ] 4.2 Agregar regresiones del productor real en delivery-live y hybrid-publication-emitter; afirmar contenido no vacío, no solo validez del fixture.
- [ ] 4.3 Cubrir cuotas, falta de aprobación, revisión obsoleta y rechazo sin truncamiento ni entrega parcial.
- [ ] 4.4 Verificar contratos de Academy: importación, estado sin publicar, privacidad, duplicados y bloqueo con respuestas existentes.

## 5. Verificación y documentación

- [ ] 5.1 Ejecutar pruebas focalizadas y npm run test:course-delivery; reproducir y clasificar el fallo inicial de carga multipart de MP4.
- [ ] 5.2 Ejecutar npm run typecheck y npm run verify:pr sin debilitar gates; registrar evidencia y bloqueos reales.
- [ ] 5.3 Revisar visualmente el editor y actualizar documentación de preparación y operación de materiales históricos.
- [ ] 5.4 Realizar revisión adversarial del diff, compatibilidad y rollback antes de integrar.

## 6. Staging y aceptación de extremo a extremo

- [ ] 6.1 Integrar exclusivamente el cambio en staging, verificar SHA remoto y registrar por separado build, URL y estado del despliegue.
- [ ] 6.2 En un curso de QA generar, revisar y aprobar; entregar a una sesión programada y comprobar quizzes preparados en Hub.
- [ ] 6.3 Publicar otro paquete híbrido y programar una sesión desde su plantilla; comprobar que conserva preguntas.
- [ ] 6.4 Probar con instructor y participante: publicación manual, respuesta, recarga, privacidad y quiz adicional creado en Hub.
- [ ] 6.5 Probar reintento antes de actividad y rechazo de reenvío después de respuestas; registrar resultado sin PII ni secretos.
- [ ] 6.6 Verificar reversión conservando lectura de JSON nuevo y datos de sesión; archivar solo después de integración y aceptación.
