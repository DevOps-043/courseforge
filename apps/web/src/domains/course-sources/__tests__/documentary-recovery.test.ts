import * as baseValidation from "../../artifacts/lib/artifact-base-validation";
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
      "@/domains/artifacts/lib/artifact-base-validation": baseValidation,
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

test("un autor puede continuar con Base aprobada al cerrar la edición sin recibir controles de aprobación", () => {
  const { ArtifactBaseStage } = load<{ ArtifactBaseStage: ComponentType<Record<string, unknown>> }>(
    "src/app/admin/artifacts/[id]/ArtifactBaseStage.tsx", {
      "@/domains/artifacts/lib/artifact-base-validation": baseValidation,
      "@/lib/pipeline-constants": { REVIEWER_ROLE_SET: new Set() },
      "@/lib/pipeline-generation-policy": {},
      "@/lib/grounding-rejection-diagnostic": diagnostics,
      "@/domains/course-sources/DocumentaryDraftEditor": {},
    });
  const artifact = { id: "1", course_id: "DOC-1", state: "APPROVED", nombres: ["Manual"],
    objetivos: ["Aplicar el procedimiento"], descripcion: { texto: "Descripción del manual" } };
  const render = (editingSection: string | null, reviewState = "approved") => renderToStaticMarkup(createElement(ArtifactBaseStage, {
    artifact, editedContent: artifact, validation: { results: [] }, activeTab: "content", editingSection, reviewState,
  }));
  assert.match(render("objetivos"), /Guarda los cambios o cancela/);
  assert.match(render("objetivos"), /disabled="" aria-label="Guardar cambios de Base"/);
  artifact.objetivos = ["Aplicar", "Crear", "Diseñar"];
  assert.match(render("objetivos"), /disabled="" aria-label="Quitar objetivo 1"/);
  artifact.objetivos = ["Aplicar", "Crear", "Diseñar", "Analizar", " "];
  assert.match(render("objetivos"), /4 de 8 objetivos con texto/);
  assert.doesNotMatch(render("objetivos"), /disabled="" aria-label="Guardar cambios de Base"/);
  artifact.objetivos = Array(8).fill("Aplicar");
  assert.match(render("objetivos"), /<button type="button" disabled=""[^>]*>Añadir objetivo/);
  assert.match(render("objetivos"), /<button disabled=""[^>]*>Continuar a Estructura/);
  assert.match(render(null), /<button class="[^"]*">Continuar a Estructura/);
  assert.doesNotMatch(render(null, "pending"), /Continuar a Estructura|Aprobar Fase 1/);
});
