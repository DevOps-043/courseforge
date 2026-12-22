## Recuperación de tiempos de espera

El primer pedido de voz agotó los 120 segundos en producción. Para video
completo se usan partes de hasta 750 caracteres, con pausa natural cuando
sea posible. El checkpoint identifica el corte para reanudar los trabajos
anteriores. Un timeout confirmado localmente queda visible sin reenvío
automático del worker.

## Diseño

La selección masiva respeta escenas configuradas y eliminadas. El video completo divide la narración en límites de frase, guarda cada respuesta de voz en el trabajo y concatena el audio antes de pedir un único avatar. El control de duración se aplica al audio. La recuperación conserva las partes generadas en el checkpoint existente.
