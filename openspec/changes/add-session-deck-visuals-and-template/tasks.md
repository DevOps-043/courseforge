## Implementación

- [x] Extraer la resolución y fusión de plantillas a un servicio de dominio compartido.
- [x] Hacer genérico el planificador de imágenes y aceptar los tipos de sesión.
- [x] Generar imágenes de sesión con reutilización por ruta determinista.
- [x] Guardar un snapshot íntegro y verificar checksum y vigencia al leer.
- [x] Ampliar la ruta del deck (schema estricto y CSP) y añadir la función en segundo plano.
- [x] Añadir selector de plantilla e interruptor de imágenes en el deck de sesión.
- [x] Añadir pruebas de composición, generación, snapshot, opciones, plantilla ajena y ruta.
- [x] Actualizar la documentación operativa.
- [ ] Producir en un entorno con proveedor real un deck síncrono con base SofLIA y con plantilla importada, y revisar imágenes en preview y descarga.

## Correcciones autorizadas de la auditoría

- [x] Identificar cada producción y descartar actualizaciones de trabajos sustituidos.
- [x] Reparar el mock y conservar las aserciones de integración y accesibilidad.
- [x] Completar verify:pr y documentar el resultado final.
