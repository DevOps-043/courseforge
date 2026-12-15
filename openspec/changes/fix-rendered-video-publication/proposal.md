# Conectar la verificación de MP4 al despliegue web

## Why

El MP4 cloud del caso tiene una referencia única de Storage, pero carece de
checksum y método de integridad. Su trabajo está PENDING con cero intentos.
Solo existía un consumidor independiente en apps/api, sin consumidor de esta
cola dentro del despliegue Netlify.

## What Changes

- Conectar la cola existente a un dispatcher programado y un background firmado.
- Reutilizar verificador, RPC, lease y reintentos actuales, con cancelación
  antes del límite background y habilitación explícita existente.
- Probar la transición de MP4 pendiente a verificado y compatibilidad de los
  proveedores existentes. Conservar todas las restricciones del publicador.

## Impact

Worker de integridad y funciones Netlify. Sin migraciones, cambios de QA,
publicaciones, despliegues ni reparación de datos en esta sesión.
