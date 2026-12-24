import { load } from "cheerio";
import postcss from "postcss";
import type { ImportedSlideDesign } from "./imported-slide-design.contract";

/** Rechaza ocultación explícita de campos o sus ancestros, también en media e inline. */
export function generatedDesignVisibilityIssues(design: ImportedSlideDesign): string[] {
  const issues: string[] = [];
  for (const layout of design.layouts) {
    const document = load(layout.html, {}, false);
    const critical = new Set<object>();
    for (const field of layout.fields.filter(item => item.role !== "decoration")) {
      const element = document(`[data-cf-field="${field.id}"]`);
      element.parents().addBack().each((_index, node) => { critical.add(node); });
    }
    const inspect = (property: string, raw: string) => {
      const value = raw.trim().toLowerCase();
      const number = Number.parseFloat(value);
      const dynamic = /var\(|calc\(|min\(|max\(|clamp\(/.test(value);
      const hidden = property === "display" && (value === "none" || dynamic)
        || property === "visibility" && !["visible", "inherit", "initial", "unset"].includes(value)
        || property === "content-visibility" && value !== "visible"
        || ["opacity", "font-size", "width", "height", "max-width", "max-height"].includes(property) && (dynamic || Number.isFinite(number) && number <= 0)
        || property === "color" && (value === "transparent" || /(?:rgba|hsla)\([^)]*[,/]\s*0(?:\.0+)?\s*\)/.test(value) || /^#[0-9a-f]{6}00$/.test(value))
        || property === "transform" && /scale[xy]?\(\s*0(?:[\s,)]|\.0+[\s,)])/.test(value)
        || property === "filter" && /opacity\(\s*0(?:%|\s*\))/.test(value)
        || property === "clip-path" && value !== "none"
        || ["left", "right", "top", "bottom", "text-indent"].includes(property) && Math.abs(number) > 1920;
      if (hidden) issues.push(`${layout.label}: ${property}:${value} puede ocultar un campo o sacarlo del lienzo. Mantén visibles los textos y sus contenedores.`);
    };
    const stylesheet = postcss.parse(design.css);
    stylesheet.walkRules(rule => {
      let relevant = false;
      try { relevant = document(rule.selector).toArray().some(node => critical.has(node)); }
      catch { issues.push(`${layout.label}: no se puede comprobar la visibilidad del selector ${rule.selector.slice(0, 100)}.`); }
      if (relevant) rule.walkDecls(declaration => { inspect(declaration.prop.toLowerCase(), declaration.value); });
    });
    document("[style]").each((_index, node) => {
      if (critical.has(node)) postcss.parse(`a{${document(node).attr("style")}}`).walkDecls(declaration => { inspect(declaration.prop.toLowerCase(), declaration.value); });
    });
  }
  return [...new Set(issues)].slice(0, 20);
}
