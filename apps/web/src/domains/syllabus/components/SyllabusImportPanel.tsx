"use client";
import lessonStyles from '@/components/ui/DocumentLesson.module.css';
import { Button } from '@/shared/components/Button';
import { EngineIcon } from '@/components/ui/EngineIcon';
import { FileText, RefreshCw, Save, Check, Sparkles } from 'lucide-react';
import { EngineSelect } from "@/components/ui/EngineSelect";
import { useState } from "react";
import { SyllabusDocumentUploader } from "./SyllabusDocumentUploader";
import { SyllabusImportOutlineEditor } from "./SyllabusImportOutlineEditor";
import { useSyllabusImport } from "../import/use-syllabus-import";
import type { SyllabusSourceDocument } from "../syllabus-source-documents";
import { SYLLABUS_IMPORT_POLICY } from "../import/syllabus-import.schema";

interface Props {
  artifactId: string;
  onCompleted: () => Promise<void>;
}

export function SyllabusImportPanel({ artifactId, onCompleted }: Props) {
  const state = useSyllabusImport(artifactId, onCompleted);
  const [uploads, setUploads] = useState<SyllabusSourceDocument[]>([]);
  const [primaryId, setPrimaryId] = useState("");
  const [supportIds, setSupportIds] = useState<string[]>([]);
  const [uploading, setUploading] = useState(false);
  const [acceptedIds, setAcceptedIds] = useState<string[]>([]);
  const [acknowledged, setAcknowledged] = useState(false);
  const entry = state.entry;
  const dirty = Boolean(
    entry &&
    JSON.stringify(state.outline) !== JSON.stringify(entry.candidate_outline),
  );
  const blocked = state.busy || uploading;
  const command = (action: "confirm" | "enrich" | "propose" | "retry") => {
    if (!entry) return;
    if (action === "confirm")
      void state.command({
        action,
        artifactId,
        importId: entry.id,
        expectedRevision: entry.revision,
        acknowledgeIssues: true,
      });
    else
      void state.command({
        action,
        artifactId,
        importId: entry.id,
        expectedRevision: entry.revision,
      });
  };
  return (
    <section className={lessonStyles.panel}>
      <div>
        <h3 className={lessonStyles.title}>Usar mi temario existente</h3>
        <p className={lessonStyles.intro}>
          Importa tu estructura, revisa la interpretación y completa los
          objetivos faltantes. Las ampliaciones se muestran como propuestas.
        </p>
      </div>
      {state.error && (
        <p
          role="alert"
          className="engine-alert engine-alert--danger"
        >
          {state.error}
        </p>
      )}
      {!state.enabled ? (
        <p className="text-sm">
          La importación está pendiente de habilitación para este entorno.
        </p>
      ) : (
        <>
          <SyllabusDocumentUploader
            artifactId={artifactId}
            documents={uploads}
            persistDocuments
            onUploadingChange={setUploading}
            onChange={(documents) => {
              setUploads(documents);
              state.setDocuments((current) => [
                ...current.filter(
                  (option) =>
                    !documents.some(
                      (document) => document.fileId === option.id,
                    ),
                ),
                ...documents.map((document) => ({
                  id: document.fileId,
                  filename: document.filename,
                })),
              ]);
            }}
          />
          <label className={lessonStyles.field}>
            Documento que contiene el temario
            <EngineSelect
              aria-label="Documento que contiene el temario"
              disabled={blocked}
              className="mt-1"
              value={primaryId}
              onValueChange={(nextValue) => {
                setPrimaryId(nextValue);
                setSupportIds((ids) => ids.filter((id) => id !== nextValue));
              }}
              options={[
                { value: "", label: "Selecciona el documento principal" },
                ...state.documents.map((document) => ({ value: document.id, label: document.filename })),
              ]}
            />
          </label>
          {state.documents.filter((document) => document.id !== primaryId)
            .length > 0 && (
            <fieldset disabled={blocked} className="space-y-1 text-sm">
              <legend>Documentos de apoyo (opcional)</legend>
              {state.documents
                .filter((document) => document.id !== primaryId)
                .map((document) => (
                  <label key={document.id} className={lessonStyles.checkbox}>
                    <input
                      type="checkbox"
                      checked={supportIds.includes(document.id)}
                      onChange={(event) =>
                        setSupportIds((ids) =>
                          event.target.checked
                            ? [...ids, document.id]
                            : ids.filter((id) => id !== document.id),
                        )
                      }
                    />
                    {document.filename}
                  </label>
                ))}
            </fieldset>
          )}
          <Button size="compact" variant="primary" icon={<EngineIcon icon={FileText} size="compact" />}
            type="button"

            disabled={blocked || !primaryId || supportIds.length > 7}
            onClick={() => {
              setAcknowledged(false);
              void state.command({
                action: "start",
                artifactId,
                primaryDocumentId: primaryId,
                supportDocumentIds: supportIds,
                idempotencyKey: crypto.randomUUID(),
              });
            }}
          >
            Interpretar este temario
          </Button>
          {entry && (
            <>
              {state.busy && (
                <p role="status" className="text-sm">
                  Procesando el temario. Puedes volver a esta página para
                  consultar el resultado.
                </p>
              )}
              {entry.status === "FAILED" && (
                <div className="space-y-2">
                  <p role="alert">{entry.error_message}</p>
                  <Button size="compact" variant="primary" icon={<EngineIcon icon={RefreshCw} size="compact" />}

                    disabled={
                      blocked ||
                      entry.attempt_count >= SYLLABUS_IMPORT_POLICY.maxAttempts
                    }
                    onClick={() => command("retry")}
                  >
                    Reintentar operación
                  </Button>
                </div>
              )}
              {(entry.status === "REVIEW_REQUIRED" ||
                entry.status === "CONFIRMED" ||
                (entry.status === "FAILED" &&
                  entry.candidate_outline.length > 0)) && (
                <>
                  <h4 className="font-semibold">Estructura interpretada</h4>
                  <p className={lessonStyles.intro}>
                    Revisa títulos, orden y temas contra tu documento. Las
                    correcciones que guardes quedarán registradas como
                    decisiones tuyas.
                  </p>
                  {state.original && (
                    <details className={lessonStyles.original}>
                      <summary>
                        Consultar texto original: {state.original.filename}
                      </summary>
                      <pre className="mt-3 max-h-96 overflow-auto whitespace-pre-wrap font-sans">
                        {state.original.text}
                      </pre>
                    </details>
                  )}
                  {entry.extracted_outline?.length ? (
                    <details className={lessonStyles.original}>
                      <summary>
                        Comparar con la primera interpretación del documento
                      </summary>
                      {entry.extracted_outline.map((module) => (
                        <div key={module.id} className="mt-3">
                          <strong>{module.title}</strong>
                          <ol className="list-decimal pl-5">
                            {module.lessons.map((lesson) => (
                              <li key={lesson.id}>
                                {lesson.title}
                                {lesson.topics.length
                                  ? ` — ${lesson.topics.join("; ")}`
                                  : ""}
                              </li>
                            ))}
                          </ol>
                        </div>
                      ))}
                    </details>
                  ) : null}
                  {(entry.issues.length > 0 ||
                    entry.unassigned_topics.length > 0) && (
                    <div className={lessonStyles.warning}>
                      {entry.issues.map((issue, index) => (
                        <p key={index}>{issue}</p>
                      ))}
                      {entry.unassigned_topics.length > 0 && (
                        <p>
                          Temas pendientes de ubicar:{" "}
                          {entry.unassigned_topics.join("; ")}
                        </p>
                      )}
                    </div>
                  )}
                  <SyllabusImportOutlineEditor
                    outline={state.outline}
                    onChange={(outline) => {
                      state.setOutline(outline);
                      setAcknowledged(false);
                    }}
                    disabled={blocked}
                  />
                  <div className={lessonStyles.actions}>
                    <Button size="compact" variant="primary" icon={<EngineIcon icon={Save} size="compact" />}
                      type="button"

                      disabled={blocked || !dirty}
                      onClick={() =>
                        void state.command({
                          action: "revise",
                          artifactId,
                          importId: entry.id,
                          expectedRevision: entry.revision,
                          outline: state.outline,
                        })
                      }
                    >
                      Guardar correcciones
                    </Button>
                    <Button size="compact" variant="ghost" icon={<EngineIcon icon={RefreshCw} size="compact" />}
                      type="button"
                      disabled={blocked}

                      onClick={() => {
                        setAcknowledged(false);
                        void state.refresh();
                      }}
                    >
                      Recargar revisión guardada
                    </Button>
                  </div>
                  {entry.status === "REVIEW_REQUIRED" && (
                    <>
                      <label className={lessonStyles.checkbox}>
                        <input
                          type="checkbox"
                          checked={acknowledged}
                          onChange={(event) =>
                            setAcknowledged(event.target.checked)
                          }
                        />
                        Revisé el documento, resolví los temas pendientes y
                        confirmo esta estructura.
                      </label>
                      <Button size="compact" variant="primary" icon={<EngineIcon icon={Check} size="compact" />}
                        type="button"

                        disabled={
                          blocked ||
                          dirty ||
                          !acknowledged ||
                          !state.outline.length
                        }
                        onClick={() => command("confirm")}
                      >
                        Confirmar estructura
                      </Button>
                    </>
                  )}
                  {entry.status === "CONFIRMED" && (
                    <div className={lessonStyles.actions}>
                      <Button size="compact" variant="primary" icon={<EngineIcon icon={Sparkles} size="compact" />}
                        type="button"

                        disabled={blocked || dirty}
                        onClick={() => command("enrich")}
                      >
                        Completar objetivos y preparar temario
                      </Button>
                      <Button size="compact" variant="primary" icon={<EngineIcon icon={Sparkles} size="compact" />}
                        type="button"

                        disabled={blocked || dirty}
                        onClick={() => {
                          setAcceptedIds([]);
                          command("propose");
                        }}
                      >
                        Revisar posibles ampliaciones
                      </Button>
                    </div>
                  )}
                  {entry.proposals.length > 0 && (
                    <div className="space-y-3 rounded-xl border p-4">
                      <h4 className="font-semibold">Ampliaciones propuestas</h4>
                      {entry.proposals.map((proposal) => (
                        <label key={proposal.id} className={lessonStyles.field}>
                          <input
                            type="checkbox"
                            checked={acceptedIds.includes(proposal.id)}
                            onChange={(event) =>
                              setAcceptedIds((ids) =>
                                event.target.checked
                                  ? [...ids, proposal.id]
                                  : ids.filter((id) => id !== proposal.id),
                              )
                            }
                          />{" "}
                          <strong>{proposal.title}</strong>
                          <span className="block">{proposal.reason}</span>
                        </label>
                      ))}
                      <p className="text-sm">
                        Solo las seleccionadas se agregarán al borrador. Deberás
                        revisar y confirmar nuevamente la estructura.
                      </p>
                      <Button size="compact" variant="primary"
                        type="button"

                        disabled={blocked || dirty}
                        onClick={() => {
                          setAcknowledged(false);
                          void state.command({
                            action: "decide",
                            artifactId,
                            importId: entry.id,
                            expectedRevision: entry.revision,
                            acceptedIds,
                          });
                        }}
                      >
                        Aplicar decisión
                      </Button>
                    </div>
                  )}
                </>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}
