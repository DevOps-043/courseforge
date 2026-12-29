# Estándar frontend SofLIA: análisis de Hub, Academy y CourseForge

Estado: diagnóstico previo a la implementación, conservado como evidencia. Fecha: 2026-12-29.
Alcance del informe original: identidad visual y primitives de interfaz.

Actualización: la adopción solicitada se implementa en el
[estándar frontend de CourseForge](../standards/frontend-design-system.md).
Este informe conserva el diagnóstico previo; el estándar documenta la cobertura actual.

## Resultado

Los tres productos ya comparten una identidad reconocible: navy `#0A2540`,
aqua `#00D4B3`, superficies claras/oscuras y las familias Newsreader, Inter Tight
e IBM Plex Sans. CourseForge ya incorpora esa base en `engine-design-system.css`.
La oportunidad es consolidar sus roles y componentes, sin iniciar un rediseño.

Se propone usar **la implementación actual de CourseForge como punto de integración**,
la tipografía y distribución local de fuentes de Academy como referencia y las
primitives sencillas de Hub como referencia de composición. Reutilizar patrones
no implica copiar completos sus estilos globales o paquetes React.

Las tablas distinguen hechos observados y decisiones propuestas. Esta auditoría
no convierte sus recomendaciones en reglas aprobadas ni certifica accesibilidad.

## Método y cobertura

Se inspeccionaron tokens, orden de imports CSS, carga de fuentes, configuración
Tailwind, componentes compartidos y consumidores representativos. Los tres
worktrees estaban limpios al iniciar. Referencias Git inspeccionadas:

| Repositorio | HEAD | Evidencia principal |
| --- | --- | --- |
| SofLIA-HUB | `63cf3d78` | H1–H7 |
| SofLIA-Learning, cuyo layout identifica el producto como SofLIA Academy | `44d302a37` | A1–A8 |
| courseforge | `f087acb3` | C1–C8 |

La revisión es estática y focalizada; no es un inventario de cada pantalla.
No se iniciaron aplicaciones, sesiones autenticadas ni operaciones remotas.
Los valores en rem se convierten aquí suponiendo una raíz de 16 px, sin fijarla
como restricción para el usuario. No se verificaron estilos computados en navegador.

## Comparación de patrones existentes

| Área | Hub: observado | Academy: observado | CourseForge: observado | Propuesta para CourseForge |
| --- | --- | --- | --- | --- |
| Display | Token Newsreader; uso localizado, no regla general para todos los títulos | Newsreader en h1–h6; h1/h2 peso 300 y h3–h6 400 | Newsreader en h1/h2, peso 300 | Newsreader para títulos de página/sección; Inter Tight para títulos de controles y paneles densos |
| Interfaz | Inter Tight en body; alias Tailwind `font-sans` aún apunta a Inter | Inter Tight; controles forzados por CSS global | Inter Tight en body y controles | Un solo rol UI, evitando que `font-sans` cambie de familia |
| Etiquetas/datos | Token IBM Plex Sans, uso específico en estilos | IBM Plex Sans en labels, datos y tablas | IBM Plex Sans en labels, th y utilidades | IBM Plex Sans 500 para labels y 400/500 para metadata |
| Fuentes | Import CSS de Google Fonts en tiempo de uso | `next/font/local`, TTF y licencias versionadas | `next/font/google` | Adoptar distribución local siguiendo el precedente de Academy, conservando licencias |
| Acción principal | Claro navy/blanco; oscuro aqua/navy | Button compartido navy/blanco y dark aqua/navy | `.engine-button--primary`: navy en claro, aqua en oscuro | Conservar comportamiento por tema |
| Colores de estado | Success, warning, danger | Success, warning, error, info | Success, warning, danger, info | Unificar nombres semánticos y separar fondo de estado de texto de estado |
| Campos de texto | TextField y TextArea: radio 12 px, texto 14 px, foco y label | TextInput de auth: radio 12 px, icono 20 px, error visual y movimiento al foco | `.engine-field input`: radio 14,4 px, alto mínimo 45,6 px, texto 12,16 px | Campo común de 44–48 px, texto 14–16 px, error/ayuda asociados |
| Botones | Variantes primary, secondary, ghost, danger; loading integrado | Variantes CVA; tamaños 40/48/56 px; ripple y varios efectos | CSS `.engine-button` de 44 px y Button React azul genérico | Unificar API React sobre tokens y apariencia engine existentes |
| Selectores | SelectDropdown con teclado, typeahead y portal | Existen controles por feature; no se encontró Select exportado por `packages/ui/src` | EngineSelect standard/compact; PremiumSelect lo adapta | Mantener EngineSelect, no introducir otro selector |
| Tarjetas | Radio real 20 px, padding real 20 px; comentario menciona otros valores | Card con slots; padding 16/24/32 px y variantes animadas | Superficies engine y estilos por pantalla | Slots composables, radio 20 px, padding 24 px estándar o 16 px denso |
| Badges | Tonos neutral/accent/success/warning/danger, 11 px | Variantes default/outline/gradient/secondary/destructive | Estilos de estados distribuidos | Badge de estado con texto legible y sin interacción implícita |
| Iconos | SVG locales, viewBox 24, trazo 1,65 y planos de baja opacidad | Lucide; wrapper Icon con trazo 2,5; también dependencia Heroicons | Lucide en controles y pantallas | Lucide como catálogo funcional local; tamaños y trazo explícitos |
| Movimiento | Iconografía animada y reglas reducidas en estilos específicos | Button/Card con desplazamiento, brillo, ripple y duraciones diversas | Microinteracción 180 ms; entrada 480 ms y regla global de movimiento reducido | 150–200 ms en controles, 250–350 ms en entradas; evitar efectos repetitivos en trabajo denso |

Fuentes: H1–H7, A1–A8 y C1–C7. Los tamaños propuestos no son una escala ya
unificada entre los productos.

## Paleta y contrato semántico propuestos

La marca y la función deben ser conceptos distintos: el aqua de marca permanece
estable; el color de la acción cambia con el tema. Conservar los nombres
`--engine-*` en CourseForge y documentar equivalencias evita otra capa paralela
de variables sin consumidores.

| Rol | Claro propuesto | Oscuro propuesto | Situación actual en CourseForge |
| --- | --- | --- | --- |
| Marca navy | `#0A2540` | `#0A2540` | `--engine-primary`, coincide |
| Marca aqua | `#00D4B3` | `#00D4B3` | `--engine-accent`, coincide |
| Acción | `#0A2540` | `#00D4B3` | `--engine-action`, coincide |
| Texto sobre acción | `#FFFFFF` | `#0A2540` | Actualmente `#F8FAFC` / `#052019`; normalización propuesta |
| Canvas | `#F5F8FB` | `#0F1419` | `--engine-canvas`, coincide |
| Superficie sólida | `#FFFFFF` | `#1A2026` | `--engine-surface-solid`, coincide; conservar variante propia del producto |
| Superficie secundaria | `#F1F5F9` | `#141A20` | `--engine-surface-soft`, coincide |
| Texto principal | `#1E293B` | `#F8FAFC` | `--engine-text`, coincide |
| Texto secundario | `#64748B` | `#9AABB8` | `--engine-text-muted`, coincide |
| Borde decorativo | navy al 11% | blanco al 9,5% | `--engine-border`, coincide; no garantiza identificación de controles |
| Success / warning / danger / info base | `#10B981` / `#F59E0B` / `#EF4444` / `#3B82F6` | Iguales | Tokens existentes; no asumir que sirven como texto sobre cualquier fondo |

Los productos pueden conservar superficies diferentes: Hub usa canvas claro
`#F9FAFB`, Academy `#F8FAFC` y CourseForge `#F5F8FB`. Eso no impide un estándar
si los roles, las interacciones y los componentes permanecen coherentes.

### Colisiones que deben evitarse

- `primary`: en Hub también representa texto y cambia a blanco en oscuro;
  en Academy representa navy fijo; en CourseForge `--engine-primary` es navy,
  pero `--color-primary` en `globals.css` se conecta al aqua.
- `secondary`: Hub lo usa para texto secundario; Academy para violeta
  `#8B5CF6`; el alias Tailwind de CourseForge lo conecta al navy.
- `accent`: Hub lo hace navy en claro y aqua en oscuro; Academy y CourseForge
  conservan aqua como marca y resuelven las acciones de otra forma.

Por ello, no trasladar clases como `text-secondary` o `bg-primary` sin mapear
primero su función. Para una futura biblioteca común, definir roles neutrales
como marca, acción, texto, superficie y estado, con adaptadores por aplicación.

### Contraste medido

Se calcularon luminancia relativa sRGB y razón `(Lmayor + 0,05) / (Lmenor + 0,05)`
con Node sobre colores opacos. Son cálculos de pares de tokens, no mediciones de
pantallas completas. Las transparencias requieren componer el fondo efectivo.

| Texto / fondo | Razón aproximada | Consecuencia para la propuesta |
| --- | --- | --- |
| Navy / blanco | 15,54:1 | Combinación adecuada para texto normal |
| Navy / aqua | 8,19:1 | Conservar para la acción oscura |
| Blanco / aqua | 1,90:1 | Evitar para etiquetas de botones |
| Aqua / blanco | 1,90:1 | Evitar como texto o único indicador esencial |
| `#009987` / blanco | 3,56:1 | El aqua fuerte existente tampoco basta para texto normal |
| `#64748B` / blanco | 4,76:1 | Adecuado en este par; revisar cada fondo efectivo |
| Danger base / blanco | 3,76:1 | Crear o elegir tono de texto más oscuro para errores pequeños |
| Warning base / blanco | 2,15:1 | No usar ámbar base como texto de alerta sobre blanco |
| Success base / blanco | 2,54:1 | No usar verde base como texto de estado sobre blanco |
| `#9AABB8` / `#1A2026` | 6,95:1 | Adecuado para metadata en esta superficie oscura |

Referencia: [WCAG 2.2, contraste de texto](https://www.w3.org/WAI/WCAG22/Understanding/contrast-minimum.html)
requiere 4,5:1 para texto normal y 3:1 para texto grande, con excepciones definidas.
La [identificación visual esencial de controles y estados](https://www.w3.org/WAI/WCAG22/Understanding/non-text-contrast.html)
requiere 3:1 frente a colores adyacentes cuando aplica. Un borde decorativo no
tiene que cumplir el mismo propósito que el borde necesario para reconocer un input.

## Tipografía, geometría e iconografía propuestas

| Uso | Familia | Tamaño / interlineado propuestos | Peso |
| --- | --- | --- | --- |
| Título de página | Newsreader | 32–48 / 1,1 | 300 o 400 |
| Título de sección | Newsreader | 24–32 / 1,2 | 400 |
| Título de panel o tarjeta operativa | Inter Tight | 16–20 / 1,3 | 600 |
| Texto y formularios | Inter Tight | 14–16 / 1,5 | 400 |
| Botón | Inter Tight | 14 / 1,25 | 500 o 600 |
| Label | IBM Plex Sans | 12–14 / 1,4 | 500 |
| Metadata / tabla | IBM Plex Sans | 12–14 / 1,4 | 400 o 500 |
| Código / tiempo técnico | Monoespaciada del sistema | 12–14 / 1,5 | 400 |

Propuesta de espacio: escala de 4 px con valores 4, 8, 12, 16, 24, 32 y 48 px.
Usar 8 px entre icono y texto; 8 px entre label y control; 16–24 px entre campos;
24–32 px entre grupos. Radios: 8 px en controles compactos, 12 px estándar,
20 px en tarjetas y 24 px en diálogos; pills sólo para estados/tags.
Estos valores simplifican las diferencias actuales, no describen una migración aplicada.

Controles estándar de al menos 44 px de alto, 48 px en formularios táctiles;
variante compacta de 32–36 px en inspectores de escritorio. Propuesta de producto:
texto de 16 px en inputs móviles y evitar etiquetas por debajo de 12 px.
WCAG no impone ese tamaño de fuente. Su criterio de
[tamaño mínimo del objetivo](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html)
establece 24 × 24 CSS px, con excepciones; 44 px es una preferencia de esta propuesta.

Para CourseForge, utilizar Lucide mediante imports explícitos; iconos de 16 px
en controles compactos, 20 px estándar y 24 px en cabeceras. Proponer trazo 1,75
como normalización futura, usando `currentColor`. El Hub conserva una expresión
propia con siluetas y planos: reservarla para piezas de identidad que se decida
compartir explícitamente. No hay una única biblioteca de iconos común hoy.
SVG decorativos con `aria-hidden`; el botón aporta el nombre accesible. Logos
de proveedores y marca mantienen sus recursos originales y no sustituyen iconos de acción.

## Primitives a consolidar en CourseForge

| Componente | Referencia útil | Contrato propuesto | Tratamiento |
| --- | --- | --- | --- |
| Button / IconButton | H3 y C1 | primary, secondary, ghost, danger; standard/compact; loading, disabled, icono y nombre accesible | Adaptar el Button React actual al sistema engine, tras revisar consumidores |
| TextField / TextArea | H4 y A5 | id estable, label, descripción, error, required, disabled, icono; asociación con `aria-describedby` y `aria-invalid` | Crear primitive local basada en tokens; no copiar auth de Academy completo |
| Select | H5 y C4 | Conservar valor/opciones, grupos, deshabilitados, teclado, typeahead, Escape, foco y overlay | Reutilizar EngineSelect; revisar tamaño y error/ayuda en su API |
| Card | H6 y A6 | Header, Content y Footer; padding y estado seleccionado | Adaptar composición sin hover decorativo que sugiera clic donde no lo hay |
| Badge / Alert | H6 y A6 | neutral, info, success, warning, danger; texto más icono cuando aporte | Crear estilos semánticos con tonos de texto verificados |
| Dialog | C5 | Título, descripción, cuerpo, footer, cierre y retorno de foco | Reutilizar EngineDialog y verificar interacción con selectores |
| FieldHelp / HelpTooltip | C8 | Ayuda accesible por teclado y contenido asociado al control | Mantener componentes existentes, comprobar consistencia visual |
| Estado de carga/vacío/error | Patrones de estados documentados en Hub | Mensaje contextual, progreso cuando se conoce, recuperación y acciones claras | Consolidar por necesidad de los flujos de creación y producción |

No se propone exponer `loading` o `error` sólo como apariencia: deben comunicar
estado accesible y evitar envíos duplicados. Formularios deben conservar sus
reglas de validación y autorización existentes.

## Hallazgos y prioridad de adopción

| Prioridad | Evidencia | Hallazgo | Acción propuesta |
| --- | --- | --- | --- |
| P1 | C1, C6 | Coexisten `.engine-button` y un Button React con `blue-600` y grises fijos; registro importa este último, aunque los consumidores pueden sobreescribir clases | Una sola primitive pública sobre tokens engine, conservando props nativas y consumidores |
| P1 | H1, A1, C1–C2 | Mismos nombres de color representan funciones diferentes | Documentar roles antes de compartir CSS o componentes |
| P1 | C1, C4 | Labels de `.engine-field` de 0,59 rem y de EngineSelect de 0,6 rem; texto de input de 0,76 rem | Elevar legibilidad y separar densidad compacta de formularios generales |
| P1 | C1 y cálculo de contraste | El foco global elimina outline y usa aqua al 17%; el token aqua sobre blanco ya tiene poco contraste | Verificar foco efectivo y proponer indicador sólido por tema; no afirmar incumplimiento de todas las pantallas sin medirlas |
| P1 | H4, A5 | TextField/TextArea de Hub no ofrecen error/ayuda propios; TextInput de auth de Academy muestra error sin asociarlo internamente al input por ARIA | Completar contrato accesible antes de reutilizar; props del consumidor pueden aportar asociaciones |
| P2 | A2, C3 | Academy ya distribuye fuentes localmente; CourseForge usa `next/font/google` | Evaluar migración local con licencias y coste de archivos; no implica descarga en cada visita de Next |
| P2 | A3, C7 | Academy usa React 18/Tailwind 3; CourseForge React 19/Tailwind 4 | No instalar directamente `@aprende-y-aplica/ui`: sus dependencias y peers fijan React 18 |
| P2 | C2, C7 | `tailwind.config.ts` contiene otra paleta histórica; entrada activa es Tailwind 4 con `@theme`, sin `@config` encontrado en CSS inspeccionado | Confirmar consumidores de configuración antes de retirar o adaptar; no asumir que ese archivo gobierna la paleta actual |
| P2 | H7 y H1 | Documentación de Hub describe Inter como familia única; código incorpora tres roles. Card comenta 16 px/p-6, pero renderiza 20 px/p-5 | Tomar el código como evidencia; registrar actualización documental separada en Hub |
| P3 | A4, A6, C1 | Efectos y duraciones difieren ampliamente | Normalizar interacciones, respetando movimiento reducido, sin copiar cascadas globales |

Las prioridades indican orden para la estandarización, no severidad de una
auditoría de seguridad ni defectos reproducidos visualmente.

## Secuencia de implementación propuesta

1. Adoptar contrato de roles, escala tipográfica y dos densidades. Abrir un cambio
   OpenSpec de implementación con estos criterios y una página de referencia.
2. Consolidar Button, TextField, TextArea, Card y Badge en la estructura UI local;
   reutilizar EngineSelect, EngineDialog y las ayudas existentes. Mantener fachadas
   donde sea necesario para los consumidores actuales.
3. Aplicar primero a una pantalla de creación de curso y a un inspector de producción:
   representan formulario general y espacio de trabajo denso. Validar ambos temas
   antes de ampliar a login, listados y otras áreas.
4. Verificar teclado, foco, errores asociados, loading, vacío, disabled, zoom al 200%,
   ancho de 320 px y movimiento reducido; medir contraste efectivo y realizar
   revisión visual. Ejecutar los comandos del proyecto que correspondan al cambio.
5. Cuando haya consumidores estables en al menos dos productos, evaluar paquete
   de tokens independiente de React y luego primitives compatibles. No introducir
   una dependencia entre repositorios locales ni sincronización mediante copias manuales.

La UI de la aplicación y el contenido generado son ámbitos distintos. No aplicar
reglas globales del estándar a diapositivas importadas, fuentes seleccionadas por
una organización, previews de vídeo o contenido editable de los cursos.
El branding por organización de Academy es evidencia de variabilidad, no una
autorización para sobreescribir toda la identidad de CourseForge.

## Fuentes locales

Las rutas H y A son relativas a la raíz del repositorio indicado. Se registran
como texto porque un enlace relativo que salga del repositorio no es portable.
Las referencias C enlazan archivos del repositorio receptor.

| ID | Repositorio | Archivo o conjunto inspeccionado |
| --- | --- | --- |
| H1 | SofLIA-HUB | `src/styles/theme-light.css`, `theme-dark.css`, `src/index.css` |
| H2 | SofLIA-HUB | `docs/standards/design-system.md`, `docs/ux/design-system.md` |
| H3 | SofLIA-HUB | `src/components/ui/Button.tsx` |
| H4 | SofLIA-HUB | `src/components/ui/TextField.tsx`, `TextArea.tsx` |
| H5 | SofLIA-HUB | `src/components/ui/SelectDropdown.tsx` |
| H6 | SofLIA-HUB | `src/components/ui/Card.tsx`, `Badge.tsx` |
| H7 | SofLIA-HUB | `src/components/ui/IconGlyph.tsx`, `HubGlyph.tsx`, `src/styles/project-workspace.css`, `tailwind.config.js`, `package.json` |
| A1 | SofLIA-Learning | `apps/web/src/core/theme/color-tokens.ts`, `apps/web/src/app/styles/globals/global-overrides-01.css`, `global-overrides-02.css`, `index.css` |
| A2 | SofLIA-Learning | `apps/web/src/app/root-fonts.ts`, `fonts/README.md`, `styles/globals/global-overrides-30-typography.css`, `layout.tsx` |
| A3 | SofLIA-Learning | `apps/web/package.json`, `apps/web/tailwind/colors.js`, `typography.js`, `layout.js`, `packages/ui/package.json` |
| A4 | SofLIA-Learning | `packages/ui/src/components/Button/Button.tsx` |
| A5 | SofLIA-Learning | `apps/web/src/features/auth/components/TextInput/TextInput.tsx` |
| A6 | SofLIA-Learning | `packages/ui/src/components/Card/Card.tsx`, `Badge/Badge.tsx`, `Icon/Icon.tsx` |
| A7 | SofLIA-Learning | `apps/web/src/core/theme/organization-branding-theme.ts` |
| A8 | SofLIA-Learning | `apps/web/src/features/business-panel/components/business-panel-sidebar/` |
| C1 | courseforge | [engine-design-system.css](../../apps/web/src/app/engine-design-system.css), [Button React](../../apps/web/src/shared/components/Button/Button.tsx) |
| C2 | courseforge | [globals.css](../../apps/web/src/app/globals.css), [tailwind.config.ts](../../apps/web/tailwind.config.ts) |
| C3 | courseforge | [root-fonts.ts](../../apps/web/src/app/root-fonts.ts), [layout.tsx](../../apps/web/src/app/layout.tsx) |
| C4 | courseforge | [EngineSelect](../../apps/web/src/components/ui/EngineSelect.tsx), [estilos](../../apps/web/src/components/ui/EngineSelect.module.css), [PremiumSelect](../../apps/web/src/shared/components/PremiumSelect.tsx), [diseño activo](../../openspec/changes/consistent-engine-selectors/design.md) |
| C5 | courseforge | [EngineDialog](../../apps/web/src/components/ui/EngineDialog.tsx) |
| C6 | courseforge | [Registro](../../apps/web/src/app/register/page.tsx), [listado de artefactos](../../apps/web/src/app/admin/artifacts/artifacts-redesign.module.css) |
| C7 | courseforge | [package.json web](../../apps/web/package.json), [PostCSS](../../apps/web/postcss.config.mjs) |
| C8 | courseforge | [FieldHelp](../../apps/web/src/components/ui/FieldHelp.tsx), [HelpTooltip](../../apps/web/src/components/ui/HelpTooltip.tsx) |

## Verificación y límites

- Ejecutado: lectura de código y configuraciones públicas de frontend, revisión de
  Git y cálculo de contraste de los pares opacos indicados mediante Node.
- No ejecutado: build, suites de producto, revisión visual de las aplicaciones,
  lector de pantalla o medición de estilos computados. Este cambio sólo documenta
  el análisis; no modifica dependencias, componentes ni contratos de producto.
- Ejecutado: `npm run docs:check`, exitoso, 790 documentos comprobados; revisión
  del diff documental y `git diff --check` sin errores de whitespace, incluyendo
  comprobación explícita del informe nuevo con `git diff --no-index --check`.
- Durante el análisis aparecieron cambios concurrentes ajenos en cuatro archivos
  del módulo de materiales. Se preservaron; la entrega propia comprende este
  informe y su enlace en `docs/README.md`.
- Pendiente para adopción: aprobación de los valores propuestos y validación de
  los componentes en contexto, especialmente foco, contraste sobre mezclas CSS y
  uso móvil. El código existente de referencia no garantiza accesibilidad por sí solo.
