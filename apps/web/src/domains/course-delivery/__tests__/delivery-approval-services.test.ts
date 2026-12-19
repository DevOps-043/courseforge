import { test } from "node:test";
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import type { SupabaseClient } from "@supabase/supabase-js";
import { load } from "../../../app/login/__tests__/source-test-loader";

const plain = <T>(value: T): T => JSON.parse(JSON.stringify(value));
const errors = { getErrorMessage: (error: unknown) => error instanceof Error ? error.message : String(error) };

test("servicios y reglas de impartición no dependen de Server Actions", () => {
  const root = path.resolve("src/domains/course-delivery");
  const offenders: string[] = [];
  for (const folder of ["services", "lib", "config", "types"]) {
    for (const file of readdirSync(path.join(root, folder))) {
      if (!file.endsWith(".ts")) continue;
      const source = readFileSync(path.join(root, folder, file), "utf8");
      for (const [, specifier] of source.matchAll(/from\s+["']([^"']+)["']/g)) {
        if (/(^|\/)actions\//.test(specifier)) offenders.push(`${folder}/${file} → ${specifier}`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

// Cliente mínimo que registra filtros y escrituras de una tabla.
function recordingAdmin(rows: Record<string, { data?: unknown; error?: unknown; count?: number }>) {
  const writes: Array<{ table: string; payload: unknown; filters: Array<[string, unknown]> }> = [];
  const reads: Array<{ table: string; filters: Array<[string, unknown]> }> = [];
  const admin = {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      let payload: unknown;
      const result = () => ({ data: rows[table]?.data ?? null, error: rows[table]?.error ?? null, count: rows[table]?.count ?? 0 });
      const query = {
        select: () => query, neq: (field: string, value: unknown) => { filters.push([`!${field}`, value]); return query; },
        eq: (field: string, value: unknown) => { filters.push([field, value]); return query; },
        update: (value: unknown) => { payload = value; return query; },
        single: async () => result(), maybeSingle: async () => result(),
        then: (resolve: (value: unknown) => unknown) => {
          if (payload !== undefined) writes.push({ table, payload, filters });
          else reads.push({ table, filters });
          return Promise.resolve(result()).then(resolve);
        },
      };
      const original = query.maybeSingle;
      query.maybeSingle = async () => { if (payload !== undefined) writes.push({ table, payload, filters }); else reads.push({ table, filters }); return original(); };
      return query;
    },
  } as unknown as SupabaseClient;
  return { admin, writes, reads };
}

function planService(options: { academyError?: string; issues?: string[] } = {}) {
  const scopes: unknown[] = [];
  const service = load<typeof import("../../plan/services/plan-status.service")>("src/domains/plan/services/plan-status.service.ts", {
    "../../../lib/errors": errors,
    "../lib/plan-completeness": { getInstructionalPlanCompletenessIssues: () => options.issues || [] },
    "../../course-delivery/services/academy-scope.server": {
      readAcademyScope: async (_admin: unknown, artifactId: string, organization: string) => { scopes.push([artifactId, organization]); return { modules: [] }; },
    },
    "../../course-delivery/lib/academy-scope": {
      assertAcademyPlans: () => { if (options.academyError) throw new Error(options.academyError); },
    },
  });
  return { service, scopes };
}

test("aprobar el plan valida alcance Academy y completitud antes de escribir", async () => {
  const rows = { instructional_plans: { data: { lesson_plans: [] } }, syllabus: { data: { modules: [] } } };
  const blocked = planService({ academyError: "Falta la lección Academy." });
  let db = recordingAdmin(rows);
  assert.deepEqual(plain(await blocked.service.setInstructionalPlanStatus(db.admin, { artifactId: "curso", organizationId: "org", status: "STEP_APPROVED" })),
    { success: false, error: "Falta la lección Academy." });
  assert.equal(db.writes.length, 0);
  assert.deepEqual(blocked.scopes, [["curso", "org"]]);

  db = recordingAdmin(rows);
  const incomplete = planService({ issues: ["Falta objetivo."] });
  assert.deepEqual(plain(await incomplete.service.setInstructionalPlanStatus(db.admin, { artifactId: "curso", status: "STEP_APPROVED" })),
    { success: false, error: "No se puede aprobar un plan incompleto. Falta objetivo." });
  assert.equal(db.writes.length, 0);

  db = recordingAdmin(rows);
  const ok = planService();
  assert.deepEqual(plain(await ok.service.setInstructionalPlanStatus(db.admin, {
    artifactId: "curso", organizationId: "org", status: "STEP_APPROVED", reviewerEmail: "arquitecta@example.com",
  })), { success: true });
  const [write] = plain(db.writes);
  assert.deepEqual(write.filters, [["artifact_id", "curso"]]);
  const approvals = (write.payload as { state: string; approvals: Record<string, unknown> });
  assert.equal(approvals.state, "STEP_APPROVED");
  assert.equal(approvals.approvals.reviewed_by, "arquitecta@example.com");
  assert.equal(approvals.approvals.architect_status, "APPROVED");

  // Un rechazo no exige completitud: el revisor debe poder devolver un plan incompleto.
  db = recordingAdmin({});
  const rejected = planService({ issues: ["Falta objetivo."], academyError: "No aplica" });
  assert.deepEqual(plain(await rejected.service.setInstructionalPlanStatus(db.admin, { artifactId: "curso", status: "STEP_REJECTED", feedback: "Rehacer" })), { success: true });
  assert.equal((db.writes[0].payload as { approvals: { architect_status: string; reviewed_by: string } }).approvals.architect_status, "REJECTED");
  assert.equal((db.writes[0].payload as { approvals: { reviewed_by: string } }).approvals.reviewed_by, "user");
  assert.equal(rejected.scopes.length, 0);
});

function materialsService(academyError = "") {
  return load<typeof import("../../materials/services/materials-qa.service")>("src/domains/materials/services/materials-qa.service.ts", {
    "../../../lib/errors": errors,
    "../../course-delivery/services/academy-scope.server": {
      assertAcademyMaterialsCurrent: async () => { if (academyError) throw new Error(academyError); },
    },
  }, { console: { error: () => undefined } });
}
const packageRow = { id: "materials", state: "PHASE3_DRAFT" as const, version: 4, updated_at: "2026-12-19T10:00:00Z" };

test("los materiales de QA se leen solo dentro de la organización verificada", async () => {
  const service = materialsService();
  const found = recordingAdmin({ materials: { data: { ...packageRow, artifacts: { organization_id: "org" } } } });
  assert.deepEqual(plain(await service.readOrganizationMaterials(found.admin, "materials", "org")), packageRow);
  assert.deepEqual(plain(found.reads[0].filters), [["id", "materials"], ["artifacts.organization_id", "org"]]);
  assert.equal(await service.readOrganizationMaterials(recordingAdmin({}).admin, "materials", "otra"), null);
  await assert.rejects(service.readOrganizationMaterials(recordingAdmin({ materials: { error: { message: "secreto" } } }).admin, "materials", "org"),
    { message: "No se pudieron consultar los materiales." });
});

test("enviar y aprobar materiales exige Academy vigente y lecciones aprobables, con escritura condicionada", async () => {
  const academyBlocked = materialsService("Academy · Estudio — falta VIDEO_DEMO");
  let db = recordingAdmin({});
  assert.deepEqual(plain(await academyBlocked.submitMaterialsToQa(db.admin, { artifactId: "curso", materials: packageRow })),
    { success: false, error: "Academy · Estudio — falta VIDEO_DEMO" });
  assert.equal(db.writes.length, 0);

  const service = materialsService();
  db = recordingAdmin({ material_lessons: { count: 2 } });
  assert.deepEqual(plain(await service.submitMaterialsToQa(db.admin, { artifactId: "curso", materials: packageRow })),
    { success: false, error: "2 lecciones no estan listas para QA" });
  assert.equal(db.writes.length, 0);

  db = recordingAdmin({ material_lessons: { count: 0 }, materials: { data: { id: "materials" } } });
  assert.deepEqual(plain(await service.submitMaterialsToQa(db.admin, { artifactId: "curso", materials: packageRow })), { success: true });
  assert.deepEqual(plain(db.writes[0].filters), [["id", "materials"], ["version", 4], ["state", "PHASE3_DRAFT"], ["updated_at", "2026-12-19T10:00:00Z"]]);
  assert.equal((db.writes[0].payload as { state: string }).state, "PHASE3_READY_FOR_QA");

  db = recordingAdmin({ material_lessons: { count: 0 }, materials: { data: { id: "materials" } } });
  assert.deepEqual(plain(await service.applyMaterialsQaDecision(db.admin, { artifactId: "curso", materials: packageRow, decision: "APPROVED", reviewedBy: "a@example.com" })),
    { success: false, error: "No se pueden aprobar materiales que todavía no están listos para QA." });
  assert.equal(db.writes.length, 0);

  const ready = { ...packageRow, state: "PHASE3_READY_FOR_QA" as const };
  assert.deepEqual(plain(await academyBlocked.applyMaterialsQaDecision(db.admin, { artifactId: "curso", materials: ready, decision: "APPROVED", reviewedBy: "a@example.com" })),
    { success: false, error: "Academy · Estudio — falta VIDEO_DEMO" });
  assert.equal(db.writes.length, 0);

  assert.deepEqual(plain(await service.applyMaterialsQaDecision(db.admin, { artifactId: "curso", materials: ready, decision: "APPROVED", reviewedBy: "a@example.com" })), { success: true });
  const approved = db.writes[0].payload as { state: string; qa_decision: { decision: string; reviewed_by: string } };
  assert.equal(approved.state, "PHASE3_APPROVED");
  assert.equal(approved.qa_decision.reviewed_by, "a@example.com");

  // Rechazar no consulta Academy ni completitud.
  db = recordingAdmin({ materials: { data: { id: "materials" } } });
  assert.deepEqual(plain(await academyBlocked.applyMaterialsQaDecision(db.admin, { artifactId: "curso", materials: ready, decision: "REJECTED", notes: "Rehacer", reviewedBy: "a@example.com" })), { success: true });
  assert.equal((db.writes[0].payload as { state: string }).state, "PHASE3_REJECTED");
});

test("las Server Actions conservan sesión y rol revisor antes de delegar en los casos de uso", async () => {
  const delegated: string[] = [];
  const planStatus = { setInstructionalPlanStatus: async () => { delegated.push("plan"); return { success: true }; } };
  const loadPlanAction = (auth: { user: unknown; reviewer: boolean; artifact: unknown }) => load<typeof import("../../plan/actions/plan.actions")>("src/domains/plan/actions/plan.actions.ts", {
    "@/lib/errors": errors, "@/lib/server/background-function-client": {}, "@/utils/supabase/server": { createClient: async () => ({}) },
    "@/lib/server/artifact-action-auth": {
      getAuthenticatedUser: async () => auth.user, canReviewContent: async () => auth.reviewer,
      getAuthorizedArtifactAdmin: async () => auth.artifact,
    },
    "@/lib/server/pipeline-dirty-actions": {}, "@/domains/video-duration/video-duration-policy": {}, "@/domains/video-duration/video-duration-plan": {},
    "@/domains/plan/lib/plan-iteration": {}, "@/shared/config/prompts/prompt-resolver.service": {}, "@/shared/config/prompts/pipeline.prompts": {},
    "@/lib/pipeline-generation-policy": {}, "../services/plan-status.service": planStatus, "../../course-delivery/services/academy-scope.server": {},
  });
  const user = { userId: "u1", email: "a@example.com" };
  const artifact = { admin: {}, artifact: { organization_id: "org" } };
  assert.deepEqual(plain(await loadPlanAction({ user: null, reviewer: true, artifact }).updateInstructionalPlanStatusAction("curso", "STEP_APPROVED")),
    { success: false, error: "Unauthorized" });
  assert.deepEqual(plain(await loadPlanAction({ user, reviewer: false, artifact }).updateInstructionalPlanStatusAction("curso", "STEP_APPROVED")),
    { success: false, error: "Forbidden: Requiere rol de Arquitecto o Admin" });
  assert.deepEqual(plain(await loadPlanAction({ user, reviewer: true, artifact: null }).updateInstructionalPlanStatusAction("curso", "STEP_APPROVED")),
    { success: false, error: "Artifact not found or inaccessible" });
  assert.equal(delegated.length, 0);
  assert.deepEqual(plain(await loadPlanAction({ user, reviewer: true, artifact }).updateInstructionalPlanStatusAction("curso", "STEP_APPROVED")), { success: true });
  assert.deepEqual(delegated, ["plan"]);

  // Materiales: el contexto real de la acción resuelve sesión, organización y rol revisor.
  const materialsQa = {
    submitMaterialsToQa: async () => { delegated.push("enviar"); return { success: true }; },
    applyMaterialsQaDecision: async (_admin: unknown, input: { reviewedBy: string }) => { delegated.push(`decidir:${input.reviewedBy}`); return { success: true }; },
  };
  const loadMaterialsAction = (auth: { user: unknown; reviewer: boolean; materials: unknown }) => {
    const context = load("src/domains/materials/actions/materials-action-context.ts", {
      "@/lib/server/artifact-action-auth": { getAuthenticatedUser: async () => auth.user, canReviewContent: async () => auth.reviewer, getAuthorizedArtifactAdmin: async () => null },
      "@/utils/supabase/server": { createClient: async () => ({}) },
      "./materials-action-helpers": { getAuthorizedMaterialsAdmin: async () => auth.materials, getAuthorizedMaterialLessonAdmin: async () => null },
    });
    return load<typeof import("../../materials/actions/materials.actions")>("src/domains/materials/actions/materials.actions.ts", {
      "@/lib/errors": errors, "@/lib/material-generation-error": {}, "../../course-delivery/services/academy-scope.server": {},
      "../../course-delivery/lib/academy-scope": {}, "@/lib/server/artifact-action-auth": {}, "@/lib/server/pipeline-dirty-actions": {},
      "@/domains/video-duration/video-duration-policy": {}, "@/domains/video-duration/video-duration-plan": {},
      "../services/materials-generation-recovery": {}, "../services/materials-qa.service": materialsQa, "../lib/material-retry-error": {},
      "./materials-action-context": context, "./materials-action-helpers": {}, "./materials-action-db": {},
    });
  };
  const materials = { admin: {}, artifactId: "curso", materials: packageRow };
  delegated.length = 0;
  assert.deepEqual(plain(await loadMaterialsAction({ user: null, reviewer: true, materials }).applyMaterialsQaDecisionAction("materials", "APPROVED")),
    { success: false, error: "Unauthorized" });
  assert.deepEqual(plain(await loadMaterialsAction({ user, reviewer: false, materials }).applyMaterialsQaDecisionAction("materials", "APPROVED")),
    { success: false, error: "Forbidden: Requiere rol de Arquitecto o Admin" });
  assert.deepEqual(plain(await loadMaterialsAction({ user, reviewer: true, materials: null }).applyMaterialsQaDecisionAction("materials", "APPROVED")),
    { success: false, error: "Materials not found or inaccessible" });
  assert.deepEqual(plain(await loadMaterialsAction({ user: null, reviewer: true, materials }).submitMaterialsToQaAction("materials")),
    { success: false, error: "Unauthorized" });
  assert.equal(delegated.length, 0);
  // Enviar a QA no exige rol revisor; decidir sí.
  assert.deepEqual(plain(await loadMaterialsAction({ user, reviewer: false, materials }).submitMaterialsToQaAction("materials")), { success: true });
  assert.deepEqual(plain(await loadMaterialsAction({ user, reviewer: true, materials }).applyMaterialsQaDecisionAction("materials", "APPROVED")), { success: true });
  assert.deepEqual(delegated, ["enviar", "decidir:a@example.com"]);
});
