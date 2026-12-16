import type { AgendaSession } from "../types/delivery.schemas";

export function academyAgenda(agenda: AgendaSession[]) {
  const sessions = agenda.map(({ id, title, minutes, objectives }) =>
    ({ id, title: title.slice(0, 160), minutes, description: objectives.join("\n").slice(0, 4000) }));
  return { version: 1, sessions };
}

type Target = { session_id: string; title: string; course_id: string; starts_at: string };

export function matchAgendaTargets(agenda: { id: string; title: string }[], targets: Target[], courseId: string) {
  const available = targets.filter(item => item.course_id === courseId);
  const matches = agenda.map(session => {
    const candidates = available.filter(item => item.title === session.title.slice(0, 160).trim());
    return { sourceId: session.id, target: candidates[0], unique: candidates.length === 1 };
  });
  if (matches.some(row => !row.unique) || new Set(matches.map(row => row.target.session_id)).size !== agenda.length) return [];
  if (matches.some(({ target }, index) => !Number.isFinite(Date.parse(target.starts_at)) ||
    (index > 0 && Date.parse(target.starts_at) <= Date.parse(matches[index - 1].target.starts_at)))) return [];
  return matches;
}
