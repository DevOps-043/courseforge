import { useCallback, useEffect, useEffectEvent, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { UpstreamChangeAlert } from "@/shared/components/UpstreamChangeAlert";
import {
  dismissUpstreamDirtyAction,
  markDownstreamDirtyAction,
} from "@/lib/server/pipeline-dirty-actions";
import { REVIEWER_ROLE_SET, SYLLABUS_STATES } from "@/lib/pipeline-constants";
import { syllabusService } from "@/domains/syllabus/services/syllabus.service";
import {
  Esp02Route,
  Esp02StepState,
  SyllabusModule,
  SyllabusRow,
  TemarioEsp02,
} from "../types/syllabus.types";
import { SyllabusGenerationHeader } from "./SyllabusGenerationHeader";
import { SyllabusObjectivesAccordion } from "./SyllabusObjectivesAccordion";
import { SyllabusReviewPanel } from "./SyllabusReviewPanel";
import { SyllabusSetupPanel } from "./SyllabusSetupPanel";
import { SyllabusStatusPanel } from "./SyllabusStatusPanel";
import { SyllabusViewer } from "./SyllabusViewer";
import { SyllabusImportPanel } from "./SyllabusImportPanel";
import {
  canIterateSyllabus,
  matchesSyllabusReservation,
  syllabusGenerationError,
  normalizeSyllabusIterationCount,
  SYLLABUS_MAX_ITERATIONS,
} from "../lib/syllabus-iteration";
import type { SyllabusSourceDocument } from "../syllabus-source-documents";

interface SyllabusProfile {
  platform_role?: string | null;
}

interface SyllabusGenerationContainerProps {
  artifactId: string;
  initialObjetivos: string[];
  initialIdeaCentral: string;
  onSyllabusSaved?: () => void;
  onNext?: () => void;
  profile?: SyllabusProfile | null;
  className?: string;
}

function buildTemarioForReview(
  temario: TemarioEsp02 | SyllabusRow,
  route: Esp02Route | null,
  objetivos: string[],
): TemarioEsp02 {
  const validation = syllabusService.validateTemario(temario, objetivos);

  return {
    ...temario,
    route: temario.route || route || "B_NO_SOURCE",
    validation: {
      automatic_pass: Boolean(validation.passed),
      checks: validation.checks,
    },
    qa: temario.qa || { status: "PENDING" },
  };
}

export function SyllabusGenerationContainer({
  artifactId,
  initialObjetivos,
  initialIdeaCentral,
  onSyllabusSaved,
  onNext,
  profile,
  className = "",
}: SyllabusGenerationContainerProps) {
  const router = useRouter();
  const [route, setRoute] = useState<Esp02Route | null>("B_NO_SOURCE");
  const [status, setStatus] = useState<Esp02StepState>("STEP_DRAFT");
  const [temario, setTemario] = useState<TemarioEsp02 | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [expectedIteration, setExpectedIteration] = useState(0);
  const [reviewing, setReviewing] = useState<"approve" | "reject" | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);
  const [downstreamWarning, setDownstreamWarning] = useState(false);
  const submitting = useRef(false);
  const generating = starting || status === "STEP_GENERATING";
  const [reviewNotes, setReviewNotes] = useState("");
  const [loading, setLoading] = useState(false);
  const [isObjectivesOpen, setIsObjectivesOpen] = useState(false);
  const [iterationCount, setIterationCount] = useState(0);
  const [hasExistingSyllabus, setHasExistingSyllabus] = useState(false);
  const [sourceDocuments, setSourceDocuments] = useState<SyllabusSourceDocument[]>([]);
  const [documentsUploading, setDocumentsUploading] = useState(false);
  const [importAvailable, setImportAvailable] = useState(false);
  const [useProvidedSyllabus, setUseProvidedSyllabus] = useState(false);
  const [configuredPrompt, setConfiguredPrompt] = useState("");
  const [prompt, setPrompt] = useState("");
  const [promptError, setPromptError] = useState<string | null>(null);
  const [promptLoading, setPromptLoading] = useState(true);
  const [promptReloadKey, setPromptReloadKey] = useState(0);
  const [promptSource, setPromptSource] = useState<
    "organization" | "global" | "default" | null
  >(null);
  const [promptVersion, setPromptVersion] = useState<string | null>(null);

  const getPromptOverride = () => {
    const trimmedPrompt = prompt.trim();
    return trimmedPrompt && trimmedPrompt !== configuredPrompt.trim()
      ? trimmedPrompt
      : undefined;
  };

  const applyTemario = (generatedTemario: TemarioEsp02 | SyllabusRow) => {
    const nextTemario = buildTemarioForReview(
      generatedTemario,
      route,
      initialObjetivos,
    );

    setTemario(nextTemario);
    setHasExistingSyllabus(true);
    setRoute(nextTemario.route);
    setStatus(generatedTemario.state || "STEP_READY_FOR_QA");
    if (generatedTemario.iteration_count !== undefined) {
      setIterationCount(
        normalizeSyllabusIterationCount(generatedTemario.iteration_count),
      );
    }
    setError(syllabusGenerationError(generatedTemario));
  };

  const applyFetchedSyllabus = useEffectEvent(applyTemario);

  const startGeneration = async (iterate: boolean) => {
    if (submitting.current || generating) return;
    if (temario?.input_mode === "PROVIDED_SYLLABUS") {
      setUseProvidedSyllabus(true);
      return;
    }
    if (!route || (route === "A_WITH_SOURCE" && !sourceDocuments.length)) {
      setError("Selecciona la ruta y añade las fuentes necesarias antes de generar.");
      return;
    }
    if (!canIterateSyllabus(iterationCount)) {
      setError("Se alcanzó el límite de iteraciones del temario.");
      return;
    }
    submitting.current = true;
    setStarting(true);
    setReviewError(null);
    setError(null);
    try {
      const result = await syllabusService.startGeneration({
        artifactId, route, objetivos: initialObjetivos, ideaCentral: initialIdeaCentral,
        iterationInstructions: iterate ? reviewNotes.trim() || undefined : undefined,
        promptOverride: getPromptOverride(),
        sourceDocuments: route === "A_WITH_SOURCE" ? sourceDocuments : undefined,
      });
      if ("modules" in result) {
        applyTemario(result);
      } else if (result.status === "processing") {
        // Solo consultar después de la reserva. Compatibilidad con servidores anteriores.
        setExpectedIteration(result.iterationNumber ?? iterationCount + 1);
        setStatus("STEP_GENERATING");
      } else {
        throw new Error("No se confirmó la generación. Actualiza la página antes de reintentar.");
      }
      if (iterate) {
        void markDownstreamDirtyAction(artifactId, 2, "Temario")
          .then(result => setDownstreamWarning(!result.success))
          .catch(() => setDownstreamWarning(true));
      }
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "No se pudo generar el temario.");
    } finally {
      submitting.current = false;
      setStarting(false);
    }
  };

  const handleGenerate = () => startGeneration(hasExistingSyllabus);

  const handleDismissAlert = async () => {
    try {
      await dismissUpstreamDirtyAction("syllabus", artifactId);
      setTemario((currentTemario) =>
        currentTemario
          ? { ...currentTemario, upstream_dirty: false }
          : currentTemario,
      );
    } catch (dismissError) {
      setError(
        dismissError instanceof Error
          ? dismissError.message
          : "No se pudo descartar el aviso.",
      );
    }
  };

  const handleSaveModules = async (modules: SyllabusModule[]) => {
    if (!temario) {
      return;
    }

    // Keep the saved view intact on failure; the viewer retains the editable draft.
    setError(null);
    const contentVersion = await syllabusService.updateModules(artifactId, modules, temario.content_version);
    onSyllabusSaved?.();
    setTemario(buildTemarioForReview({ ...temario, modules, content_version: contentVersion ?? temario.content_version }, route, initialObjetivos));

    try {
      await markDownstreamDirtyAction(artifactId, 2, "Temario");
    } catch {
      setError(
        "El temario se guardó, pero no se pudo avisar a las fases siguientes del cambio. Revisa su contenido antes de continuar.",
      );
    }
  };

  const review = async (decision: "approve" | "reject") => {
    if (submitting.current || generating) return;
    submitting.current = true;
    setReviewing(decision);
    setReviewError(null);
    const next = decision === "approve" ? "STEP_APPROVED" : "STEP_REJECTED";
    try {
      await syllabusService.updateStatus(artifactId, next, reviewNotes);
      setStatus(next);
      onSyllabusSaved?.();
      setError(null);
      router.refresh();
    } catch (failure) {
      setReviewError(failure instanceof Error ? failure.message : "No se pudo guardar la revisión.");
    } finally {
      submitting.current = false;
      setReviewing(null);
    }
  };

  const handleReset = async () => {
    if (
      !confirm(
        "¿Estás seguro de que quieres eliminar este temario y volver a generarlo?",
      )
    ) {
      return;
    }

    try {
      await syllabusService.deleteSyllabusContent(artifactId);
      setTemario(null);
      setHasExistingSyllabus(false);
      setStatus("STEP_DRAFT");
      setReviewNotes("");
      setRoute(null);
      setSourceDocuments([]);
      setUseProvidedSyllabus(false);
      setError(null);
      setIterationCount(0);
      setExpectedIteration(0);
      setReviewError(null);
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : "No se pudo reiniciar el temario.",
      );
    }
  };

  useEffect(() => {
    let disposed = false;
    const checkExisting = async () => {
      setLoading(true);

      try {
        const data = await syllabusService.getSyllabus(artifactId);
        if (disposed) return;
        if (data) {
          setHasExistingSyllabus(true);
          setIterationCount(
            normalizeSyllabusIterationCount(data.iteration_count),
          );
          setRoute(data.route || "B_NO_SOURCE");
          setUseProvidedSyllabus(data.input_mode === "PROVIDED_SYLLABUS");
          setSourceDocuments(data.source_summary?.source_documents || []);
          setError(syllabusGenerationError(data));
          setReviewNotes(data.qa?.notes || "");
        }
        if (data?.modules?.length) {
          applyFetchedSyllabus(data);
        } else if (data?.state === SYLLABUS_STATES.GENERATING) {
          setStatus(SYLLABUS_STATES.GENERATING);
        } else if (data?.state) {
          setStatus(data.state);
        }
      } catch {
        if (disposed) return;
        setError("No se pudo consultar el temario. Actualiza la página antes de generar.");
        setStatus("STEP_ESCALATED");
      } finally {
        if (!disposed) setLoading(false);
      }
    };

    void checkExisting();
    return () => { disposed = true; };
  }, [artifactId]);

  useEffect(() => {
    const controller = new AbortController();
    void fetch(`/api/syllabus/imports?artifactId=${encodeURIComponent(artifactId)}`, { signal: controller.signal })
      .then(response => response.ok ? response.json() : null)
      .then(payload => { if (!controller.signal.aborted) setImportAvailable(Boolean(payload?.enabled)); })
      .catch(() => { /* Existing generation remains available if import setup is unavailable. */ });
    return () => controller.abort();
  }, [artifactId]);

  const reloadImportedSyllabus = useCallback(async () => {
    const current = await syllabusService.getSyllabus(artifactId);
    if (current?.modules.length) {
      setTemario(buildTemarioForReview(current, current.route, initialObjetivos));
      setStatus(current.state);
      setHasExistingSyllabus(true);
      setRoute(current.route);
      router.refresh();
    }
  }, [artifactId, initialObjetivos, router]);

  useEffect(() => {
    let cancelled = false;

    const loadPrompt = async () => {
      setPromptLoading(true);
      setPromptError(null);
      try {
        const resolvedPrompt = await syllabusService.getGenerationPrompt(artifactId);
        if (cancelled) return;
        setConfiguredPrompt(resolvedPrompt.content);
        setPrompt(resolvedPrompt.content);
        setPromptSource(resolvedPrompt.source);
        setPromptVersion(resolvedPrompt.version);
      } catch (promptLoadError) {
        if (cancelled) return;
        setPromptError(
          promptLoadError instanceof Error
            ? promptLoadError.message
            : "No se pudo cargar el prompt configurado.",
        );
      } finally {
        if (!cancelled) setPromptLoading(false);
      }
    };

    void loadPrompt();
    return () => {
      cancelled = true;
    };
  }, [artifactId, promptReloadKey]);

  useEffect(() => {
    if (status !== "STEP_GENERATING") {
      return undefined;
    }

    let disposed = false;
    let inFlight = false;
    const poll = async () => {
      if (disposed || inFlight) return;
      inFlight = true;
      try {
        const data = await syllabusService.getSyllabus(artifactId);
        if (disposed) return;
        if (!data || !matchesSyllabusReservation(data, expectedIteration)) {
          setError("Esperando la versión solicitada. Si persiste, actualiza la página para consultar el estado.");
          return;
        }
        setHasExistingSyllabus(true);
        setIterationCount(normalizeSyllabusIterationCount(data.iteration_count));
        setError(syllabusGenerationError(data));
        if (data.state !== "STEP_GENERATING") {
          if (data.modules?.length) applyFetchedSyllabus(data);
          else setStatus(data.state);
        }
      } catch (pollingError) {
        if (!disposed && pollingError instanceof Error) {
          setError(pollingError.message);
        }
      } finally {
        inFlight = false;
      }
    };
    void poll();
    const interval = setInterval(() => void poll(), 3000);

    return () => {
      disposed = true;
      clearInterval(interval);
    };
  }, [artifactId, status, expectedIteration]);

  if (loading) {
    return (
      <div className="flex items-center justify-center py-12">
        <Loader2 className="h-8 w-8 animate-spin text-gray-400" />
      </div>
    );
  }

  return (
    <div className={`space-y-6 max-w-5xl mx-auto pb-20 ${className}`}>
      {temario?.upstream_dirty && (
        <UpstreamChangeAlert
          source={temario.upstream_dirty_source || "la idea central"}
          onIterate={handleGenerate}
          onDismiss={handleDismissAlert}
          isIterating={generating}
        />
      )}

      <SyllabusGenerationHeader
        ideaCentral={initialIdeaCentral}
        iterationCount={iterationCount}
        iterationLimit={SYLLABUS_MAX_ITERATIONS}
        disabled={Boolean(reviewing)}
        canIterate={canIterateSyllabus(iterationCount)}
        isIterating={generating}
        onIterate={
          hasExistingSyllabus && temario?.input_mode !== "PROVIDED_SYLLABUS" ? handleGenerate : undefined
        }
      />

      <SyllabusObjectivesAccordion
        objectives={initialObjetivos}
        isOpen={isObjectivesOpen}
        onToggle={() => setIsObjectivesOpen((current) => !current)}
      />

      {importAvailable && !generating && !temario && status === "STEP_DRAFT" && <div className="flex flex-wrap gap-3 text-sm">
        <button type="button" className="rounded-xl border px-4 py-3 font-semibold" aria-pressed={!useProvidedSyllabus} onClick={() => setUseProvidedSyllabus(false)}>Generar un temario nuevo</button>
        <button type="button" className="rounded-xl border px-4 py-3 font-semibold" aria-pressed={useProvidedSyllabus} onClick={() => setUseProvidedSyllabus(true)}>Usar mi temario existente</button>
      </div>}

      {useProvidedSyllabus && importAvailable && <SyllabusImportPanel artifactId={artifactId} onCompleted={reloadImportedSyllabus} />}

      {!generating && !temario && status === "STEP_DRAFT" && !useProvidedSyllabus && (
        <SyllabusSetupPanel
          artifactId={artifactId}
          documents={sourceDocuments}
          documentsUploading={documentsUploading}
          route={route}
          configuredPrompt={configuredPrompt}
          prompt={prompt}
          promptError={promptError}
          promptLoading={promptLoading}
          promptSource={promptSource}
          promptVersion={promptVersion}
          onDocumentsChange={setSourceDocuments}
          onDocumentsUploadingChange={setDocumentsUploading}
          onRouteChange={setRoute}
          onPromptChange={setPrompt}
          onPromptRetry={() => setPromptReloadKey((current) => current + 1)}
          onGenerate={handleGenerate}
        />
      )}

      {generating && (
        <SyllabusStatusPanel status="STEP_GENERATING" />
      )}

      {status === "STEP_ESCALATED" && error && (
        <SyllabusStatusPanel status="STEP_ESCALATED" error={error} />
      )}

      {error && status !== "STEP_REJECTED" && status !== "STEP_ESCALATED" && (
        <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
          {error}
        </div>
      )}

      {!temario &&
        hasExistingSyllabus &&
        status !== "STEP_DRAFT" &&
        status !== "STEP_GENERATING" &&
        status !== "STEP_ESCALATED" && (
          <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 dark:border-amber-500/20 dark:bg-amber-500/10">
            <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h3 className="font-bold text-amber-900 dark:text-amber-200">
                  El temario no contiene módulos
                </h3>
                <p className="mt-1 text-sm text-amber-700 dark:text-amber-300/80">
                  La generación anterior quedó vacía o incompleta. Puedes iniciar
                  una nueva iteración para reconstruirlo.
                </p>
                <p className="mt-2 text-xs font-semibold text-amber-800 dark:text-amber-200">
                  Iteración {iterationCount}/{SYLLABUS_MAX_ITERATIONS}
                </p>
              </div>

            </div>
          </div>
        )}

      {downstreamWarning && <p role="alert">No se pudo avisar del cambio a las fases siguientes. Revisa su contenido.</p>}
      {temario && (
        <div className="animate-in fade-in slide-in-from-bottom-4 duration-500">
          <div className="mb-6">
            <div>
              <h3 className="text-xl font-bold text-gray-900 dark:text-white flex items-center gap-2">
                <svg
                  className="w-6 h-6 text-green-500"
                  fill="none"
                  viewBox="0 0 24 24"
                  stroke="currentColor"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth={2}
                    d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                  />
                </svg>
                {temario.input_mode === "PROVIDED_SYLLABUS" ? "Temario proporcionado" : "Temario Generado"}
              </h3>
            </div>
          </div>

          <SyllabusViewer
            modules={temario.modules}
            validation={temario.validation}
            metadata={temario.source_summary}
            onSave={handleSaveModules}
            isEditable={!generating && !reviewing && temario.input_mode !== "PROVIDED_SYLLABUS"}
          />

          <SyllabusReviewPanel
            status={status}
            reviewNotes={reviewNotes}
            canReview={REVIEWER_ROLE_SET.has(profile?.platform_role || "")}
            onReviewNotesChange={setReviewNotes}
            generating={generating}
            reviewing={reviewing}
            error={reviewError || (status === "STEP_REJECTED" ? error : null)}
            onIterate={temario.input_mode !== "PROVIDED_SYLLABUS" && canIterateSyllabus(iterationCount) ? handleGenerate : undefined}
            onApprove={() => review("approve")}
            onReject={() => review("reject")}
            onReset={handleReset}
            onNext={onNext}
          />
        </div>
      )}
    </div>
  );
}
