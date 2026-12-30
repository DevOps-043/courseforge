# Avisos persistentes de errores de flujo

Estado: base compartida de Fase 1; ningún flujo de negocio integrado. La migración
de Creación/Base requiere revisión de Fase 2. El Toaster de Sonner conserva su
implementación y los consumidores existentes.

## Contrato y rachas

La API vive en `apps/web/src/shared/notifications/`. `WorkflowFailure` contiene
flow, operation, kind (`failure` o `unconfirmed`), message de texto, resource
con type/id/title, reference y attempt opcionales. No existe validation en v1:
las validaciones permanecen junto al campo. El consumidor proyecta un mensaje
seguro; no pasa objetos Error, trazas, secretos, HTML enriquecido ni respuestas
crudas de proveedores. React muestra las etiquetas como texto literal.

La clave es la tupla flow + operation + resource.type + resource.id, codificada
sin ambigüedad. Nunca usa el mensaje ni el título. Dos cursos con el mismo texto
tienen tarjetas y cierres independientes. Un attempt distinto inicia una nueva
racha para la misma clave, sustituyendo la tarjeta anterior con contador uno.
No se conservan en paralelo los intentos anteriores de esa clave.

`reportWorkflowFailure(aviso, contextoSellado)` crea una tarjeta, incrementa ×N
si sigue activa o suprime la emisión si la racha está cerrada. Devuelve la clave,
o null si el contexto no está vigente o el contrato de texto es inválido.
`dismissWorkflowNotice(clave)` y `dismissAllWorkflowNotices()` cierran rachas;
no cancelan operaciones ni detienen sondeos. No hay temporizadores ni límite de
capacidad que descarte avisos. La lista tiene scroll dentro del viewport.

`resolveWorkflowOccurrence(clave)` termina la racha tras el éxito. Para operaciones
asíncronas se deben pasar también el contexto sellado y, cuando exista, attempt:
`resolveWorkflowOccurrence(clave, contextoSellado, attempt)`. Así una respuesta
tardía no resuelve una ocurrencia de otro contexto o intento. Un fallo posterior
al éxito puede avisar aunque su texto sea idéntico.

El tipo unconfirmed usa siempre la redacción neutral compartida, incluso si el
llamador suministra otro mensaje: «No pudimos confirmar el resultado. Consulta el
estado antes de repetir la operación.». No afirma fallo, cancelación ni autoriza
repetir una operación cuyo efecto sea desconocido. La referencia solo se muestra
si ya existe y está destinada al usuario; no se fabrican IDs de solicitud.

## Identidad verificada y ciclo de vida

`WorkflowIdentityBoundary` recibe exclusivamente userId y organizationId desde
el servidor. Los layouts `[empresaSlug]/admin`, `[empresaSlug]/architect` y
`[empresaSlug]/builder` usan tenant.userId y tenant.organizationId de su resolución
existente. Los layouts globales admin, architect y builder usan su usuario
autenticado y `resolveWorkflowLayoutOrganization`: lee cf_active_org con cookies()
y la valida con resolveTenantContextByOrganizationId, comprobando el usuario.
Ausencia, falta de acceso o indisponibilidad devuelve organizationId=null sin
romper el layout. Null es una identidad válida y distinta de una organización.
Los tratamientos existentes de TenantContextLookupError se conservan.

Platform queda fuera de v1 porque no es uno de los seis espacios de trabajo
autorizados. No se modifica Auth Bridge, organización activa, cookies, sesión,
organizationStore ni OrganizationSwitcher. Esta frontera aísla presentación;
no concede permisos ni reemplaza la autorización de cada operación en servidor.

El registro de montajes conserva los avisos al navegar admin↔architect con la
misma identidad. Sin ninguna frontera montada, el panel se oculta, rechaza
reportes y conserva las rachas en memoria. Volver con la misma identidad restaura
el estado sin anunciarlo como nuevo. Cambiar usuario u organización elimina las
rachas antes de mostrarlas; una frontera vieja aún montada no restaura su tenant.
Una generación evita aceptar respuestas antiguas incluso en la secuencia A→B→A.
Al recargar se pierde todo el estado; no hay persistencia ni almacenamiento local.
Los snapshots SSR son vacíos y estables.

## Integración futura de consumidores

Sellar `getWorkflowIdentitySnapshot()` al iniciar la operación. Reportar desde
el catch o rama de resultado fallido, con los datos del recurso capturados al
inicio. Resolver la clave en el éxito, aunque no hubiera tarjeta abierta.
No observar un estado de error con useEffect para producir reportes.

```ts
const context = getWorkflowIdentitySnapshot();
const occurrence = {
  flow: 'Creación', operation: 'Guardar base',
  resource: { type: 'curso', id: course.id, title: course.title },
  attempt: attemptId,
};
const key = workflowOccurrenceKey(occurrence);
try {
  await guardarBase(); // Adaptar al contrato real del dominio.
  resolveWorkflowOccurrence(key, context, attemptId);
} catch {
  reportWorkflowFailure({
    ...occurrence, kind: 'failure', message: 'No se pudo guardar el borrador.',
  }, context);
}
```

El ejemplo no determina si una excepción acredita un fallo: cada integración
debe revisar su contrato. Si el resultado es incierto, usar unconfirmed y consultar
su estado antes de ofrecer un reintento. No duplicar el mismo error en Sonner.
Éxito, información y carga mantienen su semántica existente. Para sondeos, una
tarjeta por racha, reiniciada con el éxito; si el reportador recibe cada fallo,
incrementa el contador sin emitir otra alta accesible. La mitigación de Sonner de
Entrega 0 sigue avisando una vez por racha con useRef e id estable del recurso.
No cambiar intervalos o condiciones de sondeo al integrar esta presentación.

## Panel, capas y accesibilidad

`WorkflowNotifications` se monta una vez junto a GlobalToaster en providers.tsx.
Sin identidad ni reportes no aparece el panel. Cada tarjeta presenta flujo,
operación, título, mensaje, referencia opcional, contador y cierre. Error y
Resultado sin confirmar se distinguen por texto, icono y color basado en tokens
engine. Los IDs internos solo identifican ocurrencias; no se muestran.

El panel usa popover manual y portal al diálogo modal abierto más recientemente.
El observador registra beforetoggle/toggle en captura, comprueba :modal, conexión
y open, y trata cierre y eliminación del anfitrión. La secuencia de apertura
prevalece sobre el orden del DOM. Se desconectan eventos y MutationObserver al
desmontar. Si ya existen modales antes de montar el panel, el foco ayuda a elegir
el inicial; no se puede reconstruir una historia de apertura anterior no observada.
En la aplicación el panel global se monta antes de abrir diálogos de los flujos.

Hay una sola región aria-live polite, con anuncios por adición; los incrementos,
cierres y cambios de anfitrión no reinsertan anuncios viejos. La región acompaña
al modal para quedar fuera del contenido inert. No hay role=alert por tarjeta ni
autofoco. Los botones tienen nombres accesibles y cierre por teclado. Las pruebas
automatizadas verifican DOM y foco; no acreditan la locución de un lector de
pantalla real. Esta revisión asistiva sigue pendiente antes de aceptar el piloto.

## Verificación y alcance

`npm run test:workflow-errors` compila con tsc y ejecuta node --test, sin Jest ni
Vitest; está incluido en verify y, por extensión, verify:pr y CI. La fixture de
Chrome vive en `apps/web/tools/qa/workflow-errors.smoke.mjs`, sin rutas de producto
ni proveedores. Usa esbuild instalado y Playwright de QA: definir
WORKFLOW_ERRORS_PLAYWRIGHT con la carpeta del paquete cuando no esté resoluble
desde el proyecto. CHROME_PATH permite elegir Chrome instalado. CI instala el
paquete de QA en .tmp con versión fija, sin añadir dependencias de producto.

Las evidencias y limitaciones están en el
[informe de Fase 1](../../openspec/changes/visible-workflow-errors/reports/phase-1-delivery.md).
La divergencia preexistente entre organizationStore y el tenant de ruta se registra
en el [informe de identidad](../../openspec/changes/visible-workflow-errors/reports/phase-1-identity-stop.md).
Para retirar esta base, revertir los commits de la fase en orden inverso tras
revisar dependencias futuras; no hay migración de datos ni efecto remoto asociado.
