import { test } from "node:test";
import assert from "node:assert/strict";
import { JSDOM } from "jsdom";
import { act, createElement, type ComponentType } from "react";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as iterations from "../../plan/lib/plan-iteration";

test("Academy mantiene el formulario y no lee el fallo anterior mientras espera la reserva", async t => {
  const dom = new JSDOM("<main></main>");
  const globals = { window: dom.window, document: dom.window.document, IS_REACT_ACT_ENVIRONMENT: true };
  const before = Object.keys(globals).map(key => [key, Object.getOwnPropertyDescriptor(globalThis, key)] as const);
  Object.assign(globalThis, globals);
  const { createRoot } = await import("react-dom/client");
  const root = createRoot(document.querySelector("main")!);
  t.after(async () => {
    await act(async () => root.unmount());
    dom.window.close();
    for (const [key, original] of before) {
      if (original) Object.defineProperty(globalThis, key, original);
      else Reflect.deleteProperty(globalThis, key);
    }
  });
  let reads = 0, submissions = 0, refreshes = 0;
  let resolve!: () => void;
  let poll!: () => Promise<void>;
  let state = "STEP_FAILED";
  const router = { refresh: () => { refreshes++; } };
  const componentPath = "src/domains/plan/components/";
  const { InstructionalPlanGenerationContainer: Plan } = load<{ InstructionalPlanGenerationContainer: ComponentType<{ artifactId: string; coordinatedReview: boolean }> }>(
    componentPath + "InstructionalPlanGenerationContainer.tsx", {
      "next/navigation": { useRouter: () => router },
      sonner: { toast: { error: () => {}, info: () => {} } },
      "@/domains/artifacts/actions/artifact.actions": {},
      "@/lib/server/pipeline-dirty-actions": {},
      "@/lib/pipeline-constants": {
        PLAN_STATES: { PROCESSING: "STEP_PROCESSING", FAILED: "STEP_FAILED" },
        PLAN_TERMINAL_STATES: new Set(["STEP_FAILED", "STEP_READY_FOR_REVIEW"]), REVIEWER_ROLE_SET: new Set(),
      },
      "@/shared/hooks/usePolling": { usePolling: (fn: () => Promise<void>) => { poll = fn; } },
      "../hooks/useInstructionalPlanEditor": { useInstructionalPlanEditor: () => ({}) },
      "./InstructionalPlanResultsView": { InstructionalPlanResultsView: () => createElement("div", null, "Plan listo") },
      "./InstructionalPlanSetupView": load(componentPath + "InstructionalPlanSetupView.tsx"),
      "@/domains/video-duration/video-duration-policy": { DEFAULT_VIDEO_DURATION_POLICY: {} },
      "@/domains/plan/lib/plan-iteration": iterations,
      "../actions/plan.actions": {
        getInstructionalPlanSnapshotAction: async () => {
          reads++;
          return { success: true, plan: { state, iteration_count: 0,
            lesson_plans: state === "STEP_READY_FOR_REVIEW" ? [{}] : [],
            last_error: state === "STEP_FAILED" ? { code: "UNSUPPORTED_OUTPUT", message: "Falta respaldo" } : null } };
        },
        generateInstructionalPlanAction: () => new Promise(done => {
          submissions++;
          resolve = () => { state = "STEP_PROCESSING"; done({ success: true }); };
        }),
      },
    }, { window: dom.window });
  await act(async () => root.render(createElement(Plan, { artifactId: "curso", coordinatedReview: true })));
  const button = Array.from(document.querySelectorAll("button")).find(b => b.textContent?.includes("Generar plan de Academy"))!;
  assert.match(document.body.textContent!, /Falta respaldo/);
  await act(async () => { button.click(); button.click(); });
  await act(async () => poll());
  assert.equal(submissions, 1);
  assert.equal(reads, 1);
  assert.equal(button.isConnected && button.disabled, true);
  assert.doesNotMatch(document.body.textContent!, /Cargando plan|Falta respaldo/);
  await act(async () => resolve());
  assert.equal(reads, 2);
  assert.equal(button.isConnected && button.disabled, true);
  state = "STEP_FAILED";
  await act(async () => poll());
  assert.match(document.body.textContent!, /Falta respaldo/);
  assert.equal(refreshes, 0);
  await act(async () => button.click());
  await act(async () => resolve());
  state = "STEP_READY_FOR_REVIEW";
  await act(async () => poll());
  assert.match(document.body.textContent!, /Plan listo/);
  assert.equal(refreshes, 1);
});
