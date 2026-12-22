# Verificación de presets de escenas

Base c6e0bb0d en el checkout principal. El cambio no requiere migración.

- Remotion y HyperFrames pasaron. Se cubrieron selección por alcance,
  conservación de textos y nombres, retirada de ajustes, voz obsoleta,
  precios, revisión concurrente y filtrado por curso y organización.
- React en JSDOM con API simulada pasó el guardado desde una escena,
  aplicación individual a otra, pendientes, lección, predeterminado y retirada.
- PUT con autenticación y persistencia simuladas devolvió 401, 403, 404 y
  400 sin invocar la escritura. El caso válido usó el curso autorizado.
- La primera verificación detectó una dependencia circular de tipos.
  Se eliminó el enlace al tipo de materiales en la política de aplicación.
- No se modificaron cursos reales ni se enviaron solicitudes de generación.
  La prueba del panel no evalúa el diseño visual en el navegador del usuario.
- Se actualizó la simulación de la biblioteca en la suite de autoridad tras un fallo de GET. GET, PUT, test:auth-bridge y verify:pr finalizaron con código 0.
