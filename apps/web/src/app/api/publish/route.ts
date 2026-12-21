import { assertCourseSourcePublication, assertNoPrivateSourceReferences } from "@/domains/course-sources/course-source-publication";
import { randomUUID } from 'node:crypto';
import { revalidatePath } from 'next/cache';
import { readPublicationData } from '@/domains/publication/publication-data.server';
import { buildPublicationPayload } from '@/domains/publication/lib/publication-payload';
import { createClient } from '@/utils/supabase/server';
import {
    getAuthenticatedUser,
    getAuthorizedArtifactAdminForTenant,
} from '@/lib/server/artifact-action-auth';
import { REVIEWER_ROLE_SET } from '@/lib/pipeline-constants';
import { resolveActiveTenantContext } from '@/lib/server/tenant-context';
import { authorizationUnavailableResponse } from '@/lib/server/authorization-unavailable-response';
import { publishRequestSchema } from '@/domains/publication/publication.schemas';
import { hashPublicationPayload, hybridOutboxEnabled, hybridOutboxKey, hybridOutboxPayloadSchema, PUBLICATION_OUTBOX_STEP } from '@/domains/publication/publication-outbox';
import { prepareHybridPublication } from '@/domains/publication/hybrid-publication.service';
import { HybridPublicationHttpError } from '@/domains/publication/lib/hybrid-publication-transport.server';
import { readDeliveryWorkspace } from '@/domains/course-delivery/services/delivery-repository';
import { dispatchBackgroundFunctionJson } from '@/lib/server/background-function-client';
import { createOperationalLogger, resolveCorrelationId } from '@/lib/server/operational-logger';
import { API_ERROR_CODE, parseJsonRequest } from '@/lib/server/api-contract';
import { apiErrorResponse, apiSuccessResponse } from '@/lib/server/api-response';
import { publicationModeBlock } from '@/domains/course-delivery/lib/delivery-publication-block';

const MAX_PUBLISH_REQUEST_BYTES = 8 * 1024;

export async function POST(request: Request) {
    const correlationId = resolveCorrelationId(request.headers.get('x-request-id'));
    const logger = createOperationalLogger('publication.api', { correlationId });
    try {
        const parsedRequest = await parseJsonRequest(
            request,
            publishRequestSchema,
            MAX_PUBLISH_REQUEST_BYTES,
        );
        if (!parsedRequest.success) {
            return apiErrorResponse({
                code: parsedRequest.reason === 'too_large'
                    ? API_ERROR_CODE.payloadTooLarge
                    : API_ERROR_CODE.invalidRequest,
                message: parsedRequest.reason === 'too_large'
                    ? 'La solicitud de publicación excede el tamaño permitido.'
                    : 'Solicitud de publicación inválida.',
                requestId: correlationId,
                status: parsedRequest.reason === 'too_large' ? 413 : 400,
            });
        }
        const { artifactId, mode } = parsedRequest.data;

        const supabase = await createClient();
        const authenticatedUser = await getAuthenticatedUser(supabase);

        if (!authenticatedUser) {
            return apiErrorResponse({ code: API_ERROR_CODE.authRequired, message: 'No autorizado.', requestId: correlationId, status: 401 });
        }

        const tenant = await resolveActiveTenantContext();
        if (!tenant) {
            return apiErrorResponse({ code: API_ERROR_CODE.tenantForbidden, message: 'Empresa no válida o no autorizada.', requestId: correlationId, status: 403 });
        }

        if (tenant.userId !== authenticatedUser.userId || !REVIEWER_ROLE_SET.has(tenant.platformRole || '')) {
            return apiErrorResponse({ code: API_ERROR_CODE.roleForbidden, message: 'Falta de permisos. Solo Arquitectos y Admins pueden publicar.', requestId: correlationId, status: 403 });
        }

        const authorized = await getAuthorizedArtifactAdminForTenant(
            artifactId,
            tenant,
        );
        if (!authorized) {
            return apiErrorResponse({ code: API_ERROR_CODE.resourceNotFound, message: 'Artefacto no encontrado para esta empresa.', requestId: correlationId, status: 404 });
        }

        const { admin } = authorized;
        const workspace = await readDeliveryWorkspace(admin, artifactId, tenant.organizationId);
        const block = publicationModeBlock(workspace.document.config.mode, mode, hybridOutboxEnabled());
        if (block) {
            return apiErrorResponse({ code: API_ERROR_CODE.conflict, message: block, requestId: correlationId, status: 409 });
        }
        const hybrid = mode === 'HYBRID';

        const { request: publicationRequest, lessons, artifact, materialsPackage } =
            await readPublicationData(admin, artifactId, tenant.organizationId);

        if (!publicationRequest || publicationRequest.status !== 'READY') {
            return apiErrorResponse({ code: API_ERROR_CODE.conflict, message: "El curso no está en estado 'READY' para publicar. Guarda el borrador primero.", requestId: correlationId, status: 409 });
        }

        // Slug is the idempotency key on SofLIA: a missing or empty slug causes SofLIA
        // to generate a timestamped slug on each import, creating a new course every time.
        if (!publicationRequest.slug?.trim()) {
            return apiErrorResponse({ code: API_ERROR_CODE.invalidRequest, message: 'El slug del curso es obligatorio para publicar. Define un slug estable en el formulario antes de continuar.', requestId: correlationId, status: 400 });
        }

        if (
            publicationRequest.publish_step === PUBLICATION_OUTBOX_STEP.queued
            || publicationRequest.publish_step === PUBLICATION_OUTBOX_STEP.running
        ) {
            return apiSuccessResponse({
                pending: true,
                message: 'La publicación ya está programada y continúa en segundo plano.',
            }, { requestId: correlationId, status: 202 });
        }

        const publicationIdentity = hybrid
            ? await admin.from('publication_requests').select('hybrid_publication_revision,updated_at')
                .eq('id', publicationRequest.id).eq('status', 'READY').single()
            : null;
        if (publicationIdentity?.error) throw new Error('No se pudo leer la revisión de publicación híbrida.');
        const previousRevision = publicationIdentity?.data?.hybrid_publication_revision;
        const publicationRevision = Number(previousRevision) + 1;
        let hybridEnvelope;
        try {
            if (hybrid) {
                hybridEnvelope = hybridOutboxPayloadSchema.parse(await prepareHybridPublication({
                    artifactId, publicationId: randomUUID(), publicationRevision,
                }));
            }
        } catch (error) {
            logger.warn('publication.hybrid.preparation_failed', {
                artifactId,
                academyStatus: error instanceof HybridPublicationHttpError ? error.status : undefined,
            });
            return apiErrorResponse({
                code: API_ERROR_CODE.conflict, message: error instanceof Error ? error.message : 'No se pudo preparar el paquete híbrido.',
                requestId: correlationId, status: 409,
            });
        }
        const legacyPayload = hybridEnvelope ? null : buildPublicationPayload({
            artifactId,
            artifact,
            lessons,
            materialsPackage,
            request: publicationRequest,
        });

        if (legacyPayload) {
            const documentary = await assertCourseSourcePublication(admin, artifactId);
            if (documentary) {
                assertNoPrivateSourceReferences(legacyPayload);
                Object.assign(legacyPayload.source, { source_revision: documentary.revision, source_fingerprint: documentary.fingerprint });
            }
        }
        const payloadToSend = hybridEnvelope ?? legacyPayload;
        const payloadHash = hashPublicationPayload(payloadToSend);
        let queue = admin
            .from('publication_requests')
            .update({
                idempotency_key: hybridEnvelope
                    ? hybridOutboxKey(hybridEnvelope.publication.source.publication_id) : publicationRequest.slug.trim(),
                ...(hybridEnvelope ? {
                    hybrid_publication_revision: publicationRevision,
                    publish_attempt: 0,
                    soflia_response: null,
                    response_at: null,
                } : {}),
                correlation_id: correlationId,
                outbox_payload: payloadToSend,
                outbox_payload_hash: payloadHash,
                publish_heartbeat_at: null,
                publish_last_error: null,
                publish_lease_expires_at: null,
                publish_step: PUBLICATION_OUTBOX_STEP.queued,
                updated_at: new Date().toISOString(),
            })
            .eq('id', publicationRequest.id)
            .eq('status', 'READY')
            .or(`publish_step.is.null,publish_step.eq.${PUBLICATION_OUTBOX_STEP.sent}`);
        if (hybridEnvelope && publicationIdentity?.data) {
            queue = queue.eq('hybrid_publication_revision', previousRevision).eq('updated_at', publicationIdentity.data.updated_at);
        }
        const { data: queued, error: updateError } = await queue
            .select('id')
            .maybeSingle();

        if (updateError) {
            throw new Error(`PUBLICATION_OUTBOX_QUEUE_FAILED: ${updateError.message}`);
        }
        if (!queued) {
            return apiSuccessResponse({
                pending: true,
                message: 'La publicación ya fue programada por otra solicitud.',
            }, { requestId: correlationId, status: 202 });
        }

        try {
            await dispatchBackgroundFunctionJson(
                'publication-outbox-background',
                { correlationId, requestId: publicationRequest.id },
                {
                    fallbackError: 'No se pudo despachar la publicación.',
                    localHandlerLoader: () => import('../../../../netlify/functions/publication-outbox-background'),
                },
            );
        } catch (dispatchError) {
            // The durable QUEUED row remains available to the scheduled reconciler.
            logger.warn('publication.dispatch.deferred', {
                requestId: publicationRequest.id,
                error: dispatchError,
            });
        }

        revalidatePath(`/admin/artifacts/${artifactId}/publish`);
        revalidatePath(`/${tenant.organizationSlug}/admin/artifacts/${artifactId}/publish`);

        return apiSuccessResponse({
            pending: true,
            message: hybrid
                ? 'Envío híbrido programado. Academy aún debe confirmar la recepción.'
                : 'Publicación programada. El envío a SofLIA continuará en segundo plano.',
        }, { requestId: correlationId, status: 202 });
    } catch (error: unknown) {
        const unavailable = authorizationUnavailableResponse(error, correlationId);
        if (unavailable) return unavailable;
        logger.error('publication.request.failed', error);
        return apiErrorResponse({
            code: API_ERROR_CODE.internalError,
            message: 'No se pudo completar la publicación. El sistema conserva los envíos que ya quedaron en cola.',
            requestId: correlationId,
            retryable: true,
            status: 500,
        });
    }
}
