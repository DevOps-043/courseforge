import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as schema from "../course-source.schema";

test("guardar borrador está visible sin desplegar documentos y explica cuándo empieza Base", () => {
  const { CourseSourceDraft } = load<{ CourseSourceDraft: ComponentType<{ title: string }> }>(
    "src/domains/course-sources/CourseSourceDraft.tsx", {
      "next/navigation": { useRouter: () => ({}) },
      "./course-source.schema": schema,
    });
  const html = renderToStaticMarkup(createElement(CourseSourceDraft, { title: "" }));
  assert.doesNotMatch(html, /<details/);
  assert.match(html, /<button[^>]*disabled[^>]*>Guardar borrador/);
  assert.match(html, /Generar Base/);
});

test("el aviso bloquea solo con cambios, respeta cancelar y limpia al guardar o desmontar", () => {
  const listeners = new Set<(event: Event) => void>();
  let accept = false;
  let cleanup: (() => void) | undefined;
  const warning = load<typeof import("../../../hooks/useUnsavedWarning")>("src/hooks/useUnsavedWarning.ts", {
    react: { useEffect: (effect: () => (() => void) | undefined) => { cleanup?.(); cleanup = effect(); } },
  }, {
    window: {
      confirm: () => accept,
      addEventListener: (name: string, callback: (event: Event) => void) => {
        assert.equal(name, "beforeunload");
        listeners.add(callback);
      },
      removeEventListener: (_name: string, callback: (event: Event) => void) => listeners.delete(callback),
    },
  });
  warning.useUnsavedWarning(false);
  assert.equal(listeners.size, 0);
  assert.ok(warning.confirmCourseNavigation());
  warning.useUnsavedWarning(true);
  assert.equal(listeners.size, 1);
  const reload = new Event("beforeunload", { cancelable: true });
  listeners.forEach(listener => listener(reload));
  assert.ok(reload.defaultPrevented);
  const link = new Event("navigate", { cancelable: true });
  warning.guardCourseLink(link);
  assert.ok(link.defaultPrevented);
  accept = true;
  assert.ok(warning.confirmCourseNavigation());
  accept = false;
  warning.useUnsavedWarning(false);
  assert.equal(listeners.size, 0);
  assert.ok(warning.confirmCourseNavigation());
});
