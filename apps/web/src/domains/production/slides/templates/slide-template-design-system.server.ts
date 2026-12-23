import type { SupabaseClient } from "@supabase/supabase-js";
import { normalizeImportedSlideDesign } from "../import/imported-slide-design.service";
import { hydrateImportedDesignForOrganization } from "../import/imported-slide-bundle-assets.server";
import { googleFontNativePinSchema } from "../../fonts/google-font-native-face.contract";
import type { CourseDeckSpec } from "../specs/course-deck.schema";

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}

export class SlideTemplateSelectionError extends Error {}

export type SlideTemplateDesignSystem = NonNullable<Awaited<ReturnType<typeof resolveSlideTemplateDesignSystem>>>;

/**
 * Resuelve en servidor una plantilla HTML de slides de la organización. El
 * llamador entrega la organización autorizada; el identificador del cliente
 * nunca concede acceso a plantillas de otra organización.
 */
export async function resolveSlideTemplateDesignSystem(params: {
  admin: SupabaseClient;
  organizationId: string;
  slideTemplateRunId?: string | null;
}) {
  if (!params.slideTemplateRunId) return null;

  const { data: run, error } = await params.admin
    .from("soflia_bundle_generation_runs")
    .select("id, organization_id, spec_id, status, bundle_storage_path, validation_report")
    .eq("id", params.slideTemplateRunId)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (error) throw error;
  if (!run) {
    throw new SlideTemplateSelectionError("Plantilla de slides no encontrada para esta organizacion.");
  }
  if (run.status !== "PACKAGED" || !run.bundle_storage_path) {
    throw new SlideTemplateSelectionError("La plantilla seleccionada aun no esta lista para generar slides.");
  }

  const validationInfo = asRecord(asRecord(run.validation_report)?.info);
  if (validationInfo?.artifactKind && validationInfo.artifactKind !== "slide_template") {
    throw new SlideTemplateSelectionError("La plantilla seleccionada no es una plantilla HTML de slides.");
  }

  const { data: specRow, error: specError } = await params.admin
    .from("soflia_bundle_specs")
    .select("spec_json")
    .eq("id", run.spec_id)
    .eq("organization_id", params.organizationId)
    .maybeSingle();

  if (specError) throw specError;
  const spec = asRecord(specRow?.spec_json);
  if (spec?.artifactKind !== "slide_template") {
    throw new SlideTemplateSelectionError("La spec de la plantilla seleccionada no es valida para slides HTML.");
  }

  const blueprint = asRecord(spec.templateBlueprint);
  const designTokens = asRecord(blueprint?.designTokens);
  const modifiers = asRecord(blueprint?.modifiers);
  const font = asRecord(modifiers?.font);
  const visualSlots = Object.fromEntries(
    (Array.isArray(blueprint?.layouts) ? blueprint.layouts : [])
      .flatMap((rawLayout) => {
        const layout = asRecord(rawLayout);
        return layout && typeof layout.id === "string" && Array.isArray(layout.imageSlots)
          ? [[layout.id, layout.imageSlots]]
          : [];
      }),
  );
  const token = (key: string) => typeof designTokens?.[key] === "string" ? designTokens[key] as string : undefined;

  return {
    importedDesign: spec.importedDesign
      ? await hydrateImportedDesignForOrganization(normalizeImportedSlideDesign(spec.importedDesign), params)
      : undefined,
    accent: token("accent"),
    accent2: token("accent2"),
    background: token("background"),
    fontPairing: typeof modifiers?.fontPairing === "string" ? modifiers.fontPairing : undefined,
    font: font && typeof font.family === "string"
      ? {
          family: font.family,
          fontAssetId: typeof font.fontAssetId === "string" ? font.fontAssetId : undefined,
          googleNativePin: font.googleNativePin !== undefined
            ? googleFontNativePinSchema.parse(font.googleNativePin) : undefined,
          source: font.source === "uploaded" ? "uploaded" as const : "google" as const,
          cssUrl: typeof font.cssUrl === "string" ? font.cssUrl : undefined,
        }
      : undefined,
    muted: token("muted"),
    selectedSlideTemplateRunId: run.id as string,
    surface: token("surface"),
    text: token("text"),
    title: typeof spec.title === "string" ? spec.title : null,
    visualSlots: Object.keys(visualSlots).length > 0 ? visualSlots : undefined,
    visualStyleGuide: typeof blueprint?.visualStyleGuide === "string"
      ? blueprint.visualStyleGuide
      : undefined,
  };
}

type TemplatableDeck = Pick<CourseDeckSpec, "appearance" | "designSystem" | "importedDesign" | "slides">;

/**
 * Aplica la plantilla elegida sobre un deck ya planificado. Compartido por el
 * flujo asíncrono (componentes) y el síncrono (sesiones); el llamador valida el
 * resultado con su propio schema.
 */
export function applySlideTemplateToDeck<T extends TemplatableDeck>(
  deck: T,
  template: SlideTemplateDesignSystem | null,
  appearance: CourseDeckSpec["appearance"] = deck.appearance,
): T {
  if (!template) return { ...deck, appearance };
  // Los valores no declarados se eliminan para que el schema aplique sus defaults.
  const designSystem = Object.fromEntries(Object.entries({
    ...deck.designSystem,
    accent: template.accent || deck.designSystem.accent,
    accent2: template.accent2 || deck.designSystem.accent2,
    background: template.background || deck.designSystem.background,
    fontPairing: template.fontPairing || deck.designSystem.fontPairing,
    font: template.font || deck.designSystem.font,
    muted: template.muted || deck.designSystem.muted,
    surface: template.surface || deck.designSystem.surface,
    text: template.text || deck.designSystem.text,
    visualSlots: template.visualSlots || deck.designSystem.visualSlots,
    visualStyleGuide: template.visualStyleGuide || deck.designSystem.visualStyleGuide,
  }).filter(([, value]) => value !== undefined)) as T["designSystem"];
  return {
    ...deck,
    appearance,
    importedDesign: template.importedDesign,
    slides: template.importedDesign
      ? deck.slides.map(slide => ({ ...slide, visualAssets: undefined }))
      : deck.slides,
    designSystem,
  };
}
