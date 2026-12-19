import assert from "node:assert/strict";
import { test } from "node:test";
import { readDeliveryContext } from "../services/delivery-repository";

const ARTIFACT = "10000000-0000-4000-8000-000000000001";
const ORGANIZATION = "20000000-0000-4000-8000-000000000002";
const OTHER = "30000000-0000-4000-8000-000000000003";

/** Cliente simulado que registra el orden de lectura y responde solo al artefacto de su organización. */
function client(owner = ORGANIZATION) {
  const reads: string[] = [];
  const rows: Record<string, unknown> = {
    syllabus: { modules: [], state: "STEP_APPROVED" }, instructional_plans: null,
    materials: { id: "materiales", artifact_id: ARTIFACT, state: "PHASE3_APPROVED", privado: "CONTENIDO_AJENO" }, curation: null,
  };
  const admin = {
    from(table: string) {
      const filters: Array<[string, unknown]> = [];
      const query = {
        select() { return query; }, order() { return query; },
        eq(column: string, value: unknown) { filters.push([column, value]); return query; },
        async single() {
          reads.push(table);
          const matches = filters.every(([column, value]) => column === "id" ? value === ARTIFACT : column === "organization_id" ? value === owner : true);
          return matches ? { data: { id: ARTIFACT, organization_id: owner, idea_central: "Curso" }, error: null }
            : { data: null, error: { code: "PGRST116", message: "0 rows" } };
        },
        async maybeSingle() { reads.push(table); return { data: rows[table] ?? null, error: null }; },
      };
      return query;
    },
  };
  return { admin: admin as never, reads };
}

test("el contexto no lee tablas sin organización si el artefacto es de otra organización", async () => {
  const { admin, reads } = client(OTHER);
  await assert.rejects(readDeliveryContext(admin, ARTIFACT, ORGANIZATION), /No se pudo verificar el contexto del curso/);
  assert.deepEqual(reads, ["artifacts"], "Ninguna lectura de syllabus, plan, materiales ni curación");
});

test("el contexto verifica el artefacto antes de leer sus datos y conserva la fila completa de materiales", async () => {
  const { admin, reads } = client();
  const original = (admin as { from: (table: string) => unknown }).from;
  // La política de fuentes vive en course-sources; aquí basta con que no exista.
  (admin as { from: (table: string) => unknown }).from = (table: string) => table === "course_source_settings"
    ? { select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: null }) }) }) } : original(table);
  const context = await readDeliveryContext(admin, ARTIFACT, ORGANIZATION);
  assert.equal(reads[0], "artifacts");
  assert.deepEqual([...reads.slice(1)].sort(), ["curation", "instructional_plans", "materials", "syllabus"]);
  assert.equal(context.syllabusApproved, true);
  assert.deepEqual(context.materials, { id: "materiales", artifact_id: ARTIFACT, state: "PHASE3_APPROVED", privado: "CONTENIDO_AJENO" });
});
