import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { resolve } from "node:path";
import { describe, it } from "node:test";
import {
  assertSafeHeygenVideoUrl,
  HeygenTransparentVideoFormatError,
  HeygenVideoImportService,
  normalizeVideoContentType,
} from "../heygen-video-import.service";
import type { HeygenSupabaseClient } from "../heygen.types";
import { hasVisibleWebmTransparency } from "../heygen-webm-alpha.server";
import {
  assertSafeHeygenAudioUrl,
  parseHeygenSpeechCheckpoint,
} from "../heygen-audio-import.service";

describe("HeyGen video import safety", () => {
  const alphaFixture = (name: string) => readFile(resolve(
    __dirname,
    "../../../../../../..",
    "src/domains/production/providers/heygen/__tests__/fixtures",
    name,
  ));
  it("allows HTTPS URLs from HeyGen-owned hosts", () => {
    assert.doesNotThrow(() =>
      assertSafeHeygenVideoUrl("https://files2.heygen.ai/videos/example.mp4"),
    );
    assert.doesNotThrow(() =>
      assertSafeHeygenVideoUrl("https://cdn.heygen.com/videos/example.webm"),
    );
  });

  it("rejects non-HTTPS and non-HeyGen hosts", () => {
    assert.throws(
      () => assertSafeHeygenVideoUrl("http://files2.heygen.ai/video.mp4"),
      /HTTPS/,
    );
    assert.throws(
      () => assertSafeHeygenVideoUrl("https://example.com/video.mp4"),
      /host permitido/,
    );
  });

  it("normalizes the binary MIME returned by files2.heygen.ai", () => {
    assert.equal(
      normalizeVideoContentType(
        "binary/octet-stream",
        "https://files2.heygen.ai/videos/example.mp4",
      ),
      "video/mp4",
    );
    assert.equal(
      normalizeVideoContentType(
        "binary/octet-stream; charset=binary",
        "https://files2.heygen.ai/videos/example.webm",
      ),
      "video/webm",
    );
  });

  it("continues rejecting non-video MIME types", () => {
    assert.throws(
      () => normalizeVideoContentType(
        "text/html",
        "https://files2.heygen.ai/videos/example.mp4",
      ),
      /MIME type no permitido/,
    );
  });

  it("fails both avatar jobs before storage if an opaque MP4 is returned as WebM", async () => {
    const updates: Record<string, unknown>[] = [];
    const assetsQuery = {
      select: () => assetsQuery,
      eq: () => assetsQuery,
      neq: () => assetsQuery,
      order: () => assetsQuery,
      limit: () => assetsQuery,
      maybeSingle: async () => ({ data: null, error: null }),
    };
    const supabase = {
      from(table: string) {
        if (table === "production_assets") return assetsQuery;
        assert.equal(table, "production_jobs");
        return {
          update: (patch: Record<string, unknown>) => ({
            eq: async () => {
              updates.push(patch);
              return { error: null };
            },
          }),
        };
      },
    } as unknown as HeygenSupabaseClient;
    let responseBytes = new Uint8Array([0, 0, 0, 24, 102, 116, 121, 112]);
    const service = new HeygenVideoImportService(supabase, async () =>
      new Response(responseBytes, {
        headers: { "content-type": "video/webm" },
      }),
    );
    const params = {
      job: { artifact_id: "artifact", id: "job", input_snapshot: { output_format: "webm" }, status: "WAITING_PROVIDER" },
      video: { raw: {}, status: "completed", videoId: "video", videoUrl: "https://files2.heygen.ai/avatar.webm" },
    };
    await assert.rejects(service.importCompletedVideo({ ...params, autoPromote: true }), HeygenTransparentVideoFormatError);
    await assert.rejects(service.importCompletedClipVideo(params), HeygenTransparentVideoFormatError);
    responseBytes = new Uint8Array(await alphaFixture("opaque-vp9.webm"));
    await assert.rejects(service.importCompletedVideo({ ...params, autoPromote: true }), /no tiene píxeles transparentes/);
    await assert.rejects(service.importCompletedClipVideo(params), /no tiene píxeles transparentes/);
    assert.deepEqual(updates.map((patch) => patch.status), ["FAILED", "FAILED", "FAILED", "FAILED"]);
  });

  it("accepts a VP9 WebM with decoded transparent pixels", async () => {
    assert.equal(await hasVisibleWebmTransparency(await alphaFixture("transparent-vp9.webm")), true);
  });
});

describe("HeyGen separated voice import safety", () => {
  it("restores only valid fields from a generated-speech checkpoint", () => {
    assert.deepEqual(parseHeygenSpeechCheckpoint({
      speech_checkpoint: {
        audio_url: "https://resource.heygen.ai/voice.mp3",
        duration_seconds: 4.25,
        provider_request_id: "request-1",
        word_timestamps: [{ end: 0.5, start: 0.1, word: "Hola" }, { invalid: true }],
      },
    }), {
      audioUrl: "https://resource.heygen.ai/voice.mp3",
      durationSeconds: 4.25,
      raw: { recovered_from_checkpoint: true },
      requestId: "request-1",
      wordTimestamps: [{ end: 0.5, start: 0.1, word: "Hola" }],
    });
    assert.equal(parseHeygenSpeechCheckpoint({ speech_checkpoint: {} }), null);
  });

  it("allows only HTTPS audio from explicitly trusted HeyGen hosts", () => {
    assert.doesNotThrow(() =>
      assertSafeHeygenAudioUrl("https://resource2.heygen.ai/text_to_speech/voice.wav"),
    );
    assert.throws(
      () => assertSafeHeygenAudioUrl("https://example.com/voice.mp3"),
      /host permitido/,
    );
    assert.throws(
      () => assertSafeHeygenAudioUrl("http://resource.heygen.ai/voice.mp3"),
      /HTTPS/,
    );
  });
});
