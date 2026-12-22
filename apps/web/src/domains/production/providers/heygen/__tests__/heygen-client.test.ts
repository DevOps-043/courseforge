import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { HeygenApiError, HeygenClient } from "../heygen.client";
import { buildResolutionRejectionHint } from "../heygen-request-constraints";
import {
  heygenGenerateClipsRequestSchema,
  heygenGenerateVideoRequestSchema,
  heygenGenerateVoiceoverRequestSchema,
  heygenJobStatusResponseSchema,
} from "../heygen.validators";
import { readApiResponse } from "../../../../../lib/client/api-response";
import { estimateHeygenCost } from "../heygen-cost.service";
import { heygenPlatformActionSchema } from "../heygen-platform.validators";

describe("HeyGen separated track client", () => {
  it("mantiene Avatar IV por defecto y envía el motor Avatar 6 seleccionado", async () => {
    const componentId = "550e8400-e29b-41d4-a716-446655440000";
    assert.equal(heygenGenerateVideoRequestSchema.parse({ componentId }).engine, "avatar_iv");
    const sent: string[] = [];
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (url, init) => {
        assert.equal(String(url), "https://api.heygen.com/v3/videos");
        const body = JSON.parse(String(init?.body));
        assert.equal(body.resolution, "1080p");
        sent.push(body.engine.type);
        return Response.json({ data: { video_id: "test-video" } });
      },
    });
    for (const engine of ["heygen-avatar-6", "heygen-avatar-6-turbo"]) {
      const options = heygenGenerateVideoRequestSchema.parse({ componentId, engine });
      assert.equal(heygenGenerateVideoRequestSchema.safeParse({ componentId, engine, resolution: "4k" }).success, false);
      await client.createAvatarVideo({
        aspect_ratio: options.aspectRatio,
        avatar_id: "test-avatar",
        audio_url: "https://example.com/audio.mp3",
        engine: { type: options.engine },
        output_format: options.outputFormat,
        resolution: options.resolution,
        title: "Prueba de motor",
        type: "avatar",
      }, options.engine);
    }
    assert.deepEqual(sent, ["heygen-avatar-6", "heygen-avatar-6-turbo"]);
  });

  it("paginates public and private avatars and preserves ownership", async () => {
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (input) => {
        const url = String(input);
        const ownership = url.includes("ownership=private") ? "private" : "public";
        return Response.json({ data: [{ id: `${ownership}-avatar`, name: ownership }], has_more: false });
      },
    });
    const result = await client.listAllAvatarLooks();
    assert.deepEqual(result.data.map((item) => [item.id, item.ownership]), [
      ["public-avatar", "public"],
      ["private-avatar", "private"],
    ]);
  });

  it("builds an authoritative snapshot from private account catalogs only", async () => {
    const requested: string[] = [];
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (input) => {
        requested.push(String(input));
        return Response.json({ data: [{ id: "private-item" }], has_more: false });
      },
    });

    const [avatars, voices] = await Promise.all([
      client.listAllPrivateAvatarLooks(),
      client.listAllPrivateVoices(),
    ]);

    assert.equal(avatars.data[0]?.ownership, "private");
    assert.equal(voices.data[0]?.type, "private");
    assert.ok(requested.every((url) => url.includes("private")));
    assert.ok(requested.every((url) => !url.includes("public")));
  });

  it("paginates public and private Starfish voices without duplicates", async () => {
    const requested: string[] = [];
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (input) => {
        const url = String(input); requested.push(url);
        const isPrivate = url.includes("type=private");
        const isSecond = url.includes("token=next");
        return Response.json({
          data: [{ id: isSecond ? `${isPrivate ? "private" : "public"}-2` : "shared" }],
          has_more: !isSecond,
          next_token: isSecond ? null : "next",
        });
      },
    });
    const result = await client.listAllVoices();
    assert.equal(result.data.length, 3);
    assert.ok(requested.some((url) => url.includes("type=public")));
    assert.ok(requested.some((url) => url.includes("type=private")));
  });

  it("paginates the remote video catalog used to repair orphaned jobs", async () => {
    const requested: string[] = [];
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (input) => {
        const url = String(input);
        requested.push(url);
        const secondPage = url.includes("token=next-page");
        return Response.json({
          data: [{
            created_at: secondPage ? 2 : 1,
            status: "completed",
            title: secondPage ? "Second" : "First",
            video_id: secondPage ? "video-2" : "video-1",
          }],
          has_more: !secondPage,
          next_token: secondPage ? null : "next-page",
        });
      },
    });

    const result = await client.listAllVideos();

    assert.deepEqual(result.data.map((video) => video.videoId), ["video-1", "video-2"]);
    assert.ok(requested[0]?.includes("/v3/videos?"));
    assert.ok(requested[1]?.includes("token=next-page"));
  });

  it("validates audio-only translation and estimates its public rate", () => {
    const action = heygenPlatformActionSchema.parse({
      action: "translate_video",
      durationSeconds: 120,
      mode: "speed",
      outputLanguages: ["Spanish (Mexico)", "English"],
      translateAudioOnly: true,
      video: { type: "asset_id", asset_id: "asset-video" },
    });
    if (action.action !== "translate_video") throw new Error("Unexpected action type.");
    assert.equal(action.translateAudioOnly, true);
    assert.equal(estimateHeygenCost({
      durationSeconds: action.durationSeconds,
      itemCount: action.outputLanguages.length,
      mode: action.mode,
      operation: "VIDEO_TRANSLATION",
    }), 7.992);
  });

  it("lists only voices compatible with the TTS engine used for separated tracks", async () => {
    let capturedUrl = "";
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (input) => {
        capturedUrl = String(input);
        return Response.json({ data: [] });
      },
    });

    await client.listVoices();

    assert.match(capturedUrl, /engine=starfish/);
  });

  it("generates speech and preserves word-level synchronization metadata", async () => {
    let capturedUrl = "";
    let capturedBody: Record<string, unknown> | null = null;
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (input, init) => {
        capturedUrl = String(input);
        capturedBody = JSON.parse(String(init?.body));
        return Response.json({
          data: {
            audio_url: "https://resource2.heygen.ai/text_to_speech/voice.wav",
            duration: 2.75,
            request_id: "speech-request-1",
            word_timestamps: [
              { word: "Hola", start: 0.1, end: 0.4 },
              { word: "mundo", start: 0.5, end: 0.9 },
            ],
          },
        });
      },
    });

    const result = await client.generateSpeech({
      speed: 1,
      text: "Hola mundo",
      voice_id: "voice-1",
    });

    assert.equal(capturedUrl, "https://api.heygen.com/v3/voices/speech");
    assert.deepEqual(capturedBody, {
      engine: "starfish",
      speed: 1,
      text: "Hola mundo",
      voice_id: "voice-1",
    });
    assert.equal(result.durationSeconds, 2.75);
    assert.equal(result.requestId, "speech-request-1");
    assert.equal(result.wordTimestamps[1]?.word, "mundo");
  });

  it("pins speech to the catalog engine even when the voice defaults to ElevenLabs", async () => {
    const requests: Record<string, unknown>[] = [];
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (_input, init) => {
        const body = JSON.parse(String(init?.body));
        requests.push(body);
        if (body.engine !== "starfish" && body.locale) {
          return Response.json({ message: "ElevenLabs speech does not support locale selection." }, { status: 400 });
        }
        return Response.json({ data: { audio_url: "https://files.heygen.ai/voice.wav", duration: 1 } });
      },
    });

    for (const options of [{ locale: "es-MX" }, { language: "es" }, {}]) {
      await client.generateSpeech({ ...options, speed: 1.15, text: "Hola", voice_id: "voice-1" });
    }

    assert.deepEqual(requests, [
      { locale: "es-MX", speed: 1.15, text: "Hola", voice_id: "voice-1", engine: "starfish" },
      { language: "es", speed: 1.15, text: "Hola", voice_id: "voice-1", engine: "starfish" },
      { speed: 1.15, text: "Hola", voice_id: "voice-1", engine: "starfish" },
    ]);
  });

  it("does not retry or switch engines after speech rejection", async () => {
    let attempts = 0;
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async () => {
        attempts += 1;
        return Response.json({ message: "Voice does not support this engine." }, { status: 400 });
      },
    });

    await assert.rejects(
      () => client.generateSpeech({ locale: "es-MX", speed: 1, text: "Hola", voice_id: "voice-1" }),
      (error: unknown) => error instanceof HeygenApiError && error.status === 400,
    );
    assert.equal(attempts, 1);
  });

  it("submits the generated audio URL as the avatar timing source", async () => {
    let capturedBody: Record<string, unknown> | null = null;
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async (_input, init) => {
        capturedBody = JSON.parse(String(init?.body));
        return Response.json({ data: { video_id: "video-1", status: "pending" } });
      },
    });

    await client.createAvatarVideo({
      aspect_ratio: "16:9",
      audio_url: "https://courseforge.example.com/voice.wav",
      avatar_id: "avatar-1",
      output_format: "mp4",
      resolution: "1080p",
      title: "Leccion",
      type: "avatar",
    }, "job-1");

    const submittedBody = capturedBody as Record<string, unknown> | null;
    assert.equal(submittedBody?.audio_url, "https://courseforge.example.com/voice.wav");
    assert.equal("script" in (submittedBody || {}), false);
    assert.equal("voice_id" in (submittedBody || {}), false);
  });

  it("accepts audio-only generation without requiring an avatar", () => {
    const payload = heygenGenerateVoiceoverRequestSchema.parse({
      script: "Narración independiente",
      speed: 1.15,
      voicePresetId: "550e8400-e29b-41d4-a716-446655440000",
    });

    assert.equal(payload.script, "Narración independiente");
    assert.equal(payload.speed, 1.15);
    assert.equal("avatarPresetId" in payload, false);
  });

  it("requires an explicit target for scene generation", () => {
    const result = heygenGenerateClipsRequestSchema.safeParse({
      clipIds: ["scene-1"],
      clips: [{
        expected_media_mode: "voice_only",
        id: "scene-1",
        order: 1,
        script_text: "Narración",
        status: "DRAFT",
      }],
      componentId: "550e8400-e29b-41d4-a716-446655440000",
    });

    assert.equal(result.success, false);
  });

  it("retries an idempotent video submission after a transient provider failure", async () => {
    let attempts = 0;
    const idempotencyKeys: string[] = [];
    const client = new HeygenClient({
      apiKey: "test-key",
      createVideoMaxAttempts: 2,
      createVideoRetryDelayMs: 0,
      fetchImpl: async (_input, init) => {
        attempts += 1;
        idempotencyKeys.push(new Headers(init?.headers).get("Idempotency-Key") || "");
        if (attempts === 1) {
          return Response.json(
            { error: { message: "temporary outage" } },
            { status: 503 },
          );
        }
        return Response.json({ data: { video_id: "video-recovered", status: "pending" } });
      },
    });

    const result = await client.createAvatarVideo({
      aspect_ratio: "16:9",
      audio_url: "https://courseforge.example.com/voice.wav",
      avatar_id: "avatar-1",
      output_format: "mp4",
      resolution: "1080p",
      title: "Leccion",
      type: "avatar",
    }, "job-retry-1");

    assert.equal(result.videoId, "video-recovered");
    assert.equal(attempts, 2);
    assert.deepEqual(idempotencyKeys, ["job-retry-1", "job-retry-1"]);
  });

  it("classifies a client-side abort as an uncertain timeout instead of a provider rejection", async () => {
    const client = new HeygenClient({
      apiKey: "test-key",
      createVideoMaxAttempts: 1,
      timeoutMs: 5,
      fetchImpl: async (_input, init) => new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("aborted", "AbortError"));
        });
      }),
    });

    await assert.rejects(
      () => client.createAvatarVideo({
        aspect_ratio: "16:9",
        audio_url: "https://courseforge.example.com/voice.wav",
        avatar_id: "avatar-1",
        output_format: "mp4",
        resolution: "1080p",
        title: "Leccion",
        type: "avatar",
      }, "job-timeout-1"),
      (error: unknown) => {
        assert.ok(error instanceof HeygenApiError);
        assert.equal(error.status, 408);
        return true;
      },
    );
  });

  it("rejects provider JSON that exceeds the shared response budget", async () => {
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async () => Response.json({
        data: [{ id: "voice-1", payload: "x".repeat(4 * 1024 * 1024) }],
      }),
    });

    await assert.rejects(() => client.listVoices(), /excede el limite/);
  });

  it("bounds oversized provider errors without exposing their body", async () => {
    const client = new HeygenClient({
      apiKey: "test-key",
      fetchImpl: async () => new Response("secret-".repeat(6_000), { status: 502 }),
    });

    await assert.rejects(
      () => client.listVoices(),
      (error: unknown) => {
        assert.ok(error instanceof HeygenApiError);
        assert.equal(error.status, 502);
        assert.doesNotMatch(error.message, /secret/);
        return true;
      },
    );
  });

  it("only suggests lowering resolution when the provider actually mentions that restriction", () => {
    const genericHint = buildResolutionRejectionHint("1080p", {
      message: "temporary upstream error",
    });
    const resolutionHint = buildResolutionRejectionHint("1080p", {
      message: "resolution not available on current plan",
    });

    assert.doesNotMatch(genericHint, /720p/);
    assert.match(resolutionHint, /720p/);
    assert.match(resolutionHint, /1080p/);
  });

  it("turns an HTML gateway timeout into a useful API message", async () => {
    const response = new Response("<HTML><title>Gateway timeout</title></HTML>", {
      status: 504,
      headers: { "Content-Type": "text/html" },
    });

    await assert.rejects(
      () => readApiResponse(response),
      (error: unknown) => {
        assert.ok(error instanceof Error);
        assert.match(error.message, /excedio el tiempo de la API/);
        assert.doesNotMatch(error.message, /Unexpected token/);
        return true;
      },
    );
  });

  it("keeps provider failure details in the job status contract", () => {
    const parsed = heygenJobStatusResponseSchema.parse({
      asset: null,
      jobId: "1a2c324b-63f3-44c8-aa38-02d0e5043281",
      providerErrorCode: "MOVIO_PAYMENT_INSUFFICIENT_CREDIT",
      providerErrorMessage: "Insufficient credit.",
      providerJobId: "70ca554eb07f41bebb6c00e7c5fd768e",
      scriptHash: null,
      status: "FAILED",
      voiceAsset: null,
    });

    assert.equal(parsed.providerErrorCode, "MOVIO_PAYMENT_INSUFFICIENT_CREDIT");
    assert.equal(parsed.providerErrorMessage, "Insufficient credit.");
  });
});
