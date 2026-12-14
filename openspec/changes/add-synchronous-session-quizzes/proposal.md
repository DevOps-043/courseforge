## Why

Architect genera instrumentos de evaluación como documentos, pero no quizzes interactivos síncronos. El constructor compartido de entrega y publicación híbrida fija `quizzes: []`, por lo que Academy y Hub reciben una preparación sin preguntas aunque sus contratos permiten recibirlas.

## What Changes

- Generar y persistir preguntas de elección única por sesión, asociadas a bloques y fuentes aprobadas.
- Permitir revisar y editar preguntas, opciones y respuesta correcta antes de aprobar materiales.
- Exigir al menos una pregunta por sesión para nuevas aprobaciones y entregas; conservar lectura de documentos históricos e indicar cómo completarlos.
- Entregar preguntas con identidad estable por ambas vías: preparación individual y paquete híbrido.
- Mantener los instrumentos documentales y la creación adicional de quizzes en Hub.
- Verificar contratos, privacidad, idempotencia y el recorrido autenticado en staging de Architect con Academy y Hub compatibles.

## Capabilities

### New Capabilities

- `synchronous-session-quizzes`: autoría, revisión, compatibilidad y entrega de quizzes síncronos generados por Architect.

### Modified Capabilities

Ninguna; se agrega una capacidad específica sobre el flujo existente.

## Impact

Dominio `course-delivery`: esquemas, generación, política, selección de pendientes, aprobación, editor, exportación y constructor compartido. Publicación híbrida requiere regresión del productor real, además del fixture contractual. Se reutiliza el contrato de pregunta única de Academy; sin nuevas dependencias ni migración SQL prevista, sujeto a verificar validaciones de persistencia.

Primera entrega: elección única, hasta 20 preguntas por sesión. Quedan fuera preguntas abiertas, encuestas y agrupación multipregunta, que requieren confirmar compatibilidad del contrato de importación. Sin cambios de producción ni publicación automática de preguntas al grupo. La autorización de staging no habilita escrituras en Academy de producción.
