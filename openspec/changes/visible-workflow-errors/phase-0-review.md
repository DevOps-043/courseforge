# Fase 0 — Revisión del prototipo de avisos

Estado: revisión documental completada; decisiones humanas pendientes. No se
implementa Fase 1. Referencia revisada: `prototype/workflow-errors`, commit
`8e295cfa`. La rama activa solo incorpora Entrega 0 y mitigaciones de spam.

## Método y resultados comprobados

Se leyeron con git show los archivos del prototipo, sus consumidores y pruebas,
sin copiarlos a la rama activa. Se contaron referencias con git grep y se
ejecutaron las funciones TypeScript reales mediante transpilación y fronteras
simuladas. No hubo red ni proveedores reales en esas comprobaciones.

- Hay 74 llamadas a useWorkflowError, excluida su declaración; además hay seis
  llamadas al hook plural useWorkflowErrors. No son errores distintos.
- El store devuelve el mismo id para dos emisiones con contexto/texto idénticos.
- El hook singular no reporta de nuevo el mismo estado retenido después de cerrar
  su tarjeta. Si se introduce null y luego el mismo error, sí lo reporta.
- sourceErrorMessage reabre el mensaje si se invoca otra vez después del cierre.
- createFlowToast.error con opciones usa Sonner y deja vacío el store del panel.

Son propiedades verificadas del código, no incidentes de producción ni aceptación
del contrato futuro. Las rutas de la tabla son rutas dentro de la rama del
prototipo; esos módulos del panel no existen en la rama activa.

## Revisión, decisiones técnicas y pruebas propuestas

| Punto y evidencia | Qué se reutiliza | Qué se ajusta o descarta | Casos de prueba propuestos |
| --- | --- | --- | --- |
| **Identidad:** shared/notifications/workflow-errors.ts usa JSON.stringify([context, message]); no recibe recurso, operación o intento. La colisión quedó comprobada. | Un registro central de avisos. | Descartar esa identidad; separar identidad de ocurrencia y agrupación. | Mismo texto en dos cursos, operaciones e intentos; no mezclar su cierre. |
| **74 espejos de estado:** use-workflow-error.ts depende de context/message. Un texto retenido no genera un evento nuevo. No afecta a todo reintento: si se limpia el estado y se renderiza esa transición, sí puede volver a avisar. | Ayuda local y localización de los puntos de fallo. | Descartar la migración masiva por useEffect. Reportar en catch/rama de error; cualquier excepción requiere justificación individual. | Fallo, cierre y nuevo intento con el mismo texto; con/sin limpieza intermedia y con actualizaciones agrupadas. |
| **Validaciones:** SyllabusDocumentUploader y otros controles guardan validaciones en el error local reflejado por el hook. | Validaciones y mensajes existentes. | Clasificar campo inválido frente a fallo operativo; no crear tarjetas por cada pulsación. | Archivo inválido y submit incompleto; ayuda local más un resumen global solo cuando corresponda. |
| **Rachas/reapertura:** cerrar elimina el id del store. createFlowToast.error puede volver a reportarlo en cada catch de sondeo, como fetchCurationData del prototipo. | La mitigación aprobada de Entrega 0. | No confundir cierre con recuperación. Reiniciar la guarda con consulta correcta y mantener id del recurso. | Tres fallos, cierre y más fallos: no reaparece. Éxito y fallo posterior con el mismo texto: sí avisa. |
| **sourceErrorMessage:** reportador directo sin ocurrencia; se comprobó la reapertura al invocarlo de nuevo tras cerrar. La biblioteca concreta no lo llama cada 5 s: su intervalo usa catch(() => undefined); el helper aparece en la carga inicial y acciones/eventos. | Reportar solo en ramas de fallo de estados mixtos. | No documentar un bucle que no existe en ese llamador. Sustituir el helper por eventos con contrato al migrar el flujo. | Evento repetido frente a intento nuevo; comprobar llamadores y no solo el nombre del helper. |
| **Hook plural:** compara un Set de textos y evita reemitir listas equivalentes; no aporta curso/intento y pierde memoria al desmontar. | La comparación de transiciones como concepto. | No aceptar ese hook como contrato de ocurrencias ni trasladarlo por defecto. | Lote parcial, mismo texto en dos escenas/cursos, remount y nueva ocurrencia. |
| **Identidad/limpieza:** WorkflowNotifications solo limpia al navegar a login/register; no observa logout sin esa ruta o cambio de usuario/organización. | Estado en memoria, sin persistencia remota. | Limpiar/aislar por contexto de identidad autorizado y rechazar respuestas tardías del contexto anterior. | Logout sin navegación, cambio de organización y respuesta atrasada de la organización anterior. |
| **Etiquetas/duplicación:** DeleteConfirmationModal usa «Creación de cursos». SyllabusViewer conserva saveError local y tarjeta global. Son etiquetas incorrectas y duplicación de superficies/anuncios; no implica siempre dos tarjetas globales. | Mensajes útiles junto al control. | Flujo/operación/recurso correctos; un evento global por ocurrencia y anuncios coordinados con la ayuda local. | Error de eliminación identificado como tal; sin doble anuncio del mismo fallo. |
| **Accesibilidad:** cada tarjeta persistente tiene role=alert; la región no discrimina para anunciar solo novedades. No se afirma que todo lector relea cada rerender. | Región y botones de cierre etiquetados. | Una región aria-live para lo nuevo y una lista persistente navegable; acordar urgencia polite/assertive. | Alta anunciada una vez; cierre, reordenación y snapshot equivalente sin anuncios repetidos. Teclado y foco. |
| **Dos mecanismos:** createFlowToast.error lleva texto simple al panel, pero opciones/contenido enriquecido a Sonner; comprobado con la fachada real. | Sonner para éxito, información y carga. | Descartar el escape. Todo error habilitado debe acabar en el mismo panel. | Error con descripción/opciones/código de proveedor sin un segundo mecanismo ni HTML ejecutable. |
| **Store/React:** snapshots y suscripción con useSyncExternalStore; snapshot SSR vacío estable. | Store pequeño y suscripción React. | Contrato, aislamiento y capacidad; no copiar la API basada en texto. | SSR/hidratación, suscriptores, cierres concurrentes, identidad y acumulación. |
| **Portal/modal:** sigue dialog:modal, valida conexión/apertura, usa popover manual y desconecta observer. El último dialog en orden DOM no demuestra cuál se abrió el último. | Portal y popover manual como candidatos técnicos. | Validar capas, múltiples diálogos, eliminación del host y compatibilidad. | Dos modales abiertos en orden distinto al DOM; cierre del host y error posterior con controles habilitados. |
| **CSS/texto:** tokens engine, altura del viewport, scroll y foco; mensajes como texto React. | Tokens y texto sin HTML del proveedor. | Diseño aceptado, capacidad y proyección segura de errores; no serializar trazas u objetos privados. | 320/1280 px, claro/oscuro, mensajes largos y etiquetas HTML tratadas literalmente. |
| **Pruebas/gate:** las pruebas del prototipo validan su identidad por texto y añadían un script a verify. | Casos de UI como punto de partida. | No importar ese script ni añadir test:workflow-errors a verify antes de cubrir el contrato aceptado. | Recursos, intentos, rachas, identidad, cierre, anuncios y ruta única de error; aceptación humana al terminar Fase 2. |

## Contratos P1

El [plan ajustado](implementation-plan.md) registra evidencias de servidor para
Base, Base documental, HeyGen, publicación, editor y render/cancelación. Existen
aceptación en cola, estados durables, conflictos y correlación en operaciones
concretas, pero no un discriminante uniforme de efecto desconocido. Se propone
redacción neutral para transporte/confirmación y cambios HTTP separados si fueran
necesarios. No se cambió ningún contrato en esta entrega.

## DECISIONES PENDIENTES

1. **Agrupación:** ocurrencias y lotes, resumen de repeticiones y límite de capacidad
   sin descartar silenciosamente errores no revisados.
2. **Cierre:** individual/grupal, recuperación y navegación. Cerrar no detiene ni
   reinicia un sondeo.
3. **Contexto del recurso:** título visible, IDs necesarios y propiedad de cada
   solicitud para curso, documento, escena o render.
4. **Limpieza por identidad:** eventos reales de logout, usuario y organización;
   cambio de curso dentro de la misma organización y respuestas tardías.
5. **Validaciones:** cuáles permanecen locales, cuándo hay resumen al continuar y
   cómo evitar anuncios duplicados con el campo.
6. **Migración/habilitación:** pasar de Entrega 0 a una ruta única, sin fallback a
   Sonner ni desplegar una convivencia parcial como solución final.
7. **Contratos insuficientes:** aceptar redacción neutral o autorizar discriminantes/
   recibos por separado. retryable no implica repetición segura.
8. **Aceptación humana:** responsable y evidencia del piloto; no continuar con
   HeyGen/Publicación hasta registrar aceptación al cerrar Fase 2.

## Propuesta de alcance para Fase 1

Solo después de acordar las decisiones anteriores: contrato de eventos, store por
identidad/recurso, región accesible, cola/cierre, anuncios de novedades y fixture
local. Reutilizar selectivamente store/portal/CSS con los ajustes documentados.
Probar rachas, recursos distintos, limpieza por identidad y diálogos. Sin integrar
HeyGen/Publicación, trasladar los 74 espejos de estado, modificar HTTP, ejecutar
acciones pagadas, persistir remotamente o desplegar. No se implementa en esta tarea.
