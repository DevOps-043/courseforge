import assert from "node:assert/strict";
import { describe, it } from "node:test";
import {
  buildHeygenCourseQuery,
  readCourseOptions,
  resolveHeygenInitialPresetId,
  resolveHeygenScenePresets,
} from "../heygen-preset-selection";

import { productionProfiles, readActiveProductionRun } from "../../../automation/production-profile.client";

const catalog = [{ id: "primero" }, { id: "default", is_default: true }, { id: "elegido" }];

describe("Preferencias de Producción al abrir HeyGen", () => {
  it("transmite avatar, voz y contexto sin perder caracteres del regreso", () => {
    const returnTo = "/empresa/admin/artifacts/curso?componentId=lección&tab=producción#escena";
    const query = new URLSearchParams(buildHeygenCourseQuery({
      avatarPresetId: "avatar elegido",
      voicePresetId: "voz elegida",
      componentId: "componente",
      outputFormat: "webm",
      returnTo,
    }).toString());
    assert.equal(query.get("avatarPresetId"), "avatar elegido");
    assert.equal(query.get("voicePresetId"), "voz elegida");
    assert.equal(query.get("componentId"), "componente");
    assert.equal(query.get("source"), "course");
    assert.equal(query.get("outputFormat"), "webm");
    assert.equal(query.get("returnTo"), returnTo);
  });

  it("conserva compatibilidad sin preferencias", () => {
    const query = buildHeygenCourseQuery({ componentId: "componente", returnTo: "/admin" });
    assert.equal(query.has("avatarPresetId"), false);
    assert.equal(query.has("voicePresetId"), false);
    assert.equal(query.has("outputFormat"), false);
    assert.equal(resolveHeygenInitialPresetId(catalog), "default");
  });

  it("prioriza la selección del catálogo sobre el default", () => {
    assert.equal(resolveHeygenInitialPresetId(catalog, "elegido"), "elegido");
  });

  it("descarta IDs ajenos o archivados y usa sólo opciones autorizadas", () => {
    assert.equal(resolveHeygenInitialPresetId(catalog, "otra-organización"), "default");
    assert.equal(resolveHeygenInitialPresetId([{ id: "primero" }], "archivado"), "primero");
    assert.equal(resolveHeygenInitialPresetId([], "otra-organización"), "");
  });

  it("materializa los valores visibles para guardar y generar sin mutar las escenas", () => {
    const clips = [{ id: "escena", script_text: "Texto", avatar_preset_id: "", voice_preset_id: "" }];
    const resolved = resolveHeygenScenePresets(clips, { avatarPresetId: "avatar", voicePresetId: "voz" });
    assert.deepEqual(resolved, [{ ...clips[0], avatar_preset_id: "avatar", voice_preset_id: "voz" }]);
    assert.equal(clips[0].avatar_preset_id, "");
    assert.equal(clips[0].voice_preset_id, "");
  });

  it("preserva las selecciones propias de cada escena y hereda cada campo por separado", () => {
    const clips = [
      { avatar_preset_id: "personalizado", voice_preset_id: "voz propia" },
      { avatar_preset_id: "otro" },
      { voice_preset_id: "otra" },
    ];
    assert.deepEqual(resolveHeygenScenePresets(clips, { avatarPresetId: "avatar", voicePresetId: "voz" }), [
      { avatar_preset_id: "personalizado", voice_preset_id: "voz propia" },
      { avatar_preset_id: "otro", voice_preset_id: "voz" },
      { avatar_preset_id: "avatar", voice_preset_id: "otra" },
    ]);
  });

  it("no inventa IDs cuando los catálogos están vacíos", () => {
    assert.deepEqual(resolveHeygenScenePresets([{}], { avatarPresetId: "", voicePresetId: "" }), [
      { avatar_preset_id: undefined, voice_preset_id: undefined },
    ]);
  });

  it("mantiene las preferencias en todo el recorrido de navegación a persistencia", () => {
    const query = buildHeygenCourseQuery({
      componentId: "componente",
      returnTo: "/empresa/admin/artifacts/curso",
      avatarPresetId: "elegido",
      voicePresetId: "voz ajena",
    });
    const selection = {
      avatarPresetId: resolveHeygenInitialPresetId(catalog, query.get("avatarPresetId")),
      voicePresetId: resolveHeygenInitialPresetId([{ id: "voz autorizada", is_default: true }], query.get("voicePresetId")),
    };
    const payload = JSON.parse(JSON.stringify({
      clips: resolveHeygenScenePresets([{}, { avatar_preset_id: "personalizado" }], selection),
    }));
    assert.deepEqual(payload.clips, [
      { avatar_preset_id: "elegido", voice_preset_id: "voz autorizada" },
      { avatar_preset_id: "personalizado", voice_preset_id: "voz autorizada" },
    ]);
  });
});

describe("Perfil guardado en producción manual", () => {
  const avatar = {
    aspectRatio: "9:16", caption: true, engine: "avatar_v", avatarPresetId: "elegido",
    generationMode: "single_video", resolution: "4k", outputFormat: "webm", voicePresetId: "voz",
  } as const;
  const slides = { appearance: "dark", generateVisuals: false, locale: "es", template: "concept-lesson" } as const;
  const run = {
    artifact_id: "curso",
    configuration: { defaults: { avatar, slides }, approval_state: "DRAFT" },
    items: [
      { material_component_id: "uno" },
      { material_component_id: "dos", configuration: { avatar: { ...avatar, generationMode: "scene_clips" as const, caption: false } } },
      { material_component_id: "tres", configuration: { slides: { ...slides, appearance: "light" as const } } },
    ],
  };

  it("restaura el borrador con dos lecturas y conserva cada sección independiente", async (t) => {
    const paths: string[] = [];
    t.mock.method(globalThis, "fetch", async (path: string, options: RequestInit) => {
      assert.equal(options.method ?? "GET", "GET");
      paths.push(path);
      return Response.json({ data: paths.length === 1 ? { id: "revision" } : run });
    });
    const saved = await readActiveProductionRun("curso", new AbortController().signal);
    assert.ok(saved);
    assert.deepEqual(paths, ["/api/production/automation/runs?artifactId=curso", "/api/production/automation/runs/revision"]);
    const profiles = productionProfiles(saved);
    assert.deepEqual(profiles.get("uno"), { avatar, slides });
    assert.deepEqual(profiles.get("dos")?.slides, slides);
    assert.equal(profiles.get("tres")?.slides?.appearance, "light");
    assert.deepEqual(profiles.get("tres")?.avatar, avatar);
    assert.deepEqual(profiles.get("nueva"), { avatar, slides });
    assert.equal(productionProfiles(null).get("uno"), undefined);
  });

  it("descarta una revisión de otro curso", async (t) => {
    t.mock.method(globalThis, "fetch", async (path: string) =>
      Response.json({ data: path.includes("?") ? { id: "revision" } : run }));
    await assert.rejects(readActiveProductionRun("otro", new AbortController().signal), /no corresponde/);
  });

  it("transmite por URL el video completo y la excepción de la segunda lección", () => {
    const profiles = productionProfiles(run);
    for (const componentId of ["uno", "dos"]) {
      const preference = profiles.get(componentId)?.avatar;
      const query = buildHeygenCourseQuery({ ...preference, componentId, returnTo: "/curso" });
      assert.deepEqual(readCourseOptions(new URLSearchParams(query.toString())), preference);
    }
  });

  it("ignora parámetros inválidos y limita Avatar 6 a 1080p", () => {
    const query = new URLSearchParams("source=course&componentId=a&generationMode=invalid&engine=heygen-avatar-6-turbo&resolution=4k");
    assert.equal(readCourseOptions(query).resolution, "1080p");
    assert.equal(readCourseOptions(query).generationMode, undefined);
    query.delete("componentId");
    assert.deepEqual(readCourseOptions(query), {});
  });
});
