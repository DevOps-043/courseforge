import { documentFixture } from "./delivery-documents.fixture";

/** Lecciones fuera de cobertura distinguen vínculos permitidos, aprobados y quiz. */
export function sessionContextFixture() {
  const fixture = documentFixture();
  const { context, workspace, session, plan, id } = fixture;
  context.lessons = ["previa", "vinculada", "quiz", "cubierta", "posterior", "ajena"].map((lessonId, index) => ({
    id: lessonId, title: `Lección ${lessonId}`, module: "Módulo", moduleIndex: index, objective: `Aplicar ${lessonId}`,
  }));
  session.coverage = ["cubierta", "vinculada"].map(lessonId => ({ lessonId, scope: `Alcance ${lessonId}`, review: false }));
  workspace.document.agenda = [
    { ...structuredClone(session), id: "10000000-0000-4000-8000-000000000002", title: "Anterior", objectives: ["Preparar"] },
    session,
    { ...structuredClone(session), id: "10000000-0000-4000-8000-000000000003", title: "Siguiente", objectives: ["Transferir"] },
  ];
  workspace.document.hybridRoute = [
    { kind: "ASYNCHRONOUS", id: "10000000-0000-4000-8000-000000000004", title: "Antes", minutes: 30, lessonIds: ["previa"] },
    { kind: "SYNCHRONOUS", sessionId: id },
    { kind: "ASYNCHRONOUS", id: "10000000-0000-4000-8000-000000000005", title: "Después", minutes: 30, lessonIds: ["posterior"] },
  ];
  plan.nexusLinks = [{ lessonId: "previa", timing: "BEFORE", purpose: "Preparar" }];
  plan.quizLessonId = "quiz";
  context.sources = [{ ...context.sources[0], lessonId: "cubierta" }];
  return fixture;
}
