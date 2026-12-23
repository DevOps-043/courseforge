# Verificación de enlaces de consulta

Base 318adba5. Pruebas con datos sintéticos sin compartir cursos reales.

- test:course-delivery pasó con 240 pruebas, incluidas emisión, alcance, caducidad, revocación, renovación y pérdida de pertenencia a la organización con datos simulados.
- React con JSDOM mostró temario y agendas, escapó texto con etiquetas, no mostró formularios ni controles y descartó el contenido ante un enlace inválido.
- PGlite aplicó la migración dos veces y verificó permisos y cascada. En Supabase se aplicó la migración con autorización y se confirmó RLS, ausencia de permisos de cliente y cero enlaces emitidos.
- Pasaron verify:pr, docs:check y db:migrations:check.
