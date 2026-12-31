import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { hasVideoComponent, sortLessonsNaturally } from "./lib/publication-payload-builders";
import { selectLatestComponentsByType } from "../materials/lib/material-component-versions";
import { HyperframesFinalVideoService, mergeDurableFinalVideoIntoAssets } from "../production/hyperframes/hyperframes-final-video.service";
import type { PublicationComponent, PublicationDataResult, PublicationLesson, PublicationRequestRecord, PublicationVideoLesson } from "./types/publication.types";
import { readAcademyScope } from "../course-delivery/services/academy-scope.server";
import { academyLessonId } from "../course-delivery/lib/academy-scope";

interface RawMaterialLessonRow {
    lesson_id: string;
    lesson_title: string;
    module_title: string;
    oa_text?: string | null;
    expected_components?: string[] | null;
    material_components?: PublicationComponent[] | null;
}

interface RawArtifactRow {
    id: string;
    idea_central: string;
    descripcion: unknown;
    organization_id: string;
}

export interface PublicationDraftSnapshot extends PublicationRequestRecord {
    draft_revision: number;
    hybrid_publication_revision: number;
    updated_at: string;
}

type PublicationDataSnapshot = Omit<PublicationDataResult, 'request'> & { request: PublicationDraftSnapshot | null };
type RawPublicationDraft = Omit<PublicationDraftSnapshot, 'draft_revision' | 'hybrid_publication_revision'> & {
    draft_revision: number | string;
    hybrid_publication_revision: number | string;
};

function readRevision(value: unknown) {
    const revision = typeof value === 'string' && /^\d+$/.test(value) ? Number(value) : value;
    if (typeof revision !== 'number' || !Number.isSafeInteger(revision) || revision < 0) {
        throw new Error('No se pudo comprobar la revisión del borrador de publicación.');
    }
    return revision;
}

function isRecord(value: unknown): value is Record<string, unknown> {
    return typeof value === 'object' && value !== null;
}

async function hydrateLessonsFromDurableFinalVideos(
    admin: SupabaseClient,
    lessons: RawMaterialLessonRow[],
    organizationId: string,
): Promise<RawMaterialLessonRow[]> {
    const componentIds = lessons.flatMap((lesson) =>
        (lesson.material_components || []).flatMap((component) =>
            component.id ? [component.id] : [],
        ),
    );
    if (componentIds.length === 0) return lessons;

    const videosByComponent = await new HyperframesFinalVideoService(admin)
        .findLatestByComponentIds({ componentIds, organizationId });
    if (videosByComponent.size === 0) return lessons;

    return lessons.map((lesson) => ({
        ...lesson,
        material_components: (lesson.material_components || []).map((component) => ({
            ...component,
            assets: component.id
                ? mergeDurableFinalVideoIntoAssets(
                    component.assets,
                    videosByComponent.get(component.id),
                )
                : component.assets,
        })),
    }));
}


function extractVideoMetadata(
    components: PublicationComponent[] | null | undefined,
) {
    let videoUrl = '';
    let videoDuration = 0;

    const activeComponents = selectLatestComponentsByType(components);

    if (activeComponents.length === 0) {
        return { videoUrl, videoDuration };
    }

    const videoComponent = activeComponents.find(
        (component) =>
            component.assets?.final_video_url ||
            component.assets?.video_url ||
            component.type.includes('VIDEO'),
    );

    if (!videoComponent) {
        return { videoUrl, videoDuration };
    }

    videoUrl =
        videoComponent.assets?.final_video_url ||
        videoComponent.assets?.video_url ||
        '';
    videoDuration = Number(videoComponent.assets?.video_duration) || 0;

    const content = isRecord(videoComponent.content)
        ? videoComponent.content
        : null;
    const script = content && isRecord(content.script) ? content.script : null;
    const sections = script && Array.isArray(script.sections) ? script.sections : [];

    if (videoDuration === 0 && sections.length > 0) {
        videoDuration = sections.reduce((total, section) => {
            if (!isRecord(section)) {
                return total;
            }
            return total + (Number(section.duration_seconds) || 0);
        }, 0);
    }

    if (videoDuration === 0 && typeof content?.duration_estimate_minutes === 'number') {
        videoDuration = Math.round(content.duration_estimate_minutes * 60);
    }

    return { videoUrl, videoDuration };
}

function mapLessonToPublicationLesson(
    lesson: RawMaterialLessonRow,
): PublicationLesson {
    const components = selectLatestComponentsByType(
        lesson.material_components || [],
        lesson.expected_components,
    );
    const { videoUrl, videoDuration } = extractVideoMetadata(components);

    return {
        id: lesson.lesson_id,
        title: lesson.lesson_title,
        module_title: lesson.module_title,
        auto_video_url: videoUrl,
        auto_duration: videoDuration,
        summary: lesson.oa_text || '',
        components,
    };
}

function mapLessonToVideoLesson(
    lesson: RawMaterialLessonRow,
): PublicationVideoLesson {
    const { videoUrl, videoDuration } = extractVideoMetadata(
        selectLatestComponentsByType(lesson.material_components || [], lesson.expected_components),
    );

    return {
        id: lesson.lesson_id,
        title: lesson.lesson_title,
        module_title: lesson.module_title,
        auto_video_url: videoUrl,
        auto_duration: videoDuration,
    };
}

/** Lee únicamente después de comprobar el artefacto en la organización autorizada. */
export async function readPublicationData(
    admin: SupabaseClient,
    artifactId: string,
    organizationId: string,
): Promise<PublicationDataSnapshot> {
    const { data: artifact, error: artifactError } = await admin
        .from('artifacts')
        .select('id, idea_central, generation_metadata, descripcion, organization_id')
        .eq('id', artifactId)
        .eq('organization_id', organizationId)
        .single<RawArtifactRow>();

    if (artifactError || !artifact || artifact.organization_id !== organizationId) {
        throw new Error('Artefacto no encontrado para esta empresa.');
    }

    const { data: materials } = await admin
        .from('materials')
        .select('id, package')
        .eq('artifact_id', artifactId)
        .maybeSingle();

    let lessons: PublicationLesson[] = [];
    const academy = await readAcademyScope(admin, artifactId, artifact.organization_id);

    if (materials?.id) {
        const { data: rawLessons } = await admin
            .from('material_lessons')
            .select(`
                lesson_id,
                lesson_title,
                module_title,
                oa_text,
                expected_components,
                material_components(
                    id,
                    type,
                    iteration_number,
                    assets,
                    content
                )
            `)
            .eq('materials_id', materials.id);

        const hydratedLessons = await hydrateLessonsFromDurableFinalVideos(
            admin,
            ((rawLessons || []) as RawMaterialLessonRow[]).filter(lesson => academy.lessonIds.includes(academyLessonId(lesson.lesson_id))),
            artifact.organization_id,
        );
        const sorted = sortLessonsNaturally(hydratedLessons);
        lessons = sorted
            .filter((lesson) => academy.routeHash || hasVideoComponent(selectLatestComponentsByType(lesson.material_components || [], lesson.expected_components)))
            .map((lesson) => mapLessonToPublicationLesson(lesson));
    }

    const { data: storedRequest, error: requestError } = await admin
        .from('publication_requests')
        .select('id, category, level, instructor_email, slug, price, thumbnail_url, lesson_videos, selected_lessons, upstream_dirty, upstream_dirty_source, status, publish_step, publish_last_error, draft_revision, hybrid_publication_revision, updated_at')
        .eq('artifact_id', artifactId)
        .maybeSingle<RawPublicationDraft>();
    if (requestError) throw new Error('No se pudo consultar el borrador de publicación.');
    if (storedRequest && !storedRequest.updated_at) {
        throw new Error('No se pudo comprobar la revisión del borrador de publicación.');
    }
    const request = storedRequest ? {
        ...storedRequest,
        draft_revision: readRevision(storedRequest.draft_revision),
        hybrid_publication_revision: readRevision(storedRequest.hybrid_publication_revision),
    } : null;

    return {
        artifact: {
            id: artifact.id,
            title: artifact.idea_central,
            description: artifact.descripcion,
        },
        lessons,
        request,
        materialsPackage: materials?.package || null,
    };
}

export async function readPublicationVideoLessons(
    admin: SupabaseClient,
    artifactId: string,
    organizationId: string,
) {
    const { data: materials } = await admin
        .from('materials')
        .select('id')
        .eq('artifact_id', artifactId)
        .maybeSingle();

    if (!materials?.id) {
        return {
            success: false as const,
            error: 'No se encontraron materiales para el curso.',
            lessons: [] as PublicationVideoLesson[],
        };
    }

    const { data: rawLessons, error } = await admin
        .from('material_lessons')
        .select(`
            lesson_id,
            lesson_title,
            module_title,
            expected_components,
            material_components(
                id,
                type,
                iteration_number,
                assets,
                content
            )
        `)
        .eq('materials_id', materials.id);

    if (error) {
        return {
            success: false as const,
            error: 'No se pudieron consultar los videos del curso.',
            lessons: [] as PublicationVideoLesson[],
        };
    }

    const hydratedLessons = await hydrateLessonsFromDurableFinalVideos(
        admin,
        (rawLessons || []) as RawMaterialLessonRow[],
        organizationId,
    );
    const sorted = sortLessonsNaturally(hydratedLessons);
    return {
        success: true as const,
        lessons: sorted
            .filter((lesson) => hasVideoComponent(selectLatestComponentsByType(lesson.material_components || [], lesson.expected_components)))
            .map((lesson) => mapLessonToVideoLesson(lesson)),
    };
}
