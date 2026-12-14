## Context

Diagnóstico local del 14 de diciembre de 2026:

- `apps/web/src/domains/course-delivery/types/delivery.schemas.ts`: materiales sin colección de quizzes.
- `services/delivery-generation.ts`: salida restringida al esquema de materiales; las reglas piden instrumentos documentales.
- `services/delivery-documents.ts`: los instrumentos se proyectan al documento assessment, no al estado de quizzes.
- `services/delivery-live-payload.ts`: `sessionContent` fija quizzes vacíos; lo reutilizan `buildEnginePreparation` y `buildHybridSessionTemplate`.
- `apps/web/src/domains/publication/lib/hybrid-publication-payload.ts`: publica las plantillas del mismo constructor. El fixture contractual con quizzes no acredita que el productor los genere.
- Academy local admite hasta 20 preguntas individuales con enunciado de 300 caracteres, 2–6 opciones distintas de 120 caracteres y un índice correcto válido. Su importación conserva preguntas y deja inactiva la publicación. Hub permite publicarlas y responderlas.

Esta inspección no certifica versiones desplegadas. Ver [propuesta](proposal.md).

## Goals / Non-Goals

Cerrar generación, revisión y ambas entregas usando el contrato ya aceptado. No modificar semántica de evaluación, ampliar el contrato multipregunta ni publicar automáticamente al grupo.

## Decisions

1. **Representación de autoría.** Agregar `quizzes` con `id`, `blockId`, `question`, `options`, `correct`, `explanation` y `sourceRefs`. ID estable dentro de sesión, bloque existente y fuentes aprobadas. Aplicar límites del contrato desde generación. Exigir 1–20 preguntas en nuevas generaciones; selección pedagógica de bloques, sin exigir una por cada bloque porque el plan admite hasta 30.
2. **Compatibilidad explícita.** El lector histórico admite ausencia de quizzes sin insertar defaults que cambien hashes de aprobaciones previas. Nuevas aprobaciones y envíos exigen preguntas válidas. Marcar ausencia como preparación pendiente con acción de regeneración por sesión; incluir esta condición en selección de unidades para evitar que una sesión antigua se considere completa. No regenerar ni sobrescribir automáticamente cursos aprobados. Verificar persistencia JSON y RPC antes de descartar migración.
3. **Generación y vigencia.** Actualizar esquema de salida, prompt predeterminado y reglas protegidas para prompts de organización. Incluir preguntas, explicación y fuentes en comprobación de respaldo. Versionar la dependencia de generación de materiales sin invalidar planes ni la distribución asíncrona. Editar una pregunta invalida aprobación; reintentos conservan las unidades de otras sesiones y las versiones previas.
4. **Editor específico.** Incorporar editor de preguntas con opciones y selección de respuesta correcta; no usar el campo numérico genérico que tiene mínimo 1, pues `correct` empieza en 0. Permitir agregar, editar y retirar preguntas dentro del límite; retirar la última impide aprobar. Mostrar faltantes históricos y errores en español, con navegación por teclado y etiquetas accesibles.
5. **Entrega única.** Derivar UUID determinista desde sesión e ID de pregunta; proyectar exclusivamente `id`, `question`, `options`, `correct`. Mantener explicación, referencias y bloque en autoría. Usar la misma proyección en entrega individual y publicación híbrida, sin truncar. Verificar cuota total y errores accionables. Conservar prácticas e instrumentos documentales.
6. **Audiencias.** Clave correcta viaja solo al servidor autorizado y al instructor según permisos existentes. Proyecciones públicas y exportación del participante no deben incluir `correct` ni `explanation`. Prueba negativa con valores centinela. No introducir logs de cuerpos de preguntas o respuestas.
7. **Pruebas del productor real.** Agregar aserciones de quizzes no vacíos al constructor y al emisor híbrido, no solo al fixture de contrato. Repetición de revisión conserva IDs y contenido; edición cambia revisión y requiere aprobación. Conservar guardas contra reemplazo de una sesión iniciada o con respuestas.

## Risks / Trade-offs

- Materiales históricos pendientes → lectura conservada, aviso explícito y regeneración autorizada por sesión antes de nueva entrega.
- Más contenido aumenta latencia y cuota → 20 preguntas como máximo, presupuestos existentes, sin aumentar timeouts sin medición.
- Diferencias entre Academy local y staging → comprobar contrato desplegado y sesión de QA antes de activar envíos.
- Reenvío puede reemplazar colecciones, incluidos quizzes locales de Hub → verificar las guardas existentes y avisar antes de reemplazar preparación; no cambiar la política de importación en este alcance. Probar un quiz adicional tras importar.
- Cada pregunta se presenta como un quiz individual → límite compatible para esta entrega; agrupación posterior necesita otra negociación.

## Migration Plan

1. Crear rama `codex/` desde staging actualizado en el checkout principal, preservando diferencias de main; no fusionar main completo para esta entrega.
2. Implementar en unidades revisables y verificar contratos instalados de Academy/Hub. No cambiar copias contractuales si el formato recibido sigue siendo idéntico.
3. Ejecutar pruebas focalizadas, `npm run test:course-delivery`, `npm run typecheck`, `npm run verify:pr` y revisión visual del editor. Documentar fallos sin debilitar comprobaciones.
4. Revisar diff y publicar exclusivamente los commits de este cambio en staging; registrar SHA remoto y resultado de build/despliegue por separado. Un push no acredita un despliegue saludable.
5. Piloto con curso y cuentas de QA: generar, revisar, aprobar, enviar por cada vía a destinos distintos, abrir Hub con instructor y participante, publicar pregunta, responder, recargar y comprobar persistencia y privacidad. Reintentar entrega antes de actividad; rechazar reemplazo tras respuestas. Confirmar creación/publicación de un quiz adicional desde Hub.
6. Reversión por commit de aplicación, preservando JSON y registros; antes de revertir, comprobar que el lector anterior tolera `quizzes` en esquemas estrictos. Si no los tolera, mantener lector compatible y retirar solamente generación/envío nuevos. No borrar materiales ni respuestas para facilitar rollback.

## Evidencia inicial

En el análisis previo, `npm run test:course-delivery` compiló y ejecutó 125 pruebas: 124 aprobaron y una falló en carga multipart de MP4. Las 33 focalizadas de entrega/documentos/publicación aprobaron. Estas ejecuciones preceden a la implementación y no prueban el comportamiento propuesto. Reproducir el fallo de video para distinguir entorno y regresión al implementar.
