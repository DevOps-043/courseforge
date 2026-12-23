# Diseño

## Contrato y validación

`buildSlideTemplateDesignContract()` se deriva del código:

- `STATIC_TAGS` y `SVG_ATTRIBUTES` del sanitizador, ahora exportados;
- `HTML_SLIDE_IMPORT_LIMITS` y `IMPORTED_LAYOUT_PURPOSES`;
- reglas CSS, pilas de fuentes del sistema y un esqueleto.

El modelo marca los campos con `data-cf-role` y `data-cf-max`, y el propósito con
el `id` de cada `.slide`, que reutiliza la inferencia del Plan 3.

`designFromGeneratedHtml()`:

1. lee y retira el marcado de campos;
2. retira scripts y recursos e informa de ellos, para devolver todos los
   problemas en un mismo intento;
3. analiza en `html-text` y aplica los roles declarados por texto y orden (el
   texto no declarado queda como decoración);
4. comprueba la estructura;
5. normaliza, prepara el paquete y renderiza una muestra por diseño.

`generateSlideTemplateDesign()` reintenta hasta 3 veces devolviendo los problemas
al modelo.

## Trabajo en segundo plano

Un deck completo tarda minutos, más que una función síncrona. Por eso
`POST …/specs` con `importedBase.aiDesign` (`create` o `rewrite`) responde 202
tras `requestSlideTemplateAiDesign`:

- verifica rol, organización y modo;
- impide un trabajo simultáneo y aplica un límite de 12 por usuario y hora;
- registra `aiDesignJob` en un mensaje TOOL;
- despacha `slide-template-design-background` con carga firmada.

`completeSlideTemplateAiDesign`:

- exige el rol firmado y vuelve a comprobar que la conversación pertenece a la organización;
- solo actúa si el trabajo es el último y sigue PENDING;
- inserta una versión nueva del spec con `generatedDesign` y registra DONE;
- si falla, registra FAILED con hasta 10 problemas.

El estado vive en los mensajes: no hay tablas nuevas. Un PENDING de más de 15 min
se proyecta como fallido.

## Estudio

`ImportedTemplateStudio` admite `mode=generated`:

- primero, nombre e instrucción;
- después, vista previa, selección de diseños, «Rediseñar con IA» (completo, en
  segundo plano), «Ajustar textos y estilos» (parches existentes) y guardar.

`createImportedTemplateStudioSpec` guarda o ajusta plantillas generadas sin base y
conserva `generatedDesign`. La biblioteca expone `ai_generated` y abre esas
plantillas en su estudio.

## Prompt y modelo

Se añade la clave `templateDesign` (`SLIDE_TEMPLATE_DESIGN_AGENT`) al resolver de
agentes de slides. La migración amplía la restricción de `model_settings`
conservando la vigente y siembra el modelo y el prompt globales. Si no hay
prompt activo, el código usa el suyo.

## Desviaciones del plan

- Sin fuentes empaquetadas: el repositorio no versiona archivos de fuente, y la
  CSP bloquea las externas. Se ofrecen pilas del sistema.
- La generación corre en segundo plano, no dentro de la petición.
- No se tocó el fondo forzado de `SlideTemplateStudioClient`: las plantillas
  generadas usan el estudio HTML, no el determinista.
- `isValid` del paquete sigue fijo. La validación real ocurre antes de crear el
  spec (normalización, preparación y render), y un paquete inválido no llega a
  empaquetarse.
