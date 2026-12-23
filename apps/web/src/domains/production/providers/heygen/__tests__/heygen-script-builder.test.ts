import { mergeSceneStatuses, scenePollPlan } from "../heygen-scene-refresh";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { isAbsolute } from "node:path";
import { resolveHeygenFfmpeg } from "../heygen-ffmpeg.server";
import { describe, it } from "node:test";
import {
  assertSceneGenerationContract,
  buildHeygenCreateClipPayload,
  getReusableSceneVoiceAsset,
  HeygenScenesService,
  mergeAuthoredSceneClip,
  mergeSceneClipsForConcurrentGeneration,
  reconcileVoiceClips,
  selectRecoverableHistoricalSceneJobs,
  selectRecoverableHistoricalSceneJobsForClips,
  selectPromotableAvatarVoices,
  summarizeSceneMediaReadiness,
} from "../heygen-scenes.service";
import { resetGeneratedSceneAssets } from "../heygen-scene-assets";
import { getHeygenTransparencyError } from "../heygen-transparency";
import { splitHeygenNarration, joinHeygenSpeech } from "../heygen-long-speech.server";
import { configurePendingScenes, buildSceneGenerateAllPlan } from "../heygen-scene-generation-policy";
import { estimateHeygenGenerationQuote, estimateHeygenSceneGenerationQuote } from "../heygen-cost.service";
import {
  checkFullVideoBalance,
  estimateHeygenAvatarGenerationBudget,
  readHeygenAvailableBalance,
} from "../heygen-billing";
import { PRODUCTION_JOB_STATUSES } from "../../../types/production.types";
import { buildHeygenScriptFromComponent } from "../heygen-script-builder";
import {
  buildHeygenSceneAssetNames,
  buildCorrelatedHeygenVideoTitle,
  readHeygenJobIdFromVideoTitle,
  resolveHeygenJobFileStem,
} from "../heygen-asset-naming";
import { evaluateProductionItemReadiness } from "../../../automation/production-automation-readiness.service";

describe("HeyGen script builder", () => {
  it("uses an authored scene name for the HeyGen title and returned files", () => {
    const names = buildHeygenSceneAssetNames({
      clip: { asset_name: "Lección 6 – Cierre ejecutivo", id: "scene-4", order: 4 },
      context: { lessonTitle: "Título de respaldo" },
    });

    assert.equal(names.videoTitle, "Lección 6 – Cierre ejecutivo · Avatar");
    assert.equal(names.videoFileStem, "leccion-6-cierre-ejecutivo-avatar");
    assert.equal(names.audioFileStem, "leccion-6-cierre-ejecutivo-voz");
    assert.equal(resolveHeygenJobFileStem({ video_file_stem: names.videoFileStem }, "video"), names.videoFileStem);
  });

  it("falls back to a lesson and scene name when the author leaves it blank", () => {
    const names = buildHeygenSceneAssetNames({
      clip: { id: "scene-2", order: 2 },
      context: { lessonTitle: "Propuesta de valor" },
    });

    assert.equal(names.displayName, "Propuesta de valor · Escena 02");
    assert.equal(names.videoTitle, "Propuesta de valor · Escena 02 · Avatar");
  });

  it("does not let a stale worker collapse completed scene media to its last clip", () => {
    const current = [1, 2, 3, 4].map((order) => ({
      asset_name: order === 1 ? "Nombre actualizado" : undefined,
      duration: 10 + order,
      id: `scene-${order}`,
      job_id: `00000000-0000-4000-8000-00000000000${order}`,
      order,
      public_url: `https://cdn.example.com/avatar-${order}.mp4`,
      script_text: `Escena ${order}`,
      status: "COMPLETED" as const,
      storage_path: `production-assets/avatar-${order}.mp4`,
    }));
    const staleWorker = current.map((clip, index) => ({
      ...clip,
      asset_name: undefined,
      duration: index === 3 ? clip.duration : undefined,
      public_url: index === 3 ? clip.public_url : undefined,
      status: index === 3 ? "COMPLETED" as const : "WAITING_PROVIDER" as const,
      storage_path: index === 3 ? clip.storage_path : undefined,
    }));

    const merged = mergeSceneClipsForConcurrentGeneration(current, staleWorker);

    assert.equal(merged.filter((clip) => clip.status === "COMPLETED").length, 4);
    assert.deepEqual(merged.map((clip) => clip.public_url), current.map((clip) => clip.public_url));
    assert.equal(merged[0]?.asset_name, "Nombre actualizado");
  });

  it("embeds a durable job correlation without exceeding HeyGen's title limit", () => {
    const jobId = "7adc8b88-d144-432a-9046-2528e1c54bfd";
    const title = buildCorrelatedHeygenVideoTitle("Una lección con un título muy largo ".repeat(8), jobId);

    assert.ok(title.length <= 120);
    assert.equal(readHeygenJobIdFromVideoTitle(title), jobId);
    assert.equal(readHeygenJobIdFromVideoTitle("Avatar 1"), null);
  });

  it("prefers provider progress from the newest generation revision", () => {
    const merged = mergeSceneClipsForConcurrentGeneration(
      [{
        generation_revision: 2,
        id: "scene-1",
        job_id: "job-new",
        order: 1,
        script_text: "Guion vigente",
        status: "WAITING_PROVIDER",
      }],
      [{
        generation_revision: 1,
        id: "scene-1",
        job_id: "job-old",
        order: 1,
        public_url: "https://cdn.example.com/old.mp4",
        script_text: "Guion anterior",
        status: "COMPLETED",
        storage_path: "production-assets/old.mp4",
      }],
    );

    assert.equal(merged[0]?.generation_revision, 2);
    assert.equal(merged[0]?.job_id, "job-new");
    assert.equal(merged[0]?.status, "WAITING_PROVIDER");
    assert.equal(merged[0]?.public_url, undefined);
  });

  it("recovers the newest usable historical job without retrying a credit failure", () => {
    const common = {
      artifact_id: "artifact-1",
      material_component_id: "component-1",
      organization_id: "organization-1",
    };
    const selected = selectRecoverableHistoricalSceneJobs([
      {
        ...common,
        id: "job-credit-failure",
        input_snapshot: { clip_id: "scene-1" },
        provider_job_id: null,
        status: PRODUCTION_JOB_STATUSES.FAILED,
      },
      {
        ...common,
        id: "job-scene-1-completed",
        input_snapshot: { clip_id: "scene-1" },
        provider_job_id: "heygen-video-1",
        status: PRODUCTION_JOB_STATUSES.SUCCEEDED,
      },
      {
        ...common,
        id: "job-scene-2-current",
        input_snapshot: { clip_id: "scene-2" },
        provider_job_id: "heygen-video-2-current",
        status: PRODUCTION_JOB_STATUSES.WAITING_PROVIDER,
      },
      {
        ...common,
        id: "job-scene-2-old",
        input_snapshot: { clip_id: "scene-2" },
        provider_job_id: "heygen-video-2-old",
        status: PRODUCTION_JOB_STATUSES.SUCCEEDED,
      },
    ]);

    assert.equal(selected.get("scene-1")?.id, "job-scene-1-completed");
    assert.equal(selected.get("scene-2")?.id, "job-scene-2-current");
    assert.equal(selected.size, 2);
  });

  it("builds a talking-head script from video script sections", () => {
    const script = buildHeygenScriptFromComponent({
      componentContent: {
        script: {
          sections: [
            {
              duration_seconds: 8,
              narration_text: "Primero revisaremos el objetivo de aprendizaje.",
            },
            {
              duration_seconds: 12,
              narration_text: "Despues conectaremos ese objetivo con una practica concreta.",
            },
          ],
          title: "Introduccion al modulo",
        },
      },
      componentType: "VIDEO_THEORETICAL",
    });

    assert.equal(script.durationEstimateSeconds, 20);
    assert.equal(script.sectionCount, 2);
    assert.equal(script.title, "Introduccion al modulo");
    assert.match(script.scriptHash, /^[a-f0-9]{64}$/);
    assert.equal(
      script.scriptText,
      [
        "Primero revisaremos el objetivo de aprendizaje.",
        "Despues conectaremos ese objetivo con una practica concreta.",
      ].join("\n\n"),
    );
  });

  it("falls back to storyboard narration when script sections are absent", () => {
    const script = buildHeygenScriptFromComponent({
      componentContent: {
        storyboard: [
          {
            narration_text:
              "Esta demostracion muestra como validar un resultado antes de publicarlo.",
          },
        ],
        title: "Demo QA",
      },
      componentType: "VIDEO_DEMO",
    });

    assert.equal(script.sectionCount, 1);
    assert.equal(script.title, "Demo QA");
    assert.ok(script.durationEstimateSeconds > 0);
  });

  it("rejects components without enough narration", () => {
    assert.throws(
      () =>
        buildHeygenScriptFromComponent({
          componentContent: { script: { sections: [{ narration_text: "Hola" }] } },
          componentType: "VIDEO_GUIDE",
        }),
      /guion narrativo suficiente/,
    );
  });
});

describe("HeyGen scene clip builder", () => {
  it("does not recover a previous avatar revision over a queued replacement", () => {
    const clip = { id: "scene-1", order: 1, script_text: "Hola", status: "WAITING_PROVIDER" as const, generation_revision: 1 };
    const oldJob = {
      id: "old-mp4", artifact_id: "course", job_type: "HEYGEN_AVATAR_CLIP", status: "SUCCEEDED",
      input_snapshot: { clip_id: clip.id, generation_revision: 0, output_format: "mp4" },
    };
    assert.equal(selectRecoverableHistoricalSceneJobsForClips([clip], [oldJob]).size, 0);
    const replacementJob = { ...oldJob, id: "new-webm", input_snapshot: { ...oldJob.input_snapshot, generation_revision: 1, output_format: "webm" } };
    assert.equal(selectRecoverableHistoricalSceneJobsForClips([clip], [oldJob, replacementJob]).get(clip.id)?.id, replacementJob.id);
  });
  it("preserves completed generated media when the author saves a stale scene form", () => {
    const merged = mergeAuthoredSceneClip(
      {
        id: "scene-1",
        order: 1,
        script_text: "Guion vigente",
        public_url: "https://cdn.example.com/avatar-1.mp4",
        storage_path: "production-assets/avatar-1.mp4",
        job_id: "job-1",
        status: "COMPLETED",
      },
      {
        id: "scene-1",
        order: 1,
        script_text: "Guion vigente",
        status: "DRAFT",
      },
    );

    assert.equal(merged.status, "COMPLETED");
    assert.equal(merged.job_id, "job-1");
    assert.equal(merged.storage_path, "production-assets/avatar-1.mp4");
  });

  it("marks generated media stale when an authored scene changes its script", () => {
    const merged = mergeAuthoredSceneClip(
      {
        id: "scene-1",
        order: 1,
        script_text: "Guion anterior",
        status: "COMPLETED",
        voice_status: "COMPLETED",
      },
      {
        id: "scene-1",
        order: 1,
        script_text: "Guion nuevo",
        status: "DRAFT",
      },
    );

    assert.equal(merged.status, "STALE");
    assert.equal(merged.voice_status, "STALE");
    assert.equal(merged.generation_revision, 1);
  });

  it("preserves the explicit media contract when an older form omits it", () => {
    const merged = mergeAuthoredSceneClip(
      {
        expected_media_mode: "voice_only",
        id: "scene-1",
        order: 1,
        script_text: "Guion vigente",
        status: "DRAFT",
      },
      {
        id: "scene-1",
        order: 1,
        script_text: "Guion vigente",
        status: "DRAFT",
      },
    );

    assert.equal(merged.expected_media_mode, "voice_only");
  });

  it("measures completeness from each scene media contract", () => {
    const summary = summarizeSceneMediaReadiness(
      [
        {
          expected_media_mode: "avatar",
          has_audio: false,
          id: "scene-avatar",
          order: 1,
          public_url: "https://cdn.example.com/avatar.mp4",
          script_text: "Avatar",
          status: "COMPLETED",
          storage_path: "production-assets/avatar.mp4",
        },
        {
          expected_media_mode: "voice_only",
          id: "scene-voice",
          order: 2,
          script_text: "Voz",
          status: "DRAFT",
        },
        {
          id: "scene-unconfigured",
          order: 3,
          script_text: "Pendiente",
          status: "DRAFT",
        },
        {
          expected_media_mode: "none",
          id: "scene-none",
          order: 4,
          script_text: "Sin medio",
          status: "DRAFT",
        },
      ],
      [
        {
          clip_id: "scene-avatar",
          id: "voice-avatar",
          order: 1,
          public_url: "https://cdn.example.com/avatar.mp3",
          script_hash: "hash-avatar",
          status: "COMPLETED",
          storage_path: "production-assets/avatar.mp3",
        },
        {
          clip_id: "scene-voice",
          id: "voice-only",
          order: 2,
          public_url: "https://cdn.example.com/voice.mp3",
          script_hash: "hash-voice",
          status: "COMPLETED",
          storage_path: "production-assets/voice.mp3",
        },
      ],
    );

    assert.deepEqual(summary, {
      expectedAvatarSceneCount: 1,
      expectedVoiceOnlySceneCount: 1,
      incompleteExpectedMediaCount: 0,
      pendingExpectedMediaCount: 0,
      readySceneCount: 3,
      unconfiguredSceneCount: 1,
      unresolvedSceneCount: 1,
    });
  });

  it("does not call an avatar complete when its required separate voice is missing", () => {
    const summary = summarizeSceneMediaReadiness([
      {
        expected_media_mode: "avatar",
        has_audio: false,
        id: "scene-1",
        order: 1,
        public_url: "https://cdn.example.com/avatar.mp4",
        script_text: "Avatar",
        status: "COMPLETED",
        storage_path: "production-assets/avatar.mp4",
      },
    ], []);

    assert.equal(summary.readySceneCount, 0);
    assert.equal(summary.incompleteExpectedMediaCount, 1);
  });

  it("does not attach a historical video to a reused scene id with a different script", () => {
    const currentScript = "Guion vigente";
    const historicalScript = "Guion anterior";
    const selected = selectRecoverableHistoricalSceneJobsForClips(
      [{ id: "scene-1", order: 1, script_text: currentScript, status: "DRAFT" }],
      [{
        artifact_id: "artifact-1",
        id: "job-old",
        input_snapshot: {
          clip_id: "scene-1",
          script_hash: createHash("sha256").update(historicalScript).digest("hex"),
        },
        material_component_id: "component-1",
        organization_id: "organization-1",
        provider_job_id: "heygen-video-old",
        status: PRODUCTION_JOB_STATUSES.SUCCEEDED,
      }],
    );

    assert.equal(selected.size, 0);
  });

  it("remaps a historical job when its script hash uniquely moved to another scene id", () => {
    const script = "Guion que conserva identidad";
    const job = {
      artifact_id: "artifact-1",
      id: "job-moved",
      input_snapshot: {
        clip_id: "scene-9",
        script_hash: createHash("sha256").update(script).digest("hex"),
      },
      material_component_id: "component-1",
      organization_id: "organization-1",
      provider_job_id: "heygen-video-moved",
      status: PRODUCTION_JOB_STATUSES.SUCCEEDED,
    };
    const selected = selectRecoverableHistoricalSceneJobsForClips(
      [
        { id: "scene-1", order: 1, script_text: "Otro guion", status: "DRAFT" },
        { id: "scene-2", order: 2, script_text: script, status: "DRAFT" },
      ],
      [job],
    );

    assert.equal(selected.get("scene-2")?.id, "job-moved");
  });

  it("keeps a failed voice job eligible only for non-generating historical recovery", () => {
    const clips = [{
      id: "scene-1",
      order: 1,
      script_text: "Narración vigente",
      status: "DRAFT" as const,
    }];
    const jobs = [{
      artifact_id: "artifact-1",
      id: "voice-job-1",
      input_snapshot: {
        clip_id: "scene-1",
        script_hash: createHash("sha256").update("Narración vigente").digest("hex"),
      },
      job_type: "HEYGEN_VOICEOVER",
      status: "FAILED",
    }];

    const selected = selectRecoverableHistoricalSceneJobsForClips(clips, jobs);

    assert.equal(selected.get("scene-1")?.id, "voice-job-1");
  });

  it("uses the separated voice URL as the timing source for every avatar clip", () => {
    const payload = buildHeygenCreateClipPayload({
      audioUrl: "https://files.heygen.ai/voice-scene-1.mp3",
      avatarId: "avatar-look-1",
      clip: {
        id: "scene-1",
        order: 1,
        script_text: "Narracion independiente por escena.",
        status: "DRAFT",
      },
      componentId: "component-1",
      options: {
        aspectRatio: "16:9",
        caption: false,
        clipIds: ["scene-1"],
        clips: [],
        componentId: "component-1",
        engine: "avatar_iv",
        generationTarget: "avatar",
        outputFormat: "webm",
        resolution: "1080p",
        speed: 1,
      },
    });

    assert.equal(payload.audio_url, "https://files.heygen.ai/voice-scene-1.mp3");
    assert.equal(payload.script, undefined);
    assert.equal(payload.voice_id, undefined);
    assert.equal(payload.output_format, "webm");
    assert.equal(payload.remove_background, true);
    assert.equal(payload.background, undefined);
  });

  it("blocks a configured background or confirmed incompatibility for WebM, preserving legacy unknowns", () => {
    assert.match(getHeygenTransparencyError({ outputFormat: "webm", background: { value: "#ffffff" } }) ?? "", /Quita el fondo/);
    assert.match(getHeygenTransparencyError({
      outputFormat: "webm",
      metadata: { supports_matting: false, synced_fields: ["matting_enabled"] },
    }) ?? "", /no admite separación/);
    assert.equal(getHeygenTransparencyError({
      outputFormat: "webm",
      metadata: { supports_matting: false, synced_fields: ["id"] },
    }), null);
    assert.equal(getHeygenTransparencyError({
      outputFormat: "mp4",
      metadata: { supports_matting: false },
      background: { value: "#ffffff" },
    }), null);
  });

  it("marks a voice clip stale when its scene script changes", () => {
    const originalHash = createHash("sha256").update("Guion original").digest("hex");
    const reconciled = reconcileVoiceClips(
      [{
        clip_id: "scene-1",
        id: "voice-scene-1",
        order: 1,
        public_url: "https://cdn.example.com/voice.mp3",
        script_hash: originalHash,
        status: "COMPLETED",
        storage_path: "production-assets/voice.mp3",
      }],
      [{
        id: "scene-1",
        order: 1,
        script_text: "Guion actualizado",
        status: "DRAFT",
      }],
    );

    assert.equal(reconciled[0]?.status, "STALE");
  });

  it("reuses a current independent scene voice when submitting its avatar clip", () => {
    const scriptHash = createHash("sha256").update("Guion vigente").digest("hex");
    const reusableVoice = getReusableSceneVoiceAsset({
      asset_id: "6ae2d2dc-667d-4200-8e0d-0b49f051cf85",
      clip_id: "scene-1",
      duration: 4.2,
      id: "voice-scene-1",
      order: 1,
      public_url: "https://cdn.example.com/voice.mp3",
      script_hash: scriptHash,
      status: "COMPLETED",
      storage_path: "production-assets/voice.mp3",
    }, scriptHash);

    assert.equal(reusableVoice?.publicUrl, "https://cdn.example.com/voice.mp3");
    assert.equal(reusableVoice?.id, "6ae2d2dc-667d-4200-8e0d-0b49f051cf85");
    assert.equal(getReusableSceneVoiceAsset({
      clip_id: "scene-1",
      id: "voice-scene-1",
      order: 1,
      public_url: "https://cdn.example.com/old-voice.mp3",
      script_hash: "outdated",
      status: "COMPLETED",
      storage_path: "production-assets/old-voice.mp3",
    }, scriptHash), null);
  });

  it("preserves manual clips and hidden deleted storyboard clips", () => {
    const service = new HeygenScenesService({} as any, {} as any);
    const clips = service.buildSceneClips({
      componentContent: {
        storyboard: [
          {
            narration_text: "Escena base que se mantiene.",
            take_number: 1,
            visual_type: "avatar_focus",
          },
          {
            narration_text: "Escena base eliminada por edicion.",
            take_number: 2,
            visual_type: "avatar_focus",
          },
        ],
      },
      existingClips: [
        {
          deleted: true,
          id: "scene-2",
          order: 2,
          origin: "storyboard",
          script_text: "Escena base eliminada por edicion.",
          status: "DRAFT",
        },
        {
          id: "manual-split",
          order: 3,
          origin: "manual",
          script_text: "Nueva division manual del guion.",
          status: "DRAFT",
        },
      ],
    });

    assert.deepEqual(
      clips.map((clip) => [clip.id, clip.origin, clip.deleted === true]),
      [
        ["scene-1", "storyboard", false],
        ["scene-2", "storyboard", true],
        ["manual-split", "manual", false],
      ],
    );
  });

  it("repairs duplicate scene orders without losing the authored manual position", () => {
    const service = new HeygenScenesService({} as any, {} as any);
    const clips = service.buildSceneClips({
      componentContent: {
        storyboard: [
          { narration_text: "Escena uno.", take_number: 1 },
          { narration_text: "Escena dos.", take_number: 2 },
        ],
      },
      existingClips: [
        { id: "scene-1", order: 1, origin: "storyboard", script_text: "Escena uno.", status: "DRAFT" },
        { id: "manual-between", order: 2, origin: "manual", script_text: "Escena intermedia.", status: "DRAFT" },
        { id: "scene-2", order: 2, origin: "storyboard", script_text: "Escena dos.", status: "DRAFT" },
      ],
    });

    assert.deepEqual(
      clips.map((clip) => [clip.id, clip.order]),
      [
        ["scene-1", 1],
        ["manual-between", 2],
        ["scene-2", 3],
      ],
    );
  });

  it("clears generated avatar and voice assets without deleting the scene", () => {
    const reset = resetGeneratedSceneAssets({
      avatarClips: [
        {
          avatar_preset_id: "avatar-preset-1",
          duration: 33.9,
          external_id: "heygen-video-1",
          file_name: "scene-1.mp4",
          generation_revision: 2,
          has_audio: false,
          id: "scene-1",
          job_id: "job-1",
          order: 1,
          origin: "storyboard",
          provider: "HEYGEN",
          public_url: "https://cdn.example.com/scene-1.mp4",
          script_hash: "script-hash",
          script_text: "Guion que debe conservarse.",
          source_hash: "source-hash",
          status: "COMPLETED",
          storage_path: "heygen/scene-1.mp4",
          voice_preset_id: "voice-preset-1",
          voice_status: "COMPLETED",
          voice_speed: 1.1,
        },
        {
          id: "scene-2",
          order: 2,
          public_url: "https://cdn.example.com/scene-2.mp4",
          script_text: "Otra escena.",
          status: "COMPLETED",
        },
      ],
      clipIds: ["scene-1"],
      voiceClips: [
        {
          clip_id: "scene-1",
          id: "voice-scene-1",
          order: 1,
          public_url: "https://cdn.example.com/scene-1.mp3",
          script_hash: "script-hash",
          status: "COMPLETED",
        },
        {
          clip_id: "scene-2",
          id: "voice-scene-2",
          order: 2,
          public_url: "https://cdn.example.com/scene-2.mp3",
          script_hash: "other-hash",
          status: "COMPLETED",
        },
      ],
    });

    assert.deepEqual(reset.voiceClips.map((clip) => clip.clip_id), ["scene-2"]);
    assert.deepEqual(reset.avatarClips[0], {
      avatar_preset_id: "avatar-preset-1",
      generation_revision: 3,
      id: "scene-1",
      order: 1,
      origin: "storyboard",
      script_text: "Guion que debe conservarse.",
      source_hash: "source-hash",
      status: "DRAFT",
      voice_preset_id: "voice-preset-1",
      voice_speed: 1.1,
      voice_status: "DRAFT",
    });
    assert.equal(reset.avatarClips[1]?.public_url, "https://cdn.example.com/scene-2.mp4");
  });

  it("does not publish provisional voice tracks while an avatar is pending or failed", () => {
    const voiceClip = {
      clip_id: "scene-1",
      id: "voice-scene-1",
      order: 1,
      public_url: "https://cdn.example.com/scene-1.mp3",
      script_hash: "script-hash",
      status: "COMPLETED" as const,
    };
    const promotable = selectPromotableAvatarVoices([
      {
        clipId: "scene-1",
        jobId: "job-pending",
        providerJobId: "provider-pending",
        status: PRODUCTION_JOB_STATUSES.WAITING_PROVIDER,
        voiceClip,
      },
      {
        clipId: "scene-2",
        jobId: "job-failed",
        providerJobId: null,
        status: PRODUCTION_JOB_STATUSES.FAILED,
        voiceClip: { ...voiceClip, clip_id: "scene-2", id: "voice-scene-2" },
      },
      {
        clipId: "scene-3",
        jobId: "job-completed",
        providerJobId: "provider-completed",
        status: PRODUCTION_JOB_STATUSES.SUCCEEDED,
        voiceClip: { ...voiceClip, clip_id: "scene-3", id: "voice-scene-3" },
      },
    ]);

    assert.deepEqual(promotable.map((clip) => clip.clip_id), ["scene-3"]);
  });
});

describe("HeyGen avatar billing preflight", () => {
  it("reads the documented wallet remaining_balance field", () => {
    assert.deepEqual(readHeygenAvailableBalance({
      billingType: "wallet",
      email: null,
      firstName: null,
      lastName: null,
      raw: {},
      subscription: null,
      usageBased: null,
      username: "QA",
      wallet: { currency: "usd", remaining_balance: 0 },
    }), { available: 0, unit: "usd" });
  });

  it("valida el video completo antes de la voz y con la duración real sin volver a cobrar la voz", () => {
    const check = (available: number, duration: number | null) => checkFullVideoBalance({
      account: {
        billingType: "wallet", email: null, firstName: null, lastName: null, raw: {},
        subscription: null, usageBased: null, username: "QA",
        wallet: { currency: "usd", remaining_balance: available },
      },
      engine: "avatar_iv", avatarType: "photo_avatar", speed: 1,
      script: "palabra ".repeat(145), voice: duration ? { durationSeconds: duration } : null,
    });
    assert.match(check(2.60, null) || "", /No se solicitó voz/);
    assert.equal(check(2.60, 60), null);
    assert.match(check(4.05, 449.802) || "", /19.05 USD.*voz está guardada/);
    assert.equal(check(19.05, 449.802), null);
  });

  it("estimates the complete avatar batch before generating provisional audio", () => {
    const budget = estimateHeygenAvatarGenerationBudget({
      account: {
        billingType: "wallet",
        email: null,
        firstName: null,
        lastName: null,
        raw: {},
        subscription: null,
        usageBased: null,
        username: "QA",
        wallet: { currency: "usd", remaining_balance: 1 },
      },
      clips: [{
        id: "scene-1",
        order: 1,
        script_text: Array.from({ length: 145 }, () => "palabra").join(" "),
        status: "DRAFT",
      }],
      engine: "avatar_iv",
      speed: 1,
    });

    assert.equal(budget.estimatedDurationSeconds, 60);
    assert.ok(budget.estimatedCost > 4);
    assert.equal(budget.available, 1);
  });

  it("aplica las tarifas API por motor y tipo de avatar", () => {
    const cases = [
      ["avatar_iv", "photo_avatar", 2.31],
      ["avatar_iv", "digital_twin", 4.83],
      ["avatar_v", "digital_twin", 7.20],
      ["heygen-avatar-6", "digital_twin", 6],
      ["heygen-avatar-6-turbo", "photo_avatar", 3],
    ] as const;
    for (const [engine, avatarType, expected] of cases) {
      const quote = estimateHeygenGenerationQuote({
        engine, avatarType, durationSeconds: 60, includeSpeech: true, scripts: [],
      });
      assert.equal(quote.avatarUsd, expected);
      assert.equal(quote.speechUsd, 0.12);
    }
  });

  it("presupuesta Avatar 6 y Turbo en la unidad del saldo y reutiliza la voz", () => {
    const clip = {
      id: "scene-1", order: 1,
      script_text: Array.from({ length: 145 }, () => "palabra").join(" "),
      status: "DRAFT" as const,
    };
    const account = {
      billingType: "wallet", email: null, firstName: null, lastName: null, raw: {},
      subscription: null, usageBased: null, username: "QA",
      wallet: { currency: "usd", remaining_balance: 5 },
    } as const;
    const voice = {
      id: "voice-1", clip_id: clip.id, order: 1, status: "COMPLETED" as const,
      script_hash: createHash("sha256").update(clip.script_text).digest("hex"),
      public_url: "https://example.com/voz.mp3", storage_path: "voz.mp3", duration: 30,
    };
    const common = { account, clips: [clip], speed: 1 };
    const pro = estimateHeygenAvatarGenerationBudget({ ...common, engine: "heygen-avatar-6" });
    const turbo = estimateHeygenAvatarGenerationBudget({ ...common, engine: "heygen-avatar-6-turbo" });
    assert.equal(pro.estimatedCost, 6.74);
    assert.equal(turbo.estimatedCost, 3.44);
    const reused = estimateHeygenAvatarGenerationBudget({ ...common, engine: "heygen-avatar-6-turbo", voiceClips: [voice] });
    assert.equal(reused.estimatedDurationSeconds, 30);
    assert.equal(reused.estimatedCost, 1.65);
    const credits = estimateHeygenAvatarGenerationBudget({
      ...common,
      account: { ...account, wallet: { currency: "credits", remaining_balance: 100 } },
      engine: "heygen-avatar-6-turbo",
    });
    assert.equal(credits.unit, "credits");
    assert.equal(credits.estimatedCost, 68.2);
  });
});

describe("HeyGen scene generation contract", () => {
  const clips = [
    { expected_media_mode: "avatar" as const, id: "avatar-scene", order: 1, script_text: "Avatar", status: "DRAFT" as const },
    { expected_media_mode: "voice_only" as const, id: "voice-scene", order: 2, script_text: "Voz", status: "DRAFT" as const },
    { expected_media_mode: "none" as const, id: "silent-scene", order: 3, script_text: "", status: "DRAFT" as const },
  ];

  it("allows voice generation for avatar and voice-only scenes", () => {
    assert.deepEqual(
      assertSceneGenerationContract({
        clipIds: ["avatar-scene", "voice-scene"],
        clips,
        generationTarget: "voice_only",
      }).map((clip) => clip.id),
      ["avatar-scene", "voice-scene"],
    );
  });

  it("blocks avatar generation for voice-only or silent scenes", () => {
    assert.throws(
      () => assertSceneGenerationContract({
        clipIds: ["voice-scene", "silent-scene"],
        clips,
        generationTarget: "avatar",
      }),
      /no está configurada para avatar/,
    );
  });

  it("splits a mixed generate-all request without charging avatar for voice-only scenes", () => {
    assert.deepEqual(buildSceneGenerateAllPlan(clips), {
      avatarClipIds: ["avatar-scene"],
      voiceOnlyClipIds: ["voice-scene"],
    });
  });

  it("limits generate-all to the checked mixed scenes", () => {
    assert.deepEqual(buildSceneGenerateAllPlan(clips, ["voice-scene", "silent-scene"]), {
      avatarClipIds: [],
      voiceOnlyClipIds: ["voice-scene"],
    });
  });

  it("quotes mixed scenes using the same split that generate-all submits", () => {
    const minuteScript = Array.from({ length: 145 }, () => "palabra").join(" ");
    const quote = estimateHeygenSceneGenerationQuote({
      avatarType: "digital_twin",
      clips: [
        { expected_media_mode: "avatar" as const, id: "avatar", script_text: minuteScript },
        { expected_media_mode: "voice_only" as const, id: "voice", script_text: minuteScript },
        { expected_media_mode: "none" as const, id: "silent", script_text: "" },
      ],
      engine: "avatar_iv",
      selectedClipIds: ["avatar", "voice", "silent"],
    });

    assert.deepEqual(quote.plan, { avatarClipIds: ["avatar"], voiceOnlyClipIds: ["voice"] });
    assert.equal(quote.avatar.totalUsd, 4.95);
    assert.equal(quote.voiceOnly.totalUsd, 0.12);
    assert.equal(quote.total.totalUsd, 5.07);
    assert.deepEqual(quote.ignoredClipIds, ["silent"]);
  });

  it("blocks a billable scene without a script before it can be queued", () => {
    assert.throws(
      () => assertSceneGenerationContract({
        clipIds: ["empty-avatar"],
        clips: [{ expected_media_mode: "avatar", id: "empty-avatar", order: 4, script_text: "   ", status: "DRAFT" }],
        generationTarget: "avatar",
      }),
      /no contiene texto/,
    );
  });

  it("measures readiness from each persisted media mode", () => {
    const readiness = evaluateProductionItemReadiness({
      assets: {
        avatar_generation_mode: "scene_clips",
        avatar_clips: [
          { expected_media_mode: "voice_only", id: "voice-scene", order: 1, script_hash: "hash-1", script_text: "Voz", status: "DRAFT" },
          { expected_media_mode: "none", id: "silent-scene", order: 2, script_text: "", status: "DRAFT" },
        ],
        voice_clips: [{ clip_id: "voice-scene", id: "voice-1", order: 1, public_url: "https://cdn.example.com/voice.mp3", script_hash: "hash-1", status: "COMPLETED" }],
      },
      requirements: [{ kind: "AVATAR_AND_VOICE", reason: "Narración" }],
    });

    assert.equal(readiness.complete, true);
  });
});

describe("Generación de lecciones largas", () => {
  it("configura y selecciona las 18 pendientes sin repetir medios ni reactivar eliminadas", () => {
    const scenes = [
      { id: "1", expected_media_mode: "voice_only" as const },
      { id: "2", expected_media_mode: "avatar" as const },
      ...Array.from({ length: 18 }, (_, index) => ({ id: String(index + 3) })),
      { id: "21", deleted: true },
      { id: "22", expected_media_mode: "none" as const },
    ];
    const { clips, ids } = configurePendingScenes(scenes, "avatar");
    assert.equal(ids.length, 18);
    assert.deepEqual(buildSceneGenerateAllPlan(clips, ids), { avatarClipIds: ids, voiceOnlyClipIds: [] });
    assert.deepEqual(clips.slice(0, 2), scenes.slice(0, 2));
    assert.deepEqual(clips.slice(-2), scenes.slice(-2));
  });

  it("conserva la narración de 6137 caracteres y acota cada solicitud", () => {
    const text = "a".repeat(3400) + ". " + "b".repeat(2735);
    const parts = splitHeygenNarration(text);
    assert.ok(parts.length > 2);
    assert.ok(parts.every((part) => part.length <= 750));
    assert.equal(parts.join("").replaceAll(" ", ""), text.replaceAll(" ", ""));
    const legacy = splitHeygenNarration(text, { parts: [{}] });
    assert.equal(legacy[0], "a".repeat(3400) + ".");
    assert.ok(legacy.slice(1).every((part) => part.length <= 750));
    assert.deepEqual(splitHeygenNarration(text, { legacy_count: 1, parts: [{}, {}] }), legacy);
    assert.deepEqual(splitHeygenNarration(text, { legacy_count: 0, parts: [{}] }), parts);
    assert.deepEqual(splitHeygenNarration("a".repeat(900), { audio_url: "guardado" }), ["a".repeat(900)]);
  });

  it("localiza el ejecutable del compositor mediante una ruta absoluta en CommonJS", () => {
    const binary = resolveHeygenFfmpeg();
    assert.ok(isAbsolute(binary));
    assert.match(binary, /[\\/]@remotion[\\/]compositor-[^\\/]+[\\/]ffmpeg(?:\.exe)?$/);
  });

  it("concatena con FFmpeg dos pistas PCM en orden en un único WAV", async () => {
    const wav = Buffer.alloc(44 + 4800);
    wav.write("RIFF");
    wav.writeUInt32LE(wav.length - 8, 4);
    wav.write("WAVEfmt ", 8);
    wav.writeUInt32LE(16, 16);
    wav.writeUInt16LE(1, 20);
    wav.writeUInt16LE(1, 22);
    wav.writeUInt32LE(24000, 24);
    wav.writeUInt32LE(48000, 28);
    wav.writeUInt16LE(2, 32);
    wav.writeUInt16LE(16, 34);
    wav.write("data", 36);
    wav.writeUInt32LE(4800, 40);
    const joined = await joinHeygenSpeech(2, async (index) => ({
      extension: "wav", buffer: Buffer.from(wav).fill(index + 1, 44),
    }));
    const start = joined.indexOf("data", 12) + 8;
    assert.deepEqual(joined.subarray(start), Buffer.concat([Buffer.alloc(4800, 1), Buffer.alloc(4800, 2)]));
  });
});

describe("Actualización de escenas sin reiniciar la edición", () => {
  const failed = { id: "a", status: "FAILED", job_id: "j", script_text: "nuevo" };
  it("comprueba una vez el audio de un fallo y sigue esperando otros trabajos", () => {
    const voices = [{ clip_id: "a" }];
    const plan = scenePollPlan([failed], voices, new Set());
    assert.deepEqual(plan?.failures, ["j"]);
    const checked = new Set(plan?.failures);
    assert.equal(scenePollPlan([failed], voices, checked), null);
    const pending = { id: "b", status: "WAITING_PROVIDER", job_id: "otro" };
    assert.equal(scenePollPlan([failed, pending], voices, checked)?.delay, 8000);
  });

  it("mantiene los cambios locales y descarta resultados de otro trabajo", () => {
    const draft = { ...failed, id: "insertado", status: "DRAFT" };
    const remote = { ...failed, status: "COMPLETED", script_text: "anterior" };
    assert.deepEqual(mergeSceneStatuses([draft, failed], [remote]), [draft, { ...failed, status: "COMPLETED" }]);
    assert.deepEqual(mergeSceneStatuses([failed], [{ ...remote, job_id: "viejo" }]), [failed]);
  });
});
