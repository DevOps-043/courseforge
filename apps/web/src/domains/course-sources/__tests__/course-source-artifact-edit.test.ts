import assert from "node:assert/strict";
import test from "node:test";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as videoPolicy from "../../video-duration/video-duration-policy";
import { CourseSourceError } from "../course-source-error";
import { canRetryUnclaimedDocumentaryBase } from "../course-source-base-progress";
import { SOURCE_GENERATION_LIMITS } from "../course-source-generation";
import { BASE_OBJECTIVE_LIMITS, normalizeBaseObjectives, validateArtifactBase } from "../../artifacts/lib/artifact-base-validation";
import * as statusError from "../../artifacts/lib/artifact-status-error";
const course = "10000000-0000-4000-8000-000000000001";
const updatedAt = "2026-01-01T00:00:00.000Z";
const currentBase = { nombres: ["Curso inicial", "Curso alternativo", "Curso práctico"], objetivos: ["Aplicar el manual", "Analizar los criterios", "Describir el proceso"], descripcion: { texto: "Descripción suficientemente extensa para el curso documental.", resumen: null } };
function fixture(documentary = false, authorized = true, reject = false, stale = false, escalated = false, statusErrorCode = "") {
  const writes: Record<string, unknown>[] = [];
  const filters: Record<string, unknown> = {};
  let selection = "";
  let dirty = 0;
  const reviews: unknown[] = [];
  const query = {
    update: (value: Record<string, unknown>) => {
      writes.push(value);
      return query;
    },
    eq: (key: string, value: unknown) => {
      filters[key] = value;
      return query;
    },
    is: (key: string, value: unknown) => {
      filters[key] = value;
      return query;
    },
    select: (columns: string) => { selection = columns; return query; },
    maybeSingle: async () => statusErrorCode ? { data: null, error: { message: statusErrorCode } } : ({ data: selection.includes("source_evidence_id") ? { ...currentBase, state: escalated ? "ESCALATED" : "APPROVED", updated_at: updatedAt, generation_metadata: {}, source_evidence_id: escalated ? null : course } : stale && documentary ? null : { id: course, updated_at: updatedAt }, error: null }),
    single: async () => ({ data: { state: "GENERATING", generation_metadata: {
      run_id: course, started_at: "2026-01-01T00:00:00.000Z", base_queue: { invocations: 0 },
    } }, error: null }),
  };
  const action = load<{
    revalidateBaseEvidenceAction: (id: string, version: string) => Promise<{ success: boolean; error?: string }>;
    updateArtifactStatusAction: (id: string, status: string, version: string) => Promise<{ success: boolean; error?: string; requiresEvidence?: boolean }>;
    getArtifactGenerationSnapshotAction: (id: string) => Promise<{
      success: boolean; artifact?: { can_retry_documentary_base: boolean };
    }>;
    updateArtifactContentAction: (
      id: string,
      updates: unknown,
      expectedUpdatedAt?: string,
    ) => Promise<{ success: boolean; error?: string }>;
  }>("src/domains/artifacts/actions/artifact.actions.ts", {
    "@/lib/server/background-function-client": {},
    "../lib/artifact-generation-failure": {},
    "../../course-delivery/actions/delivery-initialization.actions": { configureCreatedArtifactDeliveryAction: async () => { throw new Error("Editar contenido no debe inicializar la modalidad"); } },
    "../../course-delivery/lib/delivery-initialization-policy": {},
    "../../course-delivery/config/delivery-enabled": {},
    "../../course-delivery/lib/delivery-hash": {},
    "@/lib/pipeline-generation-policy": {},
    "@/lib/errors": {},
    "@/utils/supabase/server": {
      createClient: async () => ({
        from: () => {
          throw new Error("La escritura no debe usar el cliente de sesión");
        },
      }),
    },
    "@/utils/auth/platform-role": { CANONICAL_PLATFORM_ROLES: [] },
    "@/lib/server/tenant-context": {},
    "@/lib/server/artifact-action-auth": {
      canReviewContent: async () => true,
      getAuthenticatedUser: async () => ({ userId: course }),
      getAuthorizedArtifactAdmin: async () =>
        authorized
          ? {
              artifact: { organization_id: course },
              admin: {
                from: (table: string) => {
                  assert.equal(table, "artifacts");
                  return query;
                },
              },
            }
          : null,
    },
    "@/lib/server/pipeline-dirty-actions": {
      markDownstreamDirtyAction: async () => {
        dirty++;
      },
    },
    "@/domains/video-duration/video-duration-policy": videoPolicy,
    "@/domains/course-sources/course-source-settings": {
      readCourseSourcePolicy: async () =>
        documentary ? { policy: "DOCUMENTS_ONLY" } : null,
    },
    "@/domains/course-sources/course-source-error": { CourseSourceError },
    "@/domains/course-sources/course-source-base-progress": { canRetryUnclaimedDocumentaryBase },
    "@/domains/course-sources/course-source-generation": {
      SOURCE_GENERATION_LIMITS,
    },
    "@/domains/course-sources/course-source-generation.service": {
      prepareCourseGeneration: async () => ({ snapshotId: course }),
      attestCourseGeneration: async (_admin: unknown, _context: unknown, candidate: unknown) => {
        reviews.push(candidate);
        if (reject) throw new CourseSourceError(409, "La edición no está respaldada por el manual.", "UNSUPPORTED_OUTPUT", undefined, "OBJETIVOS");
        return "10000000-0000-4000-8000-000000000002";
      },
    },
    "@/lib/server/model-settings": { getPipelineModelSettings: async () => ({ model_name: "principal", fallback_model: "respaldo" }) },
    "../lib/artifact-base-validation": { BASE_OBJECTIVE_LIMITS, normalizeBaseObjectives, validateArtifactBase },
    "../lib/artifact-status-error": statusError,
  });
  return { action, writes, reviews, filters, dirty: () => dirty, selection: () => selection };
}

test("la lectura de Base usa las columnas de artifacts y la organización autorizada", async () => {
  const current = fixture();
  const result = await current.action.getArtifactGenerationSnapshotAction(course);
  assert.equal(result.success, true);
  assert.equal(result.artifact?.can_retry_documentary_base, true);
  assert.equal(current.filters.organization_id, course);
  assert.doesNotMatch(current.selection(), /qa_status/);
});
test("edición histórica usa autorización del recurso y campos permitidos, sin depender de grants documentales al navegador", async () => {
  const current = fixture();
  assert.equal(
    (
      await current.action.updateArtifactContentAction(course, {
        nombres: ["Curso revisado"],
      })
    ).success,
    true,
  );
  assert.deepEqual(JSON.parse(JSON.stringify(current.writes)), [
    { nombres: ["Curso revisado"] },
  ]);
  assert.equal(current.filters.organization_id, course);
  assert.equal(current.dirty(), 1);
  const forged = fixture();
  assert.equal(
    (
      await forged.action.updateArtifactContentAction(course, {
        nombres: ["Cambio"],
        organization_id: course,
      })
    ).success,
    false,
  );
  assert.equal(forged.writes.length, 0);
});
test("la edición documental revalida la Base completa y guarda un nuevo recibo", async () => {
  const current = fixture(true);
  const objectives = ["Aplicar los criterios del manual", ...currentBase.objetivos.slice(1)];
  const result = await current.action.updateArtifactContentAction(course, { objetivos: objectives }, updatedAt);
  assert.equal(result.success, true);
  assert.deepEqual(JSON.parse(JSON.stringify(current.reviews)), [{ ...currentBase, objetivos: objectives }]);
  assert.equal(current.writes[0].source_evidence_id, "10000000-0000-4000-8000-000000000002");
  assert.equal(current.filters.updated_at, updatedAt);
  assert.equal(current.filters.state, "APPROVED");
  assert.equal(current.dirty(), 1);
});

test("la edición directa rechaza contenido sin respaldo, versiones obsoletas y accesos ajenos", async () => {
  const current = fixture(true, true, true);
  const result = await current.action.updateArtifactContentAction(course, {
    objetivos: ["Aplicar una política sin comprobar", ...currentBase.objetivos.slice(1)],
  });
  assert.equal(result.success, false);
  assert.match(result.error!, /Revisa los objetivos/);
  assert.equal(current.writes.length, 0);
  assert.equal(current.dirty(), 0);
  const changed = fixture(true);
  assert.equal((await changed.action.updateArtifactContentAction(course, { nombres: currentBase.nombres }, "2025-12-31T00:00:00.000Z")).success, false);
  assert.equal(changed.reviews.length, 0);
  const conflict = fixture(true, true, false, true);
  assert.equal((await conflict.action.updateArtifactContentAction(course, { nombres: currentBase.nombres })).success, false);
  assert.equal(conflict.dirty(), 0);
  const denied = fixture(false, false);
  assert.equal(
    (
      await denied.action.updateArtifactContentAction(course, {
        nombres: ["Cambio"],
      })
    ).success,
    false,
  );
  assert.equal(denied.writes.length, 0);
});

test("la edición señala el objetivo inválido antes de solicitar revisión", async () => {
  const current = fixture(true);
  const result = await current.action.updateArtifactContentAction(course, { objetivos: [...currentBase.objetivos, "Saber el manual"] });
  assert.match(result.error!, /objetivos 4.*aplicar/);
  assert.equal(current.reviews.length, 0);
  assert.equal(current.writes.length, 0);
});

test("vaciar una fila elimina el objetivo en Base web y documental antes de revisar y guardar", async () => {
  const kept = [...currentBase.objetivos, "Diseñar acuerdos"];
  for (const documentary of [false, true]) {
    const current = fixture(documentary);
    const result = await current.action.updateArtifactContentAction(course, { objetivos: [...kept, "  "] }, updatedAt);
    assert.equal(result.success, true);
    assert.deepEqual(current.writes[0].objetivos, kept);
    if (documentary) assert.deepEqual(JSON.parse(JSON.stringify(current.reviews)), [{ ...currentBase, objetivos: kept }]);
    const empty = fixture(documentary);
    assert.equal((await empty.action.updateArtifactContentAction(course, { objetivos: ["", " "] })).success, false);
    assert.equal(empty.writes.length, 0);
  }
  const tooFew = fixture(true);
  assert.equal((await tooFew.action.updateArtifactContentAction(course, { objetivos: ["Aplicar", "Identificar", " "] })).success, false);
  assert.equal(tooFew.reviews.length, 0);
});

for (const documentary of [false, true]) {
  test("la edición admite de tres a ocho objetivos con texto, documental=" + documentary, async () => {
    for (const size of [2, 3, 8, 9]) {
      const current = fixture(documentary);
      const objetivos = Array.from({ length: size }, (_, i) => "Aplicar criterio " + i);
      const result = await current.action.updateArtifactContentAction(course, { objetivos: [...objetivos, "  "] }, updatedAt);
      const valid = size === 3 || size === 8;
      assert.equal(result.success, valid);
      assert.equal(current.writes.length, valid ? 1 : 0);
      assert.equal(current.reviews.length, valid && documentary ? 1 : 0);
    }
  });
}

test("comprobar respaldo conserva los textos y no aprueba ni invalida fases posteriores", async () => {
  const current = fixture(true, true, false, false, true);
  assert.equal((await current.action.revalidateBaseEvidenceAction(course, updatedAt)).success, true);
  assert.deepEqual(JSON.parse(JSON.stringify(current.reviews)), [currentBase]);
  assert.deepEqual(Object.keys(current.writes[0]).sort(), ["generation_metadata", "source_evidence_id", "updated_at", "validation_report"]);
  assert.equal(current.dirty(), 0);
  assert.equal(current.filters.state, "ESCALATED");
  assert.equal(current.filters.organization_id, course);
  assert.equal(current.filters.updated_at, updatedAt);
});

test("una Base aprobada renueva su respaldo sin cambiar texto, aprobación ni fases posteriores", async () => {
  const current = fixture(true);
  assert.equal((await current.action.revalidateBaseEvidenceAction(course, updatedAt)).success, true);
  assert.deepEqual(JSON.parse(JSON.stringify(current.reviews)), [currentBase]);
  assert.deepEqual(Object.keys(current.writes[0]).sort(), ["generation_metadata", "source_evidence_id", "updated_at", "validation_report"]);
  assert.equal((current.writes[0].generation_metadata as { source_configuration_dirty?: boolean }).source_configuration_dirty, false);
  assert.equal(current.dirty(), 0);
  assert.equal(current.filters.state, "APPROVED");
});

test("no emite respaldo sin autorización, sin documentos o ante rechazo", async () => {
  for (const current of [fixture(true, false), fixture(false), fixture(true, true, true, false, true), fixture(true, true, true)]) {
    assert.equal((await current.action.revalidateBaseEvidenceAction(course, updatedAt)).success, false);
    assert.equal(current.writes.length, 0);
  }
  const changed = fixture(true, true, false, false, true);
  assert.equal((await changed.action.revalidateBaseEvidenceAction(course, "anterior")).success, false);
  assert.equal(changed.reviews.length, 0);
});

test("aprobar exige una fila actualizada en la versión y organización esperadas", async () => {
  const current = fixture(true, true, false, true);
  assert.equal((await current.action.updateArtifactStatusAction(course, "APPROVED", updatedAt)).success, false);
  assert.equal(current.filters.updated_at, updatedAt);
  assert.equal(current.filters.organization_id, course);
  assert.doesNotMatch(statusError.artifactStatusErrorMessage({ message: "dato reservado" }), /reservado/);
  assert.match(statusError.artifactStatusErrorMessage({ message: "SOURCE_GENERATION_STALE" }), /Comprueba/);
});

test("solo ofrece comprobar respaldo ante una aprobación con evidencia obsoleta", async () => {
  const current = fixture(true, true, false, false, false, "SOURCE_GENERATION_STALE");
  const approval = await current.action.updateArtifactStatusAction(course, "APPROVED", updatedAt);
  assert.equal(approval.success, false);
  assert.equal(approval.requiresEvidence, true);
  const rejected = await current.action.updateArtifactStatusAction(course, "REJECTED", updatedAt);
  assert.equal(rejected.requiresEvidence, false);
  const other = fixture(true, true, false, false, false, "SOURCE_REVIEW_REQUIRED");
  const missing = await other.action.updateArtifactStatusAction(course, "APPROVED", updatedAt);
  assert.equal(missing.requiresEvidence, false);
  assert.match(missing.error!, /política de fuentes/);
  const denied = fixture(true, false);
  assert.equal((await denied.action.revalidateBaseEvidenceAction(course, updatedAt)).success, false);
  assert.equal(denied.reviews.length, 0);
});
