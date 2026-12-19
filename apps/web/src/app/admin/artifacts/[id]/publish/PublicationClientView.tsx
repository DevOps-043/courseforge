'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { academyLessonId } from '@/domains/course-delivery/lib/academy-scope';
import { getErrorMessage } from '@/lib/errors';
import { resolveHybridHostedVideo } from '@/domains/publication/lib/hybrid-publication-video';
import {
    buildInitialSelectedLessons,
    buildInitialVideoMappings,
    buildMappingsFromProductionLessons,
    generateSlugFromTitle,
    getDirectVideoDuration,
    getInitialCourseData,
} from '@/domains/publication/lib/publication-client';
import type {
    LessonVideoData,
    PublicationCourseData,
    PublicationProfile,
    PublicationRequestRecord,
    PublicationVideoLesson,
} from '@/domains/publication/types/publication.types';
import { dismissUpstreamDirtyAction } from '@/lib/server/pipeline-dirty-actions';
import { buildVideoUrl, fetchVideoMetadataClient } from '@/lib/video-platform';
import { ConfirmationModal } from '@/shared/components/ConfirmationModal';
import { UpstreamChangeAlert } from '@/shared/components/UpstreamChangeAlert';
import { refreshProductionVideos } from './actions';
import { CourseDataForm } from './components/CourseDataForm';
import { HybridSubmissionReview, type HybridReviewScope } from './components/HybridSubmissionReview';
import { PublicationAlerts } from './components/PublicationAlerts';
import { PublicationHeader } from './components/PublicationHeader';
import { PublishSuccessModal } from './components/PublishSuccessModal';
import { VideoMappingList } from './components/VideoMappingList';
import styles from './PublicationWorkspace.module.css';

interface PublicationClientViewProps {
    artifactId: string;
    artifactTitle: string;
    lessons: PublicationVideoLesson[];
    existingRequest?: PublicationRequestRecord | null;
    profile?: PublicationProfile;
    basePath?: string;
    publicationBlock: string | null;
    hybrid: boolean;
    hybridReview?: HybridReviewScope;
}

async function savePublicationDraftRequest(
    artifactId: string,
    data: PublicationCourseData,
    lessonVideos: Record<string, LessonVideoData>,
    selectedLessons: Set<string>,
    status: 'DRAFT' | 'READY',
) {
    const response = await fetch('/api/save-draft', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
            artifactId,
            data: {
                ...data,
                lesson_videos: lessonVideos,
                selected_lessons: Array.from(selectedLessons),
                status,
            },
        }),
    });

    const result = (await response.json()) as { success?: boolean; error?: string };
    if (!response.ok || !result.success) {
        throw new Error(result.error || 'Error al guardar borrador');
    }

    return result;
}

export default function PublicationClientView({
    artifactId,
    artifactTitle,
    lessons,
    existingRequest,
    profile,
    basePath: _basePath = '/admin',
    publicationBlock: modeBlock,
    hybrid,
    hybridReview,
}: PublicationClientViewProps) {
    const router = useRouter();
    const queued = existingRequest?.publish_step === 'QUEUED' || existingRequest?.publish_step === 'RUNNING';
    const awaitingAcademy = existingRequest?.hybrid_receipt_status === 'RECEIVED';
    useEffect(() => {
        if (!hybrid || (!awaitingAcademy && !queued)) return;
        const refresh = window.setInterval(() => router.refresh(), 15000);
        return () => window.clearInterval(refresh);
    }, [awaitingAcademy, hybrid, queued, router]);
    const initialMappings = buildInitialVideoMappings(lessons, existingRequest, hybrid);
    const lockedEmail = profile?.email || null;
    const [courseData, setCourseData] = useState<PublicationCourseData>(() => {
        const initial = getInitialCourseData(existingRequest);
        if (!initial.instructor_email && lockedEmail) {
            initial.instructor_email = lockedEmail;
        }
        // Auto-suggest a stable slug from the artifact title when none is saved yet.
        // This slug must NOT include a timestamp — it is the idempotency key on SofLIA.
        if (!initial.slug && artifactTitle) {
            initial.slug = generateSlugFromTitle(artifactTitle);
        }
        return initial;
    });
    const [videoMappings, setVideoMappings] = useState<Record<string, LessonVideoData>>(
        initialMappings,
    );
    const [selectedLessons, setSelectedLessons] = useState<Set<string>>(() =>
        buildInitialSelectedLessons(lessons, initialMappings, existingRequest),
    );
    const [isSaving, setIsSaving] = useState(false);
    const [isUploadingCover, setIsUploadingCover] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);
    const [isResetting, setIsResetting] = useState(false);
    const [isResetModalOpen, setIsResetModalOpen] = useState(false);
    const [isPublishConfirmModalOpen, setIsPublishConfirmModalOpen] =
        useState(false);
    const [isPublishSuccessModalOpen, setIsPublishSuccessModalOpen] =
        useState(false);
    const [publishFailure, setPublishFailure] = useState<{
        message: string;
        requestId?: string;
    } | null>(null);
    const [isUpstreamDirty, setIsUpstreamDirty] = useState(
        Boolean(existingRequest?.upstream_dirty),
    );

    const missingVideos = lessons.filter(
        (lesson) => !videoMappings[lesson.id]?.video_id,
    ).length;
    const selectableLessonsCount = lessons.filter(
        (lesson) => !!videoMappings[lesson.id]?.video_id,
    ).length;
    const lessonsForDelivery = hybrid ? new Set(lessons.map(lesson => lesson.id)) : selectedLessons;
    const academyMappings = new Map(lessons.map(lesson => [academyLessonId(lesson.id), videoMappings[lesson.id]]));
    const requiredAcademyLessons = hybridReview?.academyLessons.length ?? 0;
    const missingAcademyVideos = hybridReview?.academyLessons.filter(lesson => !academyMappings.get(lesson.id)?.video_id) ?? [];
    const invalidHostedVideos = hybridReview?.academyLessons.filter(lesson => {
        const mapping = academyMappings.get(lesson.id);
        return mapping?.video_id && mapping.video_provider !== 'direct'
            && !resolveHybridHostedVideo(mapping.video_id, mapping.video_provider);
    }) ?? [];
    const missingDurations = hybridReview?.academyLessons.filter(lesson => {
        const mapping = academyMappings.get(lesson.id);
        return mapping?.video_id && Math.round(mapping.duration) < 1;
    }) ?? [];
    const publicationBlock = modeBlock || (hybrid ? (
        awaitingAcademy ? 'Academy recibió el taller. La aprobación sigue pendiente.'
        : queued || isPublishSuccessModalOpen ? 'El envío está en curso. Espera la confirmación de Academy.'
        : requiredAcademyLessons === 0 || lessons.length !== requiredAcademyLessons ? 'Completa los materiales de todas las lecciones asignadas a Academy en el recorrido aprobado.'
        : missingAcademyVideos.length > 0 ? `Falta asignar video a ${missingAcademyVideos.length} de ${requiredAcademyLessons} lecciones de Academy.`
        : invalidHostedVideos.length > 0 ? `Revisa el ID o enlace de YouTube o Vimeo del video de «${invalidHostedVideos[0].title}».`
        : missingDurations.length > 0 ? `Confirma la duración de ${missingDurations.length} videos de Academy.`
        : null
    ) : null);
    const missingEmail = !courseData.instructor_email;
    const missingSlug = !courseData.slug;
    const missingThumbnail = !hybrid && !courseData.thumbnail_url;
    const isMetadataComplete = !missingEmail && !missingSlug && !missingThumbnail;
    const isReady = isMetadataComplete && publicationBlock === null && !awaitingAcademy && !isUploadingCover;
    const publicationStatus = hybrid
        ? existingRequest?.hybrid_receipt_status ?? (queued || isPublishSuccessModalOpen ? 'QUEUED'
            : existingRequest?.status && ['SENT', 'APPROVED', 'REJECTED'].includes(existingRequest.status)
                ? 'NO_HYBRID_RECEIPT' : isReady ? 'READY' : 'DRAFT')
        : existingRequest?.status;
    const metadataRequiredCount = hybrid ? 2 : 3;
    const metadataCompleteCount =
        metadataRequiredCount - [missingEmail, missingSlug, missingThumbnail].filter(Boolean).length;

    const handleConfirmReset = async () => {
        setIsResetting(true);

        try {
            const result = await refreshProductionVideos(artifactId);
            if (!result.success) {
                toast.error(
                    `Error al obtener datos de produccion: ${result.error}`,
                );
                return;
            }

            const scopedLessons = hybrid ? result.lessons.filter(lesson => lessonsForDelivery.has(lesson.id)) : result.lessons;
            const newMappings = buildMappingsFromProductionLessons(scopedLessons, hybrid);
            const lessonsWithVideo = scopedLessons.filter(
                (lesson) => !!newMappings[lesson.id]?.video_id,
            );
            let syncedCount = 0;

            for (const lesson of lessonsWithVideo) {
                const mapping = newMappings[lesson.id];
                if (!mapping) {
                    continue;
                }

                try {
                    if (
                        mapping.video_provider === 'youtube' ||
                        mapping.video_provider === 'vimeo'
                    ) {
                        const metadata = await fetchVideoMetadataClient(
                            buildVideoUrl(
                                mapping.video_provider,
                                mapping.video_id,
                            ),
                        );

                        if (metadata.duration > 0) {
                            newMappings[lesson.id].duration = metadata.duration;
                            syncedCount += 1;
                        }
                        continue;
                    }

                    if (
                        mapping.video_provider === 'direct' &&
                        mapping.video_id &&
                        mapping.duration <= 0
                    ) {
                        const duration = await getDirectVideoDuration(
                            mapping.video_id,
                        );
                        if (duration > 0) {
                            newMappings[lesson.id].duration = duration;
                            syncedCount += 1;
                        }
                        continue;
                    }

                    if (mapping.duration > 0) {
                        syncedCount += 1;
                    }
                } catch (error) {
                    console.error(
                        `Error syncing duration for ${lesson.id}:`,
                        error,
                    );
                }
            }

            const syncedSelectedLessons = hybrid ? lessonsForDelivery : new Set(
                Object.keys(newMappings).filter(
                    (lessonId) => !!newMappings[lessonId]?.video_id,
                ),
            );

            setVideoMappings({ ...newMappings });
            setSelectedLessons(syncedSelectedLessons);

            await savePublicationDraftRequest(
                artifactId,
                courseData,
                newMappings,
                syncedSelectedLessons,
                'DRAFT',
            );

            toast.success(
                `Videos sincronizados y guardados (${lessonsWithVideo.length} videos, ${syncedCount} con duracion)`,
            );
        } catch (error) {
            console.error(error);
            toast.error('Error al restablecer mappings');
        } finally {
            setIsResetting(false);
        }
    };

    const handleSaveDraft = async () => {
        if (isUploadingCover) return;
        setIsSaving(true);

        try {
            await savePublicationDraftRequest(
                artifactId,
                courseData,
                videoMappings,
                lessonsForDelivery,
                'DRAFT',
            );
            router.refresh();
            toast.success('Borrador guardado correctamente');
        } catch (error: unknown) {
            toast.error(
                `Error inesperado: ${getErrorMessage(error, 'Error desconocido')}`,
            );
        } finally {
            setIsSaving(false);
        }
    };

    const handlePublish = async () => {
        if (!isReady) return;
        setIsPublishing(true);
        setPublishFailure(null);
        setIsPublishConfirmModalOpen(false);

        try {
            await savePublicationDraftRequest(
                artifactId,
                courseData,
                videoMappings,
                lessonsForDelivery,
                'READY',
            );

            const response = await fetch('/api/trigger-publish', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ artifactId, mode: hybrid ? 'HYBRID' : 'NEXUS' }),
            });
            const result = (await response.json().catch(() => null)) as {
                success?: boolean;
                error?: string;
                requestId?: string;
            } | null;

            if (response.ok && result?.success) {
                if (hybrid) router.refresh();
                setIsPublishSuccessModalOpen(true);
            } else {
                const message = result?.error || (hybrid
                    ? 'No se pudo confirmar el envío del taller a Academy.'
                    : 'No se pudo publicar en SofLIA.');
                if (hybrid) {
                    setPublishFailure({ message, requestId: result?.requestId || response.headers.get('x-request-id') || undefined });
                } else {
                    toast.error(message);
                }
            }
        } catch (error: unknown) {
            if (hybrid) {
                setPublishFailure({ message: getErrorMessage(error, 'No se pudo confirmar el envío del taller a Academy.') });
            } else {
                toast.error(`Error critico: ${getErrorMessage(error, 'Error desconocido')}`);
            }
        } finally {
            setIsPublishing(false);
        }
    };

    return (
        <div className={styles.workspace}>
            {isUpstreamDirty && (
                <div className={styles.upstreamAlert}>
                    <UpstreamChangeAlert
                        source={
                            existingRequest?.upstream_dirty_source ||
                            'un paso anterior'
                        }
                        onIterate={async () => {
                            await dismissUpstreamDirtyAction(
                                'publication_requests',
                                artifactId,
                            );
                            setIsUpstreamDirty(false);
                        }}
                        onDismiss={async () => {
                            await dismissUpstreamDirtyAction(
                                'publication_requests',
                                artifactId,
                            );
                            setIsUpstreamDirty(false);
                        }}
                    />
                </div>
            )}

            <PublicationHeader
                artifactTitle={artifactTitle}
                hybrid={hybrid}
                lessonsCount={lessons.length}
                status={publicationStatus}
                publishFailure={queued || awaitingAcademy ? null : publishFailure}
                profile={profile}
                isReady={isReady}
                publicationBlock={publicationBlock}
                metadataCompleteCount={metadataCompleteCount}
                metadataRequiredCount={metadataRequiredCount}
                selectedLessonsCount={hybrid ? requiredAcademyLessons - missingAcademyVideos.length : selectedLessons.size}
                selectableLessonsCount={hybrid ? requiredAcademyLessons : selectableLessonsCount}
                isSaving={isSaving || isUploadingCover}
                isPublishing={isPublishing}
                isResetting={isResetting}
                onReset={() => setIsResetModalOpen(true)}
                onSaveDraft={() => {
                    void handleSaveDraft();
                }}
                onPublish={() => setIsPublishConfirmModalOpen(true)}
            />

            <div className={styles.workspaceGrid}>
                <main className={styles.primaryColumn}>
                    <VideoMappingList
                        lessons={lessons}
                        mappings={videoMappings}
                        onMappingChange={setVideoMappings}
                        selectedLessons={lessonsForDelivery}
                        onSelectionChange={setSelectedLessons}
                        fixedSelection={hybrid}
                    />
                </main>

                <aside className={styles.sideRail} aria-label="Configuración de publicación">
                    <PublicationAlerts
                        hybrid={hybrid}
                        deliveryBlocked={publicationBlock !== null}
                        missingEmail={missingEmail}
                        missingSlug={missingSlug}
                        missingThumbnail={missingThumbnail}
                        missingVideos={missingVideos}
                        selectedLessonsCount={selectedLessons.size}
                        selectableLessonsCount={selectableLessonsCount}
                    />

                    <CourseDataForm
                        artifactId={artifactId}
                        hybrid={hybrid}
                        data={courseData}
                        onDataChange={setCourseData}
                        onUploadChange={setIsUploadingCover}
                        disabled={isSaving || isPublishing || queued || awaitingAcademy}
                        lockedEmail={lockedEmail ?? undefined}
                    />
                </aside>
            </div>

            {hybridReview ? <HybridSubmissionReview
                isOpen={isPublishConfirmModalOpen}
                onClose={() => setIsPublishConfirmModalOpen(false)}
                onSend={() => void handlePublish()}
                onSaveDraft={!awaitingAcademy && !queued && !isPublishSuccessModalOpen ? () => {
                    setIsPublishConfirmModalOpen(false);
                    void handleSaveDraft();
                } : undefined}
                onReviewHub={() => {
                    setIsPublishConfirmModalOpen(false);
                    requestAnimationFrame(() => document.getElementById('hybrid-hub-delivery')?.focus());
                }}
                scope={hybridReview}
                missingVideos={missingAcademyVideos.map(lesson => lesson.title)}
                invalidHostedVideos={invalidHostedVideos.map(lesson => lesson.title)}
                missingDurations={missingDurations.map(lesson => lesson.title)}
                blocker={publicationBlock || (missingEmail || missingSlug ? 'Completa el correo del instructor y el slug en los datos del curso.' : null)}
                canSend={isReady}
                busy={isSaving || isPublishing || isUploadingCover}
            /> : <ConfirmationModal
                isOpen={isPublishConfirmModalOpen}
                onClose={() => setIsPublishConfirmModalOpen(false)}
                onConfirm={async () => {
                    await handlePublish();
                }}
                title="¿Confirmas el envío a SofLIA?"
                message={
                    <div className="space-y-3">
                        <p>
                            Esta acción creará los registros y empaquetará el curso para la plataforma de destino.
                        </p>
                        <p className="text-sm text-gray-500">
                            Asegurate de haber guardado cualquier cambio antes
                            de continuar.
                        </p>
                    </div>
                }
                confirmText="Enviar a SofLIA"
                cancelText="Cancelar"
                variant="info"
                isLoading={isPublishing}
            />}

            <PublishSuccessModal
                isOpen={isPublishSuccessModalOpen}
                onClose={() => setIsPublishSuccessModalOpen(false)}
                title={hybrid ? 'Envío híbrido programado' : undefined}
                message={hybrid ? 'El envío quedó en cola. Academy aún debe confirmar la recepción y revisar el taller.' : undefined}
            />

            <ConfirmationModal
                isOpen={isResetModalOpen}
                onClose={() => setIsResetModalOpen(false)}
                onConfirm={async () => {
                    setIsResetModalOpen(false);
                    await handleConfirmReset();
                }}
                title="Sincronizar desde Produccion?"
                message={
                    <div className="space-y-3">
                        <p>
                            Esto descartara las asignaciones manuales actuales
                            y recargara los videos mas recientes desde el paso
                            de produccion.
                        </p>
                        <p className="font-semibold text-yellow-500">
                            Se sincronizaran las duraciones reales de los videos
                            detectados.
                        </p>
                    </div>
                }
                confirmText="Si, Sincronizar"
                cancelText="Cancelar"
                variant="warning"
                isLoading={isResetting}
            />
        </div>
    );
}
