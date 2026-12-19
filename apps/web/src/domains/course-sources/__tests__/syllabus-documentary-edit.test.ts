import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { getModuleTitle } from "../../syllabus/lib/module-title";
import { reorderSyllabus, withSyllabusIdentities } from "../../syllabus/lib/reorder-syllabus";
import type { SyllabusModule, SyllabusRow } from "../../syllabus/types/syllabus.types";
import { CourseSourceError, sourcePersistenceError } from "../course-source-error";

const modules: SyllabusModule[] = [
  { title: "Registro", objective_general_ref: "Registrar solicitudes", lessons: [
    { title: "Campos", objective_specific: "Identificar datos", estimated_minutes: 20 },
    { title: "Respaldos", objective_specific: "Verificar registros", estimated_minutes: 25 },
  ] },
  { title: "Prioridad", objective_general_ref: "Organizar solicitudes", lessons: [
    { title: "Impacto", objective_specific: "Comparar prioridades", estimated_minutes: 30 },
  ] },
];
const current = { artifact_id: "curso", modules, source_evidence_id: "recibo-previo", state: "STEP_READY_FOR_QA" } as SyllabusRow;
const citations = [{ sourceId: "fuente", quote: "Texto literal del manual", claim: "Identificar datos" }];

function fixture(valid = true, rejectAudit = false, rejectCitation = false) {
  const calls: { name: string; input: Record<string, unknown> }[] = [];
  let reviews = 0;
  const query = { select: () => query, eq: () => query, single: async () => ({ data: { snapshot_id: "snapshot-previo", citations }, error: null }) };
  const admin = {
    from: (name: string) => { assert.equal(name, "course_source_generation_receipts"); return query; },
    rpc: async (name: string, input: Record<string, unknown>) => {
      calls.push({ name, input });
      if (name === "course_source_receipt_valid") return { data: valid, error: null };
      assert.equal(name, "attest_course_source_generation");
      return rejectCitation ? { data: null, error: { message: "SOURCE_CITATION_INVALID" } } : { data: "recibo-nuevo", error: null };
    },
  };
  const loaded = load<{
    isSyllabusReorder: (previous: SyllabusModule[], next: SyllabusModule[]) => boolean;
    attestEditedDocumentarySyllabus: (admin: unknown, artifact: string, organization: string, current: SyllabusRow, next: SyllabusModule[]) => Promise<string>;
  }>("src/domains/syllabus/services/syllabus-documentary-edit.ts", {
    "../../course-sources/course-source-error": { CourseSourceError, sourcePersistenceError },
    "../../course-sources/course-source-generation.service": {
      prepareCourseGeneration: async () => ({ snapshotId: "snapshot-actual" }),
      attestCourseGeneration: async () => {
        reviews++;
        if (rejectAudit) throw new CourseSourceError(409, "Sin respaldo");
        return "recibo-revisado";
      },
    },
    "../../../lib/server/model-settings": { getPipelineModelSettings: async () => ({ model_name: "modelo" }) },
    "../lib/module-title": { getModuleTitle },
    "../lib/reorder-syllabus": { withSyllabusIdentities },
  });
  return { admin, loaded, calls, reviews: () => reviews };
}

test("la permutación documental conserva identidades y permite mover módulos y lecciones", async () => {
  const f = fixture();
  const movedModule = reorderSyllabus(modules, { module: 0 }, { module: 1 });
  const movedLesson = reorderSyllabus(movedModule, { module: 1, lesson: 0 }, { module: 0, lesson: 0 });
  for (const next of [movedModule, movedLesson]) {
    assert.equal(f.loaded.isSyllabusReorder(modules, next), true);
    assert.equal(await f.loaded.attestEditedDocumentarySyllabus(f.admin, "curso", "organización", current, next), "recibo-nuevo");
    assert.deepEqual(f.calls.at(-1)?.input.p_output, next);
    assert.deepEqual(f.calls.at(-1)?.input.p_citations, citations);
  }
  assert.equal(f.reviews(), 0);
  assert.equal(f.calls.filter(call => call.name === "course_source_receipt_valid").length, 2);
});

test("editar contenido, sustituir identificadores o duplicar lecciones exige revisión nueva", async () => {
  const f = fixture(true, true);
  const candidate = reorderSyllabus(modules, { module: 0 }, { module: 1 });
  const modified = structuredClone(candidate);
  modified[0].lessons[0].objective_specific = "Inventar un criterio";
  assert.equal(f.loaded.isSyllabusReorder(modules, modified), false);
  const duplicate = structuredClone(candidate);
  duplicate[1].lessons[1] = duplicate[1].lessons[0];
  assert.equal(f.loaded.isSyllabusReorder(modules, duplicate), false);
  const changedId = structuredClone(candidate);
  changedId[0].id = "identidad-ajena";
  assert.equal(f.loaded.isSyllabusReorder(modules, changedId), false);
  await assert.rejects(f.loaded.attestEditedDocumentarySyllabus(f.admin, "curso", "organización", current, modified), { status: 409 });
  assert.equal(f.calls.length, 0);
});

test("un recibo obsoleto o una cita no conservada vuelve a verificar con fuentes vigentes", async () => {
  const moved = reorderSyllabus(modules, { module: 0, lesson: 0 }, { module: 0, lesson: 1 });
  for (const f of [fixture(false), fixture(true, false, true)]) {
    assert.equal(await f.loaded.attestEditedDocumentarySyllabus(f.admin, "curso", "organización", current, moved), "recibo-revisado");
    assert.equal(f.reviews(), 1);
  }
});
