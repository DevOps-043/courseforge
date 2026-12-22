# Verificación local

Fecha 2026-12-22. Base `d2dfdf5b` en el checkout principal.

- `npm run verify:pr` terminó con código 0 y completó el arnés y la compuerta de producto.
- `npm run typecheck` terminó con código 0.
- `npm run test:remotion --workspace=apps/web` terminó con código 0. Verifica
  los dos motores enviados a HeyGen simulado, Avatar IV por defecto, tarifas,
  unidades de saldo y duración de voz reutilizada.
- `npm run test:auth-bridge --workspace=apps/web` terminó con código 0.
  Pasaron 15 pruebas de contrato y 692 pruebas HTTP y de autoridad. El caso
  de Avatar 6 Turbo verifica envío y rechazo antes del proveedor cuando el
  catálogo declara incompatibilidad.
- `npm run test:hyperframes --workspace=apps/web` terminó con código 0.
- `npm run compliance:verify` generó el SBOM y falló al comparar el hash de la
  licencia de RNNoise convertida a CRLF por el checkout de Windows. Se comprobó
  que el blob versionado tiene el hash esperado. El verificador pasó en una
  copia temporal con el blob exacto y los archivos versionados de cumplimiento.
  Se retiró el SBOM temporalmente regenerado del diff.

Las pruebas usan respuestas simuladas. La disponibilidad para los avatares de
la cuenta destino, la revisión visual y los cargos reales quedan por verificar.
