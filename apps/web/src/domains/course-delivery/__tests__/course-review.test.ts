import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as review from "../../course-review/review";
import { deliveryHash } from "../lib/delivery-hash";

const id = "10000000-0000-4000-8000-000000000001";
const modules = [{ title: "Módulo", notes: "privado", lessons: [{ title: "Lección", prompt: "privado" }] }];
const agenda = [{ title: "Sesión", minutes: 60, objectives: ["Practicar"], evidence: "Informe",
  coverage: [{ scope: "Tema", review: false, lessonId: "privado" }], materials: "privado" }];

test("solo exporta el alcance elegido y los campos editoriales", () => {
  for (const scope of ["syllabus", "agenda", "both"] as const) {
    const view = review.projectReview(scope, "Curso", modules, agenda);
    assert.ok(view.success);
    assert.equal(Boolean(view.data.agenda), scope !== "syllabus");
    assert.equal(Boolean(view.data.modules), scope !== "agenda");
    assert.doesNotMatch(JSON.stringify(view.data), /privado/);
  }
  assert.equal(review.projectReview("both", "Curso", modules, []).success, false);
});

function fixture(allowed = true, owner = true) {
  let row: Record<string, unknown> | undefined;
  let organization = "org";
  let reads = 0;
  const admin = {
    from(table: string) {
      reads++;
      const fields: Record<string, unknown> = {};
      let remove = false;
      const query = {
        select: () => query,
        eq(key: string, value: unknown) { fields[key] = value; return query; },
        gt(key: string, value: string) { fields[key] = value; return query; },
        delete() { remove = true; return query; },
        match(key: Record<string, unknown>) {
          assert.equal(key.organization_id, "org");
          assert.equal(key.artifact_id, id);
          if (remove) row = undefined;
          return query;
        },
        single: async () => ({ data: { nombres: ["Curso"] } }),
        maybeSingle: async () => {
          if (table === "syllabus") return { data: { modules } };
          if (table === "course_delivery_workspaces") return { data: { agenda, hash: deliveryHash(modules), mode: "SYNCHRONOUS" } };
          if (!row || !fields.expires_at || String(row.expires_at) <= String(fields.expires_at)
            || (fields.token_hash && row.token_hash !== fields.token_hash)) return { data: null };
          return { data: { ...row, artifacts: { organization_id: organization } } };
        },
        upsert: async (value: Record<string, unknown>) => { row = value; return { error: null }; },
      };
      return query;
    },
  };
  const actions = load<typeof import("../../course-review/review.actions")>("src/domains/course-review/review.actions.ts", {
    "@/lib/server/tenant-context": { resolveActiveTenantContext: async () => ({ organizationId: "org", userId: "user" }) },
    "@/lib/server/artifact-action-auth": {
      canReviewContent: async () => allowed, getServiceRoleClient: () => admin,
      getAuthorizedArtifactAdminForTenant: async () => owner ? { admin } : null,
    },
    "../course-delivery/lib/delivery-hash": { deliveryHash }, "./review": review,
  });
  return { ...actions, row: () => row, reads: () => reads, move: () => { organization = "otra"; } };
}

test("rechaza rol y curso ajenos antes de consultar el contenido", async () => {
  for (const f of [fixture(false), fixture(true, false)]) {
    assert.ok("error" in await f.manageReview(id, "syllabus", "create"));
    assert.equal(await f.readReview("inválido"), null);
    assert.equal(f.reads(), 0);
  }
});

test("rotación, revocación, vencimiento y cambio de organización cierran la lectura", async () => {
  const f = fixture();
  async function create() {
    const options = await f.manageReview(id, "both", "choices");
    assert.ok("version" in options && options.version);
    const response = await f.manageReview(id, "both", "create", {
      version: options.version, keys: ["lesson-0-0", "session-0"],
    });
    assert.ok("token" in response && response.token);
    assert.equal(JSON.stringify(f.row()).includes(response.token), false);
    return response.token;
  }
  const first = await create();
  const view = await f.readReview(first);
  assert.ok(view?.content.agenda && view.content.modules);
  assert.doesNotMatch(JSON.stringify(view), /organization_id|privado|token_hash/);
  const second = await create();
  assert.equal(await f.readReview(first), null);
  await f.manageReview(id, "both", "revoke");
  assert.equal(await f.readReview(second), null);
  const third = await create();
  f.row()!.expires_at = "2000-01-01";
  assert.equal(await f.readReview(third), null);
  const fourth = await create();
  f.move();
  assert.equal(await f.readReview(fourth), null);
});

test("la copia solo incluye los elementos marcados y conserva su numeración", () => {
  const result = review.projectReview("both", "Curso", [
    { title: "Oculto", lessons: [{ title: "Oculta" }] },
    { title: "Visible", lessons: [{ title: "Oculta" }, { title: "Elegida" }] },
  ], [{ ...agenda[0], title: "Oculta" }, ...agenda]);
  assert.ok(result.success);
  const selected = review.selectedReview(result.data, "both", ["lesson-1-1", "session-1"]);
  assert.ok(selected);
  assert.doesNotMatch(JSON.stringify(selected), /Ocult/);
  assert.equal(selected.modules?.[0].position, 2);
  assert.equal(selected.modules?.[0].lessons[0].position, 2);
  assert.equal(selected.agenda?.[0].position, 2);
  assert.equal(review.selectedReview(result.data, "both", ["session-1"]), null);
  assert.equal(review.selectedReview(result.data, "both", ["lesson-1-1", "session-77"]), null);
});

test("sin selección explícita o con una versión antigua no se publica nada", async () => {
  const f = fixture();
  assert.ok("error" in await f.manageReview(id, "syllabus", "create"));
  const keys = ["lesson-0-0"];
  assert.ok("error" in await f.manageReview(id, "syllabus", "create", { version: "0".repeat(64), keys }));
  const options = await f.manageReview(id, "syllabus", "choices");
  assert.ok("version" in options && options.version);
  assert.ok("error" in await f.manageReview(id, "syllabus", "create", { version: options.version, keys: [] }));
  assert.equal(f.row(), undefined);
});
