"use client";

import { EngineSelect } from "@/components/ui/EngineSelect";
import { AlertCircle, Check, Lock, Plus, Trash2, X } from "lucide-react";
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
  return <section className={styles.fieldSet} aria-labelledby={`${editorId}-title`}>
    <div className={styles.sectionHeader}>
      <h4 id={`${editorId}-title`} className={styles.sectionLabel}>Quizzes de la sesión</h4>
      <span className={styles.pill} data-tone={quizzes.length ? "ready" : "warning"}>{quizzes.length} de {limits.count}</span>
    </div>
    <p className={styles.hint}>Revisa las preguntas antes de aprobar. {asyncQuiz ? "Se publicarán en la lección vinculada de Academy." : "El instructor controla su publicación en Hub. La respuesta y la explicación son reservadas."}</p>
    {!quizzes.length && <div role="status" className={styles.notice} data-tone="warning"><AlertCircle size={18} aria-hidden="true" />
      <p>Faltan quizzes. Agrega una pregunta o marca esta sesión para regenerar sus materiales. Puedes guardar el borrador; para aprobar y entregar necesitas al menos una pregunta.</p></div>}
    <fieldset disabled={disabled} className={styles.questionList}>
      <legend className="sr-only">Preguntas</legend>
      {quizzes.map((quiz, index) => {
        const complete = quiz.options.length === 4 && sessionQuizSchema.safeParse(quiz).success;
        return <article key={quiz.id} className={styles.questionCard} aria-label={`Pregunta ${index + 1}`}>
          <header className={styles.questionHeader}>
            <span className={styles.questionNumber} aria-hidden="true">{index + 1}</span>
            <strong>Pregunta {index + 1}</strong>
            <button type="button" className={styles.iconButton} data-variant="danger" aria-label={`Retirar pregunta ${index + 1}`} title="Retirar pregunta"
              onClick={() => onChange(quizzes.filter((_, position) => position !== index))}><Trash2 size={16} aria-hidden="true" /></button>
          </header>
          <label className={styles.formField}><span>Bloque de la sesión</span>
            <EngineSelect aria-label={`Bloque de la pregunta ${index + 1}`} value={quiz.blockId} disabled={disabled}
              onValueChange={blockId => update(index, { blockId })} options={blocks.map(block => ({ value: block.id, label: block.purpose }))} />
          </label>
          <label className={styles.formField}><span>Enunciado</span>
            <textarea className={styles.control} rows={2} maxLength={limits.question} value={quiz.question} onChange={event => update(index, { question: event.target.value })} />
          </label>
          <fieldset className={styles.options}>
            <legend className={styles.sectionLabel}>Opciones · marca la respuesta correcta</legend>
            {quiz.options.map((option, position) => {
              const correct = quiz.correct === position;
              return <div key={position} className={styles.optionRow} data-correct={correct}>
                <label className={styles.correctToggle} data-checked={correct} title={correct ? "Respuesta correcta" : "Marcar como correcta"}>
                  <input type="radio" name={`${editorId}-correct-${quiz.id}`} checked={correct} aria-label={`Marcar la opción ${position + 1} como correcta`}
                    onChange={() => update(index, { correct: position })} />
                  {correct ? <Check size={15} strokeWidth={3} aria-hidden="true" /> : <span aria-hidden="true">{String.fromCharCode(65 + position)}</span>}
                </label>
                <input type="text" className={styles.optionInput} aria-label={`Opción ${position + 1} de la pregunta ${index + 1}`} placeholder={`Escribe la opción ${String.fromCharCode(65 + position)}`}
                  maxLength={limits.option} value={option} onChange={event => update(index, { options: quiz.options.map((entry, i) => i === position ? event.target.value : entry) })} />
                {correct && <span className={styles.pill} data-tone="ready">Correcta</span>}
                {quiz.options.length > 4 && <button type="button" className={styles.iconButton} data-variant="danger" aria-label={`Retirar opción ${position + 1} de la pregunta ${index + 1}`}
                  onClick={() => update(index, { options: quiz.options.filter((_, i) => i !== position),
                    correct: correct ? 0 : quiz.correct > position ? quiz.correct - 1 : quiz.correct })}><X size={16} aria-hidden="true" /></button>}
              </div>;
            })}
            {quiz.options.length < 4 && <div><button type="button" className={styles.button} data-variant="ghost" onClick={() => update(index, { options: [...quiz.options, ""] })}>
              <Plus size={16} aria-hidden="true" />Agregar opción</button></div>}
          </fieldset>
          <label className={styles.formField}><span><Lock size={12} aria-hidden="true" className="mr-1 inline" />Explicación reservada</span>
            <textarea className={styles.control} maxLength={2400} value={quiz.explanation} onChange={event => update(index, { explanation: event.target.value })} />
          </label>
          <fieldset className={styles.chips}>
            <legend className={styles.sectionLabel}>Fuentes de respaldo de la pregunta {index + 1}</legend>
            {sources.map(source => <label key={source.id} className={styles.chip}>
              <input type="checkbox" checked={quiz.sourceRefs.includes(source.id)} onChange={event => toggleSource(index, source.id, event.target.checked)} />
              {quiz.sourceRefs.includes(source.id) && <Check size={13} aria-hidden="true" />}<span>{source.title}</span>
            </label>)}
          </fieldset>
          {quiz.sourceRefs.some(id => !sourceIds.has(id)) && <p className={styles.inlineStatus}><AlertCircle size={14} aria-hidden="true" />Una fuente ya no está disponible. Selecciona las fuentes vigentes para reemplazar las referencias anteriores.</p>}
          {!sources.length && <p className={styles.inlineStatus}><AlertCircle size={14} aria-hidden="true" />Completa las fuentes aprobadas de la sesión antes de guardar preguntas.</p>}
          {!complete && <p role="status" className={styles.inlineStatus}><AlertCircle size={14} aria-hidden="true" />Completa el enunciado, cuatro opciones distintas, explicación y al menos una fuente; selecciona una respuesta correcta.</p>}
        </article>;
      })}
    </fieldset>
    <div className={styles.toolbar}>
      <button type="button" className={styles.button} disabled={disabled || quizzes.length >= limits.count || !blocks.length} onClick={() => onChange([...quizzes, {
        id: crypto.randomUUID(), blockId: blocks[0].id, question: "", options: ["", "", "", ""], correct: 0, explanation: "", sourceRefs: [],
      }])}><Plus size={16} aria-hidden="true" />Agregar pregunta</button>
    </div>
  </section>;
}
