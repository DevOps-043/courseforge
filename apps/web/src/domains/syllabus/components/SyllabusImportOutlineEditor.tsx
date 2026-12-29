"use client";
import lessonStyles from '@/components/ui/DocumentLesson.module.css';
import { Button } from '@/shared/components/Button';
import { Input, TextArea } from '@/components/ui/TextField';
import { EngineIcon } from '@/components/ui/EngineIcon';
import { ArrowUp, ArrowDown, Trash2, Plus } from 'lucide-react';
import type { ImportOutline } from "../import/syllabus-import.schema";

interface Props {
  outline: ImportOutline;
  onChange: (outline: ImportOutline) => void;
  disabled: boolean;
}

export function SyllabusImportOutlineEditor({
  outline,
  onChange,
  disabled,
}: Props) {
  const changeModule = (
    index: number,
    update: Partial<ImportOutline[number]>,
  ) =>
    onChange(
      outline.map((module, position) =>
        position === index ? { ...module, ...update } : module,
      ),
    );
  const moveModule = (index: number, offset: number) => {
    const next = [...outline];
    [next[index], next[index + offset]] = [next[index + offset], next[index]];
    onChange(next);
  };
  return (
    <fieldset disabled={disabled} className={lessonStyles.editor} aria-label="Lecciones del temario importado">
      {outline.map((module, moduleIndex) => (
        <section
          key={module.id}
          className={lessonStyles.module} aria-label={`Módulo ${moduleIndex + 1}`}
        >
          <div className={lessonStyles.heading}><span className={lessonStyles.kicker}>Módulo {moduleIndex + 1}</span><span className={lessonStyles.badge}>{module.lessons.length} lecciones</span></div>
          <label className={lessonStyles.field}>
            Título del módulo {moduleIndex + 1}
            <Input

              maxLength={500}
              value={module.title}
              onChange={(event) =>
                changeModule(moduleIndex, { title: event.target.value })
              }
            />
          </label>
          <label className={lessonStyles.field}>
            Objetivo general (opcional durante revisión)
            <TextArea

              maxLength={2_000}
              value={module.objective_general_ref}
              onChange={(event) =>
                changeModule(moduleIndex, {
                  objective_general_ref: event.target.value,
                })
              }
            />
          </label>
          <div className={lessonStyles.actions}>
            <Button size="compact" variant="secondary" icon={<EngineIcon icon={ArrowUp} size="compact" />}
              type="button"
              disabled={moduleIndex === 0 || disabled}
              onClick={() => moveModule(moduleIndex, -1)}
            >
              Subir módulo
            </Button>
            <Button size="compact" variant="secondary" icon={<EngineIcon icon={ArrowDown} size="compact" />}
              type="button"
              disabled={moduleIndex === outline.length - 1 || disabled}
              onClick={() => moveModule(moduleIndex, 1)}
            >
              Bajar módulo
            </Button>
            <Button size="compact" variant="danger" icon={<EngineIcon icon={Trash2} size="compact" />}
              type="button"

              onClick={() =>
                onChange(outline.filter((_, index) => index !== moduleIndex))
              }
            >
              Eliminar módulo
            </Button>
          </div>
          {module.lessons.map((lesson, lessonIndex) => {
            const update = (fields: Partial<typeof lesson>) =>
              changeModule(moduleIndex, {
                lessons: module.lessons.map((entry, index) =>
                  index === lessonIndex ? { ...entry, ...fields } : entry,
                ),
              });
            return (
              <div
                key={lesson.id}
                className={lessonStyles.lesson} role="group" aria-label={`Lección ${moduleIndex + 1}.${lessonIndex + 1}`}
              >
                <label className={lessonStyles.field}>
                  Lección {moduleIndex + 1}.{lessonIndex + 1}
                  <Input

                    maxLength={500}
                    value={lesson.title}
                    onChange={(event) => update({ title: event.target.value })}
                  />
                </label>
                <label className={lessonStyles.field}>
                  Objetivo específico (se completará si está vacío)
                  <TextArea

                    maxLength={2_000}
                    value={lesson.objective_specific}
                    onChange={(event) =>
                      update({ objective_specific: event.target.value })
                    }
                  />
                </label>
                <label className={lessonStyles.field}>
                  Temas incluidos, uno por línea
                  <TextArea

                    value={lesson.topics.join("\n")}
                    onChange={(event) =>
                      update({
                        topics: event.target.value
                          .split("\n")
                          .filter((topic) => topic.trim()),
                      })
                    }
                  />
                </label>
                {lesson.sourceQuote && (
                  <details className={lessonStyles.original}>
                    <summary>Fragmento del documento original</summary>
                    <p className={lessonStyles.sourceText}>{lesson.sourceQuote}</p>
                  </details>
                )}
                <div className={lessonStyles.actions}>
                  <Button size="compact" variant="secondary" icon={<EngineIcon icon={ArrowUp} size="compact" />}
                    type="button"
                    disabled={lessonIndex === 0 || disabled}
                    onClick={() => {
                      const next = [...module.lessons];
                      [next[lessonIndex - 1], next[lessonIndex]] = [
                        next[lessonIndex],
                        next[lessonIndex - 1],
                      ];
                      changeModule(moduleIndex, { lessons: next });
                    }}
                  >
                    Subir lección
                  </Button>
                  <Button size="compact" variant="secondary" icon={<EngineIcon icon={ArrowDown} size="compact" />}
                    type="button"
                    disabled={
                      lessonIndex === module.lessons.length - 1 || disabled
                    }
                    onClick={() => {
                      const next = [...module.lessons];
                      [next[lessonIndex + 1], next[lessonIndex]] = [
                        next[lessonIndex],
                        next[lessonIndex + 1],
                      ];
                      changeModule(moduleIndex, { lessons: next });
                    }}
                  >
                    Bajar lección
                  </Button>
                  <Button size="compact" variant="danger" icon={<EngineIcon icon={Trash2} size="compact" />}
                    type="button"

                    onClick={() =>
                      changeModule(moduleIndex, {
                        lessons: module.lessons.filter(
                          (_, index) => index !== lessonIndex,
                        ),
                      })
                    }
                  >
                    Eliminar lección
                  </Button>
                </div>
              </div>
            );
          })}
          <Button size="compact" variant="secondary" icon={<EngineIcon icon={Plus} size="compact" />}
            type="button"

            onClick={() =>
              changeModule(moduleIndex, {
                lessons: [
                  ...module.lessons,
                  {
                    id: crypto.randomUUID(),
                    title: "Nueva lección",
                    objective_specific: "",
                    topics: [],
                    sourceQuote: "",
                  },
                ],
              })
            }
          >
            Agregar lección
          </Button>
        </section>
      ))}
      <Button size="compact" variant="secondary" icon={<EngineIcon icon={Plus} size="compact" />}
        type="button"

        onClick={() =>
          onChange([
            ...outline,
            {
              id: crypto.randomUUID(),
              title: "Nuevo módulo",
              objective_general_ref: "",
              sourceQuote: "",
              lessons: [],
            },
          ])
        }
      >
        Agregar módulo
      </Button>
    </fieldset>
  );
}
