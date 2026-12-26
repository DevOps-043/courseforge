import assert from "node:assert/strict";
import type { SupabaseClient } from "@supabase/supabase-js";
import { documentFixture } from "./delivery-documents.fixture";

export const ORGANIZACION = "20000000-0000-4000-8000-000000000002";
export const OTRA_ORGANIZACION = "30000000-0000-4000-8000-000000000003";
export type Fila = Record<string, unknown>;
type Politica = "WEB_ONLY" | "DOCUMENTS_ONLY" | "DOCUMENTS_AND_WEB" | null;

/** Doble que aplica proyecciones, filtros y orden; no devuelve columnas no solicitadas. */
export function prepararLecturas(politica: Politica = "WEB_ONLY") {
  const { id, context, material } = documentFixture();
  const fuente = context.sources[0];
  const filaFuente = { id: fuente.id, curation_id: "curacion", lesson_id: fuente.lessonId,
    source_ref: fuente.reference, source_title: fuente.title, source_rationale: fuente.rationale,
    apta: true, url_status: "OK", validation_report: { status: "valid", content_excerpt: "Texto simulado" }, notes: null,
    columna_adicional: { conservada: true } };
  const filas: Record<string, Fila[]> = {
    artifacts: [{ id, organization_id: ORGANIZACION, idea_central: "Curso de prueba" }],
    syllabus: [{ artifact_id: id, state: "STEP_APPROVED", modules: [
      { title: "Módulo", lessons: context.lessons.map(item => ({ id: item.id, title: item.title, objective_specific: item.objective })) },
      { title: "Módulo adicional", lessons: [{ title: "Lección sin id" }] },
    ] }],
    instructional_plans: [{ artifact_id: id, state: "STEP_APPROVED", lesson_plans: [{ lesson_id: "lesson", components: ["READING"] }] }],
    materials: [{ artifact_id: id, id: "paquete", state: "PHASE3_APPROVED", version: 3, content: material }],
    curation: [{ artifact_id: id, id: "curacion", state: "PHASE2_APPROVED", qa_decision: { approved: true } }],
    curation_rows: [
      { ...filaFuente, id: "z-invalida", validation_report: { status: "invalid" } },
      filaFuente,
      { ...filaFuente, id: "a-fuente", source_title: null, source_rationale: null, validation_report: {} },
      { ...filaFuente, id: "d-url", url_status: "NOT_FOUND" },
      { ...filaFuente, id: "c-rechazada", apta: false },
      { ...filaFuente, id: "b-sin-estado", validation_report: null },
    ],
    course_source_settings: politica ? [{ artifact_id: id, policy: politica, revision: 2, approved_revision: 2, organization_id: ORGANIZACION }] : [],
  };
  // El orden de las fuentes documentales también forma parte del contrato.
  const documental = { sources: [
    { ...fuente, id: "documento-z", reference: "document:z", evidence: { content_excerpt: "Documento Z" } },
    { ...fuente, id: "documento-a", reference: "document:a", evidence: { content_excerpt: "Documento A" } },
  ], revision: 2, policy: politica, metadata: { conservada: true } };
  const consultas: { tabla: string; columnas: string; filtros: [string, unknown][]; orden?: string; valores?: Fila }[] = [];
  let unidadActual: string | null = null;
  const lecturas: { unidad: string | null; tabla: string; columnas: string; bytes: number }[] = [];
  const rpcs: { nombre: string; argumentos: Record<string, unknown> }[] = [];
  const errores: Record<string, boolean> = {};
  const admin = {
    from(tabla: string) {
      const consulta = { tabla, columnas: "*", filtros: [] as [string, unknown][], orden: undefined as string | undefined, valores: undefined as Fila | undefined };
      const limites: [string, string][] = [];
      consultas.push(consulta);
      const resultado = (varias = false) => {
        if (errores[tabla]) return { data: null, error: { code: "ERROR_SIMULADO" } };
        let datos = (filas[tabla] || []).filter(fila => consulta.filtros.every(([campo, valor]) => fila[campo] === valor));
        datos = datos.filter(fila => limites.every(([campo, valor]) => typeof fila[campo] === "string" && fila[campo] > valor));
        if (consulta.valores) for (const fila of datos) Object.assign(fila, structuredClone(consulta.valores));
        const orden = consulta.orden;
        if (orden) datos = [...datos].sort((a, b) => String(a[orden]).localeCompare(String(b[orden])));
        const proyectadas = datos.map(fila => consulta.columnas === "*" ? structuredClone(fila)
          : Object.fromEntries(consulta.columnas.split(",").map(campo => campo === "mode:document->config->>mode"
            ? ["mode", (fila.document as { config: { mode: string } })?.config?.mode]
            : [campo, structuredClone(fila[campo])])));
        const data = varias ? proyectadas : proyectadas[0] ?? null;
        if (!consulta.valores) lecturas.push({ unidad: unidadActual, tabla, columnas: consulta.columnas, bytes: Buffer.byteLength(JSON.stringify(data), "utf8") });
        return { data, error: null };
      };
      const query = {
        select(columnas: string) { consulta.columnas = columnas; return query; },
        update(valores: Fila) { consulta.valores = valores; return query; },
        eq(campo: string, valor: unknown) { consulta.filtros.push([campo, valor]); return query; },
        gt(campo: string, valor: string) { limites.push([campo, valor]); return query; },
        order(campo: string) { consulta.orden = campo; return query; },
        async single() { return resultado(); }, async maybeSingle() { return resultado(); },
        then(resolve: (value: unknown) => unknown) { return Promise.resolve(resultado(true)).then(resolve); },
      };
      return query;
    },
    async rpc(nombre: string, argumentos: Record<string, unknown>) {
      rpcs.push({ nombre, argumentos });
      assert.equal(nombre, "read_course_source_delivery_evidence");
      assert.deepEqual(argumentos, { p_artifact: id });
      return errores[nombre] ? { data: null, error: { code: "ERROR_SIMULADO" } } : { data: structuredClone(documental), error: null };
    },
  } as unknown as SupabaseClient;
  return { id, admin, filas, consultas, rpcs, documental, errores, lecturas,
    marcarUnidad: (unidad: string | null) => { unidadActual = unidad; } };
}

