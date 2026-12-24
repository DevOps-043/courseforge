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


## Correcciones de la auditoría (2026-12-23)

La migración local `20261223200000_atomic_slide_template_ai_design.sql` incorpora
`reserve_slide_template_ai_design` y `finish_slide_template_ai_design`. No se
aplicó en remoto. Es precondición de despliegue; si falta, la solicitud falla
antes del proveedor, sin recurrir a reservas en memoria.

La reserva serializa el cupo por organización/actor y bloquea la conversación;
comprueba simultaneidad, modo y mensaje de usuario, y guarda sus identificadores
de mensaje y spec de partida. La instrucción no se copia al spec. El cierre
vuelve a bloquear y verifica job, actor, plazo y spec de partida. Inserta el spec,
marca DONE y actualiza la conversación en la misma transacción. No añade un
mensaje tardío que pueda tapar otro trabajo. Caducidad y error conservan la
versión anterior y registran FAILED con issues no vacíos. Los roles de cliente
no tienen EXECUTE; solo el backend autorizado usa ambos RPC.

El validador de HTML generado rechaza ocultación explícita de campos o sus
ancestros en reglas CSS, media e inline: display:none, visibility:hidden,
opacidad/dimensiones cero y desplazamientos fuera del lienzo, entre otros.
Los tamaños dinámicos que no puede acreditar se devuelven como correcciones al
modelo. Esta validación estática complementa el saneamiento y no sustituye la
revisión visual en navegador de contraste, geometría y contenido real.

## Corrección local posterior a QA desplegado

Se limita el presupuesto total del diseño, se propaga cancelación y se concilia el estado caducado al consultar mediante el RPC existente, sin migración nueva. Las fases del worker permiten diagnosticar una ejecución posterior sin registrar contenido. El defecto de presupuesto está confirmado localmente; la fase histórica exacta de los trabajos caducados no se ha confirmado con logs operativos.
