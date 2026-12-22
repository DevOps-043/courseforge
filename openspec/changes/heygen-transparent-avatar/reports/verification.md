## Verificación local

| Comprobación | Resultado |
| --- | --- |
| `npm run typecheck` | Correcto. |
| `npm run lint` | 0 errores y 0 diferencias frente a la línea base. |
| `npm run test:remotion --workspace=apps/web` | Correcto. Incluye transferencia del formato, payload de clips, reglas de compatibilidad y rechazo de MP4 en ambos importadores. |
| `npm run test:hyperframes --workspace=apps/web` | Correcto. |
| `npm run docs:check` y `npm run openspec:validate` | Correctos. |
| `npm run verify:harness` | Correcto fuera del sandbox. La prueba del manifiesto temporal falló dentro del sandbox de Windows y pasó en la ejecución aislada y en el arnés completo fuera del sandbox. |
| WebM VP9 sintético | FFmpeg decodificó alfa 0 y 255 en las áreas de control. El compilador dejó el mismo WebM como medio de video en el HTML de preview y render para ambas variantes de avatar. |
| Regresión de automatización | Un perfil WebM deja pendiente la escena MP4 aun cuando la toma y la voz estén completas. Tras reemplazarla por WebM, el control vuelve a marcarla lista. La recuperación descarta el job MP4 de la revisión anterior. |
| Regresión de importación | El decodificador acepta un WebM VP9 con píxeles transparentes. Un WebM VP9 con pista alfa completamente opaca falla antes de almacenar, tanto para video completo como para clip. |

Chrome en modo headless se cerró antes de abrir DevTools por un fallo de
Crashpad. Queda pendiente la comprobación visual de los controles y del
montaje en el navegador. La comprobación local del HTML y la máscara usó
medios sintéticos. Queda por comprobar la generación y el render cloud con
una cuenta autorizada.
