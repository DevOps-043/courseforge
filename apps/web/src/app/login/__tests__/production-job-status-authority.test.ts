import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { load } from "./source-test-loader";

type Row = Record<string, unknown> | null;

function fixture() {
  const state = {
    job: { id: "trabajo", status: "RUNNING", progress: [], output_snapshot: {}, provider_error: null, started_at: "t0", completed_at: null, failed_at: null, organization_id: "propia" } as Row,
    sessionUser: null as { userId: string; email?: string } | null,
    profileOrg: "propia" as string | null,
    roleOrgs: [] as string[],
  };
  const logged: unknown[] = [];
  const admin = {
    from(table: string) {
      const query = {
        select() { return query; },
        eq() {
          if (table === "organization_user_roles") {
            return Promise.resolve({ data: state.roleOrgs.map((organization_id) => ({ organization_id })), error: null });
          }
          return query;
        },
        async maybeSingle() {
          if (table === "production_jobs") return { data: state.job, error: null };
          return { data: { organization_id: state.profileOrg }, error: null };
        },
      };
      return query;
    },
  };
  const mod = load<typeof import("../../../lib/server/production-job-status")>("src/lib/server/production-job-status.ts", {
    jose: { jwtVerify: async () => { throw new Error("sin JWT en esta prueba"); } },
    "@supabase/supabase-js": { createClient: () => ({ auth: { getUser: async () => ({ data: { user: null } }) } }) },
    "@/lib/server/env": { getSupabaseUrl: () => "https://example.invalid", getSupabaseServiceRoleKey: () => "sintetico" },
    "@/utils/supabase/server": { createClient: async () => ({}) },
    "@/lib/server/artifact-action-auth": {
      getAuthenticatedUser: async () => state.sessionUser,
      getServiceRoleClient: () => admin,
    },
    "@/lib/server/api-contract": { API_ERROR_CODE: { roleForbidden: "ROLE_FORBIDDEN", resourceNotFound: "RESOURCE_NOT_FOUND", internalError: "INTERNAL_ERROR" } },
    "@/lib/server/api-response": { apiErrorResponse: (input: Record<string, unknown>) => input },
    "@/lib/server/operational-logger": { createOperationalLogger: () => ({ error: (...args: unknown[]) => logged.push(args) }) },
  });
  return { state, mod, admin, logged };
}

describe("estado de trabajos de producción tras retirar el worker", () => {
  it("rechaza un trabajo de otra organización y no expone su organización", async () => {
    const f = fixture();
    await assert.rejects(f.mod.getProductionJobStatus(f.admin as never, "trabajo", ["ajena"]), /FORBIDDEN/);
    const view = await f.mod.getProductionJobStatus(f.admin as never, "trabajo", ["propia"]);
    assert.equal(view.status, "RUNNING");
    assert.equal(Object.hasOwn(view, "organization_id"), false);
  });

  it("un trabajo inexistente responde no encontrado", async () => {
    const f = fixture();
    f.state.job = null;
    await assert.rejects(f.mod.getProductionJobStatus(f.admin as never, "trabajo", ["propia"]), /JOB_NOT_FOUND/);
  });

  it("mapea prohibido a 403, no encontrado a 404 y lo inesperado a 500 con registro", () => {
    const f = fixture();
    assert.equal((f.mod.mapProductionJobStatusError(new Error("FORBIDDEN: x"), "r") as unknown as { status: number }).status, 403);
    assert.equal((f.mod.mapProductionJobStatusError(new Error("JOB_NOT_FOUND"), "r") as unknown as { status: number }).status, 404);
    assert.equal((f.mod.mapProductionJobStatusError(new Error("boom"), "r") as unknown as { status: number }).status, 500);
    assert.equal(f.logged.length, 1);
  });

  it("sin bearer ni sesión no hay lector; con sesión reúne perfil y roles", async () => {
    const f = fixture();
    assert.equal(await f.mod.authenticateProductionJobReader(new Request("https://example.invalid/x")), null);
    f.state.sessionUser = { userId: "actor" };
    f.state.roleOrgs = ["segunda", "propia"];
    const reader = await f.mod.authenticateProductionJobReader(new Request("https://example.invalid/x"));
    assert.deepEqual([...(reader?.organizationIds ?? [])].sort(), ["propia", "segunda"]);
  });
});
