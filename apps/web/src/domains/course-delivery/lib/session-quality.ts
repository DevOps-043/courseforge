import type { AgendaSession, DeliveryConfig, DeliveryDocument, SessionMaterials, SessionPlan } from "../types/delivery.schemas";

const internal = /(?:requiere revisión humana|pendiente (?:de )?aprobación|conflicto (?:de |entre )?(?:agenda|tiempos|duraciones)|no adelantar (?:el bloque )?academy|facilitator_only|qa_metadata|pending_case|no se califica ninguna confusión|las fuentes no documentan su frecuencia|pendiente\s*:[^\n]*(?:caso|cohortes|facilitador)|(?:alerta|nota) de qa|(?:agenda|distribución)[^\n]{0,80}\bvs\.?\s*\d|(?:debe|deberá) preparar un caso hipotético|caso (?:simulado |hipotético )?pendiente)/i;
const technical = /\b(?:s\d+-[\p{L}\d_-]+|[a-f\d]{8}-(?:[a-f\d]{4}-){3}[a-f\d]{12})\b/giu;
const lesson = /\blesson-(\d+)-(\d+)\b/gi;

export function hasInternalText(text: string) {
  return internal.test(text) || Boolean(text.match(technical) || text.match(lesson));
}

/** Defensa para vistas previas históricas. Nunca modifica el documento firmado. */
export function displayText(text: string) {
  return text.split(/\r?\n/).filter(line => !internal.test(line))
    .map(line => line.replace(technical, "").replace(lesson, "Lección $1.$2").trim())
    .filter(Boolean).join("\n");
}

function editorialIssues(value: unknown, allowed: Set<string>) {
  const issues = new Set<string>();
  function visit(data: unknown) {
    if (typeof data === "string") {
      if (internal.test(data)) issues.add("Retira avisos internos, indicaciones de revisión o insumos pendientes del contenido.");
      if (data.match(technical)) issues.add("Sustituye identificadores técnicos por nombres legibles.");
      for (const [id] of data.matchAll(lesson)) {
        issues.add(allowed.has(id) ? "Usa el nombre de la lección en lugar del identificador técnico."
          : "El texto cita una lección fuera de los vínculos de Academy de esta sesión.");
      }
      for (const [, moduleNumber, position] of data.matchAll(/\blecci[oó]n\s+(\d+)\.(\d+)\b/gi)) {
        if (!allowed.has('lesson-' + moduleNumber + '-' + position)) issues.add("Revisa la numeración de las lecciones citadas en el texto.");
      }
    } else if (Array.isArray(data)) data.forEach(visit);
    else if (data && typeof data === "object") {
      for (const [key, child] of Object.entries(data)) {
        if (!["id", "blockId", "lessonId", "quizLessonId", "activityId", "sourceRefs", "reason"].includes(key)) visit(child);
      }
    }
  }
  visit(value);
  return Array.from(issues);
}

export function academyQuizzes(config: DeliveryConfig) {
  return config.mode === "HYBRID" && config.quizMode === "ASYNC";
}

export function hybridScheduleIssues(session: AgendaSession, plan: SessionPlan, config: DeliveryConfig) {
  const issues = editorialIssues([{ title: session.title, evidence: session.evidence, objectives: session.objectives }, plan], new Set(plan.nexusLinks.map(item => item.lessonId)));
  if (session.minutes === 60 && (plan.blocks.length < 3 || plan.blocks.length > 4)) {
    issues.push("Distribuye los 60 minutos en tres o cuatro bloques.");
  }
  if (academyQuizzes(config)) {
    if (!plan.quizLessonId || !plan.nexusLinks.some(link => link.lessonId === plan.quizLessonId)) {
      issues.push("Elige una lección vinculada de Academy para el quiz.");
    }
    if (plan.blocks.some(block => block.quizMinutes)) issues.push("Retira los minutos de quiz en vivo si se evalúa en Academy.");
  } else if (!plan.blocks.some(block => block.quizMinutes)) issues.push("Reserva tiempo para el quiz de Hub antes de aprobar el plan.");
  plan.blocks.forEach((block, index) => {
    const exchange = block.exchangeFiles || /(?:intercambi|compart|audit|revis)[^.]*?(?:archivos|documentos|entre pares)/i.test(block.activity);
    const closing = index === plan.blocks.length - 1 || /cierre|revisión grupal/i.test(block.purpose);
    const minimum = exchange || closing ? 10 : 5;
    const taskCount = Math.max(block.taskCount ?? 0,
      Number(block.activity.match(/\b(\d+)\s+(?:tareas|pasos complejos|actividades)\b/i)?.[1] ?? 0));
    const label = 'Bloque ' + (index + 1);
    if (block.minutes < minimum) issues.push(label + ' requiere al menos ' + minimum + ' minutos.');
    if (taskCount * 5 + (block.quizMinutes || 0) > block.minutes) {
      issues.push(label + " necesita cinco minutos por tarea compleja además del tiempo de quiz.");
    }
    if (closing && /(?:uno a uno|1 a 1|individualmente (?:cada|tod))/i.test(block.activity)) {
      issues.push(label + " requiere un cierre por muestreo o autoverificación.");
    }
    if (block.quizMinutes && block.quizMinutes < 5) issues.push(label + " requiere cinco minutos como mínimo para el quiz.");
    if (/\b[1-4]\s*min(?:uto)?s?\b/i.test(block.activity)) issues.push(label + " contiene un subbloque inferior a cinco minutos.");
  });
  return issues;
}

export function sessionReviewIssues(document: DeliveryDocument, session: AgendaSession, material: SessionMaterials) {
  const plan = document.plans[session.id];
  if (!plan || document.config.mode !== "HYBRID") return [];
  const issues = editorialIssues(material, new Set(plan.nexusLinks.map(item => item.lessonId)));
  if (!plan.simulatedCase && material.activities.some(item => /(?:usa|analiza|resuelve) el caso simulado/i.test(item.instructions))) {
    issues.push("Define el caso simulado en el plan antes de usarlo en las consignas.");
  }
  if (!material.documents?.jobAid.applicable || !material.documents.jobAid.content.trim()) issues.push("Completa la ayuda de trabajo.");
  if (material.activities.some(item => !item.template.trim())) issues.push("Completa la plantilla de cada actividad.");
  const answers = new Map(material.activities.map(item => [item.id, item.answer]));
  for (const instrument of material.documents?.instruments || []) {
    const reserved = [instrument.expectedAnswer, answers.get(instrument.activityId) || ""]
      .map(answer => answer.trim().toLocaleLowerCase("es")).filter(Boolean);
    const visible = [instrument.instructions, ...instrument.participantCriteria];
    if (visible.some(text => {
      const value = text.trim().toLocaleLowerCase("es");
      return reserved.some(answer => value === answer || (answer.length >= 12 && value.includes(answer)));
    })) {
      issues.push("Retira la solución del instrumento público. Describe qué se evalúa sin dar el resultado.");
      break;
    }
  }
  const blocks = new Set(plan.blocks.map(block => block.id));
  if ([...material.slides, ...material.concepts].some(item => !item.blockId || !blocks.has(item.blockId))) {
    issues.push("Asigna cada lámina y concepto a un bloque del plan.");
  }
  if (material.activities.some(item => !blocks.has(item.id))) issues.push("Vincula cada actividad a su bloque.");
  if (academyQuizzes(document.config)) return issues;
  for (const block of plan.blocks) {
    const count = material.quizzes?.filter(item => item.blockId === block.id).length || 0;
    const minutes = block.quizMinutes || 0;
    if (count > minutes || (count > 0) !== (minutes > 0)) {
      issues.push("Asigna los quizzes a los bloques con tiempo reservado y deja al menos un minuto por pregunta.");
      break;
    }
  }
  return issues;
}
