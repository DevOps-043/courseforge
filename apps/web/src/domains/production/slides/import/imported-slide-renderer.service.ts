import { load } from "cheerio";
import { createHash } from "node:crypto";
import postcss from "postcss";
import type { RenderableCourseDeck as CourseDeckSpec } from "../specs/course-deck.schema";
import { HtmlSlideImportError, type ImportedSlideDesign } from "./imported-slide-design.contract";
import { importedLayoutValues, selectImportedLayout } from "./imported-slide-layout-selection.service";

export { selectImportedLayout };
import { normalizeImportedSlideDesign } from "./imported-slide-design.service";
import { materializeImportedAssetCss } from "./imported-slide-asset-renderer";

/** Comparte la fuente entre presentación y exportación editorial. */
export function renderImportedCourseDeckSource(deck: CourseDeckSpec, value: ImportedSlideDesign) {
  const design = normalizeImportedSlideDesign(value);
  if (design.assets?.some(asset => !asset.base64)) throw new HtmlSlideImportError("Carga los recursos de la plantilla antes de generar su HTML.");
  const stylesheet = postcss.parse(design.css);
  // Las clases conservan estilos cuando el host editorial asigna sus propios IDs.
  // El CSS se comparte y no crece con cada instancia de diapositiva.
  const classForId = (id: string) => `cf-import-static-${createHash("sha256").update(id).digest("hex").slice(0, 20)}`;
  stylesheet.walkRules(rule => { rule.selector = rule.selector.replace(/#([a-zA-Z_][\w-]*)/g, (_selector, id: string) => `.${classForId(id)}`); });
  const slides = [...deck.slides].sort((left, right) => left.order - right.order).map((slide, index) => {
    const layout = selectImportedLayout(design, slide);
    const fragment = load(layout.html, {}, false);
    const seenIds = new Set<string>();
    fragment("[id]").each((_position, node) => {
      const target = fragment(node);
      const original = target.attr("id")!;
      if (seenIds.has(original)) throw new HtmlSlideImportError("El diseño contiene IDs HTML duplicados.");
      seenIds.add(original); target.addClass(classForId(original)).removeAttr("id");
    });
    for (const { field, value: text } of importedLayoutValues(slide, layout).values) {
      const target = fragment(`[data-cf-field="${field.id}"]`);
      // Solo los diseños que admiten huecos (portadas) llegan aquí con un campo vacío:
      // se elimina para no dejar un marcador de muestra ni un bloque en blanco.
      if ((field.role === "subtitle" || field.role === "body") && !text.trim()) { target.remove(); continue; }
      if (field.role !== "decoration") {
        const original = target.text();
        target.text(`${original.match(/^\s*/)?.[0] ?? ""}${text}${original.match(/\s*$/)?.[0] ?? ""}`);
      }
      if (field.role === "title") target.addClass("cf-import-title");
    }
    const label = slide.title.replace(/&/g, "&amp;").replace(/"/g, "&quot;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
    return { slide, html: `<section class="slide${index === 0 ? " active" : ""} cf-import-host" data-screen-label="${label}" data-title="${label}" data-imported-layout="${layout.id}">${fragment.html()}</section>` };
  });
  return { css: `html,body{margin:0;width:100%;height:100%;overflow:hidden}.deck-shell{position:fixed;inset:0;overflow:hidden}.deck-stage{position:absolute;width:1920px;height:1080px;transform-origin:top left}.cf-import-host{position:absolute;inset:0;width:1920px;height:1080px;overflow:hidden;display:none}.cf-import-host.active{display:block}.cf-import-root{position:relative;width:1920px;height:1080px;overflow:hidden}\n${materializeImportedAssetCss(stylesheet.toString(), design.assets)}`, slides };
}
