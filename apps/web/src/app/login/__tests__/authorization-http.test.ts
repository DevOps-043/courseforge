import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { load } from "./source-test-loader";
import { REVIEWER_ROLE_SET } from "../../../lib/pipeline-constants";
import { PUBLICATION_OUTBOX_STEP, hashPublicationPayload, hybridOutboxKey } from "../../../domains/publication/publication-outbox";
import type { PublicationDraftSnapshot } from "../../../domains/publication/publication-data.server";

const authErrors = load<typeof import("../../../lib/server/auth-identity-error")>("src/lib/server/auth-identity-error.ts");
const tenantErrors = load<typeof import("../../../lib/server/tenant-context-error")>("src/lib/server/tenant-context-error.ts");
const contract = load<typeof import("../../../lib/server/api-contract")>("src/lib/server/api-contract.ts");
const responses = load<typeof import("../../../lib/server/api-response")>("src/lib/server/api-response.ts", {
  "next/server": { NextResponse: { json: Response.json } }, "./api-contract": contract,
});
const warnings: string[] = [];
const unavailable = load<typeof import("../../../lib/server/authorization-unavailable-response")>("src/lib/server/authorization-unavailable-response.ts", {
  "./auth-identity-error": authErrors, "./tenant-context-error": tenantErrors,
  "./api-contract": contract, "./api-response": responses,
  "./operational-logger": { createOperationalLogger: (component: string, context: unknown) => ({
    warn: (event: string, fields: unknown) => warnings.push(JSON.stringify({ component, context, event, fields })),
  }) },
});
const schemas = load<typeof import("../../../domains/publication/publication.schemas")>("src/domains/publication/publication.schemas.ts");
const transport = load<typeof import("../../../domains/publication/lib/hybrid-publication-transport.server")>("src/domains/publication/lib/hybrid-publication-transport.server.ts", {
  "../../../lib/server/env": {}, "./hybrid-video-upload.server": {},
  "../contracts/hybrid-publication-route": load("src/domains/publication/contracts/hybrid-publication-route.ts"),
  "../contracts/hybrid-publication-preparation": {},
});
const deliveryMode = load<typeof import("../../../domains/course-delivery/lib/delivery-publication-block")>("src/domains/course-delivery/lib/delivery-publication-block.ts");
const estadoPublicacion = load<typeof import("../../../domains/publication/publication-state.server")>("src/domains/publication/publication-state.server.ts", { "server-only": {} });
const id = "123e4567-e89b-42d3-a456-426614174000";
const draft = { category: "categoria", level: "beginner", instructor_email: "actor@example.invalid", slug: "curso", price: 0, lesson_videos: {}, status: "DRAFT" };
const routes = [
  { name: "save-draft", file: "src/app/api/save-draft/route.ts", body: { artifactId: id, data: draft } },
  { name: "publish", file: "src/app/api/publish/route.ts", body: { artifactId: id } },
  { name: "admin/users", file: "src/app/api/admin/users/route.ts", body: { id, email: "actor@example.invalid", role: "ADMIN" } },
];
function fixture(file: string, failureAt: string, failure: unknown, mode: "NEXUS" | "HYBRID" | "SYNCHRONOUS" = "NEXUS", hybridEnabled = true,
  access: { role?: string | null; actor?: string; artifactMissing?: boolean; permitida?: boolean;
    borrador?: PublicationDraftSnapshot; resultadoGuardado?: string; resultadoReserva?: string } = {}) {
  let effects = 0;
  let errorLogs = 0;
  let artifactConsultations = 0;
  let lecturasPaquete = 0;
  const guardados: unknown[] = [];
  const reservas: unknown[] = [];
  const despachos: unknown[] = [];
  const rutasRevalidadas: string[] = [];
  const fail = (stage: string) => { if (stage === failureAt) throw failure; };
  const forbiddenEffect = () => { effects++; throw new Error("Efecto inesperado después de denegar acceso"); };
  const clienteAutorizado = { rpc: async (nombre: string, datos: unknown) => {
    if (!access.permitida) return forbiddenEffect();
    if (nombre === "save_publication_draft") { guardados.push(datos); return { data: access.resultadoGuardado ?? "SAVED", error: null }; }
    assert.equal(nombre, "reserve_publication_outbox");
    reservas.push(datos); return { data: access.resultadoReserva ?? "QUEUED", error: null };
  } };
  const route = load<{ POST(request: Request): Promise<Response> }>(file, {
    "@/utils/supabase/server": { createClient: async () => ({}) },
    "@supabase/supabase-js": { createClient: forbiddenEffect },
    "next/cache": { revalidatePath: (ruta: string) => { if (!access.permitida) return forbiddenEffect(); rutasRevalidadas.push(ruta); } },
    "@/lib/server/artifact-action-auth": {
      getAuthenticatedUser: async () => { fail("identity"); return { userId: id }; },
      getServiceRoleClient: () => ({ from: forbiddenEffect }),
      getAuthorizedArtifactAdminForTenant: async () => {
        artifactConsultations++; fail("artifact");
        return access.artifactMissing ? null : { artifact: { id }, admin: clienteAutorizado };
      },
    },
    "@/lib/server/tenant-context": { resolveActiveTenantContext: async () => { fail("tenant"); return { organizationId: id, organizationSlug: "empresa", userId: access.actor ?? id, platformRole: access.role === undefined ? "ADMIN" : access.role }; } },
    "@/lib/pipeline-constants": { REVIEWER_ROLE_SET },
    "@/lib/server/authorization-unavailable-response": unavailable,
    "@/lib/server/api-contract": contract,
    "@/lib/server/api-response": responses,
    "@/lib/server/operational-logger": { resolveCorrelationId: () => "request-prueba", createOperationalLogger: () => ({ error() { errorLogs++; }, warn() {} }) },
    "@/lib/server/env": { getSofliaInboxEnv: forbiddenEffect },
    "@/domains/publication/publication.schemas": schemas,
    "@/domains/publication/publication-state.server": estadoPublicacion,
    "@/domains/publication/publication-data.server": { readPublicationData: async (admin: unknown, artifactId: string, organizationId: string) => {
      if (!access.permitida) return forbiddenEffect();
      assert.equal(admin, clienteAutorizado); assert.equal(artifactId, id); assert.equal(organizationId, id);
      lecturasPaquete++; return { request: access.borrador ?? null, lessons: [], artifact: { id }, materialsPackage: null };
    } },
    "@/domains/publication/lib/publication-payload": { buildPublicationPayload: () => {
      if (!access.borrador) return forbiddenEffect();
      return { source: { artifact_id: id }, course: { slug: access.borrador.slug }, modules: [] };
    } },
    "@/domains/publication/hybrid-publication.service": { prepareHybridPublication: async (input: { publicationId: string; publicationRevision: number; expectedDraft: unknown }) => {
      if (!access.borrador) return forbiddenEffect();
      assert.deepEqual(structuredClone(input.expectedDraft), { id: access.borrador.id, revision: access.borrador.draft_revision });
      return { kind: "HYBRID_V2", publication: { source: { publication_id: input.publicationId, revision: input.publicationRevision } } };
    } },
    "@/domains/publication/lib/hybrid-publication-transport.server": { HybridPublicationHttpError: transport.HybridPublicationHttpError },
    "@/domains/course-sources/course-source-publication": {
      assertCourseSourcePublication: () => access.borrador ? null : forbiddenEffect(),
      assertNoPrivateSourceReferences: forbiddenEffect,
    },
    "@/domains/publication/publication-outbox": { hybridOutboxEnabled: () => hybridEnabled, PUBLICATION_OUTBOX_STEP, hashPublicationPayload, hybridOutboxKey,
      hybridOutboxPayloadSchema: { parse: (value: unknown) => value } },
    "@/domains/course-delivery/services/delivery-repository": {
      readDeliveryWorkspace: async () => ({ document: { config: { mode } } }),
    },
    "@/domains/course-delivery/lib/delivery-publication-block": deliveryMode,
    "@/lib/server/background-function-client": { dispatchBackgroundFunctionJson: async (funcion: string, payload: unknown) => {
      if (!access.borrador) return forbiddenEffect();
      despachos.push({ funcion, payload });
    } },
  });
  return { route, effects: () => effects, errorLogs: () => errorLogs, artifactConsultations: () => artifactConsultations,
    lecturasPaquete: () => lecturasPaquete, guardados, rutasRevalidadas, reservas, despachos };
}
describe("errores HTTP de autoridad en publicación y usuarios", () => {
  for (const route of routes) {
    it(`${route.name}: identidad y tenant caídos producen 503 sin efectos`, async () => {
      for (const stage of route.name === "admin/users" ? ["identity", "tenant"] : ["identity", "tenant", "artifact"]) {
        for (const ErrorType of [authErrors.AuthIdentityLookupError, tenantErrors.TenantContextLookupError]) {
          const error = new ErrorType(); error.message = "detalle-sensible-sintetico";
          const f = fixture(route.file, stage, error);
          const response = await f.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(route.body) }));
          assert.equal(response.status, 503); assert.equal(response.headers.get("cache-control"), "private, no-store");
          assert.equal(response.headers.get("vary"), "Cookie"); assert.equal(response.headers.get("x-request-id"), "request-prueba");
          const body = await response.json();
          assert.equal(body.code, "DEPENDENCY_UNAVAILABLE"); assert.equal(body.retryable, true);
          assert.equal(body.requestId, "request-prueba"); assert.equal(body.correlationId, body.requestId);
          assert.doesNotMatch(JSON.stringify(body), /detalle-sensible/);
          assert.equal(f.effects(), 0); assert.equal(f.errorLogs(), 0);
          assert.match(warnings.at(-1)!, /autorizacion.no_disponible/);
          assert.match(warnings.at(-1)!, /request-prueba/);
          assert.doesNotMatch(warnings.at(-1)!, /detalle-sensible/);
        }
      }
    });
    it(`${route.name}: conserva 400 de validación y 500 para errores ajenos`, async () => {
      const f = fixture(route.file, "identity", new Error("error-generico"));
      const response = await f.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(route.body) }));
      assert.equal(response.status, 500); assert.equal(f.effects(), 0);
      const validIdentity = fixture(route.file, "none", null);
      const invalid = await validIdentity.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify({ inesperado: true }) }));
      assert.equal(invalid.status, 400); assert.equal(validIdentity.effects(), 0);
    });
  }
  it("no trata un objeto con code o un error genérico como clase de autoridad", () => {
    assert.equal(unavailable.authorizationUnavailableResponse({ code: "AUTH_LOOKUP_UNAVAILABLE" }, "request-prueba"), null);
    assert.equal(unavailable.authorizationUnavailableResponse(new Error("TENANT_LOOKUP_UNAVAILABLE"), "request-prueba"), null);
  });

  it("rechaza un envío incompatible antes de leer o encolar un paquete", async () => {
    const cases = [
      { stored: "HYBRID", requested: undefined, enabled: true },
      { stored: "HYBRID", requested: "NEXUS", enabled: true },
      { stored: "NEXUS", requested: "HYBRID", enabled: true },
      { stored: "SYNCHRONOUS", requested: "HYBRID", enabled: true },
      { stored: "HYBRID", requested: "HYBRID", enabled: false },
    ] as const;
    for (const item of cases) {
      const f = fixture("src/app/api/publish/route.ts", "none", null, item.stored, item.enabled);
      const response = await f.route.POST(new Request("https://example.invalid", {
        method: "POST",
        body: JSON.stringify({ artifactId: id, mode: item.requested }),
      }));
      assert.equal(response.status, 409);
      assert.equal((await response.json()).code, "CONFLICT");
      assert.equal(f.effects(), 0);
    }
  });
  it("publicación exige un rol revisor y congruencia del actor antes de consultar el artefacto", async () => {
    for (const route of routes.filter(route => route.name !== "admin/users")) {
      for (const access of [{ role: "CONSTRUCTOR" }, { role: null }, { role: "DESCONOCIDO" }, { actor: "otro-actor" }]) {
        const f = fixture(route.file, "none", null, "NEXUS", true, access);
        const response = await f.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(route.body) }));
        assert.equal(response.status, 403);
        assert.equal(f.artifactConsultations(), 0);
        assert.equal(f.effects(), 0);
      }
      const f = fixture(route.file, "none", null, "NEXUS", true, { artifactMissing: true });
      assert.equal((await f.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(route.body) }))).status, 404);
      assert.equal(f.artifactConsultations(), 1);
      assert.equal(f.effects(), 0);
    }
  });
  it("el revisor autorizado conserva el guardado y la lectura mediante el cliente validado", async () => {
    const guardar = fixture(routes[0].file, "none", null, "NEXUS", true, { role: "ARQUITECTO", permitida: true });
    assert.equal((await guardar.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(routes[0].body) }))).status, 200);
    assert.equal(guardar.guardados.length, 1);
    const datos = guardar.guardados[0] as { p_artifact_id: string; p_organization_id: string };
    assert.equal(datos.p_artifact_id, id); assert.equal(datos.p_organization_id, id);
    assert.deepEqual(guardar.rutasRevalidadas, [`/admin/artifacts/${id}/publish`, `/empresa/admin/artifacts/${id}/publish`, `/admin/artifacts/${id}`, `/empresa/admin/artifacts/${id}`]);
    const publicar = fixture(routes[1].file, "none", null, "NEXUS", true, { role: "ADMIN", permitida: true });
    assert.equal((await publicar.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(routes[1].body) }))).status, 409);
    assert.equal(publicar.lecturasPaquete(), 1);
    assert.equal(publicar.effects(), 0);
  });
  it("el guardado refleja el resultado atómico de conflicto y evita revalidar una escritura rechazada", async () => {
    for (const [resultadoGuardado, status] of [["IN_PROGRESS", 409], ["RECEIVED", 409], ["NOT_FOUND", 404]] as const) {
      const f = fixture(routes[0].file, "none", null, "NEXUS", true, { permitida: true, resultadoGuardado });
      const respuesta = await f.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(routes[0].body) }));
      assert.equal(respuesta.status, status);
      assert.equal(f.guardados.length, 1);
      assert.equal(f.rutasRevalidadas.length, 0);
    }
  });
  it("ambas modalidades reservan la revisión observada y despachan solo una reserva confirmada", async () => {
    const borrador: PublicationDraftSnapshot = { ...draft, id, status: "READY", draft_revision: 7, hybrid_publication_revision: 3,
      updated_at: "2026-12-21T00:00:00.123456Z", publish_step: null };
    for (const modo of ["NEXUS", "HYBRID"] as const) {
      for (const [resultadoReserva, status] of [["STALE", 409], ["NOT_FOUND", 404], ["ALREADY_QUEUED", 202], ["QUEUED", 202]] as const) {
        const f = fixture(routes[1].file, "none", null, modo, true, { permitida: true, borrador, resultadoReserva });
        const respuesta = await f.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify({ artifactId: id, mode: modo }) }));
        assert.equal(respuesta.status, status, `${modo}/${resultadoReserva}`);
        assert.equal(f.reservas.length, 1);
        const reserva = f.reservas[0] as { p_artifact_id: string; p_organization_id: string; p_request_id: string;
          p_draft_revision: number; p_hybrid_revision: number | null; p_observed_at: string; p_payload: unknown; p_payload_hash: string; p_idempotency_key: string };
        assert.equal(reserva.p_artifact_id, id); assert.equal(reserva.p_organization_id, id); assert.equal(reserva.p_request_id, id);
        assert.equal(reserva.p_draft_revision, 7);
        assert.equal(reserva.p_hybrid_revision, modo === "HYBRID" ? 3 : null);
        assert.equal(reserva.p_observed_at, borrador.updated_at);
        assert.equal(reserva.p_payload_hash, hashPublicationPayload(reserva.p_payload));
        if (modo === "HYBRID") assert.match(reserva.p_idempotency_key, /^hybrid:/);
        else assert.equal(reserva.p_idempotency_key, borrador.slug);
        assert.equal(f.despachos.length, resultadoReserva === "QUEUED" ? 1 : 0);
        if (resultadoReserva === "STALE") assert.match((await respuesta.json()).message, /borrador cambió/);
      }
    }
  });
  it("administrar roles exige un administrador vigente y el mismo actor de la sesión", async () => {
    const ruta = routes.find(route => route.name === "admin/users")!;
    for (const access of [{ role: "CONSTRUCTOR" }, { role: "ARQUITECTO" }, { role: null }, { actor: "otro-actor" }]) {
      const f = fixture(ruta.file, "none", null, "NEXUS", true, access);
      const respuesta = await f.route.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify(ruta.body) }));
      assert.equal(respuesta.status, 403);
      assert.equal(f.effects(), 0);
    }
  });
  it("la asignación administrativa de roles exige membresía del destinatario y conserva la organización", async () => {
    const organizacion = "123e4567-e89b-42d3-a456-426614174001";
    const destinatario = "123e4567-e89b-42d3-a456-426614174002";
    for (const miembro of [false, true]) {
      const filtros: Record<string, unknown> = {};
      const escrituras: { tabla: string; datos: unknown }[] = [];
      const consultaMembresia = {
        select() { return consultaMembresia; },
        eq(campo: string, valor: unknown) { filtros[campo] = valor; return consultaMembresia; },
        in(campo: string, valor: unknown) { filtros[campo] = valor; return consultaMembresia; },
        async maybeSingle() { return { data: miembro ? { id: destinatario } : null, error: null }; },
      };
      const externo = { from: (tabla: string) => { assert.equal(tabla, "organization_users"); return consultaMembresia; } };
      const local = { from: (tabla: string) => ({
        upsert(datos: unknown) {
          escrituras.push({ tabla, datos });
          if (tabla === "profiles") return { select: () => ({ single: async () => ({ data: { id: destinatario }, error: null }) }) };
          assert.equal(tabla, "organization_user_roles"); return { error: null };
        },
      }) };
      const handler = load<{ POST(request: Request): Promise<Response> }>("src/app/api/admin/users/route.ts", {
        "@supabase/supabase-js": { createClient: (url: string) => url === "https://externo.example.invalid" ? externo : local },
        "@/utils/supabase/server": { createClient: async () => ({}) },
        "@/lib/server/env": { getSofliaInboxEnv: () => ({ url: "https://externo.example.invalid", key: "clave-sintetica" }), getSupabaseUrl: () => "https://local.example.invalid", getSupabaseServiceRoleKey: () => "clave-sintetica" },
        "@/lib/server/artifact-action-auth": { getAuthenticatedUser: async () => ({ userId: id }) },
        "@/lib/server/tenant-context": { resolveActiveTenantContext: async () => ({ userId: id, organizationId: organizacion, platformRole: "ADMIN" }) },
        "@/lib/server/authorization-unavailable-response": unavailable,
        "@/lib/server/api-contract": contract, "@/lib/server/api-response": responses,
        "@/lib/server/operational-logger": { resolveCorrelationId: () => "roles-prueba", createOperationalLogger: () => ({ error() {} }) },
      });
      const respuesta = await handler.POST(new Request("https://example.invalid", { method: "POST", body: JSON.stringify({ id: destinatario, email: "actor@example.invalid", role: "ARQUITECTO" }) }));
      assert.deepEqual(structuredClone(filtros), { organization_id: organizacion, user_id: destinatario, status: ["active", "invited"] });
      assert.equal(respuesta.status, miembro ? 200 : 403);
      if (!miembro) { assert.equal(escrituras.length, 0); continue; }
      assert.deepEqual(escrituras.map(escritura => escritura.tabla), ["profiles", "organization_user_roles"]);
      const rol = escrituras[1].datos as { organization_id: string; user_id: string; platform_role: string };
      assert.equal(rol.organization_id, organizacion); assert.equal(rol.user_id, destinatario); assert.equal(rol.platform_role, "ARQUITECTO");
    }
  });
});

describe("frontera de datos de publicación", () => {
  const organization = "organizacion-autorizada";
  function lector(artifact: object | null, borradorGuardado: object | null = null) {
    const consultas: string[] = [];
    const filtros: Record<string, unknown> = {};
    const admin = {
      from(tabla: string) {
        consultas.push(tabla);
        const query = {
          select() { return query; },
          eq(campo: string, valor: unknown) { if (tabla === "artifacts") filtros[campo] = valor; return query; },
          async single() { assert.equal(tabla, "artifacts"); return { data: artifact, error: null }; },
          async maybeSingle() { return { data: tabla === "publication_requests" ? borradorGuardado : null, error: null }; },
        };
        return query;
      },
    };
    const service = load<typeof import("../../../domains/publication/publication-data.server")>("src/domains/publication/publication-data.server.ts", {
      "server-only": {}, "./lib/publication-payload-builders": {}, "../materials/lib/material-component-versions": {},
      "../production/hyperframes/hyperframes-final-video.service": {},
      "../course-delivery/services/academy-scope.server": { readAcademyScope: async (_admin: unknown, artifactId: string, organizationId: string) => {
        assert.equal(artifactId, id); assert.equal(organizationId, organization); consultas.push("alcance-academy"); return { lessonIds: [] };
      } },
      "../course-delivery/lib/academy-scope": {},
    });
    return { consultas, filtros, leer: () => service.readPublicationData(admin as never, id, organization) };
  }
  it("acota el artefacto por organización antes de leer datos derivados", async () => {
    for (const artefacto of [null, { id, organization_id: "ajena" }]) {
      const f = lector(artefacto);
      await assert.rejects(f.leer(), /Artefacto no encontrado/);
      assert.deepEqual(f.consultas, ["artifacts"]);
      assert.deepEqual(f.filtros, { id, organization_id: organization });
    }
    const f = lector({ id, organization_id: organization, idea_central: "Curso", descripcion: "Descripción" });
    const resultado = await f.leer();
    assert.equal(resultado.artifact.id, id);
    assert.deepEqual(f.consultas, ["artifacts", "materials", "alcance-academy", "publication_requests"]);
  });
  it("conserva la revisión numérica persistida y rechaza una revisión ausente o inválida", async () => {
    const artefacto = { id, organization_id: organization, idea_central: "Curso", descripcion: "Descripción" };
    const fila = { ...draft, id, draft_revision: "7", hybrid_publication_revision: "3", updated_at: "2026-12-21T00:00:00Z" };
    const resultado = await lector(artefacto, fila).leer();
    assert.equal(resultado.request?.draft_revision, 7);
    assert.equal(resultado.request?.hybrid_publication_revision, 3);
    for (const revision of [undefined, null, "", "-1", Number.MAX_SAFE_INTEGER + 1]) {
      await assert.rejects(lector(artefacto, { ...fila, draft_revision: revision }).leer(), /comprobar la revisión/);
    }
  });
  it("la Server Action solo expone el refresco autorizado de videos", async () => {
    let tenantAutorizado = false;
    let cursoAutorizado = false;
    let lecturas = 0;
    const cliente = {};
    const acciones = load<typeof import("../../admin/artifacts/[id]/publish/actions")>("src/app/admin/artifacts/[id]/publish/actions.ts", {
      "@/lib/server/tenant-context": { resolveActiveTenantContext: async () => tenantAutorizado ? { organizationId: organization } : null },
      "@/lib/server/artifact-action-auth": { getAuthorizedArtifactAdminForTenant: async () => cursoAutorizado ? { admin: cliente } : null },
      "@/domains/publication/publication-data.server": { readPublicationVideoLessons: async (admin: unknown, artifactId: string, organizationId: string) => {
        assert.equal(admin, cliente); assert.equal(artifactId, id); assert.equal(organizationId, organization);
        lecturas++; return { success: true, lessons: [] };
      } },
    });
    assert.deepEqual(Object.keys(acciones), ["refreshProductionVideos"]);
    assert.equal((await acciones.refreshProductionVideos(id)).success, false);
    tenantAutorizado = true;
    assert.equal((await acciones.refreshProductionVideos(id)).success, false);
    assert.equal(lecturas, 0);
    cursoAutorizado = true;
    assert.equal((await acciones.refreshProductionVideos(id)).success, true);
    assert.equal(lecturas, 1);
  });
  it("la preparación híbrida usa su propia autorización de revisor para leer el paquete", async () => {
    const cliente = {};
    let autorizado = false;
    let lecturas = 0;
    let borradorVigente: object | null = null;
    const preparar = load<typeof import("../../../domains/publication/hybrid-publication.service")>("src/domains/publication/hybrid-publication.service.ts", {
      sharp: {}, "../course-delivery/services/delivery-access": { requireDeliveryAccess: async (artefacto: string, revision: boolean) => {
        assert.equal(artefacto, id); assert.equal(revision, true);
        if (!autorizado) throw new Error("Acceso denegado");
        return { admin: cliente, tenant: { organizationId: organization } };
      } },
      "../course-delivery/services/academy-scope.server": { assertAcademyMaterialsCurrent: async () => {} },
      "../course-delivery/services/delivery-repository": { readDeliveryWorkspace: async () => ({ document: { config: { mode: "HYBRID" } } }), readDeliveryContext: async () => ({}) },
      "../course-delivery/services/delivery-readiness": { deliveryReadiness: () => ({ documentsReady: true }) },
      "../course-delivery/config/delivery-enabled": { deliveryEnabled: () => true },
      "../course-sources/course-source-publication": {}, "./lib/hybrid-publication-payload": {},
      "./lib/hybrid-publication-asset.server": {}, "./lib/hybrid-publication-transport.server": {},
      "./contracts/hybrid-publication-preparation": {}, "./contracts/hybrid-publication-package": {}, "./thumbnail-upload-policy": {},
      "./publication-data.server": { readPublicationData: async (admin: unknown, artifactId: string, organizationId: string) => {
        assert.equal(admin, cliente); assert.equal(artifactId, id); assert.equal(organizationId, organization);
        lecturas++; return { request: borradorVigente };
      } },
    });
    const solicitud = { artifactId: id, publicationId: id, publicationRevision: 1, expectedDraft: { id, revision: 0 } };
    await assert.rejects(preparar.prepareHybridPublication(solicitud), /Acceso denegado/);
    assert.equal(lecturas, 0);
    autorizado = true;
    await assert.rejects(preparar.prepareHybridPublication(solicitud), /Revisa el formulario/);
    assert.equal(lecturas, 1);
    borradorVigente = { id, status: "READY", draft_revision: 1 };
    await assert.rejects(preparar.prepareHybridPublication(solicitud), /El borrador cambió/);
    assert.equal(lecturas, 2);
  });
});
