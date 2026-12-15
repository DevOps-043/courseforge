import { useCallback, useEffect, useEffectEvent, useState } from "react";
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
  onNext?: () => void;
  onSyllabusSaved?: () => void;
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
  onNext,
  onSyllabusSaved,
  profile,
  className = "",
}: SyllabusGenerationContainerProps) {
  const router = useRouter();
  const [route, setRoute] = useState<Esp02Route | null>("B_NO_SOURCE");
  const [status, setStatus] = useState<Esp02StepState>("STEP_DRAFT");
  const [temario, setTemario] = useState<TemarioEsp02 | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [starting, setStarting] = useState(false);
  const [rejecting, setRejecting] = useState(false);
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
    if (generatedTemario.state !== "STEP_ESCALATED") setError(null);
  };

  const applyFetchedTemario = useEffectEvent(applyTemario);

  const handleIterate = async () => {
    if (temario?.input_mode === "PROVIDED_SYLLABUS") { setUseProvidedSyllabus(true); return; }
    if (!route || status === "STEP_GENERATING" || rejecting) {
      return;
    }

    if (!canIterateSyllabus(iterationCount)) {
      setError(
        `El temario alcanzo el limite de ${SYLLABUS_MAX_ITERATIONS} iteraciones.`,
      );
      return;
    }

    const previousStatus = status;
    setStarting(true);
    setStatus("STEP_GENERATING");
    setError(null);

    try {
      const result = await syllabusService.startGeneration({
        artifactId,
        route,
        objetivos: initialObjetivos,
        ideaCentral: initialIdeaCentral,
        iterationInstructions: reviewNotes.trim() || undefined,
        promptOverride: getPromptOverride(),
        sourceDocuments: route === "A_WITH_SOURCE" ? sourceDocuments : undefined,
      });
      if ("modules" in result) applyTemario(result);
      try { await markDownstreamDirtyAction(artifactId, 2, "Temario"); }
      catch { setError("Iteración iniciada. Revisa la vigencia de las fases posteriores."); }
    } catch (iterationError) {
      setError(
        iterationError instanceof Error
          ? iterationError.message
          : "No se pudo iterar el temario.",
      );
      setStatus(previousStatus);
    } finally { setStarting(false); }
  };

  const handleGenerate = async () => {
    if (temario?.input_mode === "PROVIDED_SYLLABUS") { setUseProvidedSyllabus(true); return; }
    if (!route) {
      return;
    }
    if (route === "A_WITH_SOURCE" && sourceDocuments.length === 0) {
      setError("Agrega al menos un documento para generar el temario basado en fuentes.");
      return;
    }

    setStarting(true);
    setStatus("STEP_GENERATING");
    setError(null);

    try {
      const result = await syllabusService.startGeneration({
        artifactId,
        route,
        objetivos: initialObjetivos,
        ideaCentral: initialIdeaCentral,
        promptOverride: getPromptOverride(),
        sourceDocuments: route === "A_WITH_SOURCE" ? sourceDocuments : undefined,
      });

      if ("modules" in result && Array.isArray(result.modules)) {
        applyTemario(result);
      }
    } catch (generationError) {
      setError(
        generationError instanceof Error
          ? generationError.message
          : "No se pudo generar el temario.",
      );
      setStatus("STEP_ESCALATED");
    } finally { setStarting(false); }
  };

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
    await syllabusService.updateModules(artifactId, modules);
    onSyllabusSaved?.();
    setTemario(buildTemarioForReview({ ...temario, modules }, route, initialObjetivos));

    try {
      await markDownstreamDirtyAction(artifactId, 2, "Temario");
    } catch {
      setError(
        "El temario se guardó, pero no se pudo avisar a las fases siguientes del cambio. Revisa su contenido antes de continuar.",
      );
    }
  };

  const handleApprove = async () => {
    try {
      await syllabusService.updateStatus(
        artifactId,
        "STEP_APPROVED",
        reviewNotes,
      );
      setStatus("STEP_APPROVED");
      onSyllabusSaved?.();
      router.refresh();
    } catch (approveError) {
      setError(
        approveError instanceof Error
          ? approveError.message
          : "No se pudo aprobar el temario.",
      );
    }
  };

  const handleReject = async () => {
    if (rejecting) return;
    setError(null);
    setRejecting(true);
    try {
      await syllabusService.updateStatus(
        artifactId,
        "STEP_REJECTED",
        reviewNotes,
      );
      setStatus("STEP_REJECTED");
      router.refresh();
    } catch (rejectError) {
      setError(
        rejectError instanceof Error
          ? rejectError.message
          : "No se pudo rechazar el temario.",
      );
    } finally { setRejecting(false); }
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
    } catch (resetError) {
      setError(
        resetError instanceof Error
          ? resetError.message
          : "No se pudo reiniciar el temario.",
      );
    }
  };

  useEffect(() => {
    let cancelled = false;
    const checkExisting = async () => {
      setLoading(true);

      try {
        const data = await syllabusService.getSyllabus(artifactId);
        if (cancelled) return;
        if (data) {
          setHasExistingSyllabus(true);
          setIterationCount(
            normalizeSyllabusIterationCount(data.iteration_count),
          );
          if (data.state === "STEP_REJECTED") setReviewNotes(data.qa?.notes || "");
          setRoute(data.route || "B_NO_SOURCE");
          setUseProvidedSyllabus(data.input_mode === "PROVIDED_SYLLABUS");
          setSourceDocuments(data.source_summary?.source_documents || []);
          if (data.state === SYLLABUS_STATES.ESCALATED) {
            setError(
              data.source_summary?.error ||
                "La iteración del temario terminó con un error.",
            );
          }
        }
        if (data?.modules?.length) {
          applyFetchedTemario(data);
        } else if (data?.state === SYLLABUS_STATES.GENERATING) {
          setStatus(SYLLABUS_STATES.GENERATING);
        } else if (data?.state) {
          setStatus(data.state);
        }
      } catch {
        // Ignorar error si el syllabus aún no existe.
      } finally {
        if (!cancelled) setLoading(false);
      }
    };

    void checkExisting();
    return () => { cancelled = true; };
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
    if (starting || status !== "STEP_GENERATING") {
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
        if (data) {
          setHasExistingSyllabus(true);
          setIterationCount(
            normalizeSyllabusIterationCount(data.iteration_count),
          );
          if (data.state === SYLLABUS_STATES.ESCALATED) {
            setError(
              data.source_summary?.error ||
                "La iteración del temario terminó con un error.",
            );
          }
        }
        if (data?.modules?.length) {
          applyFetchedTemario(data);
        } else if (data?.state && data.state !== SYLLABUS_STATES.GENERATING) {
          setStatus(data.state);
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
  }, [artifactId, status, starting]);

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
          isIterating={status === "STEP_GENERATING"}
        />
      )}

      <SyllabusGenerationHeader
        ideaCentral={initialIdeaCentral}
        iterationCount={iterationCount}
        iterationLimit={SYLLABUS_MAX_ITERATIONS}
        canIterate={canIterateSyllabus(iterationCount)}
        isIterating={status === "STEP_GENERATING"}
        onIterate={
          hasExistingSyllabus && temario?.input_mode !== "PROVIDED_SYLLABUS" ? () => void handleIterate() : undefined
        }
      />

      <SyllabusObjectivesAccordion
        objectives={initialObjetivos}
        isOpen={isObjectivesOpen}
        onToggle={() => setIsObjectivesOpen((current) => !current)}
      />

      {importAvailable && !temario && status === "STEP_DRAFT" && <div className="flex flex-wrap gap-3 text-sm">
        <button type="button" className="rounded-xl border px-4 py-3 font-semibold" aria-pressed={!useProvidedSyllabus} onClick={() => setUseProvidedSyllabus(false)}>Generar un temario nuevo</button>
        <button type="button" className="rounded-xl border px-4 py-3 font-semibold" aria-pressed={useProvidedSyllabus} onClick={() => setUseProvidedSyllabus(true)}>Usar mi temario existente</button>
      </div>}

      {useProvidedSyllabus && importAvailable && <SyllabusImportPanel artifactId={artifactId} onCompleted={reloadImportedSyllabus} />}

      {!temario && status === "STEP_DRAFT" && !useProvidedSyllabus && (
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

      {status === "STEP_GENERATING" && (
        <SyllabusStatusPanel status="STEP_GENERATING" />
      )}

      {status === "STEP_ESCALATED" && error && (
        <SyllabusStatusPanel status="STEP_ESCALATED" error={error} />
      )}

      {temario && error && status !== "STEP_ESCALATED" && (
        <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-500/20 dark:bg-red-500/10 dark:text-red-300">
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

      {temario && status !== "STEP_GENERATING" && (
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
            isEditable={temario.input_mode !== "PROVIDED_SYLLABUS"}
          />

          {rejecting && <p role="status">Guardando rechazo…</p>}
          {error && <p role="alert" className="mt-4 text-red-600">{error}</p>}
          {status === "STEP_REJECTED" && <div role="status" className="mt-4 rounded-xl border p-4">
            <p>Temario rechazado. Se conserva la versión anterior para revisión.</p>
            {temario.input_mode !== "PROVIDED_SYLLABUS" && (canIterateSyllabus(iterationCount)
              ? <button type="button" className="mt-2 rounded-lg border px-4 py-2" onClick={handleIterate}>Regenerar con los comentarios de revisión</button>
              : <p>Se alcanzó el límite de iteraciones. Edita el contenido manualmente o reinicia el temario.</p>)}
          </div>}
          <SyllabusReviewPanel
            status={status}
            reviewNotes={reviewNotes}
            canReview={!rejecting && REVIEWER_ROLE_SET.has(profile?.platform_role || "")}
            onReviewNotesChange={setReviewNotes}
            onApprove={handleApprove}
            onReject={handleReject}
            onReset={handleReset}
            onNext={onNext}
          />
        </div>
      )}
    </div>
  );
}
