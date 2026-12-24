"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { updateArtifactStatusAction } from "@/domains/artifacts/actions/artifact.actions";
import {
  generateInstructionalPlanAction,
  getInstructionalPlanSnapshotAction,
  updateInstructionalPlanVideoDurationPolicyAction,
  updateInstructionalPlanStatusAction,
  validateInstructionalPlanAction,
} from "../actions/plan.actions";
import { dismissUpstreamDirtyAction } from "@/lib/server/pipeline-dirty-actions";
import {
  PLAN_STATES,
  PLAN_TERMINAL_STATES,
  REVIEWER_ROLE_SET,
} from "@/lib/pipeline-constants";
import { usePolling } from "@/shared/hooks/usePolling";
import { useInstructionalPlanEditor } from "../hooks/useInstructionalPlanEditor";
import { InstructionalPlanResultsView } from "./InstructionalPlanResultsView";
import { InstructionalPlanSetupView } from "./InstructionalPlanSetupView";
import type { InstructionalPlanRecord } from "./plan-view.types";
import {
  DEFAULT_VIDEO_DURATION_POLICY,
  type VideoDurationPolicy,
} from "@/domains/video-duration/video-duration-policy";
import {
  canIteratePlan,
  PLAN_MAX_ITERATIONS,
} from "@/domains/plan/lib/plan-iteration";

interface InstructionalPlanGenerationContainerProps {
  coordinatedReview?: boolean;
  artifactId: string;
  onNext?: () => void;
  profile?: {
    platform_role?: string | null;
  } | null;
}

const PLAN_POLL_INTERVAL_MS = 3000;
const PLAN_READ_ERROR = "No se pudo consultar el plan. Comprueba tu conexión y vuelve a consultar el estado.";

export function InstructionalPlanGenerationContainer({
  coordinatedReview = false,
  artifactId,
  onNext,
  profile,
}: InstructionalPlanGenerationContainerProps) {
  const router = useRouter();
  const [customPrompt, setCustomPrompt] = useState("");
  const [configuredPrompt, setConfiguredPrompt] = useState("");
  const [promptSource, setPromptSource] = useState<
    "organization" | "global" | "default" | null
  >(null);
  const [promptVersion, setPromptVersion] = useState<string | null>(null);
  const [existingPlan, setExistingPlan] =
    useState<InstructionalPlanRecord | null>(null);
  const [isGenerating, setIsGenerating] = useState(false);
  const [isValidating, setIsValidating] = useState(false);
  const [requestError, setRequestError] = useState("");
  const [readError, setReadError] = useState("");
  const dispatching = useRef(false);
  const readSequence = useRef({ value: 0 });
  const [loadingPlan, setLoadingPlan] = useState(true);
  const [reviewNotes, setReviewNotes] = useState("");
  const [useCustomPrompt, setUseCustomPrompt] = useState(false);
  const [videoDurationPolicy, setVideoDurationPolicy] =
    useState<VideoDurationPolicy>({
      ...DEFAULT_VIDEO_DURATION_POLICY,
    });
  const canReview = !coordinatedReview && REVIEWER_ROLE_SET.has(profile?.platform_role || "");
  const lastKnownPlanStateRef = useRef<string | null>(null);
  const lastKnownValidationRef = useRef(false);
  const promptInitializedRef = useRef(false);
  const {
    editedLesson,
    editingLessonId,
    expandedLessonId,
    handleCancelEdit,
    handleComponentFieldChange,
    handleComponentTypeChange,
    handleLessonFieldChange,
    handleSaveLesson,
    handleStartEdit,
    handleToggleExpandedLesson,
  } = useInstructionalPlanEditor({
    artifactId,
    existingPlan,
    setExistingPlan,
  });

  const fetchPlan = useCallback(
    async (silent = false) => {
      if (dispatching.current) return;
      const sequence = ++readSequence.current.value;

      try {
        const result = await getInstructionalPlanSnapshotAction(artifactId);

        if (sequence !== readSequence.current.value) return;
        if (!result.success) {
          setReadError(result.error === "Unauthorized" ? "Tu sesión expiró. Vuelve a iniciar sesión." : PLAN_READ_ERROR);
          console.error(
            "[InstructionalPlan] Error fetching plan:",
            result.error,
          );

          if (
            result.error === "Artifact not found or inaccessible" ||
            result.error === "Unauthorized"
          ) {
            setIsGenerating(false);
            setIsValidating(false);

            if (silent) {
              toast.error(
                result.error === "Unauthorized"
                  ? "Tu sesion expiro. Recarga la pagina e inicia sesion de nuevo."
                  : "No se pudo volver a leer el plan. Verifica la organizacion activa y vuelve a intentar.",
              );
            }
          }

          return;
        }

        setReadError("");
        const plan = (result.plan as InstructionalPlanRecord | null) || null;
        if (result.generationPrompt && !promptInitializedRef.current) {
          setConfiguredPrompt(result.generationPrompt.content);
          setCustomPrompt(result.generationPrompt.content);
          setPromptSource(result.generationPrompt.source);
          setPromptVersion(result.generationPrompt.version);
          promptInitializedRef.current = true;
        }
        if (result.videoDurationPolicy) {
          setVideoDurationPolicy(result.videoDurationPolicy);
        }

        if (!plan) {
          setExistingPlan(null);
          setIsGenerating(false);
          lastKnownPlanStateRef.current = null;
          lastKnownValidationRef.current = false;
          return;
        }

        const hasValidation = Boolean(plan.validation);
        const planReachedTerminalState = PLAN_TERMINAL_STATES.has(plan.state);
        const shouldRefreshParent =
          silent &&
          ((lastKnownPlanStateRef.current !== plan.state &&
            planReachedTerminalState) ||
            (!lastKnownValidationRef.current && hasValidation));

        setExistingPlan(plan);
        setReviewNotes(plan.qa_decision?.notes || "");
        lastKnownPlanStateRef.current = plan.state;
        lastKnownValidationRef.current = hasValidation;

        setIsGenerating(plan.state === PLAN_STATES.PROCESSING);
        if (plan.state === PLAN_STATES.PROCESSING) setRequestError("");
        if (plan.state === PLAN_STATES.FAILED) setIsValidating(false);

        if (hasValidation) {
          setIsValidating(false);
        }

        if (shouldRefreshParent && plan.state !== PLAN_STATES.FAILED) {
          router.refresh();
        }
      } catch (error) {
        if (sequence !== readSequence.current.value) return;
        setReadError(PLAN_READ_ERROR);
        console.error(
          "[InstructionalPlan] Unexpected error fetching plan:",
          error,
        );
      } finally {
        if (sequence === readSequence.current.value) {
          setLoadingPlan(false);
        }
      }
    },
    [artifactId, router],
  );

  useEffect(() => {
    const sequence = readSequence.current;
    void fetchPlan();
    return () => { sequence.value++; };
  }, [fetchPlan]);

  usePolling(() => fetchPlan(true), isGenerating || isValidating, {
    intervalMs: PLAN_POLL_INTERVAL_MS,
  });

  const handleGenerate = useCallback(async () => {
    if (dispatching.current || isGenerating || readError) return false;
    if (existingPlan && !canIteratePlan(existingPlan.iteration_count)) {
      setRequestError("El plan alcanzó el límite de " + PLAN_MAX_ITERATIONS + " iteraciones.");
      return false;
    }
    dispatching.current = true;
    readSequence.current.value++;
    setRequestError("");
    setIsGenerating(true);
    try {
      const result = await generateInstructionalPlanAction(
        artifactId, customPrompt, useCustomPrompt,
        existingPlan ? reviewNotes.trim() || undefined : undefined,
      );
      if (!result.success) {
        setRequestError(result.error === "Unauthorized"
          ? "Tu sesión expiró. Vuelve a iniciar sesión."
          : result.error || "No se pudo iniciar el plan.");
        setIsGenerating(false);
        return false;
      }
      lastKnownValidationRef.current = false;
      lastKnownPlanStateRef.current = PLAN_STATES.PROCESSING;
      return true;
    } catch {
      setRequestError("No se confirmó el envío. Comprueba el estado antes de reintentar.");
      setIsGenerating(false);
      return false;
    } finally {
      dispatching.current = false;
      void fetchPlan(true);
    }
  }, [artifactId, customPrompt, existingPlan, fetchPlan, isGenerating, readError, reviewNotes, useCustomPrompt]);

  const handleValidate = useCallback(async () => {
    setIsValidating(true);
    lastKnownValidationRef.current = false;
    setExistingPlan((currentPlan) =>
      currentPlan ? { ...currentPlan, validation: null } : currentPlan,
    );

    try {
      const result = await validateInstructionalPlanAction(artifactId);

      if (!result.success) {
        toast.error(
          result.error === "Unauthorized"
            ? "Sesion expirada. Recarga la pagina e inicia sesion nuevamente."
            : `Error al validar: ${result.error}`,
        );
        setIsValidating(false);
        return;
      }

      toast.info("Validacion iniciada...");
    } catch (error) {
      console.error("Error calling validate action:", error);
      toast.error("Error de conexion. Intenta de nuevo.");
      setIsValidating(false);
    }
  }, [artifactId]);

  const handleApprove = useCallback(async () => {
    const approval = await updateInstructionalPlanStatusAction(
      artifactId,
      PLAN_STATES.APPROVED,
      reviewNotes,
    );
    if (!approval.success) {
      toast.error(approval.error || "No se puede aprobar un plan incompleto.");
      await fetchPlan();
      return;
    }
    const artifactUpdate = await updateArtifactStatusAction(
      artifactId,
      "READY_FOR_QA",
    );
    if (!artifactUpdate.success) {
      toast.error(artifactUpdate.error || "No se pudo avanzar el artefacto.");
      await fetchPlan();
      return;
    }
    setExistingPlan((currentPlan) =>
      currentPlan
        ? {
            ...currentPlan,
            state: PLAN_STATES.APPROVED,
          }
        : currentPlan,
    );
    router.refresh();
    onNext?.();
  }, [artifactId, fetchPlan, onNext, reviewNotes, router]);

  const handleReject = useCallback(async () => {
    const rejection = await updateInstructionalPlanStatusAction(
      artifactId,
      PLAN_STATES.REJECTED,
      reviewNotes,
    );
    if (!rejection.success) {
      toast.error(rejection.error || "No se pudo rechazar el plan.");
      return;
    }
    setExistingPlan((currentPlan) =>
      currentPlan
        ? {
            ...currentPlan,
            state: PLAN_STATES.REJECTED,
          }
        : currentPlan,
    );
    router.refresh();
  }, [artifactId, reviewNotes, router]);

  const handleRegenerateRejected = useCallback(async () => {
    if (
      !confirm(
        "Estas seguro de que quieres regenerar? Esto eliminara el plan actual.",
      )
    ) {
      return;
    }

    try {
      handleCancelEdit();
      await handleGenerate();
    } catch (error) {
      console.error(error);
    }
  }, [handleCancelEdit, handleGenerate]);

  const handleDismissUpstreamDirty = useCallback(async () => {
    await dismissUpstreamDirtyAction("instructional_plans", artifactId);
    setExistingPlan((currentPlan) =>
      currentPlan ? { ...currentPlan, upstream_dirty: false } : currentPlan,
    );
    router.refresh();
  }, [artifactId, router]);

  const handleIterateUpstreamDirty = useCallback(async () => {
    const generationStarted = await handleGenerate();
    if (!generationStarted) return;

    await dismissUpstreamDirtyAction("instructional_plans", artifactId);
    setExistingPlan((currentPlan) =>
      currentPlan ? { ...currentPlan, upstream_dirty: false } : currentPlan,
    );
    router.refresh();
  }, [artifactId, handleGenerate, router]);

  const handleVideoDurationPolicySave = useCallback(
    async (policy: VideoDurationPolicy) => {
      const result = await updateInstructionalPlanVideoDurationPolicyAction(
        artifactId,
        policy,
      );
      if (!result.success) {
        toast.error(result.error || "No se pudo actualizar la duración");
        return false;
      }

      if (!result.videoDurationPolicy || !result.lessonPlans) {
        toast.error("La actualización no devolvió el plan recalculado");
        return false;
      }
      setVideoDurationPolicy(result.videoDurationPolicy);
      setExistingPlan((currentPlan) =>
        currentPlan
          ? { ...currentPlan, lesson_plans: result.lessonPlans }
          : currentPlan,
      );
      toast.success("Duración actualizada para todos los videos del plan");
      router.refresh();
      return true;
    },
    [artifactId, router],
  );

  const handleGenerateFromUi = useCallback(async () => {
    await handleGenerate();
  }, [handleGenerate]);

  if (loadingPlan) {
    return (
      <div className="py-10 text-center text-gray-500">
        Cargando plan instruccional...
      </div>
    );
  }

  const failedWithoutPlan = existingPlan?.state === "STEP_FAILED" && !existingPlan.lesson_plans?.length;
  const failure = !isGenerating && existingPlan?.state === PLAN_STATES.FAILED ? existingPlan.last_error : null;
  const feedback = <>
    {readError && <div role="alert" className="mb-4 rounded-xl border border-amber-400 p-4">
      {readError} <button type="button" className="underline" onClick={() => void fetchPlan(true)}>Consultar estado</button>
    </div>}
    {!isGenerating && (requestError || failure || failedWithoutPlan) && (
      <div role="alert" className="mb-4 space-y-2 rounded-xl border border-red-400/60 bg-red-500/5 p-4 text-sm">
        <p className="font-semibold">No se completó el plan instruccional</p>
        <p>{requestError || (failure?.code === "SOURCE_NOT_IN_CONTEXT"
          ? "No se pudo vincular una cita del plan con los documentos usados. Vuelve a generar el plan. Si se repite, reporta el nombre del curso a soporte."
          : failure?.message || "Revisa la configuración antes de reintentar.")}</p>
        {!requestError && failure?.code === "UNSUPPORTED_OUTPUT" && <p>Revisa los documentos del curso en Base y comprueba que cubran los temas del temario. También puedes ajustar el prompt para limitar el plan a lo documentado.</p>}
      </div>
    )}
    {isGenerating && <p role="status" className="mb-4 rounded-xl border border-teal-500/50 p-4 text-sm">
      Generación en curso. El estado se actualizará automáticamente. No necesitas volver a enviar la solicitud.
    </p>}
  </>;
  if (existingPlan && existingPlan.lesson_plans?.length) {
    return (
      <>{feedback}<InstructionalPlanResultsView
        canReview={canReview}
        editedLesson={editedLesson}
        editingLessonId={editingLessonId}
        expandedLessonId={expandedLessonId}
        isGenerating={isGenerating}
        isValidating={isValidating}
        onApprove={handleApprove}
        onCancelEdit={handleCancelEdit}
        onComponentFieldChange={handleComponentFieldChange}
        onComponentTypeChange={handleComponentTypeChange}
        onDismissUpstreamDirty={handleDismissUpstreamDirty}
        onIterateUpstreamDirty={handleIterateUpstreamDirty}
        onLessonFieldChange={handleLessonFieldChange}
        onNext={onNext}
        onRegenerate={handleGenerateFromUi}
        onRegenerateRejected={handleRegenerateRejected}
        onReject={handleReject}
        onReviewNotesChange={setReviewNotes}
        onSaveLesson={handleSaveLesson}
        onStartEdit={handleStartEdit}
        onToggleExpandedLesson={handleToggleExpandedLesson}
        onValidate={handleValidate}
        plan={existingPlan}
        reviewNotes={reviewNotes}
        videoDurationPolicy={videoDurationPolicy}
        onVideoDurationPolicySave={handleVideoDurationPolicySave}
      /></>
    );
  }

  return (
    <>
      {feedback}
      <InstructionalPlanSetupView
        blocked={Boolean(readError)}
        academyOnly={coordinatedReview}
        configuredPrompt={configuredPrompt}
        customPrompt={customPrompt}
        isGenerating={isGenerating}
        lessonCount={0}
        onGenerate={handleGenerateFromUi}
        promptSource={promptSource}
        promptVersion={promptVersion}
        setCustomPrompt={setCustomPrompt}
        setUseCustomPrompt={setUseCustomPrompt}
        useCustomPrompt={useCustomPrompt}
      />
    </>
  );
}
