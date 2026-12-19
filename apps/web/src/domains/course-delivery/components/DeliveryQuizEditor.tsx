"use client";

import { EngineSelect } from "@/components/ui/EngineSelect";
import { useId } from "react";
import type { SessionPlan } from "../types/delivery.schemas";
import { SESSION_QUIZ_LIMITS as limits, sessionQuizSchema, type SessionQuiz } from "../types/session-quiz.schemas";
import styles from "./delivery-ui.module.css";

export function DeliveryQuizEditor({ asyncQuiz, quizzes, blocks, sources, disabled, onChange }: {
  asyncQuiz?: boolean;
  quizzes: SessionQuiz[];
  blocks: SessionPlan["blocks"];
  sources: { id: string; title: string }[];
  disabled: boolean;
  onChange: (value: SessionQuiz[]) => void;
}) {
  const editorId = useId();
  const sourceIds = new Set(sources.map(source => source.id));
  const update = (index: number, patch: Partial<SessionQuiz>) => onChange(quizzes.map((quiz, position) => position === index ? { ...quiz, ...patch } : quiz));
  const toggleSource = (index: number, sourceId: string, checked: boolean) => {
    const refs = quizzes[index].sourceRefs.filter(id => sourceIds.has(id) && id !== sourceId);
    update(index, { sourceRefs: checked ? [...refs, sourceId] : refs });
  };
  return <fieldset disabled={disabled} className={styles.fieldGroup}>
    <legend>Quizzes de la sesión · {quizzes.length} de {limits.count}</legend>
    <p>Revisa las preguntas antes de aprobar. {asyncQuiz ? "Se publicarán en la lección vinculada de Academy." : "El instructor controla su publicación en Hub. La respuesta y la explicación son reservadas."}</p>
    {!quizzes.length && <p role="status">Faltan quizzes. Agrega una pregunta o marca esta sesión para regenerar sus materiales. Puedes guardar el borrador; para aprobar y entregar necesitas al menos una pregunta.</p>}
    {quizzes.map((quiz, index) => <fieldset key={quiz.id} className={styles.fieldGroup}>
      <legend>Pregunta {index + 1}</legend>
      <div className={styles.fieldGrid}>
        <label className={styles.field}>Bloque de la sesión
          <EngineSelect aria-label={`Bloque de la pregunta ${index + 1}`} value={quiz.blockId} disabled={disabled}
            onValueChange={blockId => update(index, { blockId })} options={blocks.map(block => ({ value: block.id, label: block.purpose }))} />
        </label>
        <label className={styles.field}>Enunciado
          <textarea maxLength={limits.question} value={quiz.question} onChange={event => update(index, { question: event.target.value })} />
        </label>
        <fieldset className={styles.fieldGroup}><legend>Opciones · selecciona la respuesta correcta</legend>
          {quiz.options.map((option, position) => <div key={position} className={styles.quizOption}>
            <label className={styles.quizChoice}><input type="radio" name={`${editorId}-correct-${quiz.id}`} checked={quiz.correct === position}
              onChange={() => update(index, { correct: position })} />Correcta: opción {position + 1}</label>
            <label className={styles.field}>Opción {position + 1}
              <input type="text" maxLength={limits.option} value={option} onChange={event => update(index, { options: quiz.options.map((entry, i) => i === position ? event.target.value : entry) })} />
            </label>
            <button type="button" disabled={quiz.options.length <= 4} aria-label={`Retirar opción ${position + 1} de la pregunta ${index + 1}`}
              onClick={() => update(index, { options: quiz.options.filter((_, i) => i !== position),
                correct: quiz.correct === position ? 0 : quiz.correct > position ? quiz.correct - 1 : quiz.correct })}>Retirar opción</button>
          </div>)}
          <button type="button" disabled={quiz.options.length >= 4} onClick={() => update(index, { options: [...quiz.options, ""] })}>Agregar opción</button>
        </fieldset>
        <label className={styles.field}>Explicación reservada
          <textarea maxLength={2400} value={quiz.explanation} onChange={event => update(index, { explanation: event.target.value })} />
        </label>
        <fieldset className={styles.fieldGroup}><legend>Fuentes de respaldo de la pregunta {index + 1}</legend>
          {sources.map(source => <label key={source.id} className={styles.quizSource}><input type="checkbox" checked={quiz.sourceRefs.includes(source.id)}
            onChange={event => toggleSource(index, source.id, event.target.checked)} />{source.title}</label>)}
          {quiz.sourceRefs.some(id => !sources.some(source => source.id === id)) && <p>Una fuente ya no está disponible. Selecciona las fuentes vigentes para reemplazar las referencias anteriores.</p>}
          {!sources.length && <p>Completa las fuentes aprobadas de la sesión antes de guardar preguntas.</p>}
        </fieldset>
      </div>
      {(quiz.options.length !== 4 || !sessionQuizSchema.safeParse(quiz).success) && <p role="status">Completa el enunciado, cuatro opciones distintas, explicación y al menos una fuente; selecciona una respuesta correcta.</p>}
      <button type="button" onClick={() => onChange(quizzes.filter((_, position) => position !== index))}>Retirar pregunta {index + 1}</button>
    </fieldset>)}
    <div className={styles.actions}><button type="button" disabled={quizzes.length >= limits.count || !blocks.length} onClick={() => onChange([...quizzes, {
      id: crypto.randomUUID(), blockId: blocks[0].id, question: "", options: ["", "", "", ""], correct: 0, explanation: "", sourceRefs: [],
    }])}>Agregar pregunta</button></div>
  </fieldset>;
}
