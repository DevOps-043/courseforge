import assert from "node:assert/strict";
import test from "node:test";
import { agendaSchema, deliveryConfigSchema, hybridRouteSchema } from "../types/delivery.schemas";
import { agendaIssues, curriculumLessons } from "../lib/delivery-policy";
import { hybridRouteIssues } from "../lib/hybrid-route";
import { lessonAssignment } from "../lib/hybrid-lesson-assignment";
import { proposeAgenda, assignGroup } from "../lib/agenda-proposal";

const config = deliveryConfigSchema.parse({ mode: "HYBRID", sessionCount: 4, sessionMinutes: 90 });
const lessons = Array.from({ length: 6 }, (_, i) => ({
  id: String(i),
  module: "M" + Math.floor(i / 2),
  title: "Tema " + i,
  objective: "Aplicar " + i,
}));
const ids = Array.from({ length: 48 }, () => crypto.randomUUID());

for (const count of [1, 2, 4, 8, null]) {
  test("taller compartido con cantidad " + count, () => {
    const { agenda, route } = proposeAgenda({ ...config, sessionCount: count }, lessons, ids);
    assert.equal(agenda.length, count ?? 3);
    assert.ok(agenda.every((session) => session.minutes === 90));
    assert.deepEqual(agendaIssues(agenda, lessons, count), []);
    assert.deepEqual(hybridRouteIssues(route, agenda, lessons), []);
    agendaSchema.parse(agenda);
    hybridRouteSchema.parse(route);
    assert.deepEqual(
      agenda.flatMap((session) => session.coverage.filter((c) => !c.review).map((c) => c.lessonId)),
      lessons.map((l) => l.id),
    );
    for (const lesson of lessons) assert.equal(lessonAssignment(agenda, route, lesson.id).destination, "SHARED");
  });
}

test("versión en vivo comparte solo la primera y síncrono no propone Academy", () => {
  const single = lessons.slice(0, 2);
  const live = proposeAgenda({ ...config, approach: "CLASS_VERSION", sessionCount: null }, single, ids);
  assert.equal(live.agenda.length, 1);
  assert.deepEqual(
    live.route.flatMap((item) => (item.kind === "ASYNCHRONOUS" ? item.lessonIds : [])),
    ["0"],
  );
  assert.deepEqual(agendaIssues(live.agenda, single), []);
  const sync = proposeAgenda({ ...config, mode: "SYNCHRONOUS" }, lessons, ids);
  assert.equal(sync.route.length, 0);
  assert.deepEqual(agendaIssues(sync.agenda, lessons, 4), []);
});

test("asignar módulo crea ambos destinos y admite excepciones sin mutar el original", () => {
  const group = assignGroup({ agenda: [], route: [] }, lessons, "SHARED", config, ids);
  assert.equal(group.agenda.length, 1);
  assert.equal(group.agenda[0].minutes, 90);
  assert.equal(group.route.length, 2);
  const next = assignGroup(group, [lessons[1]], "SYNCHRONOUS", config, ids);
  assert.equal(lessonAssignment(next.agenda, next.route, "1").destination, "SYNCHRONOUS");
  assert.equal(lessonAssignment(group.agenda, group.route, "1").destination, "SHARED");
  assert.deepEqual(hybridRouteIssues(next.route, next.agenda, lessons), []);
});

test("al volver a Compartida se priorizan los tramos del mismo módulo y se respetan los destinos explícitos", () => {
  const initial = proposeAgenda({ ...config, sessionCount: null }, lessons, ids);
  const moduleLessons = lessons.slice(2, 4);
  const lesson = moduleLessons[0];
  const initialAssignment = lessonAssignment(initial.agenda, initial.route, lesson.id);
  assert.deepEqual(initialAssignment.sessionIds, [ids[1]]);
  assert.deepEqual(initialAssignment.blockIds, [ids[4]]);

  for (const destination of ["ASYNCHRONOUS", "SYNCHRONOUS"] as const) {
    const exclusive = assignGroup(initial, [lesson], destination, config, ids, undefined, moduleLessons);
    assert.equal(lessonAssignment(exclusive.agenda, exclusive.route, lesson.id).destination, destination);
    const shared = assignGroup(exclusive, [lesson], "SHARED", config, ids, undefined, moduleLessons);
    assert.deepEqual(lessonAssignment(shared.agenda, shared.route, lesson.id), initialAssignment);
    assert.equal(shared.route.length, initial.route.length);
    assert.deepEqual(hybridRouteIssues(shared.route, shared.agenda, lessons), []);
  }

  const chosen = assignGroup(initial, [lesson], "SHARED", config, ids, { sessionIds: [ids[0]], blockId: ids[3] }, moduleLessons);
  assert.deepEqual(lessonAssignment(chosen.agenda, chosen.route, lesson.id), {
    destination: "SHARED", sessionIds: [ids[0]], blockIds: [ids[3]],
  });
});

test("módulos con el mismo título mantienen sus propios grupos", () => {
  const repeated = curriculumLessons(lessons.slice(0, 2).map((lesson) => ({ title: "Taller", lessons: [lesson] })));
  const proposal = proposeAgenda({ ...config, sessionCount: null }, repeated, ids);
  assert.equal(proposal.agenda.length, 2);
  assert.deepEqual(
    proposal.agenda.map((s) => s.coverage[0].lessonId),
    ["0", "1"],
  );
});
