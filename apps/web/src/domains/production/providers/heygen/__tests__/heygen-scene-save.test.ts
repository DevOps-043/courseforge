import { applyCourseDefault, applyScenePreset, scenePresetRequest, type ScenePreset } from "../heygen-scene-presets";
import { courseSceneLibrary } from "../heygen-scene-library.server";
import { estimateHeygenSceneGenerationQuote } from "../heygen-cost.service";
import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { AvatarClip, MaterialAssets } from "../../../../materials/types/materials.types";
import { saveHeygenSceneEdits } from "../heygen-scene-save.client";
import { HeygenScenesService, assertSceneGenerationContract, mergeAuthoredSceneClip } from "../heygen-scenes.service";
import { HeygenClient } from "../heygen.client";
import { heygenGenerateClipsRequestSchema, heygenScenesPatchRequestSchema } from "../heygen.validators";

const componentId = "550e8400-e29b-41d4-a716-446655440000";
const draft: AvatarClip = { id: "manual-nueva", order: 2, origin: "manual", script_text: "", status: "DRAFT" };
const complete: AvatarClip = { id: "scene-1", order: 1, script_text: "Narración completa.", status: "DRAFT", expected_media_mode: "voice_only" };
const request = { componentId, avatarGenerationMode: "scene_clips" as const, clips: [complete, draft] };

describe("Contrato de guardado de escenas", () => {
  it("admite borradores vacíos y conserva el resto de las escenas", () => {
    const parsed = heygenScenesPatchRequestSchema.parse(request);
    assert.deepEqual(parsed.clips, request.clips);
    assert.equal(heygenScenesPatchRequestSchema.parse({ ...request, clips: [{ ...draft, script_text: "  " }] }).clips[0].script_text, "");
  });

  it("mantiene UUID, campos y estados estrictos", () => {
    assert.equal(heygenScenesPatchRequestSchema.safeParse({ ...request, organizationId: "ajena" }).success, false);
    assert.equal(heygenScenesPatchRequestSchema.safeParse({ ...request, componentId: "inválido" }).success, false);
    assert.equal(heygenScenesPatchRequestSchema.safeParse({ ...request, clips: [{ ...draft, status: "INVENTADO" }] }).success, false);
    assert.equal(heygenScenesPatchRequestSchema.safeParse({ ...request, clips: [{ ...draft, avatar_preset_id: "inválido" }] }).success, false);
  });

  it("no deja generar un borrador vacío seleccionado", () => {
    const parsed = heygenGenerateClipsRequestSchema.safeParse({
      componentId, clips: request.clips, clipIds: [draft.id], generationTarget: "voice_only",
    });
    assert.equal(parsed.success, false);
    if (!parsed.success) assert.deepEqual(parsed.error.issues[0].path, ["clips", 1, "script_text"]);
    assert.throws(() => assertSceneGenerationContract({
      clipIds: [draft.id], clips: [{ ...draft, expected_media_mode: "voice_only" }], generationTarget: "voice_only",
    }), /guion|texto|vacío/i);
  });

  it("no bloquea escenas completas por un borrador vacío no seleccionado", () => {
    const parsed = heygenGenerateClipsRequestSchema.parse({
      componentId, clips: request.clips, clipIds: [complete.id], generationTarget: "voice_only",
    });
    assert.deepEqual(assertSceneGenerationContract({
      clips: parsed.clips, clipIds: parsed.clipIds, generationTarget: parsed.generationTarget,
    }).map((clip) => clip.id), [complete.id]);
  });
});

describe("Transporte de guardado de escenas", () => {
  it("envía PATCH con el snapshot y devuelve sólo escenas confirmadas por el servidor", async () => {
    const fetchImpl: typeof fetch = async (url, init) => {
      assert.equal(url, "/api/production/heygen/scenes");
      assert.equal(init?.method, "PATCH");
      assert.deepEqual(JSON.parse(String(init?.body)), request);
      assert.ok(init?.signal);
      return Response.json({ success: true, data: { clips: request.clips, voiceClips: [] } });
    };
    assert.deepEqual(await saveHeygenSceneEdits(request, fetchImpl), { clips: request.clips, voiceClips: [] });
  });

  it("no confirma éxito con una respuesta incompleta o escenas faltantes", async () => {
    for (const data of [{}, { clips: [] }, { clips: [{ id: "inválido" }] }]) {
      await assert.rejects(saveHeygenSceneEdits(request, async () => Response.json({ success: true, data })), /no confirmó/);
    }
  });

  it("conserva errores de autorización y no reintenta automáticamente", async () => {
    let attempts = 0;
    await assert.rejects(saveHeygenSceneEdits(request, async () => {
      attempts += 1;
      return Response.json({ success: false, error: "No tienes permisos para guardar escenas." }, { status: 403 });
    }), /No tienes permisos/);
    assert.equal(attempts, 1);
  });

  it("informa respuesta no JSON, error de red y timeout sin inventar confirmación", async () => {
    await assert.rejects(saveHeygenSceneEdits(request, async () => new Response("<html>Error</html>", { status: 502 })), /no estuvo disponible/);
    await assert.rejects(saveHeygenSceneEdits(request, async () => { throw new TypeError("Network error"); }), /conexión/);
    await assert.rejects(saveHeygenSceneEdits(request, async () => { throw new DOMException("Tiempo agotado", "TimeoutError"); }), /comprobarlo antes/);
  });
});

describe("Persistencia editorial y recarga", () => {
  it("envía cambios editoriales al RPC y conserva borradores y eliminación explícita", async () => {
    const previous = { ...complete, asset_name: "Anterior" };
    let assets: MaterialAssets = { avatar_clips: [previous] };
    const supabase = {
      from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { assets }, error: null }) }) }) }),
      rpc: async (name: string, parameters: Record<string, unknown>) => {
        assert.equal(name, "merge_material_component_scene_assets");
        assert.equal(parameters.p_preserve_authored_fields, false);
        assert.equal(parameters.p_component_id, componentId);
        assets = { ...assets, avatar_clips: parameters.p_avatar_clips as AvatarClip[], voice_clips: [] };
        return { data: assets, error: null };
      },
    };
    const client = new HeygenClient({ apiKey: "prueba-sin-red", fetchImpl: async () => { throw new Error("No debe consultar al proveedor al guardar."); } });
    const service = new HeygenScenesService(supabase as unknown as ConstructorParameters<typeof HeygenScenesService>[0], client);
    const changed = { ...previous, asset_name: "Actualizado", voice_speed: 1.2 };
    const saved = await service.saveSceneClips({ ...request, clips: [changed, draft] });
    assert.equal(saved.avatar_clips?.[0].asset_name, "Actualizado");
    assert.equal(saved.avatar_clips?.[0].voice_speed, 1.2);
    assert.ok(service.buildSceneClips({ componentContent: {}, existingClips: saved.avatar_clips }).some((clip) => clip.id === draft.id));
    const removed = await service.saveSceneClips({ ...request, clips: [changed, { ...draft, deleted: true }] });
    assert.ok(!service.buildSceneClips({ componentContent: {}, existingClips: removed.avatar_clips }).some((clip) => clip.id === draft.id));
  });
});

describe("Presets de escenas del curso", () => {
  const preset: ScenePreset = {
    name: "Estudio", expected_media_mode: "avatar", avatar_preset_id: componentId,
    voice_preset_id: componentId, voice_speed: 1.25, background: { value: "#fff" },
    scene_render: { engine: "heygen-avatar-6-turbo", resolution: "1080p", aspectRatio: "9:16", outputFormat: "mp4" },
  };
  const clips: AvatarClip[] = [{ ...complete, asset_name: "Mi nombre" }, draft, { ...draft, id: "borrada", deleted: true }];
  it("aplica a una escena, pendientes o toda la lección sin copiar contenido", () => {
    const one = applyScenePreset(clips, preset, "scene", complete.id);
    assert.equal(one[0].asset_name, "Mi nombre");
    assert.equal(one[0].script_text, complete.script_text);
    assert.equal(one[0].voice_speed, 1.25);
    assert.equal(one[1], draft);
    const pending = applyScenePreset(clips, preset, "pending");
    assert.equal(pending[0], clips[0]);
    assert.equal(pending[1].expected_media_mode, "avatar");
    const lesson = applyScenePreset(clips, preset, "lesson");
    assert.equal(lesson[2], clips[2]);
    assert.deepEqual(lesson.map(c => c.script_text), clips.map(c => c.script_text));
    const saved = heygenScenesPatchRequestSchema.parse({ ...request, clips: lesson });
    assert.deepEqual(saved.clips[1].scene_render, preset.scene_render);
    assert.equal(saved.clips[0].asset_name, clips[0].asset_name);
    assert.deepEqual(applyCourseDefault(clips, { presets: [preset], defaultName: preset.name, revision: 1 }), pending);
  });

  it("respeta espacios y saltos del contenido editorial al persistir", () => {
    const source = { ...complete, script_text: "  Línea uno.\nLínea dos.\n", asset_name: " Mi video " };
    const applied = applyScenePreset([source], preset, "lesson");
    const saved = heygenScenesPatchRequestSchema.parse({ ...request, clips: applied });
    assert.equal(saved.clips[0].asset_name, source.asset_name);
    assert.equal(saved.clips[0].script_text, source.script_text);
  });

  it("rechaza guiones, nombres de assets, autoridad externa y resolución incompatible", () => {
    const valid = { componentId, revision: 0, action: { kind: "save", preset } };
    assert.ok(scenePresetRequest.safeParse(valid).success);
    assert.ok(!scenePresetRequest.safeParse({ ...valid, organizationId: "otra" }).success);
    for (const patch of [{ script_text: "otro" }, { asset_name: "otro" }, { scene_render: { ...preset.scene_render, resolution: "720p" } }]) {
      assert.ok(!scenePresetRequest.safeParse({ ...valid, action: { kind: "save", preset: { ...preset, ...patch } } }).success);
    }
  });

  it("invalida la voz modificada y admite ajustes retirados sin modificar el guion", () => {
    const old = { ...complete, ...preset, status: "COMPLETED" as const, voice_status: "COMPLETED" as const };
    const changed = mergeAuthoredSceneClip(old, { ...old, voice_speed: 1.1 });
    assert.equal(changed.voice_status, "STALE");
    assert.equal(changed.status, "STALE");
    assert.equal(changed.generation_revision, 1);
    const cleared = heygenScenesPatchRequestSchema.parse({ ...request, clips: [{ ...complete, background: null, scene_render: null }] });
    assert.equal(cleared.clips[0].scene_render, undefined);
    assert.equal(cleared.clips[0].background, undefined);
  });

  it("cotiza con motor y velocidad de la escena", () => {
    const quote = estimateHeygenSceneGenerationQuote({
      clips: applyScenePreset<AvatarClip>([{ ...complete, script_text: "voz ".repeat(145) }], preset, "lesson"),
      engine: "avatar_iv", selectedClipIds: [complete.id], speed: 1,
    });
    assert.equal(quote.avatar.durationSeconds, 48);
    assert.equal(quote.avatar.avatarUsd, 2.4);
  });

  it("limita lectura y escritura al curso y organización y rechaza revisiones antiguas", async () => {
    const filters: Record<string, string> = {};
    let metadata: Record<string, unknown> = { conservar: true };
    let visible = true;
    const mock = {
      from(table: string) { assert.equal(table, "artifacts"); return this; },
      select() { return this; },
      eq(k: string, v: string) { filters[k] = v; return this; },
      update(patch: { generation_metadata: Record<string, unknown> }) { metadata = patch.generation_metadata; return this; },
      async maybeSingle() { return { data: visible ? { generation_metadata: metadata, updated_at: "hoy" } : null }; },
    };
    const client = mock as unknown as Parameters<typeof courseSceneLibrary>[0];
    const silent = { ...preset, avatar_preset_id: undefined, voice_preset_id: undefined, expected_media_mode: "none" as const };
    const change = { revision: 0, action: { kind: "save" as const, preset: silent } };
    const saved = await courseSceneLibrary(client, "curso", "org", change);
    assert.deepEqual(filters, { id: "curso", organization_id: "org", updated_at: "hoy" });
    assert.equal(metadata.conservar, true);
    await assert.rejects(courseSceneLibrary(client, "curso", "org", change), /curso cambió/);
    const defaults = await courseSceneLibrary(client, "curso", "org", { revision: saved.revision, action: { kind: "default", name: silent.name } });
    assert.equal(defaults.defaultName, silent.name);
    visible = false;
    await assert.rejects(courseSceneLibrary(client, "curso", "otra"), /no disponible/);
  });
});
