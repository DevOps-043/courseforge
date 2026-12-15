import { adjacentPosition, reorderSyllabus } from "../reorder-syllabus";
import type { TemarioEsp02 } from "../../types/syllabus.types";
import assert from "node:assert/strict";
import test from "node:test";
import {
  matchesSyllabusReservation,
  syllabusGenerationError,
  canIterateSyllabus,
  getNextSyllabusIteration,
  normalizeSyllabusIterationCount,
  SYLLABUS_MAX_ITERATIONS,
} from "../syllabus-iteration";

test("normaliza contadores ausentes o invalidos", () => {
  assert.equal(normalizeSyllabusIterationCount(undefined), 0);
  assert.equal(normalizeSyllabusIterationCount(-2), 0);
  assert.equal(normalizeSyllabusIterationCount(2.9), 2);
});

test("permite generar hasta cinco iteraciones", () => {
  assert.equal(SYLLABUS_MAX_ITERATIONS, 5);
  assert.equal(canIterateSyllabus(4), true);
  assert.equal(getNextSyllabusIteration(4), 5);
});

test("bloquea una sexta iteracion", () => {
  assert.equal(canIterateSyllabus(5), false);
  assert.throws(() => getNextSyllabusIteration(5), /limite de 5 iteraciones/);
});

test("una versión anterior no completa la reserva aunque conserve los módulos", () => {
  const row: TemarioEsp02 = {
    modules: [{ title: "Anterior", lessons: [], objective_general_ref: "Objetivo" }],
    route: "B_NO_SOURCE", state: "STEP_READY_FOR_QA", iteration_count: 1,
    qa: { status: "PENDING" }, validation: { automatic_pass: false, checks: [] },
  };
  assert.equal(matchesSyllabusReservation(row, 2), false);
  assert.equal(matchesSyllabusReservation(null, 2), false);
  const failed = { ...row, state: "STEP_ESCALATED" as const, iteration_count: 2, source_summary: { error: "Tiempo agotado" } };
  assert.equal(matchesSyllabusReservation(failed, 2), true);
  assert.equal(syllabusGenerationError(failed), "Tiempo agotado");
  assert.equal(syllabusGenerationError({ ...failed, state: "STEP_READY_FOR_QA" }), null);
});

test("reordenar mantiene identidades, protege el original y evita módulos vacíos", () => {
  const modules = [["a", "b"], ["c"]].map((ids, i) => ({
    id: String(i), title: String(i), objective_general_ref: "Objetivo",
    lessons: ids.map(id => ({ id, title: id, objective_specific: "Practicar" })),
  }));
  const from = { module: 0, lesson: 0 };
  const to = { module: 1, lesson: 0 };
  assert.equal(reorderSyllabus(modules, { module: 0 }, { module: 1 })[1].id, "0");
  assert.equal(reorderSyllabus(modules, from, { ...from, lesson: 1 })[0].lessons[1].id, "a");
  assert.equal(reorderSyllabus(modules, from, to)[1].lessons[0].id, "a");
  assert.throws(() => reorderSyllabus(modules, to, from), /conservar/);
  assert.equal(modules[0].lessons[0].id, "a");
});

test("mover lecciones históricas conserva la identidad original del recorrido", () => {
  const modules = [{ title: "Ventas", objective_general_ref: "Practicar", lessons:
    ["A", "B"].map(title => ({ title, objective_specific: "Aplicar" })) }];
  const next = reorderSyllabus(modules, { module: 0, lesson: 0 }, { module: 0, lesson: 1 });
  assert.deepEqual(next[0].lessons.map(lesson => lesson.id), ["lesson-1-2", "lesson-1-1"]);
});

test("las flechas cruzan módulos en ambos sentidos y respetan los límites", () => {
  const modules = [["a", "b"], ["c"]].map(titles => ({
    title: "Módulo", objective_general_ref: "Practicar",
    lessons: titles.map(title => ({ title, objective_specific: "Aplicar" })),
  }));
  const from = { module: 0, lesson: 1 };
  const to = { module: 1, lesson: 0 };
  assert.deepEqual(adjacentPosition(modules, from, 1), to);
  assert.equal(adjacentPosition(modules, to, -1), null);
  const next = reorderSyllabus(modules, from, to);
  assert.deepEqual(adjacentPosition(next, to, -1), from);
  const restored = reorderSyllabus(next, to, from);
  assert.deepEqual(restored[0].lessons.map(l => l.title), ["a", "b"]);
  const full = { ...modules[1], lessons: Array(20).fill(modules[1].lessons[0]) };
  assert.equal(adjacentPosition([modules[0], full], from, 1), null);
  assert.equal(adjacentPosition(modules, { module: 0 }, -1), null);
});
