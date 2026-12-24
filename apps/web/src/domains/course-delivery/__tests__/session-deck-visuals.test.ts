import assert from "node:assert/strict";
import test from "node:test";
import { createHash } from "node:crypto";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { documentFixture } from "./delivery-documents.fixture";
import * as deckModule from "../services/delivery-deck";
import * as sessionVisuals from "../../production/slides/visuals/session-slide-visual-assets.server";
import * as planning from "../../production/slides/visuals/slide-visual-asset-planning.service";
import * as fitting from "../../production/slides/import/imported-slide-fitting-ai.server";
import { analyzeImportedSlideHtml } from "../../production/slides/import/imported-slide-design.service";
import type { ImportedSlideDesign } from "../../production/slides/import/imported-slide-design.contract";
import type { SlideTemplateDesignSystem } from "../../production/slides/templates/slide-template-design-system.server";

const { buildSessionDeck, composeSessionDeck, SESSION_DECK_VERSION } = deckModule;
const LONG_POINT = "Compara las tareas por impacto y urgencia antes de reservar bloques de concentración en la agenda.";
const TEMPLATE_ID = "40000000-0000-4000-8000-000000000004";
const STORAGE = "https://proyecto.supabase.test/storage/v1/object/public/production-assets";

function fixture() {
  const data = documentFixture();
  data.material.slides[0].points = [LONG_POINT];
  return data;
}

function template(overrides: Partial<SlideTemplateDesignSystem> = {}): SlideTemplateDesignSystem {
  return { importedDesign: undefined, accent: "#aa3355", accent2: "#3355aa", background: undefined, fontPairing: undefined,
    font: { family: "Fraunces", source: "google", cssUrl: "https://fonts.example.test/fraunces.css" } as SlideTemplateDesignSystem["font"],
    muted: undefined, selectedSlideTemplateRunId: TEMPLATE_ID, surface: undefined, text: undefined, title: "Editorial",
    visualSlots: undefined, visualStyleGuide: "Ilustración editorial cálida", ...overrides };
}

function fakeStorage(existing = new Set<string>()) {
  const uploads: string[] = [];
  const bucket = {
    list: async (dir: string, options: { search: string }) => ({ data: existing.has(`${dir}/${options.search}`) ? [{ name: options.search }] : [], error: null }),
    upload: async (path: string) => { uploads.push(path); existing.add(path); return { error: null }; },
    getPublicUrl: (path: string) => ({ data: { publicUrl: `${STORAGE}/${path}` } }),
  };
  return { uploads, existing, storage: { from: () => bucket } };
}

test("el deck de sesión aplica la plantilla, descarta fuentes externas y planifica imágenes en diapositivas de concepto", async () => {
  const { workspace, id } = fixture();
  const output = await buildSessionDeck(workspace, id, { template: template(), planVisuals: true });
  assert.equal(output.version, SESSION_DECK_VERSION);
  assert.equal(output.qa.status, "PASS", JSON.stringify(output.qa.findings));
  assert.equal(output.deck.designSystem.accent, "#aa3355");
  assert.equal(output.deck.designSystem.font?.family, "Fraunces");
  // La CSP síncrona bloquea hojas y fuentes externas: no se emiten.
  assert.equal(output.deck.designSystem.font?.cssUrl, undefined);
  assert.doesNotMatch(output.html, /fonts\.example\.test/);
  const summary = planning.visualAssetPlanSummary(output.deck);
  assert.ok(summary.supportingCount >= 1 && summary.plannedCount === summary.supportingCount, JSON.stringify(summary));
  assert.equal(output.deck.slides[0].type, "concepto");
  assert.match(output.deck.slides[0].visualAssets?.supporting?.prompt || "", /Ilustración editorial cálida/);
});

test("sin plantilla ni imágenes el deck conserva la base SofLIA sin planificar visuales", async () => {
  const { workspace, id } = fixture();
  const output = await buildSessionDeck(workspace, id);
  assert.equal(planning.visualAssetPlanSummary(output.deck).plannedCount, 0);
  const planned = composeSessionDeck(output.deck, { template: template({ importedDesign: { layouts: [] } as never }), planVisuals: true });
  // Las plantillas importadas aún no declaran espacios de imagen.
  assert.equal(planning.visualAssetPlanSummary(planned).plannedCount, 0);
});

test("las imágenes de sesión se generan una vez, se reutilizan por ruta determinista y registran fallos", async () => {
  const { workspace, id } = fixture();
  const { deck } = await buildSessionDeck(workspace, id, { planVisuals: true });
  const storage = fakeStorage();
  let calls = 0;
  const provider = async () => { calls += 1; return { image: Buffer.from("png"), model: "modelo" }; };
  const first = await sessionVisuals.generateSessionSlideVisualAssets({ admin: storage as never, deckSpec: deck, organizationId: "org", sessionId: id, provider });
  assert.equal(first.generatedCount, calls);
  assert.ok(calls >= 1);
  const asset = first.deckSpec.slides[0].visualAssets?.supporting;
  assert.equal(asset?.status, "READY");
  assert.equal(asset?.url, `${STORAGE}/${sessionVisuals.sessionVisualStoragePath("org", id, asset!)}`);
  assert.equal(asset?.checksum, createHash("sha256").update("png").digest("hex"));

  const again = await sessionVisuals.generateSessionSlideVisualAssets({ admin: storage as never, deckSpec: deck, organizationId: "org", sessionId: id,
    provider: async () => { throw new Error("no debe llamarse"); } });
  assert.equal(again.reusedCount, first.generatedCount);
  assert.equal(again.generatedCount, 0);

  const failing = await sessionVisuals.generateSessionSlideVisualAssets({ admin: fakeStorage() as never, deckSpec: deck, organizationId: "org", sessionId: id,
    provider: async () => { throw new Error("cuota agotada"); } });
  assert.equal(failing.failedCount, first.generatedCount);
  assert.equal(failing.deckSpec.slides[0].visualAssets?.supporting?.status, "FAILED");

  const skipped = await sessionVisuals.generateSessionSlideVisualAssets({ admin: fakeStorage() as never, deckSpec: deck, organizationId: "org", sessionId: id, provider: null });
  assert.equal(skipped.skippedReason, "missing_openai_key");
});

type Row = Record<string, unknown> & { id: string; metadata?: Record<string, unknown> };

/** Supabase mínimo: filtros eq (incluido metadata->>clave), upsert, update y orden. */
function fakeAdmin(storage = fakeStorage()) {
  const rows = new Map<string, Row>();
  function matches(row: Row, filters: Array<[string, unknown]>) {
    return filters.every(([key, value]) => key.startsWith("metadata->>")
      ? String(row.metadata?.[key.slice(11)]) === String(value) : row[key] === value);
  }
  function query(filters: Array<[string, unknown]> = [], patch?: Record<string, unknown>) {
    const builder = {
      select: () => builder,
      eq: (key: string, value: unknown) => query([...filters, [key, value]], patch),
      order: () => builder,
      limit: () => builder,
      maybeSingle: async () => {
        const row = [...rows.values()].find(row => matches(row, filters));
        if (row && patch) rows.set(row.id, { ...row, ...structuredClone(patch) });
        return { data: row ? rows.get(row.id) : null, error: null };
      },
      then: (resolve: (value: unknown) => unknown) => {
        if (patch) for (const row of rows.values()) if (matches(row, filters)) rows.set(row.id, { ...row, ...structuredClone(patch) });
        return Promise.resolve({ error: null }).then(resolve);
      },
    };
    return builder;
  }
  return {
    rows,
    storage: storage.storage,
    from: () => ({
      select: () => query(),
      upsert: async (row: Row) => { rows.set(row.id, { ...rows.get(row.id), ...structuredClone(row) }); return { error: null }; },
      update: (patch: Record<string, unknown>) => query([], patch),
    }),
  };
}

function deckServer(options: { workspace: ReturnType<typeof fixture>["workspace"]; admin: ReturnType<typeof fakeAdmin>;
  dispatched: unknown[]; resolveTemplate?: (params: { slideTemplateRunId?: string | null }) => Promise<SlideTemplateDesignSystem | null> }) {
  class SlideTemplateSelectionError extends Error {}
  const server = load<typeof import("../services/delivery-deck.server")>("src/domains/course-delivery/services/delivery-deck.server.ts", {
    "./delivery-access": { requireDeliveryAccess: async () => ({ admin: options.admin, tenant: { organizationId: options.workspace.organization_id, userId: "user" } }) },
    "./delivery-repository": { readDeliveryWorkspace: async () => options.workspace, readDeliveryContext: async () => ({}) },
    "./delivery-readiness": { deliveryReadiness: () => ({ materialsReady: true }) },
    "../config/delivery-enabled": { deliveryEnabled: () => true },
    "./delivery-deck": deckModule,
    "../../production/slides/templates/slide-template-design-system.server": {
      SlideTemplateSelectionError,
      resolveSlideTemplateDesignSystem: options.resolveTemplate ?? (async (params: { slideTemplateRunId?: string | null }) => {
        if (!params.slideTemplateRunId) return null;
        if (params.slideTemplateRunId !== TEMPLATE_ID) throw new SlideTemplateSelectionError("Plantilla de slides no encontrada para esta organizacion.");
        return template();
      }),
    },
    "../../production/slides/import/imported-slide-bundle-assets.server": { detachedImportedDesign: (design: unknown) => design },
    "../../production/slides/import/imported-slide-fitting-ai.server": { ...fitting, defaultImportedFitProvider: async () => null },
    "../../production/slides/visuals/session-slide-visual-assets.server": sessionVisuals,
    "../../production/slides/visuals/slide-visual-asset-planning.service": planning,
    "../../../lib/server/background-function-client": { dispatchBackgroundFunctionJson: async (name: string, payload: unknown) => { options.dispatched.push({ name, payload }); } },
    "../../../lib/server/background-payload-signature": { signBackgroundPayload: (payload: unknown) => payload },
    "../../../lib/server/operational-logger": { createOperationalLogger: () => ({ info() {}, warn() {}, error() {} }) },
  });
  return server;
}

test("producir guarda un snapshot íntegro, despacha las imágenes y las incorpora al completarse", async () => {
  const { workspace, id } = fixture();
  const admin = fakeAdmin();
  const dispatched: Array<{ name: string; payload: { checksum: string } }> = [];
  const server = deckServer({ workspace, admin, dispatched: dispatched as unknown[] });
  const access = await server.sessionDeckAccess(workspace.artifact_id, id);

  const produced = await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: TEMPLATE_ID });
  assert.equal(produced.status, "READY");
  assert.equal(produced.templateTitle, "Editorial");
  assert.equal(produced.visuals.status, "PENDING");
  assert.equal(dispatched.length, 1);
  assert.equal(dispatched[0].name, "session-deck-visuals-background");

  // Repetir con las mismas opciones no recompila ni vuelve a despachar.
  assert.equal((await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: TEMPLATE_ID })).id, produced.id);
  assert.equal(dispatched.length, 1);

  const completed = await server.completeSessionDeckVisuals(admin as never, dispatched[0].payload as never,
    async () => ({ image: Buffer.from("png"), model: "modelo" }));
  assert.equal(completed.status, "READY");
  const saved = await server.readSessionDeck(access);
  assert.equal(saved?.result.visuals.status, "READY");
  assert.ok((saved?.result.visuals.ready || 0) >= 1);
  assert.match(saved?.html || "", new RegExp(`<img src="${STORAGE}/slides/sessions/`));
  assert.equal(admin.rows.get(produced.id)?.metadata?.source_revision, workspace.revision);

  // Un despacho obsoleto (checksum anterior) ya no modifica el deck.
  assert.equal((await server.completeSessionDeckVisuals(admin as never, dispatched[0].payload as never, async () => { throw new Error("no"); })).status, "SKIPPED");
});

test("cambiar opciones vuelve a producir; una plantilla ajena se rechaza; un HTML alterado no se sirve", async () => {
  const { workspace, id } = fixture();
  const admin = fakeAdmin();
  const dispatched: unknown[] = [];
  const server = deckServer({ workspace, admin, dispatched });
  const access = await server.sessionDeckAccess(workspace.artifact_id, id);

  const base = await server.produceSessionDeck(access, workspace.revision, { generateVisuals: false });
  assert.equal(base.visuals.status, "NONE");
  assert.equal(base.templateTitle, null);
  assert.equal(dispatched.length, 0);
  assert.equal(JSON.stringify(await server.previousSessionDeckOptions(access)), JSON.stringify({ slideTemplateRunId: null, generateVisuals: false }));

  await assert.rejects(() => server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: "50000000-0000-4000-8000-000000000005" }),
    (error: Error & { status?: number }) => error.status === 422 && /no encontrada/.test(error.message));

  const templated = await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: TEMPLATE_ID, generateVisuals: false });
  assert.equal(templated.id, base.id);
  assert.equal(templated.templateTitle, "Editorial");

  const row = admin.rows.get(base.id)!;
  admin.rows.set(base.id, { ...row, content: { ...(row.content as object), html: "<!doctype html><p>alterado</p>" } });
  await assert.rejects(() => server.readSessionDeck(access), /integridad/);
  await assert.rejects(() => server.produceSessionDeck(access, workspace.revision - 1), /El curso cambió/);
});

/** Diseño importado estrecho: portada, cierre y un contenido de tres puntos de 40 caracteres. */
function narrowDesign(): ImportedSlideDesign {
  const html = `<html><head><style>.slide{padding:60px}</style></head><body>
    <section class="slide" id="portada"><h1>Portada original</h1><p>Subtítulo original</p></section>
    <section class="slide" id="explicacion"><h2>Contenido original</h2><p>Uno</p><p>Dos</p><p>Tres</p></section>
    <section class="slide" id="cierre"><h1>Cierre original</h1><p>Mensaje final</p></section></body></html>`;
  const { design } = analyzeImportedSlideHtml(html);
  return { ...design, layouts: design.layouts.map(layout => ({ ...layout,
    fields: layout.fields.map(field => ({ ...field, maxCharacters: field.role === "title" ? 90 : field.role === "body" ? 40 : field.maxCharacters })) })) };
}

async function reviewFixture(prompt: string) {
  const original = JSON.parse(prompt.split("ORIGINAL: ")[1].split("\nPROPUESTA:")[0]) as string;
  const proposed = JSON.parse(prompt.split("PROPUESTA: ")[1]) as string[];
  return { supported: true, explanation: "Revisión simulada", citations: proposed.map(claim => ({
    sourceId: "00000000-0000-4000-8000-000000000001", quote: original.slice(0, 2000), claim,
  })) };
}

/** Proveedor simulado: devuelve textos breves con la forma exacta que pide cada capacidad. */
const fittingProvider: fitting.ImportedFitProvider = Object.assign(async (prompt: string) => {
  const slides = JSON.parse(prompt.slice(prompt.indexOf("DIAPOSITIVAS:") + 13).trim()) as Array<{
    id: string; capacidad: { subtitulo: number | null; bullets: number[] } }>;
  return { slides: slides.map(slide => ({ id: slide.id, title: "Título ajustado",
    ...(slide.capacidad.subtitulo ? { subtitle: "Subtítulo breve" } : {}),
    bullets: slide.capacidad.bullets.map((_, index) => `Idea condensada del tema ${["principal", "aplicado", "práctico"][index % 3]}`) })) };
}, { review: reviewFixture });

test("una plantilla importada estrecha queda en preparación y el ajuste con IA la completa o informa lo que no cabe", async () => {
  const { workspace, id } = fixture();
  const design = narrowDesign();
  assert.deepEqual(design.layouts.map(layout => layout.purpose), ["cover", "explanation", "closing"]);
  const admin = fakeAdmin();
  const dispatched: Array<{ name: string; payload: { checksum: string } }> = [];
  const server = deckServer({ workspace, admin, dispatched: dispatched as unknown[],
    resolveTemplate: async () => template({ importedDesign: design, title: "Estrecha" }) });
  const access = await server.sessionDeckAccess(workspace.artifact_id, id);

  const produced = await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: TEMPLATE_ID, generateVisuals: false });
  assert.equal(produced.status, "PREPARING");
  assert.equal(produced.qa, null);
  assert.equal(produced.fit?.status, "PENDING");
  assert.ok((produced.fit?.slides || 0) >= 1);
  assert.equal(dispatched.length, 1);
  // Sin HTML todavía: la vista previa no se sirve mientras se ajusta.
  assert.equal((await server.readSessionDeck(access))?.html, "");

  // Sin proveedor configurado el ajuste falla de forma explícita y permite reintentar.
  const noKey = await server.completeSessionDeckBackground(admin as never, dispatched[0].payload as never, { fit: null });
  assert.equal(noKey.status, "FAILED");
  const failed = await server.readSessionDeck(access);
  assert.equal(failed?.result.status, "QA_FAILED");
  assert.match(failed?.result.fit?.messages?.[0] || "", /clave/);

  const retried = await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: TEMPLATE_ID, generateVisuals: false });
  assert.equal(retried.status, "PREPARING");
  assert.equal(dispatched.length, 2);
  const completed = await server.completeSessionDeckBackground(admin as never, dispatched[1].payload as never, { fit: fittingProvider });
  assert.notEqual(completed.status, "FAILED", JSON.stringify((await server.readSessionDeck(access))?.result));
  const saved = await server.readSessionDeck(access);
  assert.equal(saved?.result.status, "READY", JSON.stringify(saved?.result.qa?.findings));
  assert.equal(saved?.result.fit?.status, "DONE");
  assert.ok((saved?.result.fit?.rewritten || 0) >= 1);
  assert.match(saved?.html || "", /Idea condensada del tema principal/);
  assert.doesNotMatch(saved?.html || "", /Contenido original|Uno<|Dos<|Tres</);
});


test("un ajuste antiguo no sobrescribe la producción pendiente con otra plantilla", async () => {
  const { workspace, id } = fixture(); const admin = fakeAdmin(); const dispatched: Array<{ payload: Parameters<ReturnType<typeof deckServer>["completeSessionDeckBackground"]>[1] }> = [];
  const server = deckServer({ workspace, admin, dispatched, resolveTemplate: async () => template({ importedDesign: narrowDesign() }) });
  const access = await server.sessionDeckAccess(workspace.artifact_id, id);
  await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: TEMPLATE_ID, generateVisuals: false });
  let entered!: () => void, release!: () => void;
  const started = new Promise<void>(resolve => { entered = resolve; }), gate = new Promise<void>(resolve => { release = resolve; });
  const delayed = Object.assign(async (prompt: string) => { entered(); await gate; return fittingProvider(prompt); }, { review: fittingProvider.review });
  const old = server.completeSessionDeckBackground(admin as never, dispatched[0].payload, { fit: delayed });
  await started;
  const other = "50000000-0000-4000-8000-000000000005";
  await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: other, generateVisuals: false });
  assert.equal(dispatched[0].payload.checksum, dispatched[1].payload.checksum);
  assert.notEqual(dispatched[0].payload.jobId, dispatched[1].payload.jobId);
  release(); assert.equal((await old).status, "SKIPPED");
  assert.equal((await server.readSessionDeck(access))?.result.options.slideTemplateRunId, other);
  assert.equal((await server.readSessionDeck(access))?.result.status, "PREPARING");
});

test("un dato inventado por el ajuste no llega al HTML ni recibe QA PASS", async () => {
  const { workspace, id } = fixture(); const admin = fakeAdmin(); const dispatched: Array<{ payload: Parameters<ReturnType<typeof deckServer>["completeSessionDeckBackground"]>[1] }> = [];
  const server = deckServer({ workspace, admin, dispatched, resolveTemplate: async () => template({ importedDesign: narrowDesign() }) });
  const access = await server.sessionDeckAccess(workspace.artifact_id, id);
  await server.produceSessionDeck(access, workspace.revision, { slideTemplateRunId: TEMPLATE_ID, generateVisuals: false });
  const malicious: fitting.ImportedFitProvider = Object.assign(async (prompt: string) => {
    const rows = JSON.parse(prompt.split("DIAPOSITIVAS:")[1]) as Array<{ id: string; capacidad: { subtitulo: number | null; bullets: number[] } }>;
    return { slides: rows.map(row => ({ id: row.id, title: "Cifra inventada", ...(row.capacidad.subtitulo ? { subtitle: "Dato inventado" } : {}), bullets: row.capacidad.bullets.map(() => "La eficacia aumenta siempre un 99 %.") })) };
  }, { review: reviewFixture });
  assert.equal((await server.completeSessionDeckBackground(admin as never, dispatched[0].payload, { fit: malicious })).status, "FAILED");
  const saved = await server.readSessionDeck(access);
  assert.equal(saved?.html, ""); assert.equal(saved?.result.status, "QA_FAILED");
  assert.equal(saved?.result.fit?.status, "FAILED");
});

test("Hub produce una importada con mapa parcial sin generar imágenes ni rebajar QA", async () => {
  const { workspace, id, material } = fixture();
  material.slides[0].points = ["Compara los datos con su denominador y revisa las condiciones de la prueba antes de decidir."];
  const design = analyzeImportedSlideHtml('<html><head><style>.slide{width:1920px;height:1080px;padding:80px}h2{font-size:60px}p{font-size:32px}</style></head><body><section class="slide" id="explanation"><h2>Título</h2><p>Contenido</p></section></body></html>').design;
  const output = await buildSessionDeck(workspace, id, { template: template({ importedDesign: design, visualSlots: { center: [] } }), planVisuals: true });
  assert.equal(output.qa.status, "PASS", JSON.stringify(output.qa.findings));
  assert.equal(planning.visualAssetPlanSummary(output.deck).plannedCount, 0);
  assert.match(output.html, /Compara los datos con su denominador/);
});
