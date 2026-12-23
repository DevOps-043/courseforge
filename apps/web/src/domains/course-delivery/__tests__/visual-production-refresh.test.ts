import assert from "node:assert/strict";
import { test } from "node:test";
import { JSDOM } from "jsdom";
import { act, createElement, useEffect, type ComponentType, type ReactNode } from "react";
import { load } from "../../../app/login/__tests__/source-test-loader";

test("Producción mantiene el borrador y la lección al volver y recibir datos fuera de orden", async t => {
  const dom = new JSDOM("<main></main>");
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const originals = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.assign(globalThis, globals);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.querySelector("main")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, original] of originals) {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    }
  });

  const lessons = [{ id: "l", lesson_id: "l" }];
  let materials = { lessons };
  const reads: Array<(title: string) => void> = [];
  const getArtifactComponents = () => new Promise(resolve => {
    reads.push(title => resolve([{ id: "c", material_lesson_id: "l", type: "VIDEO", title }]));
  });
  let saves = 0;
  let save!: (id: string, patch: object) => Promise<void>;
  const { VisualProductionContainer } = load<{ VisualProductionContainer: ComponentType<{ artifactId: string; academyLessonIds: string[] }> }>(
    "src/domains/materials/components/VisualProductionContainer.tsx", {
      "next/navigation": { usePathname: () => "/admin" },
      "../hooks/useMaterials": { useMaterials: () => ({ materials, getArtifactComponents, refresh: () => {} }) },
      "../actions/production.actions": { saveMaterialAssetsAction: async () => ({ success: ++saves > 1, error: "fallo simulado" }) },
      "@/domains/artifacts/actions/artifact.actions": {},
      "@/shared/constants/timing": { PRODUCTION_COMPLETION_RECHECK_DELAY_MS: 10000 },
      "./production-asset-ui": { PRODUCTION_THEME: {} },
      "./lesson-production-progress": { getProductionProgress: () => ({ total: 1, completed: 0, inProgress: 0, percentage: 0 }) },
      "../../course-delivery/lib/delivery-production-scope": { isAcademyProductionLesson: () => true },
      "../../course-delivery/lib/academy-scope": { academyLessonId: String },
      "sonner": { toast: { error: () => {} } },
      "@/domains/production/automation/ProductionAutomationReviewPanel": {
        ProductionAutomationReviewPanel: function Panel({ onProfiles }: { onProfiles: (profiles: Map<string, unknown>) => void }) {
          useEffect(() => onProfiles(new Map()), [onProfiles]);
          return createElement("input");
        },
      },
      "./LessonProductionSection": { LessonProductionSection: ({ componentCards }: { componentCards: ReactNode }) => componentCards },
      "./ProductionAssetCard": { ProductionAssetCard: ({ component, onAssetChange }: { component: { title: string }; onAssetChange: typeof save }) => {
        save = onAssetChange;
        return createElement("textarea", { title: component.title });
      } },
    }, { setTimeout, clearTimeout, console: { error: () => {} } });
  const render = () => act(async () => {
    root.render(createElement(VisualProductionContainer, { artifactId: "curso", academyLessonIds: ["l"] }));
  });
  await render();
  await act(async () => reads[0]("inicial"));
  const field = document.querySelector("textarea")!;
  const panel = document.querySelector("input")!;
  field.value = "pendiente";
  field.focus();
  await render();
  assert.equal(document.activeElement === field, true, "El campo perdió el foco al volver a la pestaña");
  assert.equal(reads.length, 1);
  materials = { lessons };
  await render();
  assert.equal(document.activeElement, field);
  materials = { lessons };
  await render();
  await act(async () => reads[2]("actual"));
  await act(async () => reads[1]("anterior"));
  assert.equal(document.querySelector("input"), panel);
  assert.equal(document.activeElement, field);
  assert.equal(field.title, "actual");
  assert.equal(field.value, "pendiente");
  await assert.rejects(save("c", { slides_url: "url" }), /fallo simulado/);
  assert.equal(saves, 1);
  await save("c", { slides_url: "nueva" });
  assert.equal(saves, 2);
});
