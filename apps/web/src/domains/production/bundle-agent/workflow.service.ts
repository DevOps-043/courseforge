import { APP_CONFIG } from "../../../config/app";
import { buildControlledBundleZip } from "./generation.service";
import { sanitizeErrorMessage } from "./redaction.service";
import { computeSpecHash, stableJsonHash } from "./spec.service";
import { validateGeneratedRemotionBundle } from "./security-validator";
import {
  bundleAgentArtifactKindSchema,
  bundleAgentSpecSchema,
  type BundleAgentArtifactKind,
  type BundleAgentAuthContext,
  type BundleAgentSpec,
} from "./types";
import { generateBundleSpecWithAi } from "./ai-spec.service";
import { createImportedTemplateStudioSpec } from "../slides/import/imported-template-studio.service";
import type { ImportedTemplateStudioOptions } from "../slides/import/imported-template-base.contract";
import { hydrateImportedDesignForOrganization } from "../slides/import/imported-slide-bundle-assets.server";
import { HtmlSlideImportError } from "../slides/import/imported-slide-design.contract";
import {
  attachBundleDesignPlan,
  bundleVisualFingerprintSchema,
  createBundleVisualFingerprint,
  type BundleVisualFingerprint,
} from "./design-plan.service";
import {
  evaluateBundleVisualSimilarity,
  type BundleSimilarityGuardResult,
} from "./visual-similarity.service";
import {
  buildSlideTemplatePackageZip,
  buildSlideTemplateSpecFromConversation,
  parseSlideTemplateAgentSpec,
} from "./slide-template-package.service";
import { createTemplateVersionRecord } from "@/domains/production/templates/template-version.service";
import {
  DEFAULT_TEMPLATE_RENDER_CONFIG,
  createTemplateConfigSchemaDefinition,
  parseTemplateRenderConfig,
} from "@/remotion/template-config";

const ACTIVE_CONVERSATION_LIMIT = 25;
const HOURLY_GENERATION_LIMIT = 12;

class VisualSimilarityBlockedError extends Error {
  constructor(readonly guard: BundleSimilarityGuardResult) {
    super(
      `La plantilla coincide visualmente con una versión existente (${Math.round(guard.highestScore * 100)}%). Cambia la familia visual, el layout o la transición antes de generar otra versión.`,
    );
    this.name = "VisualSimilarityBlockedError";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

/**
 * User-facing overrides are intentionally merged at their nested contracts so
 * choosing a family cannot accidentally erase AI-generated props or tokens.
 */
function mergeBundleSpecOverrides(base: BundleAgentSpec, overrides: unknown): BundleAgentSpec {
  if (!isRecord(overrides)) return base;

  const overrideDefaultProps = isRecord(overrides.defaultProps) ? overrides.defaultProps : {};
  const overridePropsSchema = isRecord(overrides.propsSchema) ? overrides.propsSchema : {};
  const baseProperties = isRecord(base.propsSchema.properties) ? base.propsSchema.properties : {};
  const overrideProperties = isRecord(overridePropsSchema.properties) ? overridePropsSchema.properties : {};
  const overrideCreativeBrief = isRecord(overrides.creativeBrief) ? overrides.creativeBrief : {};
  const baseCreativeBrief = base.creativeBrief;

  return bundleAgentSpecSchema.parse({
    ...base,
    ...overrides,
    creativeBrief: {
      ...baseCreativeBrief,
      ...overrideCreativeBrief,
      colorTokens: {
        ...baseCreativeBrief.colorTokens,
        ...(isRecord(overrideCreativeBrief.colorTokens) ? overrideCreativeBrief.colorTokens : {}),
      },
      typographyTokens: {
        ...baseCreativeBrief.typographyTokens,
        ...(isRecord(overrideCreativeBrief.typographyTokens) ? overrideCreativeBrief.typographyTokens : {}),
      },
      similarityCheck: {
        ...baseCreativeBrief.similarityCheck,
        ...(isRecord(overrideCreativeBrief.similarityCheck) ? overrideCreativeBrief.similarityCheck : {}),
      },
    },
    propsSchema: {
      ...base.propsSchema,
      ...overridePropsSchema,
      type: "object",
      properties: {
        ...baseProperties,
        ...overrideProperties,
      },
    },
    defaultProps: {
      ...base.defaultProps,
      ...overrideDefaultProps,
    },
  });
}

function getSpecAccentColor(spec: BundleAgentSpec) {
  const value = spec.defaultProps.accentColor;
  return typeof value === "string" && /^#[0-9a-fA-F]{6}$/.test(value)
    ? value
    : DEFAULT_TEMPLATE_RENDER_CONFIG.accentColor;
}

function shouldRefreshDefaultAgentConfig(value: unknown) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return true;
  }

  const record = value as Record<string, unknown>;
  return record.accentColor === DEFAULT_TEMPLATE_RENDER_CONFIG.accentColor;
}

export class BundleAgentWorkflowService {
  constructor(private readonly context: BundleAgentAuthContext) {}

  async createSpec(conversationId: string, overrides?: unknown, artifactKindInput?: unknown, importedBase?: ImportedTemplateStudioOptions) {
    const conversation = await this.getConversation(conversationId);
    const artifactKind = bundleAgentArtifactKindSchema
      .catch("video_bundle")
      .parse(artifactKindInput);
    const { data: messages } = await this.context.admin
      .from("soflia_bundle_messages")
      .select("role, content_redacted, metadata")
      .eq("conversation_id", conversationId)
      .eq("organization_id", this.context.organizationId)
      .order("created_at", { ascending: true });

    const { data: latest, error: latestError } = await this.context.admin.from("soflia_bundle_specs").select("*")
      .eq("conversation_id", conversationId).eq("organization_id", this.context.organizationId)
      .order("version_number", { ascending: false }).limit(1).maybeSingle();
    if (latestError) throw latestError;
    if (importedBase?.aiDesign) throw new HtmlSlideImportError("El diseño con IA se solicita como trabajo en segundo plano.");
    const importedStudio = artifactKind === "slide_template" && Boolean(importedBase || latest?.spec_json?.designBase || latest?.spec_json?.generatedDesign);
    if (importedBase && artifactKind !== "slide_template") throw new HtmlSlideImportError("Las bases HTML solo se aplican a plantillas de diapositivas.");
    if (artifactKind === "slide_template" && isRecord(overrides) && (overrides.importedDesign || overrides.designBase)) {
      throw new HtmlSlideImportError("Selecciona la base por su identificador; el cliente no puede conceder procedencia de diseño.");
    }
    if (importedStudio && importedBase?.reviseWithAi) await this.enforceImportedRevisionLimit();
    const generated = importedStudio
      ? await createImportedTemplateStudioSpec({ context: this.context, title: conversation.title, latestSpec: latest?.spec_json,
          options: importedBase, messages: messages || [] })
      : artifactKind === "slide_template"
      ? {
          model: "soflia-slide-template-deterministic-v1",
          source: "deterministic_fallback" as const,
          spec: buildSlideTemplateSpecFromConversation({
            messages: messages || [],
            overrides,
            title: conversation.title,
          }),
          warning: null,
        }
      : await generateBundleSpecWithAi({
          organizationId: this.context.organizationId,
          title: conversation.title,
          messages: messages || [],
        });
    const spec = importedStudio ? parseSlideTemplateAgentSpec(generated.spec) : artifactKind === "slide_template"
      ? parseSlideTemplateAgentSpec({
          ...generated.spec,
          ...(overrides && typeof overrides === "object" ? overrides : {}),
        })
      : attachBundleDesignPlan(mergeBundleSpecOverrides(
          bundleAgentSpecSchema.parse({
            ...generated.spec,
            artifactKind,
          }),
          overrides,
        ));
    const videoSpec = artifactKind === "video_bundle" ? bundleAgentSpecSchema.parse(spec) : null;
    const specHash = computeSpecHash(spec);
    if (!importedStudio && artifactKind === "slide_template" && isRecord(latest?.spec_json) && latest.spec_json.importedDesign) {
      throw new Error("La plantilla importada debe editarse desde «Revisar diseño» en la biblioteca.");
    }
    // Repeated UI submissions are idempotent: do not create a new version or
    // an extra tool message when the normalized spec has not changed.
    if (latest?.spec_hash === specHash) {
      return latest;
    }

    const { data, error } = await this.context.admin
      .from("soflia_bundle_specs")
      .insert({
        conversation_id: conversationId,
        organization_id: this.context.organizationId,
        version_number: latest ? latest.version_number + 1 : 1,
        spec_json: spec,
        spec_hash: specHash,
        created_by: this.context.userId,
      })
      .select("*")
      .single();

    if (error) throw error;

    await this.context.admin
      .from("soflia_bundle_messages")
      .insert({
        conversation_id: conversationId,
        organization_id: this.context.organizationId,
        role: "TOOL",
        content_redacted: generated.source === "openai"
          ? `Spec estructurada generada por ${APP_CONFIG.assistant.displayName} con OpenAI y validada por contrato.`
            : importedStudio && "generatedDesign" in spec && spec.generatedDesign
              ? "Nueva revisión de la plantilla diseñada con IA."
            : importedStudio
              ? "Nueva revisión creada desde la base importada; el diseño de origen se conserva."
              : artifactKind === "slide_template"
              ? `Spec de plantilla de slides generada con contrato ${APP_CONFIG.assistant.displayName} Deck.`
              : "Spec estructurada generada con fallback deterministico y validada por contrato.",
        metadata: {
          source: generated.source,
          model: generated.model,
          warning: generated.warning,
          specId: data.id,
          specHash,
          contractVersion: videoSpec?.contractVersion,
          templateFamily: videoSpec?.designPlan?.templateFamily,
          timelineMode: videoSpec?.timelinePlan?.mode,
        },
        created_by: this.context.userId,
      });

    await this.context.admin
      .from("soflia_bundle_conversations")
      .update({ status: "READY_FOR_GENERATION", updated_at: new Date().toISOString() })
      .eq("id", conversationId)
      .eq("organization_id", this.context.organizationId);

    return data;
  }

  async generateVersion(conversationId: string, input: { artifactKind?: BundleAgentArtifactKind; specId?: string | null } = {}) {
    await this.enforceGenerationLimit();
    const conversation = await this.getConversation(conversationId);
    let specRow = input.specId
      ? await this.getSpec(input.specId, conversationId)
      : await this.getLatestSpec(conversationId);
    const latestSpecPayload = isRecord(specRow?.spec_json) ? specRow.spec_json : null;
    const requiresContractUpgrade = Boolean(specRow)
      && latestSpecPayload?.artifactKind !== "slide_template"
      && latestSpecPayload?.contractVersion !== 2;
    if (!input.specId && (!specRow || requiresContractUpgrade || await this.hasUserMessagesAfterSpec(conversationId, specRow.created_at))) {
      specRow = await this.createSpec(conversationId, undefined, input.artifactKind);
    }
    if (!specRow) {
      throw new Error("No hay spec disponible para generar el bundle.");
    }

    const artifactKind = bundleAgentArtifactKindSchema
      .catch("video_bundle")
      .parse((specRow.spec_json as Record<string, unknown>)?.artifactKind || input.artifactKind);
    if (artifactKind === "slide_template") {
      return this.generateSlideTemplatePackage(conversationId, specRow.id, specRow.spec_json);
    }

    const spec = attachBundleDesignPlan(bundleAgentSpecSchema.parse(specRow.spec_json));
    const visualFingerprint = createBundleVisualFingerprint(spec);
    const similarityGuard = await this.evaluateVisualSimilarity(visualFingerprint);

    if (similarityGuard.decision === "block") {
      const blockedRun = await this.createGenerationRun(conversationId, specRow.id, conversation.template_id, spec, {
        designPlan: spec.designPlan,
        visualFingerprint,
        similarityGuard,
      });
      const blockedError = new VisualSimilarityBlockedError(similarityGuard);

      await this.context.admin
        .from("soflia_bundle_generation_runs")
        .update({
          status: "VALIDATION_FAILED",
          error_sanitized: sanitizeErrorMessage(blockedError),
          finished_at: new Date().toISOString(),
        })
        .eq("id", blockedRun.id)
        .eq("organization_id", this.context.organizationId);

      await this.context.admin
        .from("soflia_bundle_conversations")
        .update({ status: "READY_FOR_GENERATION", updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .eq("organization_id", this.context.organizationId);

      throw blockedError;
    }

    const templateId = conversation.template_id || (await this.createPrimaryTemplate(conversationId, spec));
    await this.refreshAgentTemplateDefaultConfig(templateId, spec);
    const run = await this.createGenerationRun(conversationId, specRow.id, templateId, spec, {
      designPlan: spec.designPlan,
      visualFingerprint,
      similarityGuard,
    });

    try {
      await this.context.admin
        .from("soflia_bundle_conversations")
        .update({ status: "GENERATING", updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .eq("organization_id", this.context.organizationId);

      const bundle = await buildControlledBundleZip(spec);
      const validationReport = await validateGeneratedRemotionBundle(bundle.buffer, bundle.originalFileName);
      if (similarityGuard.decision === "review") {
        validationReport.warnings.push(
          `Similitud visual alta (${Math.round(similarityGuard.highestScore * 100)}%): ${similarityGuard.matchingTraits.join(", ") || "rasgos de composición compartidos"}.`,
        );
      }
      const storagePath = await this.uploadBundle(templateId, run.id, bundle.originalFileName, bundle.buffer);
      const parentTemplateVersionId = await this.getLatestTemplateVersionId(templateId);
      const { version } = await createTemplateVersionRecord({
        admin: this.context.admin,
        activeOrgId: this.context.organizationId,
        userId: this.context.userId,
        templateId,
        storagePath,
        originalFileName: bundle.originalFileName,
        bundleBuffer: bundle.buffer,
        validationReport,
      });

      await this.context.admin
        .from("soflia_bundle_generation_runs")
        .update({
          status: validationReport.isValid ? "SUBMITTED_FOR_REVIEW" : "VALIDATION_FAILED",
          output_hash: bundle.hash,
          bundle_storage_path: storagePath,
          validation_report: validationReport,
          finished_at: new Date().toISOString(),
        })
        .eq("id", run.id)
        .eq("organization_id", this.context.organizationId);

      await this.context.admin
        .from("soflia_bundle_version_links")
        .insert({
          conversation_id: conversationId,
          organization_id: this.context.organizationId,
          generation_run_id: run.id,
          template_version_id: version.id,
          parent_template_version_id: parentTemplateVersionId,
          change_summary: spec.changeSummary,
        });

      await this.context.admin
        .from("soflia_bundle_conversations")
        .update({
          status: validationReport.isValid ? "VERSION_PENDING_REVIEW" : "FAILED",
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversationId)
        .eq("organization_id", this.context.organizationId);

      return { generationRunId: run.id, templateId, version, validationReport };
    } catch (error) {
      const isSimilarityBlock = error instanceof VisualSimilarityBlockedError;
      await this.context.admin
        .from("soflia_bundle_generation_runs")
        .update({
          status: isSimilarityBlock ? "VALIDATION_FAILED" : "FAILED",
          error_sanitized: sanitizeErrorMessage(error),
          finished_at: new Date().toISOString(),
        })
        .eq("id", run.id)
        .eq("organization_id", this.context.organizationId);

      await this.context.admin
        .from("soflia_bundle_conversations")
        .update({ status: isSimilarityBlock ? "READY_FOR_GENERATION" : "FAILED", updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .eq("organization_id", this.context.organizationId);

      throw error;
    }
  }

  async enforceConversationLimit() {
    const { count, error } = await this.context.admin
      .from("soflia_bundle_conversations")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", this.context.organizationId)
      .in("status", ["DRAFTING", "READY_FOR_GENERATION", "GENERATING", "VERSION_PENDING_REVIEW", "ACTIVE"]);

    if (error) throw error;
    if ((count || 0) >= ACTIVE_CONVERSATION_LIMIT) {
      throw new Error(`La organizacion alcanzo el limite de conversaciones activas de ${APP_CONFIG.assistant.displayName} Bundle Agent.`);
    }
  }

  private async enforceImportedRevisionLimit() {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error } = await this.context.admin.from("soflia_bundle_specs").select("id", { count: "exact", head: true })
      .eq("organization_id", this.context.organizationId).eq("created_by", this.context.userId).gte("created_at", since);
    if (error) throw error;
    if ((count || 0) >= HOURLY_GENERATION_LIMIT) throw new Error("Se alcanzó el limite horario de revisiones por usuario. Intenta más tarde.");
  }

  private async enforceGenerationLimit() {
    const since = new Date(Date.now() - 60 * 60 * 1000).toISOString();
    const { count, error } = await this.context.admin
      .from("soflia_bundle_generation_runs")
      .select("id", { count: "exact", head: true })
      .eq("organization_id", this.context.organizationId)
      .gte("created_at", since);

    if (error) throw error;
    if ((count || 0) >= HOURLY_GENERATION_LIMIT) {
      throw new Error("La organizacion alcanzo el limite horario de generaciones de bundles.");
    }
  }

  private async getConversation(conversationId: string) {
    const { data, error } = await this.context.admin
      .from("soflia_bundle_conversations")
      .select("*")
      .eq("id", conversationId)
      .eq("organization_id", this.context.organizationId)
      .maybeSingle();

    if (error) throw error;
    if (!data) throw new Error("Conversacion no encontrada para esta organizacion.");
    return data;
  }

  private async getSpec(specId: string, conversationId: string) {
    const { data, error } = await this.context.admin
      .from("soflia_bundle_specs")
      .select("*")
      .eq("id", specId)
      .eq("conversation_id", conversationId)
      .eq("organization_id", this.context.organizationId)
      .maybeSingle();

    if (error) throw error;
    return data;
  }

  private async getLatestSpec(conversationId: string) {
    const { data, error } = await this.context.admin
      .from("soflia_bundle_specs")
      .select("*")
      .eq("conversation_id", conversationId)
      .eq("organization_id", this.context.organizationId)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) throw error;
    return data;
  }

  private async generateSlideTemplatePackage(
    conversationId: string,
    specId: string,
    specJson: unknown,
  ) {
    const spec = parseSlideTemplateAgentSpec(specJson);
    if (spec.importedDesign) {
      spec.importedDesign = await hydrateImportedDesignForOrganization(spec.importedDesign, this.context);
      spec.examples = spec.examples.map(example => ({ ...example, importedDesign: spec.importedDesign }));
    }
    const run = await this.createGenerationRun(conversationId, specId, null, spec);

    try {
      await this.context.admin
        .from("soflia_bundle_conversations")
        .update({ status: "GENERATING", updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .eq("organization_id", this.context.organizationId);

      const bundle = await buildSlideTemplatePackageZip(spec);
      const storagePath = await this.uploadBundle(null, run.id, bundle.originalFileName, bundle.buffer);
      await this.context.admin
        .from("soflia_bundle_generation_runs")
        .update({
          status: bundle.validationReport.isValid ? "PACKAGED" : "VALIDATION_FAILED",
          output_hash: bundle.hash,
          bundle_storage_path: storagePath,
          validation_report: bundle.validationReport,
          finished_at: new Date().toISOString(),
        })
        .eq("id", run.id)
        .eq("organization_id", this.context.organizationId);

      await this.context.admin
        .from("soflia_bundle_conversations")
        .update({
          status: bundle.validationReport.isValid ? "ACTIVE" : "FAILED",
          updated_at: new Date().toISOString(),
        })
        .eq("id", conversationId)
        .eq("organization_id", this.context.organizationId);

      return {
        artifactKind: "slide_template" as const,
        generationRunId: run.id,
        templateId: null,
        validationReport: bundle.validationReport,
        version: null,
      };
    } catch (error) {
      await this.context.admin
        .from("soflia_bundle_generation_runs")
        .update({
          status: "FAILED",
          error_sanitized: sanitizeErrorMessage(error),
          finished_at: new Date().toISOString(),
        })
        .eq("id", run.id)
        .eq("organization_id", this.context.organizationId);

      await this.context.admin
        .from("soflia_bundle_conversations")
        .update({ status: "FAILED", updated_at: new Date().toISOString() })
        .eq("id", conversationId)
        .eq("organization_id", this.context.organizationId);

      throw error;
    }
  }

  private async hasUserMessagesAfterSpec(conversationId: string, specCreatedAt?: string | null) {
    if (!specCreatedAt) {
      return true;
    }

    const { count, error } = await this.context.admin
      .from("soflia_bundle_messages")
      .select("id", { count: "exact", head: true })
      .eq("conversation_id", conversationId)
      .eq("organization_id", this.context.organizationId)
      .eq("role", "USER")
      .gt("created_at", specCreatedAt);

    if (error) throw error;
    return (count || 0) > 0;
  }

  private async createPrimaryTemplate(conversationId: string, spec: BundleAgentSpec): Promise<string> {
    const { data, error } = await this.context.admin
      .from("remotion_templates")
      .insert({
        organization_id: this.context.organizationId,
        name: spec.title,
        description: `${APP_CONFIG.assistant.displayName} Bundle Agent: ${spec.description || spec.visualStyle}`,
        entry_point: "src/index.tsx",
        composition_id: "full-slides",
        is_public: false,
        storage_path: null,
        thumbnail_url: null,
        config_schema: createTemplateConfigSchemaDefinition(),
        default_config: parseTemplateRenderConfig({ accentColor: getSpecAccentColor(spec) }),
        bundle_status: "NOT_APPLICABLE",
      })
      .select("id")
      .single();

    if (error) throw error;

    await this.context.admin
      .from("soflia_bundle_conversations")
      .update({ template_id: data.id, updated_at: new Date().toISOString() })
      .eq("id", conversationId)
      .eq("organization_id", this.context.organizationId)
      .is("template_id", null);

    return data.id;
  }

  private async refreshAgentTemplateDefaultConfig(templateId: string, spec: BundleAgentSpec) {
    const { data } = await this.context.admin
      .from("remotion_templates")
      .select("default_config")
      .eq("id", templateId)
      .eq("organization_id", this.context.organizationId)
      .maybeSingle();

    if (!shouldRefreshDefaultAgentConfig(data?.default_config)) {
      return;
    }

    await this.context.admin
      .from("remotion_templates")
      .update({
        default_config: parseTemplateRenderConfig({
          ...(data?.default_config || {}),
          accentColor: getSpecAccentColor(spec),
        }),
        updated_at: new Date().toISOString(),
      })
      .eq("id", templateId)
      .eq("organization_id", this.context.organizationId);
  }

  private async evaluateVisualSimilarity(candidate: BundleVisualFingerprint): Promise<BundleSimilarityGuardResult> {
    const { data, error } = await this.context.admin
      .from("soflia_bundle_generation_runs")
      .select("visual_fingerprint")
      .eq("organization_id", this.context.organizationId)
      .not("visual_fingerprint", "is", null)
      .order("created_at", { ascending: false })
      .limit(100);

    if (error) throw error;

    const existingFingerprints = (data || []).flatMap((row: { visual_fingerprint?: unknown }): BundleVisualFingerprint[] => {
      const parsed = bundleVisualFingerprintSchema.safeParse(row.visual_fingerprint);
      return parsed.success ? [parsed.data] : [];
    });

    return evaluateBundleVisualSimilarity(candidate, existingFingerprints);
  }

  private async createGenerationRun(
    conversationId: string,
    specId: string,
    templateId: string | null,
    spec: BundleAgentSpec | ReturnType<typeof parseSlideTemplateAgentSpec>,
    audit?: {
      designPlan: unknown;
      visualFingerprint: BundleVisualFingerprint;
      similarityGuard: BundleSimilarityGuardResult;
    },
  ) {
    const { data, error } = await this.context.admin
      .from("soflia_bundle_generation_runs")
      .insert({
        conversation_id: conversationId,
        organization_id: this.context.organizationId,
        spec_id: specId,
        template_id: templateId,
        status: "RUNNING",
        model: spec.artifactKind === "slide_template"
          ? "soflia-slide-template-package-v1"
          : "soflia-controlled-video-template-v1",
        input_hash: stableJsonHash(spec),
        ...(audit ? {
          design_plan: audit.designPlan,
          visual_fingerprint: audit.visualFingerprint,
          similarity_guard_result: audit.similarityGuard,
        } : {}),
      })
      .select("*")
      .single();

    if (error) throw error;
    return data;
  }

  private async uploadBundle(
    templateId: string | null,
    runId: string,
    originalFileName: string,
    buffer: ArrayBuffer,
  ): Promise<string> {
    const safeFileName = originalFileName.replace(/[^A-Za-z0-9._-]/g, "_");
    const path = templateId
      ? `organizations/${this.context.organizationId}/templates/${templateId}/agent-runs/${runId}/${safeFileName}`
      : `organizations/${this.context.organizationId}/slide-templates/agent-runs/${runId}/${safeFileName}`;
    const { error } = await this.context.admin.storage
      .from("template-bundles")
      .upload(path, Buffer.from(buffer), {
        contentType: "application/zip",
        upsert: false,
      });

    if (error) throw error;
    return `template-bundles/${path}`;
  }

  private async getLatestTemplateVersionId(templateId: string): Promise<string | null> {
    const { data } = await this.context.admin
      .from("remotion_template_versions")
      .select("id")
      .eq("template_id", templateId)
      .eq("organization_id", this.context.organizationId)
      .order("version_number", { ascending: false })
      .limit(1)
      .maybeSingle();

    return data?.id || null;
  }
}
