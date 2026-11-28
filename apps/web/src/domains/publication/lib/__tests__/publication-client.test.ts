import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LessonVideoData, PublicationVideoLesson } from "../../types/publication.types";
import { savePublicationDraftRequestSchema } from "../../publication.schemas";
import {
  isDirectVideoUrl,
  reconcileSelectedLessonIds,
  shouldRestoreDraftVideoMapping,
} from "../publication-video-reconciliation";

const lesson: PublicationVideoLesson = {
  auto_duration: 0,
  auto_video_url: "",
  id: "lesson-1",
  module_title: "Module",
  title: "Lesson",
};

describe("publication video reconciliation", () => {
  it("reconoce un MP4 de Storage al pegar el enlace en el campo de video", () => {
    assert.equal(isDirectVideoUrl("https://storage.example/renders/video.mp4?token=example"), true);
    assert.equal(isDirectVideoUrl("video-id"), false);
    assert.equal(isDirectVideoUrl("javascript:video.mp4"), false);
  });

  it("removes an internal draft mapping when Production no longer has a video", () => {
    assert.equal(shouldRestoreDraftVideoMapping({
      duration: 10,
      lesson_id: lesson.id,
      lesson_title: lesson.title,
      module_title: lesson.module_title,
      video_id: "https://storage.example/deleted.mp4",
      video_provider: "direct",
    }), false);
  });

  it("preserves external user mappings and drops invalid selections", () => {
    const externalMapping: LessonVideoData = {
      duration: 30,
      lesson_id: lesson.id,
      lesson_title: lesson.title,
      module_title: lesson.module_title,
      video_id: "external-id",
      video_provider: "youtube",
    };
    const mappings = { [lesson.id]: externalMapping };
    const selected = reconcileSelectedLessonIds({
      lessons: [lesson],
      mappings,
      selectedLessonIds: [lesson.id, "deleted-lesson"],
    });

    assert.equal(shouldRestoreDraftVideoMapping(externalMapping), true);
    assert.deepEqual(selected, [lesson.id]);
  });

  it("guarda un MP4 manual aunque otras lecciones y los metadatos estén pendientes", () => {
    const blankLesson = { ...lesson, id: "lesson-2" };
    const mapping: LessonVideoData = {
      lesson_id: lesson.id, lesson_title: lesson.title, module_title: lesson.module_title,
      video_id: "https://storage.example/video.mp4", video_provider: "direct",
      duration: 0, origin: "manual",
    };
    const draft = {
      artifactId: "00000000-0000-4000-8000-000000000001",
      data: {
        category: "ia", level: "beginner", instructor_email: "", slug: "", price: 0,
        thumbnail_url: "", status: "DRAFT", selected_lessons: [lesson.id],
        lesson_videos: { [lesson.id]: mapping, [blankLesson.id]: { ...mapping, lesson_id: blankLesson.id, video_id: "" } },
      },
    };
    const stored = savePublicationDraftRequestSchema.parse(JSON.parse(JSON.stringify(draft))).data;
    assert.deepEqual(stored.lesson_videos, { [lesson.id]: mapping });
    assert.equal(shouldRestoreDraftVideoMapping(stored.lesson_videos[lesson.id]), true);
    assert.deepEqual(reconcileSelectedLessonIds({
      lessons: [lesson, blankLesson],
      mappings: stored.lesson_videos,
      selectedLessonIds: stored.selected_lessons!,
    }), [lesson.id]);
    assert.equal(savePublicationDraftRequestSchema.safeParse({
      ...draft, data: { ...draft.data, status: "READY" },
    }).success, false);
  });

  it("deja que Producción renueve su enlace cuando desaparece del montaje", () => {
    assert.equal(shouldRestoreDraftVideoMapping({
      lesson_id: lesson.id, lesson_title: lesson.title, module_title: lesson.module_title,
      video_id: "https://storage.example/deleted.mp4", video_provider: "direct",
      duration: 10, origin: "production",
    }), false);
  });
});
