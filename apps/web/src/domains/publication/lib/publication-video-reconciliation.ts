import type {
  LessonVideoData,
  PublicationVideoLesson,
} from "../types/publication.types";

/** Conserva las asignaciones manuales y deja que Producción renueve sus propias referencias. */
export function shouldRestoreDraftVideoMapping(mapping?: LessonVideoData) {
  if (mapping?.origin) return mapping.origin === "manual";
  return Boolean(mapping && mapping.video_provider !== "direct");
}

export function isDirectVideoUrl(value: string) {
  try {
    const url = new URL(value);
    return (url.protocol === "https:" || url.protocol === "http:") &&
      !url.username && !url.password && /\.(?:mp4|webm)$/i.test(url.pathname);
  } catch {
    return false;
  }
}

/** Removes deleted lessons and lessons whose current mapping no longer has video. */
export function reconcileSelectedLessonIds(params: {
  lessons: PublicationVideoLesson[];
  mappings: Record<string, LessonVideoData>;
  selectedLessonIds: string[];
}) {
  const currentLessonIds = new Set(params.lessons.map((lesson) => lesson.id));
  return params.selectedLessonIds.filter(
    (lessonId) => currentLessonIds.has(lessonId) && Boolean(params.mappings[lessonId]?.video_id),
  );
}
