# Tablero

El usuario pausó el objetivo exhaustivo y pidió una entrega funcional sin corregir
la deuda al 100 %. El corte .7.b.2.c.2 termina el arreglo de ajustes ya iniciado;
las demás unidades conservan su deuda pendiente y no continúan automáticamente.
Los cierres locales no equivalen a aceptación productiva ni cierre de TD-26.

El 2026-12-21 se autorizó retomar los hallazgos P1 por unidades verificables y
commits locales. La aceptación desplegada continúa pendiente de autorización.

| Unidad | Hallazgo | Responsable | Estado | HEAD base | Evidencia | Siguiente paso |
|---|---|---|---|---|---|---|
| F1.1 | TD-26 | Codex | cerrado | 37dcf7dc | reports/context-F1.1.md | F1.2: implementar resolver |
| F1.2 | TD-26 | Codex | cerrado | 37dcf7dc | reports/context-F1.2.md | F1.3: frontera privilegiada |
| F1.3 | TD-26 | Codex (tramo local) | en curso | 0927374c | reports/context-F1.3c1.md | Identidad y errores por rutas pendientes |
| F1.3.a | TD-26 | Codex | cerrado | 0927374c | reports/context-F1.3a.md | F1.3.b: accesos derivados |
| F1.3.b | TD-26 | Codex | cerrado | 16d59247 | reports/context-F1.3b.md | F1.3.c: identidad y errores HTTP |
| F1.3.c | TD-26 | Codex (tramo local) | en curso | 8a581b59 | reports/context-F1.3c1.md | F1.3.c.2 y F1.3.c.3 |
| F1.3.c.1 | TD-26 | Codex | cerrado | 8a581b59 | reports/context-F1.3c1.md | F1.3.c.2: identidad uniforme |
| F1.3.c.2 | TD-26 | Codex | cerrado | 416fc973 | reports/context-F1.3c2.md | F1.3.c.3: errores HTTP por flujo |
| F1.3.c.3 | TD-26 | Codex (tramo local) | en curso | a95f8099 | reports/context-F1.3c3a.md | Lotes HTTP pendientes |
| F1.3.c.3.a | TD-26 | Codex | cerrado | a95f8099 | reports/context-F1.3c3a.md | F1.3.c.3.b: syllabus y almacenamiento |
| F1.3.c.3.b | TD-26 | Codex | cerrado | 372d891a | reports/context-F1.3c3b.md | F1.3.c.3.b.2: ownership de uploads |
| F1.3.c.3.b.2 | Riesgo adicional de almacenamiento | Codex | cerrado (firma local) | d5e3a713 | reports/context-F1.3c3b2.md | F1.3.c.3.c; aceptación Storage pendiente |
| F1.3.c.3.c | TD-26 | Codex (tramo local) | en curso | 1d364f89 | reports/context-F1.3c3c1.md | Lotes de producción pendientes |
| F1.3.c.3.c.1 | TD-26 | Codex | cerrado (local) | 1d364f89 | reports/context-F1.3c3c1.md | F1.3.c.3.c.2: medios y audio |
| F1.3.c.3.c.2 | TD-26 | Codex | cerrado (local) | 8b06eb70 | reports/context-F1.3c3c2.md | F1.3.c.3.c.3: conexiones/configuración |
| F1.3.c.3.c.3 | TD-26 | Codex | cerrado (local) | f2996baa | reports/context-F1.3c3c3.md | F1.3.c.3.c.4: operaciones HeyGen |
| F1.3.c.3.c.4 | TD-26 | Codex | cerrado (local) | 96eb6ddd | reports/context-F1.3c3c4.md | F1.3.c.3.c.5: slides/open-design |
| F1.3.c.3.c.5 | TD-26 | Codex | cerrado (local) | d3bd9d4a | reports/context-F1.3c3c5b.md | F1.3.c.3.c.6: automatización/standalone |
| F1.3.c.3.c.5.a | TD-26, fallback adicional | Codex | cerrado (local) | d3bd9d4a | reports/context-F1.3c3c5a.md | F1.3.c.3.c.5.b |
| F1.3.c.3.c.5.b | TD-26 y ownership HTML | Codex | cerrado (local) | 157f366f | reports/context-F1.3c3c5b.md | F1.3.c.3.c.6 |
| F1.3.c.3.c.6 | TD-26 | Codex | cerrado (local) | b9ad854e | reports/context-F1.3c3c6b.md | F1.3.c.3.c.7: soportes HTTP HyperFrames |
| F1.3.c.3.c.6.a | TD-26 | Codex | cerrado (local) | b9ad854e | reports/context-F1.3c3c6a.md | F1.3.c.3.c.6.b |
| F1.3.c.3.c.6.b | TD-26 y ownership proveedor | Codex | cerrado (local) | 4e585e14 | reports/context-F1.3c3c6b.md | F1.3.c.3.c.7 |
| F1.3.c.3.c.7 | TD-26 | Codex | en curso | 00f74465 | reports/context-F1.3c3c7a.md | Rutas independientes y errores posteriores al contexto |
| F1.3.c.3.c.7.a | TD-26 | Codex | cerrado (local) | 00f74465 | reports/context-F1.3c3c7a.md | F1.3.c.3.c.7.b |
| F1.3.c.3.c.7.b | TD-26 | Codex | en curso | 740544a0 | reports/context-F1.3c3c7b1.md | Rutas independientes/restantes |
| F1.3.c.3.c.7.b.1 | TD-26 | Codex | cerrado (local) | 740544a0 | reports/context-F1.3c3c7b1.md | F1.3.c.3.c.7.b.2 |
| F1.3.c.3.c.7.b.2 | TD-26 | Codex | en curso | 155a9b83 | reports/context-F1.3c3c7b1.md | 17 rutas directas y 30 delegadas |
| F1.3.c.3.c.7.b.2.a | TD-26 | Codex | cerrado (local) | 155a9b83 | reports/context-F1.3c3c7b2a.md | 17 rutas/24 métodos; continuar .7.b.2.b |
| F1.3.c.3.c.7.b.2.b | TD-26 | Codex | cerrado (local) | dac19f4a | reports/context-F1.3c3c7b2b4b.md | Composición de 30 rutas/38 métodos; emisores en .7.b.2.c |
| F1.3.c.3.c.7.b.2.b.1 | TD-26 / QA | Codex | cerrado (local) | dac19f4a | reports/context-F1.3c3c7b2b1.md | Frontera compartida probada; no acredita todos los adaptadores |
| F1.3.c.3.c.7.b.2.b.2 | TD-26 / observabilidad | Codex | cerrado (local) | c3b101d8 | reports/context-F1.3c3c7b2b2.md | Nueve regresiones; 31 tests snapshot ejecutados también en Node 22 |
| F1.3.c.3.c.7.b.2.b.3 | TD-26 / observabilidad | Codex | cerrado (local) | 81e12e7a | reports/context-F1.3c3c7b2b3.md | 30 regresiones y 65 tests narrativos activos; continuar .b.4 |
| F1.3.c.3.c.7.b.2.b.4 | TD-26 / QA | Codex | cerrado (local) | e22013bd | reports/context-F1.3c3c7b2b4b.md | Wiring y suites locales; no acredita aceptación real de permisos |
| F1.3.c.3.c.7.b.2.b.4.a | TD-26 / QA | Codex | cerrado (local) | e22013bd | reports/context-F1.3c3c7b2b4.md | 20 rutas/27 métodos inline; 20 suites HTTP adicionales ejecutadas |
| F1.3.c.3.c.7.b.2.b.4.b | TD-26 / QA | Codex | cerrado (local) | 1cbbf559 | reports/context-F1.3c3c7b2b4b.md | 51 tests nuevos y suite resource-link activada; seguir .7.b.2.c |
| F1.3.c.3.c.7.b.2.c | TD-26 | Codex | en curso | 8f8fb474 | reports/context-F1.3c3c7b2c1.md | Emisores y consumidores posteriores al contexto; catches y acciones restantes |
| F1.3.c.3.c.7.b.2.c.1 | TD-26 / observabilidad | Codex | cerrado (local) | 8f8fb474 | reports/context-F1.3c3c7b2c1.md | Inventario y dos regresiones de emisores; seguir ajustes |
| F1.3.c.3.c.7.b.2.c.2 | TD-26 / seguridad | Codex | cerrado (local) | 6a4698b7 | reports/context-F1.3c3c7b2c2.md | Entrega funcional verificada; resto del objetivo pausado |

- [x] Contrastar emisores, lectores, roles, membresías y revocación.
- [x] Definir contrato seguro y compatibilidad legacy.
- [x] Ejecutar fixtures sobre fuentes actuales y acreditar rechazo de aceptación.
- [x] Ejecutar suites locales y registrar revisión/continuidad.
- [x] F1.2: implementar resolver y probar contrato sobre fuente modificada.
- [ ] F1.3: cerrar fallbacks y probar consumidores.
- [x] F1.3.a: acceso central a artefactos y permisos de revisión con autoridad vigente.
- [x] F1.3.b: accesos derivados y contratos por flujo (aceptación local; SQL/HTTP real pendientes).
- [ ] F1.3.c: compatibilidad de sesión y normalización de errores.
- [x] F1.3.c.1: switch con membresía/rol vigentes, exp conservada y 503 seguro.
- [x] F1.3.c.2: identidad uniforme y tokens por proveedor (aceptación local).
- [ ] F1.3.c.3: normalización de errores en consumidores restantes.
- [x] F1.3.c.3.a: respuesta compartida y rutas de publicación/usuarios (aceptación local).
- [x] F1.3.c.3.b: syllabus, documentos y errores HTTP de almacenamiento (aceptación local).
- [x] F1.3.c.3.b.2: caracterizar y asegurar ownership de firma genérica de uploads (aceptación local; políticas efectivas de Storage pendientes).
- [ ] Verificar permisos efectivos de Storage y reparar INSERT amplio de production-videos si está presente en el ambiente autorizado.
- [ ] F1.3.c.3.c: producción y otros consumidores HTTP del inventario.
- [x] F1.3.c.3.c.1: Artlist, Google Drive, cloud e importación externa (aceptación local).
- [x] F1.3.c.3.c.2: medios/descargas, audio y SFX (aceptación local).
- [x] F1.3.c.3.c.3: conexiones/configuración de producción (aceptación local).
- [x] F1.3.c.3.c.4: operaciones/clips/jobs HeyGen (aceptación local).
- [x] F1.3.c.3.c.5: slides/open-design (aceptación local).
- [x] F1.3.c.3.c.5.a: autoridad vigente y error explícito en biblioteca (aceptación local).
- [x] F1.3.c.3.c.5.b: otros ocho handlers slides/open-design y ownership HTML (aceptación local).
- [x] F1.3.c.3.c.6: automatización/standalone (aceptación local).
- [x] F1.3.c.3.c.6.a: ocho operaciones de automatización (aceptación local).
- [x] F1.3.c.3.c.6.b: ownership de vídeos standalone y errores HTTP de tres operaciones (aceptación local).
- [ ] F1.3.c.3.c.7: soportes HTTP HyperFrames y consumidores.
- [x] F1.3.c.3.c.7.a: tres soportes compartidos y 18 métodos consumidores (aceptación local).
- [ ] F1.3.c.3.c.7.b: rutas independientes y errores posteriores al contexto.
- [x] F1.3.c.3.c.7.b.1: creación/recuperación de render y compensación (aceptación local).
- [ ] F1.3.c.3.c.7.b.2: clasificar y corregir rutas independientes restantes/adaptadores.
- [ ] Acreditar permisos reales de escritura de roles, RLS y ambiente antes de cierre TD-26.
- [x] Seguimiento F1.3 de publicación: retirar acciones privilegiadas sin consumidor, proteger lectura de paquete y comprobar rol revisor antes de efectos.
- [x] Seguimiento F1.3 de roles: impedir escritura de navegador en `organization_user_roles`; verificar escritores de servicio y CI SQL aislado (aceptación local).
- [x] Seguimiento F1.3 de autoría. Vincular creación, regeneración y marcado de activos a la organización y el rol del actor autenticado (aceptación local).
- [x] Seguimiento F1.3 del detalle. Resolver membresía y rol vigentes antes del cliente privilegiado y acotar el detalle y sus recursos derivados a la organización verificada (aceptación local).
- [x] Seguimiento F1.3 del listado. Resolver membresía y rol vigentes antes de consultar, tomar el actor del contexto y filtrar siempre por la organización verificada (aceptación local).
- [x] Seguimiento F1.3 del portal heredado. Acotar el panel `/admin` y el conteo del perfil a una organización vigente del mismo actor; retirar los últimos usos de `getActiveOrganizationId()` (aceptación local).
- [ ] Seguimiento F1.3 del layout `/admin`: validar membresía vigente además del rol global del perfil.
