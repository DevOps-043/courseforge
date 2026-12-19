## Decisions

El backend resuelve los IDs de modelos antes de iniciar nuevas llamadas. Los IDs anteriores de otros proveedores se convierten a los valores de OpenAI de la capacidad correspondiente. Los modelos OpenAI vigentes para su fase se conservan. Los selectores solo permiten guardar modelos compatibles con la capacidad de texto o imagen.

Responses mantiene los contratos de JSON, búsqueda y lectura de referencias. Las citas web se toman de las anotaciones. Los agentes que crean o revisan propuestas siguen usando los mismos validadores, límites y controles de autoridad. Los clientes existentes aún pueden leer modelos y proveedores históricos en telemetría, auditoría y versiones de producción.

El catálogo general de texto se basa en los [modelos insignia de OpenAI](https://developers.openai.com/api/docs/models). Al leer los ajustes y al iniciar llamadas de texto, Luna, Terra y Sol de GPT-5.6 pasan a su versión vigente y Astra 6.2 pasa a Astra 6.3. Los demás IDs retirados usan los valores por defecto. Esta resolución no reescribe registros históricos. Terra 6.1 y Sol 6.2 son los valores por defecto del principal y el respaldo. El nivel mínimo guardado se envía como `low` en las solicitudes de GPT-6 que configuran el razonamiento.
