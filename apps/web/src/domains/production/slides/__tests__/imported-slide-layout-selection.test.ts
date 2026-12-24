import { importedFitIsGrounded } from "../import/imported-slide-fit-grounding.service";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { before, describe, it } from "node:test";
import { prepareImportedSlideFile } from "../import/imported-slide-file-preparation.service";
import { analyzeImportedSlideHtml, inferImportedLayoutPurpose } from "../import/imported-slide-design.service";
import type { ImportedSlideDesign } from "../import/imported-slide-design.contract";
import {
  importedDeckMisfits, importedLayoutValues, importedSlidePurposes, paginateForImportedDesign, selectImportedLayout,
} from "../import/imported-slide-layout-selection.service";
import { fitImportedDeckWithModel, type ImportedFitProvider } from "../import/imported-slide-fitting-ai.server";
import { renderImportedCourseDeckSource } from "../import/imported-slide-renderer.service";
import { validateCourseDeckVisibleCopy } from "../validation/course-deck-qa.service";
import type { CourseDeckSpec, CourseSlideSpec } from "../specs/course-deck.schema";

// Plantilla real del equipo («SofLIA en vivo»), versionada como fixture de QA.
const FIXTURE = join(process.cwd(), "tools/qa/fixtures/SofLIA_en_vivo.html");
let design: ImportedSlideDesign;

/** Límites recomendados en la ficha técnica de la plantilla (Ficha_SofLIA_en_vivo.md). */
function withFichaLimits(source: ImportedSlideDesign): ImportedSlideDesign {
  return { ...source, layouts: source.layouts.map(layout => ({ ...layout, fields: layout.fields.map(field => ({ ...field,
    maxCharacters: field.role === "title" ? 70 : field.role === "subtitle" ? 120 : field.role === "body" ? 160 : field.maxCharacters })) })) };
}

function slide(overrides: Partial<CourseSlideSpec> & Pick<CourseSlideSpec, "type">): CourseSlideSpec {
  return { id: `slide_${overrides.type}`, order: 1, title: "Prioriza con intención", layout: "split",
    bodyBlocks: [{ kind: "paragraph", text: "Ordena tus tareas por impacto antes de reservar bloques de trabajo." }], ...overrides } as CourseSlideSpec;
}

function paragraphs(...texts: string[]): CourseSlideSpec["bodyBlocks"] {
  return texts.map(text => ({ kind: "paragraph" as const, text }));
}

before(async () => {
  const prepared = await prepareImportedSlideFile(new Blob([readFileSync(FIXTURE)]), () => undefined, true);
  design = withFichaLimits(analyzeImportedSlideHtml(prepared.html, prepared).design);
});

describe("propósitos semánticos y selección exacta de diseños importados", () => {
  it("infiere el propósito de los 13 diseños de la plantilla del equipo por id antes que por clase", () => {
    assert.deepEqual(design.layouts.map(layout => layout.purpose), [
      "cover", "agenda", "section", "statement", "explanation", "concepts", "comparison",
      "process", "data", "case", "question", "activity", "closing",
    ]);
    assert.equal(inferImportedLayoutPurpose("Comparación"), "comparison");
    assert.equal(inferImportedLayoutPurpose("sin pista"), "any");
  });

  it("los diseños semánticos solo se usan cuando el tipo los pide; el contenido general nunca cae en ellos", () => {
    assert.equal(importedSlidePurposes({ type: "concept" }).includes("comparison"), false);
    assert.equal(importedSlidePurposes({ type: "comparison" })[0], "comparison");
    assert.equal(importedSlidePurposes({ type: "concepto" }).at(-1), "any");
    for (let order = 1; order <= 6; order++) {
      for (const count of [1, 2, 3, 4]) {
        const texts = Array.from({ length: count }, (_, index) => `Punto ${index + 1} con detalle verificable para la sesión.`);
        const general = slide({ type: "concept", order, bodyBlocks: paragraphs(...texts) });
        let layout;
        try { layout = selectImportedLayout(design, general); } catch { continue; }
        assert.ok(!["agenda", "comparison", "process", "question", "activity", "data", "cover", "closing"].includes(layout.purpose), `${count}: ${layout.purpose}`);
      }
    }
  });

  it("ningún diseño elegido fuera de la portada deja campos de contenido vacíos ni excede sus máximos", () => {
    const types = ["objectives", "transition", "key_idea", "concept", "comparison", "process", "exercise", "knowledge_check", "summary"];
    for (const type of types) {
      for (const count of [0, 1, 2, 3, 4, 6]) {
        const candidate = slide({ type, subtitle: count === 0 ? "Una sesión práctica" : undefined,
          bodyBlocks: paragraphs(...Array.from({ length: count }, (_, index) => `Idea ${index + 1} explicada con suficiente contexto.`)) });
        let layout;
        try { layout = selectImportedLayout(design, candidate); } catch { continue; }
        const values = importedLayoutValues(candidate, layout);
        assert.ok(values.fits, `${type}/${count} → ${layout.id}`);
        assert.ok(values.values.filter(({ field }) => field.role === "body").every(({ value }) => value.trim()), `${type}/${count} → ${layout.id}`);
      }
    }
  });

  it("una portada con solo título usa el diseño de portada y elimina los campos vacíos al renderizar", () => {
    const cover = design.layouts.find(layout => layout.purpose === "cover")!;
    const titleOnly = slide({ type: "cover", id: "cover", title: "Conservar cada numerador junto a su denominador", bodyBlocks: [] });
    assert.equal(selectImportedLayout(design, titleOnly).id, cover.id);
    assert.deepEqual(importedDeckMisfits({ slides: [titleOnly] }, design), []);
    const deck = { importedDesign: design, slides: [titleOnly] } as unknown as CourseDeckSpec;
    const html = renderImportedCourseDeckSource(deck, design).slides[0].html;
    assert.ok(html.includes(titleOnly.title));
    for (const field of cover.fields.filter(item => item.role === "subtitle" || item.role === "body")) {
      assert.doesNotMatch(html, new RegExp(`data-cf-field="${field.id}"`), field.id);
    }
    assert.doesNotMatch(html, /de muestra/);
  });

  it("la portada admite huecos pero no textos sobrantes", () => {
    const cover = design.layouts.find(layout => layout.purpose === "cover")!;
    const capacity = cover.fields.filter(field => field.role === "subtitle" || field.role === "body").length;
    const crowded = slide({ type: "cover", id: "cover", bodyBlocks: paragraphs(...Array.from({ length: capacity + 1 }, (_, index) => `Idea ${index + 1} de apertura.`)) });
    assert.equal(importedLayoutValues(crowded, cover).fits, false);
    assert.throws(() => selectImportedLayout(design, crowded), /no cabe en la plantilla/);
    const full = slide({ type: "cover", id: "cover", bodyBlocks: paragraphs(...Array.from({ length: capacity }, (_, index) => `Idea ${index + 1} de apertura.`)) });
    assert.equal(importedLayoutValues(full, cover).emptyFields, 0);
  });

  it("pagina de forma determinista el contenido que excede los campos y conserva todo el texto", () => {
    const long = slide({ type: "concept", id: "largo", bodyBlocks: paragraphs(
      "Primero define el resultado esperado de la sesión. Después identifica las tareas que lo acercan.",
      "Agrupa las tareas similares para reducir cambios de contexto. Reserva bloques sin interrupciones.",
      "Revisa al final del día qué funcionó. Ajusta la planificación del día siguiente con esa evidencia.",
      "Comparte tus prioridades con el equipo para evitar urgencias que no aportan.",
      "Protege un bloque diario para el trabajo profundo.",
      "Cierra cada bloque anotando el siguiente paso concreto.",
      "Celebra los avances visibles para sostener el hábito.",
      "Repite el ciclo cada semana y compara resultados.",
      "Elimina las reuniones que no tienen una decisión clara.",
      "Delega las tareas que otra persona puede resolver mejor.",
    ) });
    assert.ok(importedDeckMisfits({ slides: [long] }, design).length === 1);
    const paginated = paginateForImportedDesign({ slides: [long] }, design);
    assert.ok(paginated.slides.length >= 2, String(paginated.slides.length));
    assert.deepEqual(importedDeckMisfits(paginated, design), []);
    assert.ok(paginated.slides.every((page, index) => page.id === `largo_p${index + 1}` && page.order === index + 1));
    const original = long.bodyBlocks.map(block => block.text).join(" ").replace(/\s+/g, " ");
    const kept = paginated.slides.flatMap(page => page.bodyBlocks.flatMap(block => block.kind === "bullets" ? block.items || [] : [block.text])).join(" ").replace(/\s+/g, " ");
    assert.equal(kept, original);
    // Repetir produce el mismo resultado.
    assert.equal(JSON.stringify(paginateForImportedDesign({ slides: [long] }, design)), JSON.stringify(paginated));
  });

  it("el QA usa la capacidad de la plantilla y nombra la diapositiva que no cabe", () => {
    const tooLong = "Una explicación que excede con claridad el máximo de caracteres recomendado por la ficha técnica para cada campo de contenido de esta plantilla.";
    const deck = { importedDesign: design, slides: [slide({ type: "concept", id: "excede", bodyBlocks: paragraphs(tooLong + tooLong) })] } as unknown as CourseDeckSpec;
    const finding = validateCourseDeckVisibleCopy(deck).find(item => item.code === "imported_layout_overflow");
    assert.equal(finding?.slideId, "excede");
    assert.equal(finding?.severity, "error");
    // Los presupuestos de la base (3 puntos, 68 caracteres) no aplican con plantilla importada.
    const fits = { importedDesign: design, slides: [slide({ type: "concept", id: "cabe", bodyBlocks: paragraphs(
      "Tres textos de contenido que superan los 68 caracteres de la base pero caben en la plantilla.",
      "Cada uno ocupa exactamente un campo del diseño elegido sin dejar ninguno vacío en la diapositiva.",
      "La selección exige coincidencia exacta entre textos y campos de contenido disponibles.") })] } as unknown as CourseDeckSpec;
    const clean = validateCourseDeckVisibleCopy(fits);
    assert.ok(!clean.some(item => item.code === "imported_layout_overflow" || item.code.startsWith("slide_too_many")), JSON.stringify(clean));
  });

  it("renderiza cada texto en su campo con el diseño elegido", () => {
    const comparison = design.layouts.find(layout => layout.purpose === "comparison")!;
    const count = comparison.fields.filter(field => field.role === "body").length;
    const texts = Array.from({ length: count }, (_, index) => `Contraste ${index + 1} entre urgencia e impacto.`);
    const deck = { importedDesign: design, slides: [slide({ type: "comparison", id: "compara", bodyBlocks: paragraphs(...texts) })] } as unknown as CourseDeckSpec;
    assert.equal(selectImportedLayout(design, deck.slides[0]).id, comparison.id);
    const html = renderImportedCourseDeckSource(deck, design).slides[0].html;
    for (const text of texts) assert.ok(html.includes(text), text);
    assert.doesNotMatch(html, /de muestra/);
  });
});

async function reviewFixture(prompt: string) {
  const original = JSON.parse(prompt.split("ORIGINAL: ")[1].split("\nPROPUESTA:")[0]) as string;
  const proposed = JSON.parse(prompt.split("PROPUESTA: ")[1]) as string[];
  return { supported: true, explanation: "Revisión simulada", citations: proposed.map(claim => ({
    sourceId: "00000000-0000-4000-8000-000000000001", quote: original.slice(0, 2000), claim,
  })) };
}

describe("ajuste de texto con IA a la plantilla importada", () => {
  const overflowing = () => ({ slides: [slide({ type: "concept", id: "ajustar", bodyBlocks: paragraphs("x".repeat(400)) })] });

  function proposal(bullets: string[], title = "Título ajustado"): ImportedFitProvider {
    return Object.assign(async (prompt: string) => {
      const slides = JSON.parse(prompt.slice(prompt.indexOf("DIAPOSITIVAS:") + 13).trim()) as Array<{ id: string; capacidad: { bullets: number[] } }>;
      return { slides: slides.map(item => ({ id: item.id, title, bullets: bullets.length ? bullets : item.capacidad.bullets.map((_, index) => `Idea ajustada con contexto ${["primero", "segundo", "tercero"][index % 3]}.`) })) };
    }, { review: reviewFixture });
  }

  it("reescribe solo lo que no cabe y el resultado ya encaja", async () => {
    let prompts = 0;
    const provider: ImportedFitProvider = Object.assign(async (prompt: string) => { prompts++; return proposal([])(prompt); }, { review: reviewFixture });
    const result = await fitImportedDeckWithModel({ deck: overflowing(), design, provider });
    assert.equal(prompts, 1);
    assert.equal(result.rewritten, 1);
    assert.deepEqual(result.remaining, []);
    assert.deepEqual(importedDeckMisfits(result.deck, design), []);
    // Un deck que ya cabe no consulta al modelo.
    let calls = 0;
    await fitImportedDeckWithModel({ deck: result.deck, design, provider: async () => { calls++; return {}; } });
    assert.equal(calls, 0);
  });

  it("reintenta con correcciones y después informa lo que sigue sin caber, sin truncar", async () => {
    const prompts: string[] = [];
    const result = await fitImportedDeckWithModel({ deck: overflowing(), design,
      provider: async prompt => { prompts.push(prompt); return proposal(["y".repeat(500)])(prompt); } });
    assert.equal(prompts.length, 2);
    assert.match(prompts[1], /CORRECCIONES DEL INTENTO ANTERIOR/);
    assert.equal(result.rewritten, 0);
    assert.equal(result.remaining[0]?.slideId, "ajustar");
    assert.equal(result.deck.slides[0].bodyBlocks[0].text, "x".repeat(400));
  });

  it("una respuesta que no es JSON válido no modifica el deck", async () => {
    const result = await fitImportedDeckWithModel({ deck: overflowing(), design, provider: async () => "no es json" });
    assert.equal(result.rewritten, 0);
    assert.equal(result.remaining.length, 1);
  });
});


it("el ajuste rechaza cifras nuevas, auditor ausente, rechazo y citas incompletas", async () => {
  const original = slide({ type: "concept", title: "Criterio documentado", bodyBlocks: paragraphs("Compara el impacto y la urgencia antes de reservar bloques en tu agenda.") });
  const invented = { ...original, bodyBlocks: paragraphs("La eficacia aumenta siempre un 99 %.") };
  let called = false;
  assert.equal(await importedFitIsGrounded(original, invented, async () => { called = true; return {}; }), false);
  assert.equal(called, false);
  const proposed = { ...original, bodyBlocks: paragraphs("Reserva bloques según impacto y urgencia.") };
  assert.equal(await importedFitIsGrounded(original, proposed), false);
  assert.equal(await importedFitIsGrounded(original, proposed, async () => ({ supported: false, explanation: "No respaldado", citations: [] })), false);
  assert.equal(await importedFitIsGrounded(original, proposed, async () => ({ supported: true, explanation: "Sin citas", citations: [] })), false);
  assert.equal(await importedFitIsGrounded(original, proposed, async () => ({ supported: true, explanation: "Solo cita el título", citations: [
    { sourceId: "00000000-0000-4000-8000-000000000001", quote: "Compara el impacto y la urgencia", claim: original.title },
  ] })), false);
  assert.equal(await importedFitIsGrounded(original, proposed, reviewFixture), true);
  assert.equal(await importedFitIsGrounded(original, original), true);
});


it("un presupuesto agotado no inicia ajuste ni auditoría ni cambia el original", async () => {
  const deck = { slides: [slide({ type: "concept", bodyBlocks: paragraphs("Texto original que excede la capacidad. ".repeat(20)) })] };
  let called = false;
  const result = await fitImportedDeckWithModel({ deck, design, deadlineAt: Date.now(), provider: async () => { called = true; return {}; } });
  assert.equal(called, false); assert.equal(result.deck, deck);
  assert.match(result.remaining[0].message, /plazo/);
});
