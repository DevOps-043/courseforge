"use client";

import { useState } from "react";
import { AlertTriangle, Loader2, Play } from "lucide-react";
import { dismissUpstreamDirtyAction } from "@/lib/server/pipeline-dirty-actions";
import { UpstreamChangeAlert } from "@/shared/components/UpstreamChangeAlert";
import {
  useMaterials,
  useMaterialStateStyles,
} from "../hooks/useMaterials";
import type { MaterialLesson, MaterialsPayload } from "../types/materials.types";
import { LessonMaterialsCard } from "./LessonMaterialsCard";
import {
  MaterialsApprovedBanner,
  MaterialsRecoveryPanel,
  MaterialsGeneratingBanner,
  MaterialsQaReviewPanel,
  MaterialsStatsGrid,
  MaterialsStepHeader,
  MaterialsValidationBanner,
} from "./MaterialsStatusPanels";

interface MaterialsProfile {
  platform_role?: string | null;
}

interface MaterialsFormProps {
  coordinatedReview?: boolean;
  artifactId: string;
  className?: string;
  profile?: MaterialsProfile;
}

type MaterialsPayloadWithDirty = MaterialsPayload & {
  upstream_dirty?: boolean;
  upstream_dirty_source?: string | null;
};

function groupLessonsByModule(lessons: MaterialLesson[]) {
  return lessons.reduce<
    Record<
      string,
      {
        module_id: string;
        module_title: string;
        lessons: MaterialLesson[];
      }
    >
  >((accumulator, lesson) => {
    if (!accumulator[lesson.module_id]) {
      accumulator[lesson.module_id] = {
        module_id: lesson.module_id,
        module_title: lesson.module_title,
        lessons: [],
      };
    }

    accumulator[lesson.module_id].lessons.push(lesson);
    return accumulator;
  }, {});
}

export function MaterialsForm({
  ...props
}: MaterialsFormProps) {
  const controller = useMaterials(props.artifactId);
  return <MaterialsContent {...props} controller={controller} />;
}

export function MaterialsContent({
  coordinatedReview = false,
  artifactId,
  className = "",
  profile,
  controller,
}: MaterialsFormProps & { controller: ReturnType<typeof useMaterials> }) {
  const {
    materials,
    loading,
    error,
    startGeneration,
    runFixIteration,
    validateLesson,
    markLessonForFix,
    submitToQA,
    applyQADecision,
    validateMaterials,
    forceResetGeneration,
    refresh,
    isGenerating,
    isValidating,
    isReadyForQA,
    isApproved,
    isStartingGeneration,
    generationStuckInfo,
    actionError,
  } = controller;

  const { label: stateLabel, color: stateColor } = useMaterialStateStyles(
    materials?.state,
  );
  const [qaNote, setQaNote] = useState("");
  const [isValidatingAll, setIsValidatingAll] = useState(false);
  const [isResetting, setIsResetting] = useState(false);
  const [isDeciding, setIsDeciding] = useState(false);

  const materialsData = materials as MaterialsPayloadWithDirty | null;
  const lessonsByModule = groupLessonsByModule(materials?.lessons || []);
  const allLessonsApprovable = Boolean(materials?.lessons.length) &&
    (materials?.lessons || []).every((lesson) => lesson.state === "APPROVABLE");
  const allLessonsGenerated = Boolean(materials?.lessons.length) &&
    (materials?.lessons || []).every((lesson) => ["GENERATED", "APPROVABLE"].includes(lesson.state));

  const handleForceReset = async () => {
    if (
      !confirm(
        "Estas seguro de que quieres cancelar la generacion actual? Esto permitira iniciar una nueva generacion.",
      )
    ) {
      return;
    }

    setIsResetting(true);
    await forceResetGeneration();
    setIsResetting(false);
  };

  const handleValidateAll = async () => {
    setIsValidatingAll(true);
    await validateMaterials();
    await refresh();
    setIsValidatingAll(false);
  };

  const handleQADecision = async (decision: "APPROVED" | "REJECTED") => {
    setIsDeciding(true);
    try {
      // Recargar limpia el error: solo se recarga cuando la decisión se guardó.
      if (!(await applyQADecision(decision, qaNote))) return;
      setQaNote("");
      await refresh();
    } finally {
      setIsDeciding(false);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  if (error && !materials) {
    return (
      <div className="p-4 bg-red-50 dark:bg-red-900/20 border border-red-200 dark:border-red-800 rounded-lg">
        <div className="flex items-center gap-2 text-red-700 dark:text-red-400">
          <AlertTriangle className="h-5 w-5" />
          <span>{error}</span>
        </div>
        <button
          onClick={refresh}
          className="mt-2 text-sm text-red-600 dark:text-red-400 hover:underline"
        >
          Reintentar
        </button>
      </div>
    );
  }

  if ((!materials || materials.state === "PHASE3_DRAFT") && isStartingGeneration) {
    return (
      <div className={`space-y-6 ${className}`}>
        <MaterialsStepHeader
          title="Materiales (Fase 3)"
          stateLabel="Generando..."
          stateColor="bg-blue-100 text-blue-800"
          isGenerating
          isValidating={false}
        />
        <MaterialsGeneratingBanner
          generationStuckInfo={null}
          isResetting={isResetting}
          onForceReset={handleForceReset}
        />
      </div>
    );
  }

  if (!materials || materials.state === "PHASE3_DRAFT") {
    return (
      <div className={`space-y-6 ${className}`}>
        <div className="text-center py-12 border-2 border-dashed border-gray-200 dark:border-white/10 rounded-lg">
          <Play className="h-12 w-12 mx-auto text-gray-400 dark:text-gray-500 mb-4" />
          <h3 className="text-lg font-medium text-gray-900 dark:text-white mb-2">
            Generar Materiales (Paso 5)
          </h3>
          <p className="text-sm text-gray-500 dark:text-gray-400 mb-6 max-w-md mx-auto">
            Se generaran los materiales para cada leccion basandose en el plan
            instruccional (Paso 3) y las fuentes curadas (Paso 4).
          </p>
          <button
            onClick={startGeneration}
            disabled={isStartingGeneration}
            className="inline-flex items-center gap-2 px-6 py-3 text-white bg-blue-600 rounded-lg hover:bg-blue-700 transition-colors font-medium"
          >
            {isStartingGeneration ? (
              <Loader2 className="h-5 w-5 animate-spin" />
            ) : (
              <Play className="h-5 w-5" />
            )}
            {isStartingGeneration ? "Iniciando..." : "Iniciar Generacion"}
          </button>
          {(error || actionError) && <p role="alert" className="mt-4 px-4 text-sm text-orange-700 dark:text-orange-300">{error || actionError}</p>}
        </div>
      </div>
    );
  }

  return (
    <div className={`space-y-6 ${className}`}>
      {(error || actionError) && <div role="alert" className="space-y-2 rounded-xl border border-orange-300 bg-[var(--engine-surface-solid)] p-4 text-[var(--engine-text)]"><p>{error || actionError}</p><button type="button" onClick={refresh}>Consultar estado</button></div>}
      <MaterialsStepHeader
        title="Materiales (Fase 3)"
        stateLabel={stateLabel}
        stateColor={stateColor}
        isGenerating={isGenerating}
        isValidating={isValidating}
      />

      {materialsData?.upstream_dirty && (
        <UpstreamChangeAlert
          source={materialsData.upstream_dirty_source || "un paso anterior"}
          onIterate={async () => {
            await startGeneration();
            await dismissUpstreamDirtyAction("materials", artifactId);
          }}
          onDismiss={async () => {
            await dismissUpstreamDirtyAction("materials", artifactId);
            await refresh();
          }}
          isIterating={isGenerating}
        />
      )}

      {isGenerating && (
        <MaterialsGeneratingBanner
          generationStuckInfo={generationStuckInfo}
          isResetting={isResetting}
          onForceReset={handleForceReset}
        />
      )}

      {!isGenerating && !isApproved && !isReadyForQA && (isValidating || allLessonsGenerated) && (
        <MaterialsValidationBanner
          isValidatingAll={isValidatingAll}
          onValidateAll={handleValidateAll}
        />
      )}

      {materials.lessons.length > 0 && (
        <MaterialsStatsGrid lessons={materials.lessons} />
      )}

      {materials.state === "PHASE3_NEEDS_FIX" && !isGenerating && !allLessonsGenerated && (
        <MaterialsRecoveryPanel
          lessons={materials.lessons}
          notes={materials.qa_decision?.notes}
          isStarting={isStartingGeneration}
          onResume={startGeneration}
          onExtend={controller.extendExhausted}
          role={profile?.platform_role}
        />
      )}

      {!coordinatedReview && <MaterialsQaReviewPanel
        isReadyForQA={isReadyForQA}
        isApproved={isApproved}
        allLessonsApprovable={allLessonsApprovable}
        qaNote={qaNote}
        profile={profile}
        onQaNoteChange={setQaNote}
        onSubmitToQA={submitToQA}
        onDecision={handleQADecision}
        isDeciding={isDeciding}
        decisionError={error}
      />}

      {isApproved && <MaterialsApprovedBanner qaDecision={materials.qa_decision} />}

      <div className="space-y-6">
        {Object.values(lessonsByModule).map((module) => (
          <div key={module.module_id} className="space-y-3">
            <h4 className="text-sm font-semibold text-gray-700 dark:text-gray-300 uppercase tracking-wide">
              {module.module_title}
            </h4>
            <div className="space-y-2">
              {module.lessons.map((lesson) => (
                <LessonMaterialsCard
                  key={lesson.id}
                  lesson={lesson}
                  onIterationStart={runFixIteration}
                  onValidateLesson={validateLesson}
                  onRegenerateLesson={(lessonId) => runFixIteration(lessonId, "")}
                  onMarkForFix={markLessonForFix}
                />
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
