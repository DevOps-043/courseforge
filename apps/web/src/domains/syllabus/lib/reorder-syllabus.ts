import type { SyllabusModule } from "../types/syllabus.types";

export type Position = { module: number; lesson?: number };

export function adjacentPosition(modules: SyllabusModule[], from: Position, delta: number): Position | null {
  const source = modules[from.module];
  if (!source || Math.abs(delta) !== 1) return null;
  const index = from.module + delta;
  const neighbor = modules[index];
  if (from.lesson === undefined) return neighbor ? { module: index } : null;
  if (!source.lessons[from.lesson]) return null;
  const lesson = from.lesson + delta;
  if (source.lessons[lesson]) return { module: from.module, lesson };
  if (!neighbor || source.lessons.length <= 1 || neighbor.lessons.length >= 20) return null;
  return { module: index, lesson: delta < 0 ? neighbor.lessons.length : 0 };
}

export function withSyllabusIdentities(modules: SyllabusModule[]) {
  // Los recorridos históricos usan la posición original como identificador implícito.
  return modules.map((module, mi) => ({
    ...module, id: module.id || `mod-${mi}`,
    lessons: module.lessons.map((lesson, li) => ({
      ...lesson, id: lesson.id || `lesson-${mi + 1}-${li + 1}`,
    })),
  }));
}

export function reorderSyllabus(modules: SyllabusModule[], from: Position, to: Position) {
  const next = withSyllabusIdentities(modules);
  const source = next[from.module];
  const target = next[to.module];
  if (!source || !target) return modules;
  if (from.lesson === undefined && to.lesson === undefined) {
    if (from.module === to.module) return modules;
    next.splice(to.module, 0, ...next.splice(from.module, 1));
  } else {
    if (from.lesson === undefined || to.lesson === undefined ||
        !source.lessons[from.lesson] ||
        (!target.lessons[to.lesson] && !(source !== target && to.lesson === target.lessons.length)) ||
        (source === target && from.lesson === to.lesson)) return modules;
    if (source !== target && (source.lessons.length === 1 || target.lessons.length >= 20)) {
      throw new Error("Cada módulo debe conservar entre una y veinte lecciones.");
    }
    target.lessons.splice(to.lesson, 0, ...source.lessons.splice(from.lesson, 1));
  }
  return next;
}
