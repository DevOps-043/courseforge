import assert from "node:assert/strict";
import test from "node:test";
import { createElement, type ComponentType } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { load } from "../../../app/login/__tests__/source-test-loader";
import * as warnings from "../../../hooks/useUnsavedWarning";
import * as diagnostics from "../../../lib/grounding-rejection-diagnostic";
import * as schema from "../course-source.schema";
import * as duration from "../../video-duration/video-duration-policy";

test("Base fallida muestra el motivo seguro y recupera el editor y el propósito anterior", () => {
  const start = load("src/domains/course-sources/CourseSourceBaseStart.tsx", {
    "./course-source-base.action": {},
  });
  const editor = load("src/domains/course-sources/DocumentaryDraftEditor.tsx", {
    "../../hooks/useUnsavedWarning": warnings,
    "next/navigation": { useRouter: () => ({}) },
    "../artifacts/components/VideoDurationPolicyFields": { VideoDurationPolicyFields: () => null },
    "../video-duration/video-duration-policy": duration,
    "./CourseSourceBaseStart": start,
    "./course-source.schema": schema,
  });
  const { ArtifactBaseStage } = load<{ ArtifactBaseStage: ComponentType<Record<string, unknown>> }>(
    "src/app/admin/artifacts/[id]/ArtifactBaseStage.tsx", {
      "@/lib/pipeline-constants": { REVIEWER_ROLE_SET: new Set() },
      "@/lib/pipeline-generation-policy": {},
      "@/lib/grounding-rejection-diagnostic": diagnostics,
      "@/domains/course-sources/CourseSourceBaseStart": start,
      "@/domains/course-sources/DocumentaryDraftEditor": editor,
    });
  const html = renderToStaticMarkup(createElement(ArtifactBaseStage, {
    artifact: { id: "1", course_id: "DOC-1", state: "ESCALATED", idea_central: "Curso",
      generation_metadata: { original_input: { description: "Propósito anterior" } } },
    validation: { results: [{ code: "GENERATION_FAILED", message: "Revisa las fuentes" }],
      diagnostics: { groundingReason: "QUOTE_NOT_IN_SOURCE" } },
  }));
  assert.match(html, /no coincide literalmente/);
  assert.doesNotMatch(html, /Revisa las fuentes/);
  for (const label of ["Título del curso", "Propósito anterior", "Público objetivo", "Resultados esperados", "Reintentar Base"]) {
    assert.ok(html.includes(label), label);
  }
});
