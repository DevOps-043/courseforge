"use client";

import { ReviewLinks } from "@/domains/course-review/ReviewLinks";
import { REVIEWER_ROLE_SET } from "@/lib/pipeline-constants";
import { confirmCourseNavigation } from "@/hooks/useUnsavedWarning";

import { useCallback, useEffect, useMemo, useState } from "react";
import { normalizeBaseObjectives } from "@/domains/artifacts/lib/artifact-base-validation";
import { useCourseDelivery } from "@/domains/course-delivery/hooks/useCourseDelivery";
import { retryUnclaimedDocumentaryBaseAction } from "@/domains/course-sources/course-source-base.action";
import {
  getArtifactGenerationSnapshotAction,
  regenerateArtifactAction,
  revalidateBaseEvidenceAction,
  updateArtifactContentAction,
  updateArtifactStatusAction,
} from "@/domains/artifacts/actions/artifact.actions";
import {
  buildWorkflowSnapshot,
  isCurationApprovedFromSnapshot,
  isInstructionalPlanApproved,
  isMaterialsApprovedFromSnapshot,
  isSyllabusApproved,
} from "@/lib/artifact-workflow";
import type { ArtifactWorkflowStep } from "@/lib/client/artifact-workspace-preferences";
import { useArtifactWorkspacePreferences } from "@/hooks/useArtifactWorkspacePreferences";
import { getArtifactDisplayState } from "../artifacts-list.utils";
import type {
  PublicationProfile,
  PublicationRequestRecord,
  PublicationVideoLesson,
} from "@/domains/publication/types/publication.types";
import { PRODUCTION_THEME } from "@/domains/materials/components/production-asset-ui";
import { ArtifactStageContent } from "./ArtifactStageContent";
import { ArtifactBaseProgress } from "./ArtifactBaseProgress";
import { ArtifactToast } from "./ArtifactToast";
import { ArtifactWorkflowHeader } from "./ArtifactWorkflowHeader";
import { ArtifactWorkflowStepper } from "./ArtifactWorkflowStepper";
import {
  ARTIFACT_REFRESH_POLL_INTERVAL_MS,
  ARTIFACT_TOAST_HIDE_DELAY_MS,
} from "@/shared/constants/timing";
import type {
  ArtifactContentUpdates,
  ArtifactEditedContent,
  ArtifactValidationReport,
  ArtifactViewRecord,
} from "./artifact-view.types";

const STATUS_STYLES: Record<string, string> = {
  DRAFT: "text-slate-700 bg-slate-100 border-slate-200 dark:text-slate-200 dark:bg-white/10",
  READY_FOR_QA: "text-cyan-700 bg-cyan-50 border-cyan-200 dark:text-cyan-300 dark:bg-cyan-500/10 dark:border-cyan-500/20",
  ESCALATED: "text-orange-700 bg-orange-50 border-orange-200 dark:text-orange-300 dark:bg-orange-500/10 dark:border-orange-500/20",
  GENERATING: "text-blue-700 bg-blue-50 border-blue-200 animate-pulse dark:text-blue-300 dark:bg-blue-500/10 dark:border-blue-500/20",
  APPROVED: "text-green-700 bg-green-50 border-green-200 dark:text-green-300 dark:bg-green-500/10 dark:border-green-500/20",
};

function buildEditedContent(artifact: ArtifactViewRecord): ArtifactEditedContent {
  return {
    nombres: artifact.nombres || [],
    objetivos: artifact.objetivos || [],
    descripcion: {
      texto: artifact.descripcion?.texto || artifact.descripcion?.resumen || "",
      publico_objetivo: artifact.descripcion?.publico_objetivo || "",
      beneficios: artifact.descripcion?.beneficios || "",
    },
  };
}

export default function ArtifactClientView({
  artifact: initialArtifact,
  publicationRequest,
  publicationLessons,
  hybridPublicationEnabled,
  profile,
  basePath = "/admin",
}: {
  artifact: ArtifactViewRecord;
  publicationRequest?: PublicationRequestRecord | null;
  publicationLessons?: PublicationVideoLesson[];
  hybridPublicationEnabled: boolean;
  profile?: PublicationProfile;
  basePath?: string;
}) {
  const [storedArtifact, setArtifact] = useState(initialArtifact);
  const artifact = useMemo<ArtifactViewRecord>(() => ({
    ...storedArtifact,
    objetivos: normalizeBaseObjectives(storedArtifact.objetivos ?? []),
  }), [storedArtifact]);
  const [activeTab, setActiveTab] = useState<"content" | "validation">(
    "content",
  );
  const [reviewError, setReviewError] = useState("");
  const [needsEvidence, setNeedsEvidence] = useState(false);
  const [reviewBusy, setReviewBusy] = useState(false);
  const [feedback, setFeedback] = useState("");
  const [isRegenerating, setIsRegenerating] = useState(false);
  const [isSavingBaseContent, setIsSavingBaseContent] = useState(false);
  const [baseEditError, setBaseEditError] = useState<string | null>(null);
  const [generationSyncFailed, setGenerationSyncFailed] = useState(false);
  const [retryingDocumentaryBase, setRetryingDocumentaryBase] = useState(false);
  const [reviewState, setReviewState] = useState<
    "pending" | "approved" | "rejected"
  >(
    artifact.state === "APPROVED" || artifact.qa_status === "APPROVED"
      ? "approved"
      : "pending",
  );
  const [localProductionComplete, setLocalProductionComplete] = useState(
    Boolean(artifact.production_complete),
  );
  const [editingSection, setEditingSection] = useState<
    "nombres" | "objetivos" | "descripcion" | null
  >(null);
  const [editedContent, setEditedContent] = useState(
    buildEditedContent(artifact),
  );
  const [toast, setToast] = useState<{
    show: boolean;
    message: string;
    type: "success" | "error" | "info";
  }>({ show: false, message: "", type: "info" });

  const snapshot = buildWorkflowSnapshot(artifact, publicationRequest);
  const delivery = useCourseDelivery(artifact.id, initialArtifact.temario?.state || "");
  const deliveryMode = delivery.snapshot?.workspace.document.config.mode;
  const hasSessions = Boolean(delivery.snapshot && delivery.snapshot.workspace.document.config.mode !== "NEXUS");
  const coursePlanApproved = hasSessions ? Boolean(delivery.snapshot?.readiness.planReady) : isInstructionalPlanApproved(snapshot);
  const courseMaterialsApproved = hasSessions ? Boolean(delivery.snapshot?.readiness.materialsReady) : isMaterialsApprovedFromSnapshot(snapshot);
  const syllabusApproved = isSyllabusApproved(snapshot);
  const planApproved = coursePlanApproved;
  const curationApproved = isCurationApprovedFromSnapshot(snapshot);
  const materialsApproved = courseMaterialsApproved;
  const baseDone = !editingSection && !isSavingBaseContent && (reviewState === "approved" || syllabusApproved);

  const canAccessStep = useCallback((step: ArtifactWorkflowStep) => {
    if (step === 1) return true;
    if (step === 2) return baseDone;
    if (step === 3) return syllabusApproved;
    if (step === 4) return planApproved;
    if (step === 5) return curationApproved;
    return materialsApproved;
  }, [baseDone, curationApproved, materialsApproved, planApproved, syllabusApproved]);
  const { isRestored, currentStep, setCurrentStep } = useArtifactWorkspacePreferences({
    artifactId: artifact.id,
    canAccessStep,
    ready: Boolean(delivery.snapshot) || Boolean(delivery.error),
  });

  useEffect(() => {
    setArtifact(initialArtifact);
  }, [initialArtifact]);

  useEffect(() => {
    setLocalProductionComplete(Boolean(artifact.production_complete));
  }, [artifact.production_complete]);

  useEffect(() => {
    setEditedContent(buildEditedContent(artifact));
  }, [artifact]);

  useEffect(() => {
    if (artifact.state === "GENERATING") {
      let cancelled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      const syncGenerationSnapshot = async () => {
        let continuePolling = true;
        try {
          const result = await getArtifactGenerationSnapshotAction(artifact.id);
          if (cancelled) return;
          setGenerationSyncFailed(!result.success);
          if (!result.success) return;
          setArtifact((current) => ({ ...current, ...result.artifact }));
          continuePolling = result.artifact.state === "GENERATING";
          if (result.artifact.state === "APPROVED") setReviewState("approved");
        } catch {
          if (!cancelled) setGenerationSyncFailed(true);
        } finally {
          if (!cancelled && continuePolling) {
            timer = setTimeout(() => void syncGenerationSnapshot(), ARTIFACT_REFRESH_POLL_INTERVAL_MS);
          }
        }
      };

      void syncGenerationSnapshot();
      return () => {
        cancelled = true;
        clearTimeout(timer);
      };
    }
  }, [artifact.id, artifact.state]);

  useEffect(() => {
    const enabled = currentStep === 7;
    document.documentElement.classList.toggle("courseforge-assembly-focus", enabled);
    const page = document.getElementById("artifact-detail-page");
    const breadcrumbs = document.getElementById("artifact-detail-breadcrumbs");
    if (enabled && page) {
      page.style.cssText = "display:flex; flex-direction:column; height:100%; max-width:none; margin:0; padding:0; transition:all 420ms cubic-bezier(.22,1,.36,1);";
    }
    if (enabled && breadcrumbs) breadcrumbs.style.display = "none";
    window.dispatchEvent(
      new CustomEvent("courseforge:admin-focus-mode", {
        detail: { enabled },
      }),
    );

    return () => {
      document.documentElement.classList.remove("courseforge-assembly-focus");
      if (page) page.style.cssText = "";
      if (breadcrumbs) breadcrumbs.style.display = "";
      window.dispatchEvent(
        new CustomEvent("courseforge:admin-focus-mode", {
          detail: { enabled: false },
        }),
      );
    };
  }, [currentStep]);

  const showToast = (
    message: string,
    type: "success" | "error" | "info" = "info",
  ) => {
    setToast({ show: true, message, type });
    setTimeout(() => {
      setToast((previous) => ({ ...previous, show: false }));
    }, ARTIFACT_TOAST_HIDE_DELAY_MS);
  };

  const handleSaveContent = async () => {
    if (!editingSection || isSavingBaseContent) return;
    setIsSavingBaseContent(true);
    setBaseEditError(null);

    try {
      const updates: ArtifactContentUpdates = {};

      if (editingSection === "nombres") {
        updates.nombres = editedContent.nombres;
      }

      if (editingSection === "objetivos") {
        updates.objetivos = editedContent.objetivos;
      }

      if (editingSection === "descripcion") {
        updates.descripcion = {
          ...artifact.descripcion,
          ...editedContent.descripcion,
        };
      }

      const result = await updateArtifactContentAction(artifact.id, updates, typeof artifact.updated_at === "string" ? artifact.updated_at : undefined);
      if (!result.success) {
        setBaseEditError(result.error || "Error al guardar.");
        return;
      }

      setEditingSection(null);
      setArtifact((current) => ({ ...current, ...updates, ...(result.updatedAt ? { updated_at: result.updatedAt } : {}), ...(result.validation ? { validation_report: result.validation } : {}) }));
      setReviewError("");
      setNeedsEvidence(false);
      showToast("Cambios guardados.", "success");
    } catch (error) {
      console.error(error);
      setBaseEditError("No se confirmó el guardado. Comprueba la conexión y vuelve a intentarlo.");
    } finally {
      setIsSavingBaseContent(false);
    }
  };

  const handleRetryDocumentaryBase = async () => {
    const runId = artifact.generation_metadata?.run_id;
    if (!runId || retryingDocumentaryBase) return;
    setRetryingDocumentaryBase(true);
    try {
      const result = await retryUnclaimedDocumentaryBaseAction({ artifactId: artifact.id, runId });
      if (!result.success) showToast(result.error, "error");
      setArtifact(current => ({ ...current, can_retry_documentary_base: false }));
    } catch {
      showToast("No se confirmó el reintento. Comprueba el estado de Base.", "error");
    } finally {
      setRetryingDocumentaryBase(false);
    }
  };

  const handleCancelEdit = () => {
    setBaseEditError(null);
    setEditingSection(null);
    setEditedContent(buildEditedContent(artifact));
  };

  const handleRegenerate = async () => {
    if (reviewBusy || isRegenerating || !window.confirm("¿Regenerar la Base? Se reemplazarán los nombres, objetivos y descripción actuales. Esta acción usa IA.")) return;
    setReviewError("");
    setIsRegenerating(true);

    try {
      const result = await regenerateArtifactAction(artifact.id, feedback, typeof artifact.updated_at === "string" ? artifact.updated_at : undefined);
      if (!result.success) {
        setReviewError(result.error || "No se pudo iniciar la regeneración.");
        return;
      }
      setNeedsEvidence(false);
      showToast("Regeneración iniciada.", "info");
      setReviewState("pending");
      setFeedback("");
      setArtifact((current) => ({
        ...current,
        descripcion: {},
        nombres: [],
        objetivos: [],
        state: "GENERATING",
      }));
    } catch (error) {
      console.error(error);
      setReviewError("No se confirmó la regeneración. Comprueba el estado antes de reintentar.");
    } finally {
      setIsRegenerating(false);
    }
  };

  const reviewBase = async (operation: "APPROVED" | "REJECTED" | "VERIFY") => {
    if (reviewBusy || isRegenerating || editingSection || isSavingBaseContent) return;
    setReviewBusy(true);
    setReviewError("");
    const version = typeof artifact.updated_at === "string" ? artifact.updated_at : undefined;
    try {
      if (operation === "VERIFY") {
        const result = await revalidateBaseEvidenceAction(artifact.id, version ?? "");
        if (!result.success) {
          setReviewError(result.error || "No se pudo comprobar el respaldo.");
          return;
        }
        setArtifact(current => ({ ...current, updated_at: result.updatedAt,
          validation_report: result.validation ?? current.validation_report,
          generation_metadata: { ...current.generation_metadata, source_configuration_dirty: false } }));
        setNeedsEvidence(false);
        showToast(artifact.state === "APPROVED"
          ? "Respaldo verificado con las fuentes actuales. La Fase 1 sigue aprobada."
          : "Respaldo verificado. Ya puedes aprobar la Fase 1.", "success");
        return;
      }
      const result = await updateArtifactStatusAction(artifact.id, operation, version);
      if (!result.success) {
        setReviewError(result.error || "No se confirmó el cambio de estado.");
        setNeedsEvidence(Boolean(result.requiresEvidence));
        return;
      }
      const approved = operation === "APPROVED";
      setNeedsEvidence(false);
      setReviewState(approved ? "approved" : "rejected");
      setArtifact(current => ({ ...current, state: operation, updated_at: result.updatedAt }));
      showToast(approved ? "Fase 1 aprobada." : "Fase 1 rechazada.", approved ? "success" : "info");
    } catch {
      setReviewError("No se confirmó la operación. Comprueba tu conexión y revisa el estado de la Base.");
    } finally {
      setReviewBusy(false);
    }
  };

  const validation = artifact.validation_report || {
    results: [],
    all_passed: false,
  } satisfies ArtifactValidationReport;
  const displayState =
    basePath === "/admin" || basePath.endsWith("/admin")
      ? getArtifactDisplayState({
          id: artifact.id,
          idea_central: artifact.idea_central || "",
          descripcion: artifact.descripcion,
          state: artifact.state,
          created_at: artifact.created_at,
          created_by: "",
          syllabus_state:
            typeof artifact.syllabus_state === "string"
              ? artifact.syllabus_state
              : undefined,
          plan_state:
            typeof artifact.plan_state === "string" ? artifact.plan_state : undefined,
          production_complete: Boolean(artifact.production_complete),
        }, true)
      : artifact.state;
  const currentStatusStyle =
    STATUS_STYLES[displayState] || STATUS_STYLES.GENERATING;

  // Construir snapshot — extrae solo campos primitivos del artifact.
  // Elimina contaminación cruzada entre fases.
  const productionComplete =
    localProductionComplete || snapshot.productionComplete;
  const assetsComplete = snapshot.assetsComplete;

  // Cada paso se marca como "done" solo por su propia fase
  const syllabusDone = syllabusApproved;
  const planDone = planApproved;
  const curationDone = curationApproved;
  const materialsDone = materialsApproved;
  const productionDone = assetsComplete || productionComplete;
  const postproductionDone = productionComplete;

  // Avanzar exige la aprobación del paso anterior. Volver a un paso ya alcanzado no:
  // reabrir el temario invalida aprobaciones, pero el trabajo de Plan y Fuentes debe
  // seguir consultable. Las acciones de generación y aprobación se validan en servidor.
  const reachedStep = Math.max(
    currentStep,
    syllabusDone ? 3 : 0,
    planDone ? 4 : 0,
    curationDone ? 5 : 0,
    materialsDone ? 6 : 0,
  );
  const canAccessPlanStep = syllabusDone || reachedStep >= 3;
  const canAccessSourcesStep = planDone || reachedStep >= 4;
  const canAccessMaterialsStep = curationDone || reachedStep >= 5;
  // Production, assembly and publication are parallel workspaces once
  // materials are approved. Completion in one must not gate access to another.
  const canAccessProductionStep = materialsDone;
  const canAccessPostproductionStep = materialsDone;
  const canAccessPublicationStep = materialsDone;
  const isAssemblyStudio = currentStep === 7;
  if (!isRestored) return <p role="status" className="p-8">Recuperando el paso del curso…</p>;

  return (
    <div className={`relative ${isAssemblyStudio ? "flex h-full min-h-0 flex-col gap-2 overflow-hidden" : "space-y-8"}`}>
      <ArtifactToast
        toast={toast}
        onClose={() => setToast((previous) => ({ ...previous, show: false }))}
      />

      <div id={isAssemblyStudio ? "assembly-workspace-toolbar" : undefined} className={isAssemblyStudio ? `${PRODUCTION_THEME.workspaceHeader} gap-3` : "space-y-8"}>
        <ArtifactWorkflowHeader
          artifact={artifact}
          compact={isAssemblyStudio}
          currentStatusStyle={currentStatusStyle}
          displayState={displayState}
        />

        {!isAssemblyStudio && REVIEWER_ROLE_SET.has(profile?.platform_role ?? "") && (
          <ReviewLinks key={artifact.id} artifactId={artifact.id} />
        )}

        <ArtifactWorkflowStepper
          assemblyRequired={delivery.snapshot?.readiness.assembly ?? true}
          deliveryOnly={delivery.snapshot?.workspace.document.config.mode === "SYNCHRONOUS"}
          canAccessMaterialsStep={canAccessMaterialsStep}
          canAccessProductionStep={canAccessProductionStep}
          canAccessPostproductionStep={canAccessPostproductionStep}
          canAccessPublicationStep={canAccessPublicationStep}
          canAccessSourcesStep={canAccessSourcesStep}
          canAccessPlanStep={canAccessPlanStep}
          currentStep={currentStep}
          compact={isAssemblyStudio}
          onStepChange={(step) => {
            if (step !== currentStep && confirmCourseNavigation()) setCurrentStep(step);
          }}
          stepStatus={{
            baseDone,
            syllabusDone,
            planDone,
            curationDone,
            materialsDone,
            productionDone,
            postproductionDone,
            publicationDone: deliveryMode === "HYBRID"
              ? publicationRequest?.hybrid_receipt_status === "APPROVED"
              : deliveryMode === "NEXUS" && (publicationRequest?.status === "SENT" || publicationRequest?.status === "APPROVED"),
          }}
        />
      </div>

      <ArtifactBaseProgress artifact={artifact} syncFailed={generationSyncFailed} showResult={currentStep === 1}
        onRetry={() => void handleRetryDocumentaryBase()} retrying={retryingDocumentaryBase} />
      <div className={isAssemblyStudio ? "min-h-0 flex-1 overflow-hidden" : ""}>
        <ArtifactStageContent
          delivery={delivery}
          activeTab={activeTab}
          artifact={artifact}
          onDocumentaryBaseStarted={() => {
            setGenerationSyncFailed(false);
            setArtifact(current => ({
              ...current, state: "GENERATING",
              generation_metadata: { ...current.generation_metadata, base_progress: null },
            }));
          }}
          basePath={basePath}
          currentStep={currentStep}
          editedContent={editedContent}
          editingSection={editingSection}
          feedback={feedback}
          isRegenerating={isRegenerating}
          reviewError={reviewError}
          needsEvidence={needsEvidence}
          onVerifyEvidence={() => reviewBase("VERIFY")}
          onApproveBase={() => reviewBase("APPROVED")}
          onCancelEdit={handleCancelEdit}
          onLocalProductionStatusChange={setLocalProductionComplete}
          onRejectBase={() => reviewBase("REJECTED")}
          onRegenerate={handleRegenerate}
          onSaveContent={handleSaveContent}
          isSavingBaseContent={isSavingBaseContent || reviewBusy || isRegenerating}
          baseEditError={baseEditError}
          profile={profile}
          assetsComplete={assetsComplete}
          publicationLessons={publicationLessons}
          hybridPublicationEnabled={hybridPublicationEnabled}
          publicationRequest={publicationRequest}
          reviewState={reviewState}
          setActiveTab={setActiveTab}
          setCurrentStep={(step) => { if (step !== currentStep && confirmCourseNavigation()) setCurrentStep(step); }}
          setEditedContent={setEditedContent}
          setEditingSection={setEditingSection}
          setFeedback={setFeedback}
          validation={validation}
        />
      </div>
    </div>
  );
}
