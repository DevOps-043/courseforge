## Contexto

Los tres flujos de avatar usan `POST /v3/videos`. El motor se envía como
`engine.type`. El catálogo persiste los motores declarados por cada look.

## Decisiones

- Compartir tipos, valores y opciones. Usar 1080p para ambos motores nuevos
  en esta entrega. Mantener los modos y resoluciones existentes para IV y V.
- Mantener el envío de locución previa con Starfish en cursos y la entrada
  de guion en generación independiente.
- Compartir la tabla USD/créditos entre cotización y saldo. Conservar el
  margen del 10 % en el control de saldo y la estimación por palabras cuando
  no se conoce la duración.
- Comprobar compatibilidad con la información disponible del catálogo. Los
  registros históricos sin lista de motores conservan la decisión del proveedor.
- Usar la API y los workers existentes sin migraciones. Los trabajos y medios
  ya generados se conservan.

## Fuente

Tarifas API self-serve, nivel estándar, publicadas el 15 de diciembre de 2026.
[Tarifas HeyGen](https://help.heygen.com/en/articles/10060327-heygen-api-pricing-credits-explained).
