# Verificación

Fecha: 2026-12-23. Entorno local con Supabase y proveedor simulados. No se llamó
a OpenAI ni se aplicó la migración en Supabase remoto.

## Comandos

| Comando | Resultado |
|---|---|
| `npx tsc -p tsconfig.json --noEmit` (apps/web) | sin errores, incluye la función Netlify nueva |
| `npm run test:slide-template-import` | 65 pasan, 0 fallan |
| `npm run test:coverage-gaps` | 0 fallan |
| `npm run test:auth-bridge`, `test:course-delivery`, `test:remotion`, `test:slide-source-refs` | 0 fallan |
| `npm run lint` | 0 errores, 0 diferencias con la línea base |
| `npm run architecture:cycles` | 0 ciclos |
| `npm run db:migrations:check` | aprobado (244 archivos SQL) |

## Qué cubre `slide-template-ai-design.test.ts`

- El contrato contiene las etiquetas reales del sanitizador y los propósitos.
- El HTML del contrato se convierte en un diseño con propósitos y roles
  declarados; el texto no declarado queda como decoración y el marcado se retira.
- Scripts, imágenes externas, falta de cierre o de título producen problemas
  accionables.
- La referencia para rediseñar conserva roles y máximos y vuelve a validarse.
- Reparación: JSON inválido y luego script, antes de un HTML válido (3 intentos,
  con correcciones en el prompt).
- Fallo final con los problemas del último intento.
- Dos instrucciones dan CSS distinto, y el rediseño recibe el HTML anterior.
- El trabajo:
  - se registra y se despacha;
  - rechaza uno simultáneo, un rol sin permiso y otra organización;
  - al completarse guarda la revisión 1 sin la instrucción;
  - un despacho obsoleto no actúa;
  - guardar con selección conserva la procedencia;
  - el rediseño crea la revisión 2;
  - sin proveedor, o con un diseño inválido, registra FAILED con problemas;
  - un PENDING antiguo se proyecta como fallido.
- Las opciones no combinan `aiDesign` con una base.

La primera ejecución detectó un defecto: el registro DONE o FAILED incluía un
campo ajeno al esquema estricto y no se reconocía. Se corrigió antes de entregar.

## Pendiente

- Aplicar `20261223120000_seed_slide_template_design_agent.sql`.
- Probar con proveedor real dos instrucciones contrastantes. El tiempo de
  generación y la calidad visual no se han medido; el plazo del cliente OpenAI
  es de 240 s por intento.
- `npm run verify:pr` completo no se ejecutó.
