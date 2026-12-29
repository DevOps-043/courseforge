"use client";

import { BASE_OBJECTIVE_LIMITS, normalizeBaseObjectives } from "@/domains/artifacts/lib/artifact-base-validation";
import { DocumentaryDraftEditor } from "@/domains/course-sources/DocumentaryDraftEditor";
import type { Dispatch, ReactNode, SetStateAction } from "react";
import {
  AlertCircle,
  Check,
  CheckCircle2,
  Edit2,
  Edit3,
  FileText,
  Layers,
  RotateCw,
  Target,
  X,
} from "lucide-react";
import { REVIEWER_ROLE_SET } from "@/lib/pipeline-constants";
import { generationFailureMessage } from "@/lib/pipeline-generation-policy";
import { baseGroundingGuidance } from "@/lib/grounding-rejection-diagnostic";
import type {
  ArtifactDisplayProfile,
  ArtifactEditedContent,
  ArtifactEditingSection,
  ArtifactValidationReport,
  ArtifactViewRecord,
} from "./artifact-view.types";

interface ArtifactBaseStageProps {
  artifact: ArtifactViewRecord;
  profile?: ArtifactDisplayProfile;
  activeTab: "content" | "validation";
  setActiveTab: (tab: "content" | "validation") => void;
  editingSection: ArtifactEditingSection;
  setEditingSection: (section: ArtifactEditingSection) => void;
  editedContent: ArtifactEditedContent;
  setEditedContent: Dispatch<SetStateAction<ArtifactEditedContent>>;
  feedback: string;
  setFeedback: (feedback: string) => void;
  reviewState: "pending" | "approved" | "rejected";
  isRegenerating: boolean;
  isSavingBaseContent?: boolean;
  reviewError: string;
  needsEvidence: boolean;
  onVerifyEvidence: () => Promise<void>;
  baseEditError?: string | null;
  validation: ArtifactValidationReport;
  onSaveContent: () => Promise<void>;
  onCancelEdit: () => void;
  onDocumentaryBaseStarted: () => void;
  onApprove: () => Promise<void>;
  onReject: () => Promise<void>;
  onRegenerate: () => Promise<void>;
  onContinue: () => void;
}

export function ArtifactBaseStage({
  artifact,
  profile,
  activeTab,
  setActiveTab,
  editingSection,
  setEditingSection,
  editedContent,
  setEditedContent,
  feedback,
  setFeedback,
  reviewState,
  isRegenerating,
  isSavingBaseContent = false,
  reviewError,
  needsEvidence,
  onVerifyEvidence,
  baseEditError,
  validation,
  onSaveContent,
  onCancelEdit,
  onDocumentaryBaseStarted,
  onApprove,
  onReject,
  onRegenerate,
  onContinue,
}: ArtifactBaseStageProps) {
  const objectives = editingSection === "objetivos" ? normalizeBaseObjectives(editedContent.objetivos) : [];
  const count = objectives.length;
  const outOfRange = count < BASE_OBJECTIVE_LIMITS.min || count > BASE_OBJECTIVE_LIMITS.max;
  const tooLong = editingSection === "objetivos"
    ? editedContent.objetivos.findIndex(value => value.trim().length > BASE_OBJECTIVE_LIMITS.characters) : -1;
  const hasReviewableContent = Boolean(
    artifact.nombres?.length && artifact.objetivos?.length && artifact.descripcion?.texto?.trim(),
  );
  const documentaryDraft = artifact.course_id === `DOC-${artifact.id}`;
  const initialDocumentaryBase = documentaryDraft &&
    ["DRAFT", "ESCALATED"].includes(artifact.state) && !hasReviewableContent;
  if (artifact.state === "GENERATING") return null;
  const guidance = baseGroundingGuidance(validation.diagnostics?.groundingReason, validation.diagnostics?.baseSection);
  const billingBlocked = validation.diagnostics?.stage === "generation" && validation.diagnostics.status === 402;
  const failures = validation.results.filter((result) => result.code === "GENERATION_FAILED").map((result) => (
        <div key={result.code} role="alert" className="rounded-lg border border-red-300 bg-red-50 p-4 text-red-800 dark:bg-red-950 dark:text-red-200">
          {guidance ?? (billingBlocked ? generationFailureMessage({ status: 402 }) : result.message)}
        </div>
      ));
  if (initialDocumentaryBase) {
    return <>
      {failures}
      <DocumentaryDraftEditor key={artifact.id} artifactId={artifact.id}
        title={artifact.idea_central || ""} metadata={artifact.generation_metadata}
        retry={artifact.state === "ESCALATED"} onStarted={onDocumentaryBaseStarted} />
    </>;
  }
  return (
    <>
      {failures}
      <div className="flex items-center gap-4">
        {["content", "validation"].map((tab) => (
          <button
            key={tab}
            onClick={() => setActiveTab(tab as "content" | "validation")}
            className={`px-4 py-2 rounded-lg text-sm font-medium transition-colors ${activeTab === tab ? "bg-[var(--engine-info)] text-white" : "bg-white dark:bg-[var(--engine-surface-solid)] text-gray-500 dark:text-[var(--engine-text-muted)] hover:text-gray-900 dark:hover:text-white border border-gray-200 dark:border-[var(--engine-muted)]/10"}`}
          >
            {tab === "content" ? "Idea Central" : "Validación"}
          </button>
        ))}
      </div>

      {activeTab === "content" ? (
        <div className="space-y-6">
          <SectionCard
            title="Nombres del Curso"
            icon={<FileText size={18} className="text-[var(--engine-accent)]" />}
            action={
              editingSection === "nombres" ? (
                <EditActions onSave={onSaveContent} onCancel={onCancelEdit} saving={isSavingBaseContent} error={baseEditError} />
              ) : (
                <button
                  onClick={() => setEditingSection("nombres")}
                  disabled={Boolean(editingSection) || isSavingBaseContent}
                  aria-label="Editar nombres del curso"
                  className="p-1.5 hover:bg-[var(--engine-info)]/10 text-[var(--engine-muted)] hover:text-[var(--engine-info)] rounded-lg transition-colors"
                >
                  <Edit2 size={16} />
                </button>
              )
            }
          >
            {editingSection === "nombres" ? (
              <div className="space-y-3">
                {editedContent.nombres.map((nombre: string, idx: number) => (
                  <div key={idx} className="flex items-center gap-3">
                    <span className="text-[var(--engine-muted)] font-mono text-sm">
                      {idx + 1}.
                    </span>
                    <input
                      disabled={isSavingBaseContent}
                      className="flex-1 bg-gray-50 dark:bg-[var(--engine-canvas)] border border-gray-200 dark:border-[var(--engine-muted)]/20 rounded-lg p-3 text-gray-900 dark:text-white text-sm focus:outline-none focus:border-[var(--engine-accent)] transition-colors"
                      value={nombre}
                      onChange={(e) => {
                        const nombres = [...editedContent.nombres];
                        nombres[idx] = e.target.value;
                        setEditedContent({ ...editedContent, nombres });
                      }}
                    />
                  </div>
                ))}
              </div>
            ) : (
              <div className="space-y-3">
                {(artifact.nombres || []).map((nombre: string, idx: number) => (
                  <div
                    key={idx}
                    className="flex items-start gap-3 p-3 rounded-lg bg-gray-50 dark:bg-[var(--engine-canvas)] border border-gray-200 dark:border-[var(--engine-muted)]/10 text-gray-900 dark:text-white text-sm"
                  >
                    <span className="text-[var(--engine-muted)] font-mono">{idx + 1}.</span>
                    {nombre}
                  </div>
                ))}
              </div>
            )}
          </SectionCard>

          <SectionCard
            title="Objetivos"
            icon={<Target size={18} className="text-[#F59E0B]" />}
            action={
              editingSection === "objetivos" ? (
                <EditActions invalid={outOfRange || tooLong !== -1} onSave={onSaveContent} onCancel={onCancelEdit} saving={isSavingBaseContent} error={baseEditError} />
              ) : (
                <button
                  onClick={() => setEditingSection("objetivos")}
                  disabled={Boolean(editingSection) || isSavingBaseContent}
                  aria-label="Editar objetivos"
                  className="p-1.5 hover:bg-[var(--engine-info)]/10 text-[var(--engine-muted)] hover:text-[var(--engine-info)] rounded-lg transition-colors"
                >
                  <Edit2 size={16} />
                </button>
              )
            }
          >
            {editingSection === "objetivos" ? (
              <div className="space-y-3">
                <div aria-live="polite" className="text-sm text-[var(--engine-text-muted)]">
                  <p>{count} de 8 objetivos con texto. Al guardar se quitarán las filas vacías.</p>
                  {outOfRange && <p className="text-red-700 dark:text-red-300">Para guardar, completa entre 3 y 8 objetivos.</p>}
                  {tooLong !== -1 && <p className="text-red-700 dark:text-red-300">Acorta el objetivo {tooLong + 1} a 1000 caracteres como máximo.</p>}
                </div>
                {editedContent.objetivos.map((obj: string, idx: number) => (
                  <div key={idx} className="flex items-start gap-3">
                    <div className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] mt-4 shrink-0" />
                    <textarea
                      disabled={isSavingBaseContent}
                      className="flex-1 bg-gray-50 dark:bg-[var(--engine-canvas)] border border-gray-200 dark:border-[var(--engine-muted)]/20 rounded-lg p-3 text-gray-900 dark:text-white text-sm focus:outline-none focus:border-[#F59E0B] transition-colors min-h-[60px]"
                      aria-label={`Objetivo ${idx + 1}`}
                      value={obj}
                      onChange={(e) => {
                        const objetivos = [...editedContent.objetivos];
                        objetivos[idx] = e.target.value;
                        setEditedContent({ ...editedContent, objetivos });
                      }}
                    />
                    <button type="button" disabled={isSavingBaseContent || editedContent.objetivos.length <= BASE_OBJECTIVE_LIMITS.min}
                      aria-label={`Quitar objetivo ${idx + 1}`}
                      onClick={() => setEditedContent(current => ({
                        ...current, objetivos: current.objetivos.filter((_, index) => index !== idx),
                      }))}
                      className="p-2 text-sm text-red-600 dark:text-red-300 disabled:cursor-not-allowed disabled:opacity-50">
                      Quitar
                    </button>
                  </div>
                ))}
                <button type="button" disabled={isSavingBaseContent || editedContent.objetivos.length >= BASE_OBJECTIVE_LIMITS.max}
                  className="text-sm font-medium text-[var(--engine-info)] disabled:cursor-not-allowed disabled:opacity-50"
                  onClick={() => setEditedContent(current => ({ ...current, objetivos: [...current.objetivos, ""] }))}>
                  Añadir objetivo
                </button>
              </div>
            ) : (
              <ul className="space-y-3">
                {(artifact.objetivos || []).map((obj: string, idx: number) => (
                  <li
                    key={idx}
                    className="flex gap-3 text-sm text-gray-700 dark:text-[#E9ECEF] bg-gray-50 dark:bg-[var(--engine-canvas)] p-3 rounded-lg border border-gray-200 dark:border-[var(--engine-muted)]/10"
                  >
                    <div className="w-1.5 h-1.5 rounded-full bg-[#F59E0B] mt-2 shrink-0" />
                    {obj}
                  </li>
                ))}
              </ul>
            )}
          </SectionCard>

          <SectionCard
            title="Descripción"
            icon={<Layers size={18} className="text-[var(--engine-info)]" />}
            action={
              editingSection === "descripcion" ? (
                <EditActions onSave={onSaveContent} onCancel={onCancelEdit} saving={isSavingBaseContent} error={baseEditError} />
              ) : (
                <button
                  onClick={() => setEditingSection("descripcion")}
                  disabled={Boolean(editingSection) || isSavingBaseContent}
                  aria-label="Editar descripción"
                  className="p-1.5 hover:bg-[var(--engine-info)]/10 text-[var(--engine-muted)] hover:text-[var(--engine-info)] rounded-lg transition-colors"
                >
                  <Edit2 size={16} />
                </button>
              )
            }
          >
            {editingSection === "descripcion" ? (
              <textarea
                disabled={isSavingBaseContent}
                className="w-full bg-gray-50 dark:bg-[var(--engine-canvas)] border border-gray-200 dark:border-[var(--engine-muted)]/20 rounded-xl p-4 text-gray-900 dark:text-white text-sm focus:outline-none focus:border-[var(--engine-info)] min-h-[150px] leading-relaxed"
                value={editedContent.descripcion.texto}
                onChange={(e) =>
                  setEditedContent({
                    ...editedContent,
                    descripcion: {
                      ...editedContent.descripcion,
                      texto: e.target.value,
                    },
                  })
                }
              />
            ) : (
              <p className="text-sm text-gray-700 dark:text-[#E9ECEF] bg-gray-50 dark:bg-[var(--engine-canvas)] p-4 rounded-xl border border-gray-200 dark:border-[var(--engine-muted)]/10 leading-relaxed">
                {artifact.descripcion?.texto || "N/A"}
              </p>
            )}
          </SectionCard>

          {editingSection && (
            <p role="status" className="text-sm text-[var(--engine-text-muted)]">
              {isSavingBaseContent ? "Comprobando la Base antes de continuar…" : "Guarda los cambios o cancela la edición para continuar."}
            </p>
          )}
          {reviewState === "approved" && (
            <div className="w-full flex gap-4">
              <div className="flex-1 bg-[var(--engine-accent)]/20 text-[var(--engine-accent)] py-3 rounded-xl font-bold text-center flex items-center justify-center gap-2">
                <CheckCircle2 /> Fase 1 Aprobada
              </div>
              <button
                onClick={onContinue}
                disabled={Boolean(editingSection) || isSavingBaseContent}
                className="flex-1 bg-[var(--engine-info)] hover:bg-[#1548c7] text-white py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2 shadow-lg shadow-[var(--engine-info)]/20"
              >
                Continuar a Estructura
              </button>
            </div>
          )}
          {(!documentaryDraft || hasReviewableContent) && REVIEWER_ROLE_SET.has(profile?.platform_role || "") && (
            <div className="bg-white dark:bg-[var(--engine-surface-solid)] border border-gray-200 dark:border-[var(--engine-muted)]/10 rounded-2xl p-6 mt-8">
              <h3 className="text-gray-900 dark:text-white font-bold mb-4 flex items-center gap-2">
                <Edit3 size={18} /> Revisión Fase 1 (QA)
              </h3>

              <textarea
                className="w-full bg-gray-50 dark:bg-[var(--engine-canvas)] border border-gray-200 dark:border-[var(--engine-muted)]/20 rounded-xl p-4 text-gray-900 dark:text-white text-sm focus:outline-none focus:border-[var(--engine-accent)]/50 min-h-[100px] placeholder-gray-400 dark:placeholder-gray-600"
                placeholder="Escribe tus comentarios o feedback para la IA..."
                value={feedback}
                onChange={(e) => setFeedback(e.target.value)}
                disabled={reviewState === "approved" || isRegenerating || isSavingBaseContent}
              />

              {reviewError && (
                <p role="alert" className="mt-4 rounded-xl border border-red-400/40 bg-red-500/10 p-4 text-sm text-red-800 dark:text-red-200">
                  {reviewError}
                </p>
              )}
              {reviewState === "approved" && artifact.generation_metadata?.source_configuration_dirty === true && (
                <div className="mt-4 space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                  <p>Las fuentes del curso cambiaron después de aprobar la Base. Comprueba que sigue respaldada por los documentos actuales: la comprobación usa IA, conserva el texto y la aprobación, y no reabre las etapas siguientes.</p>
                  <button type="button" onClick={onVerifyEvidence}
                    disabled={isRegenerating || Boolean(editingSection) || isSavingBaseContent}
                    className="rounded-xl bg-[var(--engine-action)] px-4 py-2 font-semibold text-[var(--engine-on-action)] disabled:opacity-50">
                    {isSavingBaseContent ? "Comprobando…" : "Comprobar respaldo con las fuentes actuales"}
                  </button>
                </div>
              )}
              {reviewState === "pending" && (needsEvidence || artifact.state === "ESCALATED") && (
                <div className="mt-4 space-y-3 rounded-xl border border-amber-500/30 bg-amber-500/5 p-4 text-sm">
                  <p>{needsEvidence
                    ? "La comprobación usa IA para contrastar la Base con tus documentos. Conserva el texto y deja la aprobación en tus manos."
                    : "Revisa los nombres, objetivos y descripción antes de aprobar. Puedes regenerarlos con los comentarios de arriba."}</p>
                  <div className="flex flex-wrap gap-3">
                    {needsEvidence && <button type="button" onClick={onVerifyEvidence}
                      disabled={isRegenerating || Boolean(editingSection) || isSavingBaseContent}
                      className="rounded-xl bg-[var(--engine-action)] px-4 py-2 font-semibold text-[var(--engine-on-action)] disabled:opacity-50">
                      Comprobar respaldo
                    </button>}
                    <button type="button" onClick={onRegenerate}
                      disabled={isRegenerating || Boolean(editingSection) || isSavingBaseContent}
                      className="inline-flex items-center gap-2 rounded-xl border border-current px-4 py-2 font-semibold disabled:opacity-50">
                      <RotateCw size={16} className={isRegenerating ? "animate-spin" : undefined} aria-hidden="true" />
                      {isRegenerating ? "Regenerando…" : "Regenerar Base"}
                    </button>
                  </div>
                </div>
              )}

              <div className="flex items-center gap-4 mt-4">
                {reviewState === "pending" && (
                  <>
                    <button
                      onClick={onApprove}
                      disabled={isRegenerating || Boolean(editingSection) || isSavingBaseContent}
                      className="flex-1 bg-[var(--engine-accent)]/10 hover:bg-[var(--engine-accent)]/20 text-[var(--engine-accent)] border border-[var(--engine-accent)]/20 py-3 rounded-xl font-medium transition-all"
                    >
                      Aprobar Fase 1
                    </button>
                    <button
                      onClick={onReject}
                      disabled={isRegenerating || Boolean(editingSection) || isSavingBaseContent}
                      className="flex-1 bg-[#EF4444]/10 hover:bg-[#EF4444]/20 text-[#EF4444] border border-[#EF4444]/20 py-3 rounded-xl font-medium transition-all"
                    >
                      Rechazar Fase 1
                    </button>
                  </>
                )}

                {reviewState === "rejected" && (
                  <button
                    onClick={onRegenerate}
                    disabled={isRegenerating || Boolean(editingSection) || isSavingBaseContent}
                    className="w-full bg-[#EF4444] hover:bg-[#cc3a3a] text-white py-3 rounded-xl font-bold transition-all flex items-center justify-center gap-2"
                  >
                    {isRegenerating ? (
                      <RotateCw className="animate-spin" />
                    ) : (
                      <RotateCw />
                    )}
                    {isRegenerating
                      ? "Regenerando..."
                      : "Regenerar Contenido con IA"}
                  </button>
                )}

              </div>
            </div>
          )}
        </div>
      ) : (
        <div className="space-y-6">
          {artifact.generation_metadata?.search_queries &&
            artifact.generation_metadata.search_queries.length > 0 && (
              <div className="bg-white dark:bg-[var(--engine-surface-solid)] border border-gray-200 dark:border-[var(--engine-muted)]/10 rounded-xl p-5">
                <h3 className="text-gray-900 dark:text-white font-bold text-sm mb-3 flex items-center gap-2">
                  <Layers size={16} className="text-[var(--engine-info)]" />
                  Búsquedas de Investigación
                </h3>
                <div className="flex flex-wrap gap-2">
                  {artifact.generation_metadata.search_queries.map(
                    (q: string, idx: number) => (
                      <span
                        key={idx}
                        className="text-xs text-gray-600 dark:text-[#E9ECEF] bg-gray-100 dark:bg-[var(--engine-canvas)] px-3 py-1.5 rounded-full border border-gray-200 dark:border-[var(--engine-muted)]/20"
                      >
                        ðŸ” {q}
                      </span>
                    ),
                  )}
                </div>
              </div>
            )}

          <div className="space-y-2">
            {validation.results?.map((res, idx) => (
              <div
                key={idx}
                className={`p-4 rounded-xl border flex items-start gap-4 ${res.passed ? "bg-[var(--engine-accent)]/10 border-[var(--engine-accent)]/20" : "bg-[#EF4444]/10 border-[#EF4444]/20"}`}
              >
                {res.passed ? (
                  <CheckCircle2 className="text-[var(--engine-accent)]" />
                ) : (
                  <AlertCircle className="text-[#EF4444]" />
                )}
                <p className="text-sm text-gray-900 dark:text-white mt-1">
                  {res.code === "GENERATION_FAILED" && guidance ? guidance : res.message}
                </p>
              </div>
            ))}
          </div>
        </div>
      )}
    </>
  );
}

function EditActions({
  onSave,
  onCancel,
  saving,
  invalid = false,
  error,
}: {
  onSave: () => Promise<void>;
  onCancel: () => void;
  saving: boolean;
  invalid?: boolean;
  error?: string | null;
}) {
  return (
    <div className="flex max-w-lg flex-wrap items-center justify-end gap-2">
      {error && <p role="alert" className="text-sm text-red-700 dark:text-red-300">{error}</p>}
      <button
        onClick={onSave}
        disabled={saving || invalid}
        aria-label="Guardar cambios de Base"
        className="inline-flex items-center gap-1 p-1.5 disabled:opacity-50 disabled:cursor-not-allowed bg-green-500/10 hover:bg-green-500/20 text-green-500 rounded-lg transition-colors"
      >
        {saving ? <span role="status">Comprobando y guardando…</span> : <><Check size={16} /> Guardar</>}
      </button>
      <button
        onClick={onCancel}
        disabled={saving}
        aria-label="Cancelar edición de Base"
        className="inline-flex items-center gap-1 p-1.5 bg-red-500/10 hover:bg-red-500/20 text-red-500 rounded-lg transition-colors"
      >
        <X size={16} /> Cancelar
      </button>
    </div>
  );
}

function SectionCard({
  title,
  icon,
  action,
  children,
}: {
  title: string;
  icon: ReactNode;
  action?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="bg-white dark:bg-[var(--engine-surface-solid)] border border-gray-200 dark:border-[var(--engine-muted)]/10 rounded-2xl overflow-hidden">
      <div className="px-6 py-4 border-b border-gray-200 dark:border-[var(--engine-muted)]/10 flex justify-between items-center bg-gray-50 dark:bg-[#1A2027]">
        <h3 className="text-gray-900 dark:text-white font-bold flex items-center gap-2">
          {icon} {title}
        </h3>
        {action && <div>{action}</div>}
      </div>
      <div className="p-6">{children}</div>
    </div>
  );
}
