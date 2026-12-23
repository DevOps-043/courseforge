import { CourseSourceError } from "../../course-sources/course-source-error";
import type { SessionMaterials } from "../types/delivery.schemas";

/** Solo rutas existentes; el motivo libre del proveedor nunca se publica. */
export function materialGroundingDiagnostic(material: SessionMaterials, explanation: string) {
  const roots = new Set(["slides", "concepts", "activities", "preparation", "documents", "quizzes"]);
  const findings: string[] = [];
  for (const match of explanation.matchAll(/\[CAMPO:\s*([a-zA-Z][a-zA-Z0-9_.\[\]]{0,159})\s*\]/g)) {
    const path = match[1];
    if (!/^[a-zA-Z]\w*(?:(?:\[\d{1,3}\])|(?:\.[a-zA-Z]\w*))*$/.test(path)) continue;
    const parts = path.replace(/\[(\d+)\]/g, ".$1").split(".");
    if (!roots.has(parts[0])) continue;
    let value: unknown = material;
    for (const part of parts) {
      if (!value || typeof value !== "object" || !Object.hasOwn(value, part)) { value = undefined; break; }
      value = (value as Record<string, unknown>)[part];
    }
    if (typeof value !== "string") continue;
    // Las notas y respuestas reservadas solo muestran su ruta al autor.
    const publicSlide = /^slides\[\d+\]\.(?:title|points\[\d+\])$/.test(path);
    const finding = publicSlide ? `${path}: ${value.slice(0, 240)}` : `${path} (contenido reservado o fuera de las diapositivas)`;
    if (!findings.includes(finding)) findings.push(finding);
    if (findings.length === 3) break;
  }
  return findings.length ? ` Campos rechazados: ${findings.join("; ")}.` : "";
}

export class SessionMaterialGroundingError extends CourseSourceError {
  constructor(error: CourseSourceError, readonly diagnostic: string) {
    super(error.status, error.message, error.groundingReason, error.verificationCode, error.baseSection);
  }
}
