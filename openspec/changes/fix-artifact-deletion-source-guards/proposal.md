# Why

El borrado documental avanzado invalida dependencias después de retirar el temario. Los guards revalidan contexto al marcar dependencias obsoletas y revierten con SOURCE_CONFLICT. Continúa [fix-artifact-deletion](../fix-artifact-deletion/proposal.md), cuya validación en un entorno de prueba sigue pendiente.

# What Changes

- Reproducir en PGlite con funciones reales.
- Excluir actualizaciones exclusivas de marcas en los dos guards sin omitir generación ni aprobación.
- Registrar código y message PostgreSQL sin detail ni exposición en la UI.

# Impact

Migración de funciones, prueba SQL y observabilidad. Sin SQL remoto ni cambio de permisos. Conservar el orden de borrado si las pruebas demuestran que basta.
