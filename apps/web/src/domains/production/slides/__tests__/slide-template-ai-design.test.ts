import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { describe, it } from "node:test";
import type { BundleAgentAuthContext } from "../../bundle-agent/types";
import { parseSlideTemplateAgentSpec } from "../../bundle-agent/slide-template-package.service";
import { STATIC_TAGS } from "../import/imported-slide-sanitizer.service";
import {
  buildSlideTemplateDesignContract, designFromGeneratedHtml, generateSlideTemplateDesign, slideTemplateReferenceHtml,
  SlideTemplateDesignError, type SlideTemplateDesignProvider,
} from "../import/slide-template-ai-design.service";
import {
  completeSlideTemplateAiDesign, latestSlideTemplateAiDesignJob, requestSlideTemplateAiDesign, SlideTemplateAiDesignConflict,
  type SlideTemplateAiDesignRequest,
} from "../import/slide-template-ai-design-job.server";
import { createImportedTemplateStudioSpec } from "../import/imported-template-studio.service";
import { importedTemplateStudioOptionsSchema } from "../import/imported-template-base.contract";

const ORG = "10000000-0000-4000-8000-000000000001";
const OTHER_ORG = "20000000-0000-4000-8000-000000000002";
const USER = "30000000-0000-4000-8000-000000000003";

const field = (tag: string, role: string, max: number, text: string) => `<${tag} data-cf-role="${role}" data-cf-max="${max}">${text}</${tag}>`;
const slide = (id: string, inner: string) => `<section class="slide" id="${id}">${inner}</section>`;

/** HTML que cumple el contrato, con la paleta y la tipografía indicadas. */
function contractHtml(options: { background?: string; font?: string; extra?: string; omit?: string } = {}) {
  const slides = [
    slide("cover", field("h1", "title", 60, "Título de la sesión") + field("p", "subtitle", 110, "Subtítulo descriptivo")),
    slide("agenda", field("h2", "title", 60, "Recorrido") + `<ul>${field("li", "body", 70, "Primer tema")}${field("li", "body", 70, "Segundo tema")}${field("li", "body", 70, "Tercer tema")}</ul>`),
    slide("explanation", field("h2", "title", 60, "Explicación") + field("p", "body", 160, "Primer párrafo") + field("p", "body", 160, "Segundo párrafo") + field("p", "body", 160, "Tercer párrafo")),
    slide("concepts", field("h2", "title", 60, "Conceptos clave") + `<div class="cards">${field("p", "body", 90, "Concepto uno")}${field("p", "body", 90, "Concepto dos")}${field("p", "body", 90, "Concepto tres")}</div><span>Rótulo fijo</span>`),
    slide("question", field("h2", "title", 120, "¿Pregunta para reflexionar?")),
    slide("closing", field("h1", "title", 70, "Mensaje de cierre") + field("p", "body", 120, "Siguiente paso")),
  ].filter(item => !options.omit || !item.includes(`id="${options.omit}"`));
  return `<!doctype html><html><head><style>body{margin:0;background:${options.background ?? "#1b1530"}}.slide{width:1920px;height:1080px;position:relative;overflow:hidden;font-family:${options.font ?? "Georgia, serif"};color:#f4e9d8;padding:120px;box-sizing:border-box}.cards{display:grid;grid-template-columns:repeat(3,1fr);gap:40px}h1{font-size:110px}h2{font-size:72px}p,li{font-size:34px}</style></head><body>${slides.join("")}${options.extra ?? ""}</body></html>`;
}

function provider(responses: Array<string | ((user: string) => string)>, calls: string[] = []): SlideTemplateDesignProvider {
  let index = 0;
  return async ({ user }) => {
    calls.push(user);
    const next = responses[Math.min(index++, responses.length - 1)];
    return { text: typeof next === "function" ? next(user) : next, model: "modelo-prueba" };
  };
}
const answer = (html: string, summary = "Diseño editorial oscuro") => JSON.stringify({ summary, html });

describe("contrato y validación del HTML diseñado con IA", () => {
  it("el contrato deriva de las reglas reales del importador", () => {
    const contract = buildSlideTemplateDesignContract();
    for (const tag of STATIC_TAGS.filter(tag => tag !== "title" && tag !== "desc")) assert.ok(contract.etiquetas.includes(tag), tag);
    assert.ok(!contract.etiquetas.includes("script"));
    assert.ok("cover" in contract.propositos && "closing" in contract.propositos && !("any" in contract.propositos));
    assert.match(contract.campos.marcado, /data-cf-role/);
  });

  it("convierte el HTML en un diseño con propósitos y roles declarados; el texto no declarado queda como decoración", () => {
    const { design, issues } = designFromGeneratedHtml(contractHtml());
    assert.deepEqual(issues, []);
    assert.deepEqual(design!.layouts.map(layout => layout.purpose), ["cover", "agenda", "explanation", "concepts", "question", "closing"]);
    const concepts = design!.layouts[3];
    assert.deepEqual(concepts.fields.map(item => item.role), ["title", "body", "body", "body", "decoration"]);
    assert.deepEqual(concepts.fields.slice(1, 4).map(item => item.maxCharacters), [90, 90, 90]);
    assert.equal(design!.editingMode, "html-text");
    assert.doesNotMatch(JSON.stringify(design), /data-cf-role|data-cf-max/);
  });

  it("rechaza scripts, recursos externos y estructuras incompletas con mensajes accionables", () => {
    const scripted = designFromGeneratedHtml(contractHtml({ extra: `<script>alert(1)</script><img src="https://example.test/x.png">` }));
    assert.equal(scripted.design, null);
    assert.ok(scripted.issues.some(issue => /script/.test(issue)));
    assert.ok(scripted.issues.some(issue => /recursos externos/.test(issue)));
    const noClosing = designFromGeneratedHtml(contractHtml({ omit: "closing" }));
    assert.ok(noClosing.issues.some(issue => /id="closing"/.test(issue)));
    const noTitle = designFromGeneratedHtml(contractHtml().replace(field("h2", "title", 120, "¿Pregunta para reflexionar?"), "<h2>¿Pregunta?</h2><p data-cf-role=\"body\" data-cf-max=\"80\">Texto</p>"));
    assert.ok(noTitle.issues.some(issue => /exactamente un campo title/.test(issue)), JSON.stringify(noTitle.issues));
  });

  it("la referencia para rediseñar conserva roles y máximos y vuelve a validarse", () => {
    const { design } = designFromGeneratedHtml(contractHtml());
    const reference = slideTemplateReferenceHtml(design!);
    assert.match(reference, /data-cf-role="title"/);
    assert.match(reference, /data-cf-max="90"/);
    const again = designFromGeneratedHtml(reference);
    assert.deepEqual(again.issues, []);
    assert.deepEqual(again.design!.layouts.map(layout => layout.fields.map(item => item.role)), design!.layouts.map(layout => layout.fields.map(item => item.role)));
  });
});

describe("generación con proveedor simulado", () => {
  it("repara respuestas inválidas devolviendo los errores al modelo", async () => {
    const calls: string[] = [];
    const result = await generateSlideTemplateDesign({ instruction: "Editorial oscuro con serif", mode: "create", title: "Editorial",
      provider: provider(["no es json", answer(contractHtml({ extra: "<script>x()</script>" })), answer(contractHtml())], calls) });
    assert.equal(result.attempts, 3);
    assert.equal(calls.length, 3);
    assert.match(calls[1], /JSON válido/);
    assert.match(calls[2], /script/);
    assert.equal(result.summary, "Diseño editorial oscuro");
    assert.match(result.promptDigest, /^[a-f0-9]{64}$/);
  });

  it("falla con un mensaje claro y los problemas del último intento", async () => {
    await assert.rejects(() => generateSlideTemplateDesign({ instruction: "Algo", mode: "create", title: "X",
      provider: provider([answer(contractHtml({ omit: "cover" }))]) }),
      (error: SlideTemplateDesignError) => error instanceof SlideTemplateDesignError && /3 intentos/.test(error.message) && error.issues.some(issue => /cover/.test(issue)));
  });

  it("dos instrucciones distintas producen estéticas distintas y el rediseño recibe el HTML anterior", async () => {
    const dark = await generateSlideTemplateDesign({ instruction: "Editorial oscuro con serif", mode: "create", title: "A",
      provider: provider([answer(contractHtml({ background: "#101820", font: "Georgia, serif" }))]) });
    const calls: string[] = [];
    const pastel = await generateSlideTemplateDesign({ instruction: "Minimalista pastel con formas orgánicas", mode: "rewrite", title: "B", currentDesign: dark.design,
      provider: provider([answer(contractHtml({ background: "#fbe7ef", font: "'Trebuchet MS', sans-serif" }), "Pastel orgánico")], calls) });
    assert.notEqual(dark.design.css, pastel.design.css);
    assert.match(pastel.design.css, /#fbe7ef/);
    assert.notEqual(dark.promptDigest, pastel.promptDigest);
    const payload = JSON.parse(calls[0]);
    assert.equal(payload.modo, "rediseñar");
    assert.match(payload.html_actual, /data-cf-role="title"/);
    await assert.rejects(() => generateSlideTemplateDesign({ instruction: "x", mode: "rewrite", title: "C", provider: provider([""]) }), /versión anterior/);
  });
});

type Row = Record<string, unknown> & { id: string };

/** Supabase mínimo con orden, límite, inserción, filtros por organización y rutas JSON. */
function fakeAdmin() {
  const tables = new Map<string, Row[]>();
  const rows = (table: string) => { if (!tables.has(table)) tables.set(table, []); return tables.get(table)!; };
  const read = (row: Row, key: string) => {
    const path = key.split(/->>?/);
    return path.reduce<unknown>((value, part) => value && typeof value === "object" ? (value as Record<string, unknown>)[part] : undefined, row);
  };
  let clock = 0;
  class Query {
    private filters: Array<(row: Row) => boolean> = [];
    private sort: { key: string; ascending: boolean } | null = null;
    private max = Infinity;
    private mode: "read" | "insert" | "update" = "read";
    private payload: Record<string, unknown> = {};
    private counting = false;
    constructor(private table: string) {}
    select(_columns?: string, options?: { count?: string }) { this.counting = Boolean(options?.count); return this; }
    eq(key: string, value: unknown) { this.filters.push(row => read(row, key) === value); return this; }
    gte(key: string, value: string) { this.filters.push(row => String(read(row, key)) >= value); return this; }
    order(key: string, options: { ascending: boolean }) { this.sort = { key, ascending: options.ascending }; return this; }
    limit(count: number) { this.max = count; return this; }
    insert(payload: Record<string, unknown>) { this.mode = "insert"; this.payload = payload; return this; }
    update(payload: Record<string, unknown>) { this.mode = "update"; this.payload = payload; return this; }
    private run() {
      if (this.mode === "insert") {
        const row = { id: randomUUID(), created_at: new Date(Date.now() + clock++).toISOString(), ...this.payload } as Row;
        rows(this.table).push(row);
        return { data: [row], error: null };
      }
      const selected = rows(this.table).filter(row => this.filters.every(filter => filter(row)));
      if (this.mode === "update") { selected.forEach(row => Object.assign(row, this.payload)); return { data: selected, error: null }; }
      if (this.counting) return { data: null, error: null, count: selected.length };
      const sorted = this.sort ? [...selected].sort((left, right) => {
        const a = read(left, this.sort!.key) as string | number, b = read(right, this.sort!.key) as string | number;
        return (a > b ? 1 : a < b ? -1 : 0) * (this.sort!.ascending ? 1 : -1);
      }) : selected;
      return { data: sorted.slice(0, this.max), error: null };
    }
    async maybeSingle() { const result = this.run(); return { ...result, data: result.data?.[0] ?? null }; }
    async single() { return this.maybeSingle(); }
    then(resolve: (value: unknown) => unknown, reject?: (reason: unknown) => unknown) { return Promise.resolve(this.run()).then(resolve, reject); }
  }
  return { admin: { from: (table: string) => new Query(table) }, rows };
}

function context(admin: unknown, organizationId = ORG, platformRole = "ADMIN"): BundleAgentAuthContext {
  return { admin: admin as BundleAgentAuthContext["admin"], organizationId, userId: USER, platformRole };
}

function conversationWithInstruction(fake: ReturnType<typeof fakeAdmin>, instruction = "Editorial oscuro con serif") {
  const id = randomUUID();
  fake.rows("soflia_bundle_conversations").push({ id, organization_id: ORG, title: "Editorial", artifact_kind: "slide_template", status: "DRAFTING" });
  fake.rows("soflia_bundle_messages").push({ id: randomUUID(), conversation_id: id, organization_id: ORG, role: "USER",
    content_redacted: instruction, created_at: new Date(Date.now() - 1000).toISOString(), metadata: {} });
  return id;
}

describe("trabajo de diseño con IA en segundo plano", () => {
  it("registra el trabajo, lo despacha y no admite otro simultáneo, roles sin permiso ni otra organización", async () => {
    const fake = fakeAdmin();
    const id = conversationWithInstruction(fake);
    const dispatched: SlideTemplateAiDesignRequest[] = [];
    const job = await requestSlideTemplateAiDesign(context(fake.admin), id, "create", async request => { dispatched.push(request); });
    assert.equal(job.status, "PENDING");
    assert.equal(dispatched[0].jobId, job.id);
    assert.equal(dispatched[0].organizationId, ORG);
    await assert.rejects(() => requestSlideTemplateAiDesign(context(fake.admin), id, "create", async () => undefined), SlideTemplateAiDesignConflict);
    await assert.rejects(() => requestSlideTemplateAiDesign(context(fake.admin, ORG, "MEMBER"), id, "create", async () => undefined), /administrador/);
    await assert.rejects(() => requestSlideTemplateAiDesign(context(fake.admin, OTHER_ORG), id, "create", async () => undefined), /no existe/);
    await assert.rejects(() => requestSlideTemplateAiDesign(context(fake.admin), id, "rewrite", async () => undefined), /Diseña primero|en curso/);
  });

  it("completa el trabajo con una versión nueva y procedencia; los despachos obsoletos no actúan", async () => {
    const fake = fakeAdmin();
    const id = conversationWithInstruction(fake);
    let request!: SlideTemplateAiDesignRequest;
    await requestSlideTemplateAiDesign(context(fake.admin), id, "create", async value => { request = value; });
    const completed = await completeSlideTemplateAiDesign(context(fake.admin), request,
      async () => ({ provider: provider([answer(contractHtml())]), systemPrompt: "prompt de la organización" }));
    assert.equal(completed.status, "DONE");
    const specs = fake.rows("soflia_bundle_specs");
    assert.equal(specs.length, 1);
    const spec = parseSlideTemplateAgentSpec(specs[0].spec_json);
    assert.equal(spec.generatedDesign?.revision, 1);
    assert.equal(spec.generatedDesign?.model, "modelo-prueba");
    assert.equal(spec.importedDesign?.layouts.length, 6);
    assert.equal(spec.designBase, undefined);
    assert.doesNotMatch(JSON.stringify(spec), /Editorial oscuro con serif/);
    const job = latestSlideTemplateAiDesignJob(fake.rows("soflia_bundle_messages").filter(row => row.role === "TOOL") as never);
    assert.equal(job?.status, "DONE");
    assert.equal((await completeSlideTemplateAiDesign(context(fake.admin), request, async () => null)).status, "SKIPPED");

    // Ajustar y guardar sin IA conserva la procedencia y admite elegir diseños.
    const saved = await createImportedTemplateStudioSpec({ context: context(fake.admin), title: "Editorial", latestSpec: specs[0].spec_json,
      options: { layoutIds: ["design-1", "design-3", "design-6"] }, messages: [] });
    assert.equal(saved.spec.generatedDesign?.revision, 1);
    assert.deepEqual(saved.spec.importedDesign?.layouts.map(layout => layout.id), ["design-1", "design-3", "design-6"]);

    // El rediseño parte de la versión guardada.
    fake.rows("soflia_bundle_messages").push({ id: randomUUID(), conversation_id: id, organization_id: ORG, role: "USER",
      content_redacted: "Pastel orgánico", created_at: new Date(Date.now() + 10_000).toISOString(), metadata: {} });
    let rewrite!: SlideTemplateAiDesignRequest;
    await requestSlideTemplateAiDesign(context(fake.admin), id, "rewrite", async value => { rewrite = value; });
    const calls: string[] = [];
    assert.equal((await completeSlideTemplateAiDesign(context(fake.admin), rewrite,
      async () => ({ provider: provider([answer(contractHtml({ background: "#fbe7ef" }), "Pastel")], calls), systemPrompt: null }))).status, "DONE");
    assert.equal(JSON.parse(calls[0]).instruccion, "Pastel orgánico");
    assert.equal(parseSlideTemplateAgentSpec(fake.rows("soflia_bundle_specs").at(-1)!.spec_json).generatedDesign?.revision, 2);
  });

  it("sin proveedor o sin diseño válido registra el fallo y permite reintentar", async () => {
    const fake = fakeAdmin();
    const id = conversationWithInstruction(fake);
    let request!: SlideTemplateAiDesignRequest;
    await requestSlideTemplateAiDesign(context(fake.admin), id, "create", async value => { request = value; });
    assert.equal((await completeSlideTemplateAiDesign(context(fake.admin), request, async () => null)).status, "FAILED");
    const tool = fake.rows("soflia_bundle_messages").filter(row => row.role === "TOOL");
    assert.match(String(tool.at(-1)!.content_redacted), /OpenAI/);
    assert.equal(fake.rows("soflia_bundle_specs").length, 0);

    let retry!: SlideTemplateAiDesignRequest;
    await requestSlideTemplateAiDesign(context(fake.admin), id, "create", async value => { retry = value; });
    assert.equal((await completeSlideTemplateAiDesign(context(fake.admin), retry,
      async () => ({ provider: provider([answer(contractHtml({ omit: "closing" }))]), systemPrompt: null }))).status, "FAILED");
    const failed = fake.rows("soflia_bundle_messages").at(-1)!;
    assert.ok(Array.isArray((failed.metadata as Record<string, unknown>).issues));
  });

  it("un trabajo pendiente antiguo se proyecta como fallido", () => {
    const job = latestSlideTemplateAiDesignJob([{ content_redacted: "Diseñando…", created_at: "2026-12-23T00:00:00.000Z",
      metadata: { aiDesignJob: { id: randomUUID(), status: "PENDING", mode: "create", requestedAt: "2026-12-23T00:00:00.000Z" } } }],
    Date.parse("2026-12-23T00:20:00.000Z"));
    assert.equal(job?.status, "FAILED");
  });

  it("las opciones del estudio no combinan el diseño con IA con una base", () => {
    assert.equal(importedTemplateStudioOptionsSchema.safeParse({ aiDesign: "create" }).success, true);
    assert.equal(importedTemplateStudioOptionsSchema.safeParse({ aiDesign: "create", baseRunId: randomUUID() }).success, false);
    assert.equal(importedTemplateStudioOptionsSchema.safeParse({ aiDesign: "rewrite", reviseWithAi: true }).success, false);
  });
});
