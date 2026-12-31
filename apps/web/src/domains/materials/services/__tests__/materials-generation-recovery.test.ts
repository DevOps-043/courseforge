import assert from "node:assert/strict";
import test from "node:test";
import type { SupabaseClient } from "@supabase/supabase-js";
import { recoverExpiredMaterialLessons, MATERIAL_LESSON_EXPIRED_MESSAGE, markMaterialsGenerationFailed } from "../materials-generation-recovery";
import { materialFailureLogDetail } from "../../../../lib/material-generation-error";

const now = Date.parse("2026-09-15T22:00:00Z");
const expired = { id: "lesson-1", state: "GENERATING", iteration_count: 4,
  updated_at: "2026-09-15T17:00:00Z", dod: { errors: ["Video requires correction"], control4_sources: "PASS" } };

function database(accepted = true, failure: unknown = null) {
  const filters: Array<[string, unknown]> = [];
  const writes: unknown[] = [];
  const query = {
    update: (value: unknown) => { writes.push(value); return query; },
    eq: (column: string, value: unknown) => { filters.push([column, value]); return query; },
    select: () => query,
    maybeSingle: async () => ({ data: accepted ? { id: expired.id } : null, error: failure }),
  };
  return { client: { from: () => query } as unknown as SupabaseClient, filters, writes };
}

test("expires individual retries without depending on parent GENERATING state", async () => {
  const db = database();
  const [lesson] = await recoverExpiredMaterialLessons(db.client, "materials-1", [expired], now);
  assert.equal(lesson.state, "NEEDS_FIX");
  assert.equal(lesson.dod.control4_sources, "PASS");
  assert.deepEqual(lesson.dod.errors, ["Video requires correction", MATERIAL_LESSON_EXPIRED_MESSAGE]);
  assert.deepEqual(db.filters, [["materials_id", "materials-1"], ["id", "lesson-1"], ["state", "GENERATING"],
    ["iteration_count", 4], ["updated_at", expired.updated_at]]);
});

test("does not expire fresh, completed or pending lessons", async () => {
  const db = database();
  const lessons = [{ ...expired, updated_at: new Date(now - 60_000).toISOString() },
    { ...expired, state: "APPROVABLE" }, { ...expired, state: "PENDING" }];
  assert.deepEqual(await recoverExpiredMaterialLessons(db.client, "materials-1", lessons, now), lessons);
  assert.equal(db.writes.length, 0);
});

test("concurrent newer iteration is neither overwritten nor reported as recovered", async () => {
  const db = database(false);
  assert.deepEqual(await recoverExpiredMaterialLessons(db.client, "materials-1", [expired], now), [expired]);
});

test("database failure is visible instead of reporting an empty course", async () => {
  const db = database(false, new Error("database unavailable"));
  await assert.rejects(recoverExpiredMaterialLessons(db.client, "materials-1", [expired], now), /database unavailable/);
});

test("dispatch failures persist a safe explanation only for the owning running version", async () => {
  const filters: Array<[string, unknown]> = [];
  let saved: { state?: string; qa_decision?: { notes: string } } = {};
  const query = {
    update: (value: typeof saved) => { saved = value; return query; },
    eq: (column: string, value: unknown) => { filters.push([column, value]); return query; },
    in: (column: string, value: unknown) => { filters.push([column, value]); return Promise.resolve({ error: null }); },
  };
  const client = { from: (table: string) => { assert.equal(table, "materials"); return query; } } as unknown as SupabaseClient;
  await markMaterialsGenerationFailed(client, "materials-1", 2, new Error("timeout with sensitive provider body"));
  assert.equal(saved.state, "PHASE3_NEEDS_FIX");
  assert.match(saved.qa_decision!.notes, /tiempo permitido/);
  assert.equal(saved.qa_decision!.notes.includes("sensitive"), false);
  assert.deepEqual(filters, [["id", "materials-1"], ["version", 2], ["state", ["PHASE3_GENERATING", "PHASE3_VALIDATING"]]]);
});

test("el fallo al inicializar conserva la causa curricular segura en el paquete", async () => {
  let notes = "";
  const query = {
    update: (value: { qa_decision: { notes: string } }) => { notes = value.qa_decision.notes; return query; },
    eq: () => query, in: async () => ({ error: null }),
  };
  const client = { from: () => query } as unknown as SupabaseClient;
  for (const code of ["MATERIAL_PLAN_CHANGED", "MATERIAL_PLAN_SYNC_SCHEMA"]) {
    await markMaterialsGenerationFailed(client, "materials", 2, { code, message: "texto privado de SQL" });
    assert.match(notes, new RegExp(code));
    assert.doesNotMatch(notes, /texto privado|GENERATION_FAILED/);
  }
});

test("el detalle de log conserva code y status que la serialización de Error descarta", () => {
  const failure = Object.assign(new Error("MATERIAL_PLAN_CHANGED"), { code: "MATERIAL_PLAN_CHANGED", status: 409 });
  assert.deepEqual(materialFailureLogDetail(failure), { name: "Error", code: "MATERIAL_PLAN_CHANGED", status: "409", message: "MATERIAL_PLAN_CHANGED", details: undefined, hint: undefined });
  assert.deepEqual(materialFailureLogDetail({ code: "P0001", message: "MATERIAL_PLAN_CHANGED", details: null, hint: "revisar" }),
    { name: "Error", code: "P0001", status: undefined, message: "MATERIAL_PLAN_CHANGED", details: undefined, hint: "revisar" });
  assert.deepEqual(materialFailureLogDetail("texto"), { name: "NonError", message: "texto" });
});
