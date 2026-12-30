import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { load } from "./source-test-loader";
import type { TenantContext } from "../../../lib/server/tenant-context";
import { normalizePlatformRole } from "../../../utils/auth/platform-role";

function fixture() {
  const state = {
    tenant: { userId: "actor", organizationId: "propia", organizationSlug: "empresa", organizationRole: "member", platformRole: "CONSTRUCTOR" } as TenantContext | null,
    returnedOrg: "propia" as string | null,
    lookupError: null as Error | null,
  };
  const queries: string[] = [];
  const filters: Array<[string, unknown]> = [];
  const tenantModule = {
    resolveActiveTenantContext: async () => { if (state.lookupError) throw state.lookupError; return state.tenant; },
    resolveTenantContextByOrganizationId: async (id: string) => { if (state.lookupError) throw state.lookupError; return state.tenant?.organizationId === id ? state.tenant : null; },
  };
  const auth = load<typeof import("../../../lib/server/artifact-action-auth")>("src/lib/server/artifact-action-auth.ts", {
    "./server-identity": {},
    "@supabase/supabase-js": { createClient: () => ({ from: (table: string) => {
      queries.push(table);
      return { select() { return this; }, eq(field: string, value: unknown) { filters.push([field, value]); return this; },
        async maybeSingle() { return { data: { id: "curso", organization_id: state.returnedOrg }, error: null }; } };
    } }) },
    "next/headers": { cookies: async () => { throw new Error("La cookie no debe conceder autoridad"); } },
    "@/utils/auth/session": { getAuthBridgeUser: async () => ({ id: "actor", organization_ids: ["propia"], active_organization_id: "ajena" }), getActiveOrganizationId: async () => { throw new Error("No leer cf_active_org como fallback"); } },
    "@/lib/server/tenant-context": tenantModule,
    "@/lib/pipeline-constants": { REVIEWER_ROLE_SET: new Set(["ADMIN", "ARQUITECTO", "SUPERADMIN"]) },
    "@/lib/server/env": { getSupabaseUrl: () => "https://example.invalid", getSupabaseServiceRoleKey: () => "sintetico" },
    "./background-function-origin": { resolveBackgroundFunctionOrigin: () => "https://example.invalid" },
  });
  return { state, auth, queries, filters };
}
describe("frontera privilegiada de artefactos", () => {
  it("sin contexto ni con cookie ajena consulta artefactos", async () => {
    const f = fixture(); f.state.tenant = null;
    assert.equal(await f.auth.getAuthorizedArtifactAdmin("curso"), null);
    assert.equal(await f.auth.assertArtifactOrgAccess("curso", "ajena"), null);
    assert.equal(f.queries.length, 0);
  });
  it("ForTenant revalida contexto y no acepta un ID ajeno", async () => {
    const f = fixture();
    assert.equal(await f.auth.getAuthorizedArtifactAdminForTenant("curso", { organizationId: "ajena" }), null);
    assert.equal(f.queries.length, 0);
    assert.ok(await f.auth.getAuthorizedArtifactAdminForTenant("curso", { organizationId: "propia" }));
    assert.deepEqual(f.filters, [["id", "curso"], ["organization_id", "propia"]]);
  });
  it("acceso propio filtra un tenant y rechaza resultado ajeno o legacy null", async () => {
    const f = fixture(); assert.ok(await f.auth.getAuthorizedArtifactAdmin("curso"));
    for (const returnedOrg of ["ajena", null]) { f.state.returnedOrg = returnedOrg; assert.equal(await f.auth.getAuthorizedArtifactAdmin("curso"), null); }
  });
  it("rechaza selectores contradictorios antes de leer artefactos", async () => {
    const f = fixture(); assert.equal(await f.auth.assertArtifactOrgAccess("curso", "ajena", { organizationId: "propia" }), null);
    assert.equal(f.queries.length, 0);
  });
  it("caída de autoridad propaga el mismo error sin consulta privilegiada", async () => {
    const f = fixture(); f.state.lookupError = new Error("TENANT_LOOKUP_UNAVAILABLE");
    await assert.rejects(f.auth.getAuthorizedArtifactAdmin("curso"), error => error === f.state.lookupError);
    assert.equal(f.queries.length, 0);
  });
  it("revisión usa rol vigente y actor actual, sin perfil global ni DTO de respaldo", async () => {
    const f = fixture(); const forged = { ...f.state.tenant!, platformRole: "ADMIN" };
    assert.equal(await f.auth.canReviewContent("actor", forged), false);
    f.state.tenant!.platformRole = "ADMIN";
    assert.equal(await f.auth.canReviewContent("otro", forged), false);
    assert.equal(await f.auth.canReviewContent("actor", forged), true);
    assert.equal(await f.auth.canReviewContent("actor", null), false);
    f.state.tenant = null;
    assert.equal(await f.auth.canReviewContent("actor"), false);
    assert.equal(f.queries.length, 0);
  });
});

describe("autoridad del detalle de artefactos", () => {
  function detalleFixture() {
    const tenant: TenantContext = {
      userId: "actor", organizationId: "propia", organizationSlug: "empresa",
      organizationRole: "member", platformRole: "CONSTRUCTOR",
    };
    const estado = { tenant: tenant as TenantContext | null, organizacionDevuelta: "propia" as string | null };
    const tablas: string[] = [];
    const filtros: Array<[string, string, unknown]> = [];
    let clientes = 0;
    const detalle = load<typeof import("../../../lib/artifact-detail")>("src/lib/artifact-detail.ts", {
      "@/utils/auth/platform-role": { normalizePlatformRole },
      "@/lib/server/tenant-context": {
        resolveActiveTenantContext: async () => estado.tenant,
        resolveTenantContextByOrganizationId: async (organizacion: string) =>
          estado.tenant?.organizationId === organizacion ? estado.tenant : null,
      },
      "@/lib/server/artifact-action-auth": { getServiceRoleClient() {
        clientes++;
        return { from(tabla: string) {
          tablas.push(tabla);
          return {
            select() { return this; },
            eq(campo: string, valor: unknown) { filtros.push([tabla, campo, valor]); return this; },
            async single() { return { data: { id: "curso", organization_id: estado.organizacionDevuelta }, error: null }; },
            async maybeSingle() { return { data: tabla === "profiles" ? { username: "Autor", platform_role: "ADMIN" } : null }; },
          };
        } };
      } },
      "@/domains/publication/lib/publication-payload-builders": {},
      "@/domains/materials/lib/material-component-versions": {},
      "@/domains/publication/publication-outbox": { hybridOutboxEnabled: () => true },
      "@/domains/publication/lib/hybrid-publication-transport.server": { hybridReceiptSchema: { safeParse: () => ({ success: false }) } },
    });
    return {
      estado, tablas, filtros, clientes: () => clientes,
      cargar: (activeOrganizationId?: string) => detalle.loadArtifactDetailPageData({
        artifactId: "curso", fallbackName: "Autor", activeOrganizationId,
      }),
    };
  }

  it("requiere organización vigente y rol antes de abrir el cliente privilegiado", async () => {
    const f = detalleFixture();
    assert.equal(await f.cargar("ajena"), null);
    f.estado.tenant!.platformRole = null;
    assert.equal(await f.cargar(), null);
    f.estado.tenant = null;
    assert.equal(await f.cargar(), null);
    assert.equal(f.clientes(), 0);
  });

  it("carga detalle y dependencias con un artefacto de la organización vigente", async () => {
    const f = detalleFixture();
    const detalle = await f.cargar();
    assert.equal(detalle?.artifact.id, "curso");
    assert.equal(detalle?.displayProfile.platform_role, "CONSTRUCTOR");
    assert.equal(detalle?.displayProfile.first_name, "Autor");
    assert.deepEqual(f.tablas, ["artifacts", "profiles", "curation", "materials", "publication_requests"]);
    assert.deepEqual(f.filtros, [
      ["artifacts", "id", "curso"], ["artifacts", "organization_id", "propia"],
      ["profiles", "id", "actor"], ["curation", "artifact_id", "curso"],
      ["materials", "artifact_id", "curso"], ["publication_requests", "artifact_id", "curso"],
    ]);
  });

  it("un artefacto sin organización corta el flujo antes de las lecturas derivadas", async () => {
    const f = detalleFixture();
    f.estado.organizacionDevuelta = null;
    assert.equal(await f.cargar("propia"), null);
    assert.deepEqual(f.tablas, ["artifacts"]);
  });
});

describe("autoridad del listado de artefactos", () => {
  function listadoFixture() {
    const tenant: TenantContext = {
      userId: "actor", organizationId: "propia", organizationSlug: "empresa",
      organizationRole: "member", platformRole: "CONSTRUCTOR",
    };
    const estado = { tenant: tenant as TenantContext | null };
    const consultas: Array<{ tabla: string; filtros: Array<[string, unknown]> }> = [];
    let clientes = 0;
    const filas: Record<string, unknown[]> = {
      artifacts: [{ id: "curso", created_by: "autora", idea_central: "Curso" }],
      profiles: [{ id: "autora", username: "Autora", email: null }],
      materials: [],
    };
    const listado = load<typeof import("../../admin/artifacts/artifacts-page-data")>("src/app/admin/artifacts/artifacts-page-data.ts", {
      "@/utils/auth/platform-role": { normalizePlatformRole },
      "@/lib/server/tenant-context": {
        resolveActiveTenantContext: async () => estado.tenant,
        resolveTenantContextByOrganizationId: async (organizacion: string) =>
          estado.tenant?.organizationId === organizacion ? estado.tenant : null,
      },
      "./artifacts-list.utils": { isStandaloneAssemblyArtifact: () => false },
      "@/utils/supabase/server": { createClient: async () => {
        clientes++;
        return { from(tabla: string) {
          const consulta = { tabla, filtros: [] as Array<[string, unknown]> };
          consultas.push(consulta);
          const query = {
            select: () => query, order: () => query,
            eq: (campo: string, valor: unknown) => { consulta.filtros.push([campo, valor]); return query; },
            in: (campo: string, valor: unknown) => { consulta.filtros.push([campo, valor]); return query; },
            then: (resolver: (valor: unknown) => unknown) => Promise.resolve({ data: filas[tabla], error: null }).then(resolver),
          };
          return query;
        } };
      } },
    });
    return {
      estado, consultas, clientes: () => clientes,
      cargar: (opciones?: { activeOrganizationId?: string; onlyCurrentUser?: boolean }) => listado.loadArtifactsPageData(opciones),
    };
  }

  it("sin membresía, organización ajena o rol no consulta ni lista artefactos", async () => {
    const f = listadoFixture();
    const vacio = { currentUserId: null, artifactsWithProfiles: [] };
    assert.deepEqual(JSON.parse(JSON.stringify(await f.cargar({ activeOrganizationId: "ajena" }))), vacio);
    f.estado.tenant!.platformRole = null;
    assert.deepEqual(JSON.parse(JSON.stringify(await f.cargar())), vacio);
    f.estado.tenant = null;
    assert.deepEqual(JSON.parse(JSON.stringify(await f.cargar({ onlyCurrentUser: true }))), vacio);
    assert.equal(f.clientes(), 0);
    assert.equal(f.consultas.length, 0);
  });

  it("lista solo artefactos de la organización vigente con el actor del contexto", async () => {
    const f = listadoFixture();
    const datos = await f.cargar({ activeOrganizationId: "propia", onlyCurrentUser: true });
    assert.equal(datos.currentUserId, "actor");
    assert.equal(datos.artifactsWithProfiles[0].profiles?.username, "Autora");
    assert.deepEqual(JSON.parse(JSON.stringify(f.consultas)), [
      { tabla: "artifacts", filtros: [["organization_id", "propia"], ["created_by", "actor"]] },
      { tabla: "profiles", filtros: [["id", ["autora"]]] },
      { tabla: "materials", filtros: [["artifact_id", ["curso"]]] },
    ]);
  });

  it("las rutas sin organización explícita filtran por la organización activa verificada", async () => {
    const f = listadoFixture();
    await f.cargar();
    assert.deepEqual(JSON.parse(JSON.stringify(f.consultas[0])), { tabla: "artifacts", filtros: [["organization_id", "propia"]] });
  });
});

describe("autoridad del panel y del perfil heredados", () => {
  function contexto() {
    const tenant: TenantContext = {
      userId: "actor", organizationId: "propia", organizationSlug: "empresa",
      organizationRole: "member", platformRole: "ARQUITECTO",
    };
    const estado = { tenant: tenant as TenantContext | null };
    const consultas: Array<{ tabla: string; filtros: Array<[string, unknown]> }> = [];
    const cliente = { from(tabla: string) {
      const consulta = { tabla, filtros: [] as Array<[string, unknown]> };
      consultas.push(consulta);
      const query = {
        select: () => query,
        eq: (campo: string, valor: unknown) => { consulta.filtros.push([campo, valor]); return query; },
        then: (resolver: (valor: unknown) => unknown) => Promise.resolve({ count: 7, error: null }).then(resolver),
      };
      return query;
    } };
    const resolutor = {
      resolveActiveTenantContext: async () => estado.tenant,
      resolveTenantContextByOrganizationId: async (organizacion: string) =>
        estado.tenant?.organizationId === organizacion ? estado.tenant : null,
    };
    return { estado, consultas, cliente, resolutor };
  }

  it("el panel heredado no consulta sin membresía y rol, y acota métricas a la organización vigente", async () => {
    const c = contexto();
    const paneles: Array<Record<string, unknown>> = [];
    let clientes = 0;
    const panel = load<typeof import("../../admin/admin-dashboard-page-data")>("src/app/admin/admin-dashboard-page-data.ts", {
      "@/utils/supabase/server": { createClient: async () => { clientes++; return c.cliente; } },
      "@/utils/auth/platform-role": { normalizePlatformRole },
      "@/lib/server/tenant-context": c.resolutor,
      "@/domains/admin-dashboard/dashboard-data": { getAdminDashboardData: async (params: Record<string, unknown>) => {
        paneles.push(params); return { stats: {} };
      } },
    });
    c.estado.tenant!.platformRole = null;
    assert.equal(await panel.loadLegacyAdminDashboard("/admin"), null);
    c.estado.tenant = null;
    assert.equal(await panel.loadLegacyAdminDashboard("/admin"), null);
    assert.equal(clientes, 0);
    assert.equal(paneles.length, 0);

    c.estado.tenant = { userId: "actor", organizationId: "propia", organizationSlug: "empresa", organizationRole: "member", platformRole: "ARQUITECTO" };
    assert.ok(await panel.loadLegacyAdminDashboard("/admin"));
    assert.deepEqual(JSON.parse(JSON.stringify(c.consultas)), [{ tabla: "profiles", filtros: [["organization_id", "propia"]] }]);
    assert.equal(paneles[0].organizationId, "propia");
    assert.equal(paneles[0].activeUsers, 7);
  });

  it("el perfil cuenta cursos propios solo en una organización vigente del mismo actor", async () => {
    const c = contexto();
    const perfil = load<typeof import("../../admin/profile/profile-page-data")>("src/app/admin/profile/profile-page-data.ts", {
      "@/lib/server/tenant-context": c.resolutor,
    });
    const supabase = c.cliente as unknown as import("@supabase/supabase-js").SupabaseClient;
    assert.equal(await perfil.countOwnArtifactsInVerifiedOrganization(supabase, "actor", "ajena"), 0);
    assert.equal(await perfil.countOwnArtifactsInVerifiedOrganization(supabase, "otro-actor"), 0);
    c.estado.tenant = null;
    assert.equal(await perfil.countOwnArtifactsInVerifiedOrganization(supabase, "actor"), 0);
    assert.equal(c.consultas.length, 0);

    c.estado.tenant = { userId: "actor", organizationId: "propia", organizationSlug: "empresa", organizationRole: "member", platformRole: "CONSTRUCTOR" };
    assert.equal(await perfil.countOwnArtifactsInVerifiedOrganization(supabase, "actor", "propia"), 7);
    assert.equal(await perfil.countOwnArtifactsInVerifiedOrganization(supabase, "actor"), 7);
    assert.deepEqual(JSON.parse(JSON.stringify(c.consultas)), [
      { tabla: "artifacts", filtros: [["created_by", "actor"], ["organization_id", "propia"]] },
      { tabla: "artifacts", filtros: [["created_by", "actor"], ["organization_id", "propia"]] },
    ]);
  });
});

describe("eliminación de artefactos", () => {
  const artifactId = "40000000-0000-4000-8000-000000000001";
  const organizationId = "50000000-0000-4000-8000-000000000001";
  const confirmation = "a".repeat(64);

  function deletionFixture() {
    const state = { platformRole: "ADMIN", tenantAvailable: true, outcome: "DELETED" as unknown, databaseError: null as null | { code: string; message: string; detail?: string } };
    const calls: Array<[string, Record<string, string>]> = [];
    const logs: Array<[string, Record<string, unknown>]> = [];
    let privilegedClients = 0;
    class AuthorityUnavailable extends Error {}
    const action = load<typeof import("../../../domains/artifacts/actions/delete-artifact.action")>(
      "src/domains/artifacts/actions/delete-artifact.action.ts",
      {
        "@/lib/pipeline-constants": { REVIEWER_ROLE_SET: new Set(["ADMIN", "ARQUITECTO", "SUPERADMIN"]) },
        "@/lib/server/tenant-context": {
          TenantContextLookupError: AuthorityUnavailable,
          resolveActiveTenantContext: async () => {
            if (!state.tenantAvailable) throw new AuthorityUnavailable();
            return { organizationId, platformRole: state.platformRole };
          },
        },
        "@/lib/server/auth-identity-error": { AuthIdentityLookupError: AuthorityUnavailable },
        "@/lib/server/operational-logger": { resolveCorrelationId: () => "referencia", createOperationalLogger: () => ({ warn(event: string, metadata: Record<string, unknown>) { logs.push([event, metadata]); } }) },
        "@/lib/server/artifact-action-auth": { getServiceRoleClient: () => {
          privilegedClients++;
          return { rpc: async (name: string, parameters: Record<string, string>) => {
            calls.push([name, { ...parameters }]);
            return { data: state.outcome, error: state.databaseError };
          } };
        } },
      },
    );
    return { state, action, calls, logs, privilegedClients: () => privilegedClients };
  }

  it("rechaza UUID inválido, rol sin permiso y autoridad caída antes de construir el cliente privilegiado", async () => {
    const f = deletionFixture();
    assert.equal((await f.action.deleteArtifactAction("inválido", confirmation)).success, false);
    assert.equal((await f.action.deleteArtifactAction(artifactId, "")).success, false);
    f.state.platformRole = "CONSTRUCTOR";
    assert.equal((await f.action.previewArtifactDeletionAction(artifactId)).success, false);
    assert.equal((await f.action.deleteArtifactAction(artifactId, confirmation)).success, false);
    f.state.tenantAvailable = false;
    assert.equal((await f.action.deleteArtifactAction(artifactId, confirmation)).success, false);
    assert.equal(f.privilegedClients(), 0);
  });

  it("envía la organización resuelta en servidor y solo confirma la respuesta DELETED", async () => {
    const f = deletionFixture();
    assert.equal((await f.action.deleteArtifactAction(artifactId, confirmation)).success, true);
    assert.deepEqual(f.calls, [["confirm_artifact_deletion", {
      p_artifact_id: artifactId, p_organization_id: organizationId, p_confirmation: confirmation,
    }]]);
    for (const outcome of ["NOT_FOUND", "MANIFEST_CHANGED", "DESCONOCIDO"]) {
      f.state.outcome = outcome;
      const result = await f.action.deleteArtifactAction(artifactId, confirmation);
      assert.ok(!result.success);
      assert.equal(Boolean(result.refresh), outcome === "MANIFEST_CHANGED");
    }
  });

  it("previsualiza metadatos autorizados y descarta propiedades internas", async () => {
    const f = deletionFixture();
    const document = { id: artifactId, filename: "manual.pdf", status: "READY", kind: "original" };
    f.state.outcome = { confirmation, documents: [{ ...document, storage_path: "ruta-privada" }] };
    const response = await f.action.previewArtifactDeletionAction(artifactId);
    assert.deepEqual(JSON.parse(JSON.stringify(response)), {
      success: true, preview: { confirmation, documents: [document] },
    });
    assert.deepEqual(f.calls, [["preview_artifact_deletion", { p_artifact_id: artifactId, p_organization_id: organizationId }]]);
  });

  it("registra SOURCE_CONFLICT sin filtrar detail a los logs ni el mensaje SQL a la UI", async () => {
    const f = deletionFixture();
    f.state.databaseError = { code: "P0001", message: "SOURCE_CONFLICT", detail: "clave-privada" };
    const result = await f.action.deleteArtifactAction(artifactId, confirmation);
    assert.ok(!result.success);
    assert.match(result.error, /No se pudo confirmar.*referencia/i);
    assert.doesNotMatch(result.error, /SOURCE_CONFLICT|clave-privada/);
    assert.deepEqual(JSON.parse(JSON.stringify(f.logs)), [["artefacto.eliminacion_sin_confirmar", { codigo: "P0001", mensaje: "SOURCE_CONFLICT" }]]);
  });

  it("presenta un bloqueo sin exponer el detalle de PostgreSQL", async () => {
    const f = deletionFixture();
    f.state.databaseError = { code: "23503", message: "Detalle SQL interno", detail: "clave-privada" };
    const result = await f.action.deleteArtifactAction(artifactId, confirmation);
    assert.ok(!result.success);
    assert.match(result.error, /datos vinculados.*referencia/i);
    assert.doesNotMatch(result.error, /Detalle SQL interno|clave-privada/);
    assert.deepEqual(JSON.parse(JSON.stringify(f.logs)), [["artefacto.eliminacion_sin_confirmar", { codigo: "23503", mensaje: "Detalle SQL interno" }]]);
  });
});
