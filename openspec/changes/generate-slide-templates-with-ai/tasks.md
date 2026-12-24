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
- [x] Aplicar la migración en el entorno (confirmado por el usuario; no se ejecutó SQL remoto desde esta sesión).
- [ ] Crear con proveedor real dos plantillas con instrucciones contrastantes y generar con cada una un deck de Academy y uno de sesión.

## Correcciones autorizadas de la auditoría

- [x] Preparar reserva/cierre transaccionales y probar SQL local sin tocar Supabase remoto.
- [x] Rechazar resultados obsoletos, exigir issues en fallos y validar ocultación del HTML.
- [x] Aplicar la nueva migración en remoto antes del despliegue (confirmado por el usuario; no se ejecutó SQL remoto desde esta sesión).
- [x] Completar verify:pr y registrar evidencia de las correcciones.


## Correcciones locales tras las pruebas desplegadas

- [x] Acotar configuración, proveedor, fallback y reparaciones con presupuesto total y cancelación hasta Responses.
- [x] Persistir FAILED con issues al conciliar un trabajo caducado desde la consulta autorizada del estudio.
- [x] Recuperar fallos del wrapper/despacho local sin sobrescribir un trabajo terminado o sustituido.
- [x] Cubrir timeout, ausencia de presupuesto, respuestas tardías, conciliación, rol y tenant con proveedor simulado.
