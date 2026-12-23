## Implementación

- [x] Construir el contrato de plantilla desde las reglas del sanitizador y del importador.
- [x] Validar el HTML generado con el pipeline de importación y repararlo con el modelo (máx. 3 intentos).
- [x] Ejecutar el diseño en una función en segundo plano con trabajo registrado en la conversación.
- [x] Guardar versiones con procedencia `generatedDesign` sin almacenar la instrucción.
- [x] Rediseño completo e iteración fina en el estudio; guardar en la biblioteca.
- [x] Sembrar `SLIDE_TEMPLATE_DESIGN_AGENT` (modelo y prompt) configurable por organización.
- [x] Etiquetar el generador determinista como «sin IA» y abrir las plantillas generadas en su estudio.
- [x] Pruebas con proveedor simulado: validación, reparación, estéticas distintas, trabajo, permisos y aislamiento.
- [x] Documentación de arquitectura.
- [ ] Aplicar la migración en el entorno.
- [ ] Crear con proveedor real dos plantillas con instrucciones contrastantes y generar con cada una un deck de Academy y uno de sesión.
