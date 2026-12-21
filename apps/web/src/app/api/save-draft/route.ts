import { createClient } from '@/utils/supabase/server';
import { revalidatePath } from 'next/cache';
import { savePublicationDraftRequestSchema } from '@/domains/publication/publication.schemas';
import { savePublicationDraft } from '@/domains/publication/publication-state.server';
import {
    getAuthenticatedUser,
    getAuthorizedArtifactAdminForTenant,
} from '@/lib/server/artifact-action-auth';
import { REVIEWER_ROLE_SET } from '@/lib/pipeline-constants';
import { resolveActiveTenantContext } from '@/lib/server/tenant-context';
import { authorizationUnavailableResponse } from '@/lib/server/authorization-unavailable-response';
import { API_ERROR_CODE, parseJsonRequest } from '@/lib/server/api-contract';
import { apiErrorResponse, apiSuccessResponse } from '@/lib/server/api-response';
import { createOperationalLogger, resolveCorrelationId } from '@/lib/server/operational-logger';

const MAX_SAVE_DRAFT_REQUEST_BYTES = 1024 * 1024;

export async function POST(request: Request) {
    const requestId = resolveCorrelationId(request.headers.get('x-request-id'));
    const logger = createOperationalLogger('publication.draft.api', { correlationId: requestId });
    try {
        const parsedRequest = await parseJsonRequest(request, savePublicationDraftRequestSchema, MAX_SAVE_DRAFT_REQUEST_BYTES);
        if (!parsedRequest.success) {
            return apiErrorResponse({
                code: parsedRequest.reason === 'too_large' ? API_ERROR_CODE.payloadTooLarge : API_ERROR_CODE.invalidRequest,
                message: parsedRequest.reason === 'too_large' ? 'El borrador excede el tamaño permitido.' : 'Borrador de publicación inválido.',
                requestId,
                status: parsedRequest.reason === 'too_large' ? 413 : 400,
            });
        }
        const { artifactId, data } = parsedRequest.data;

        const supabase = await createClient();
        const authenticatedUser = await getAuthenticatedUser(supabase);
        if (!authenticatedUser) {
            return apiErrorResponse({ code: API_ERROR_CODE.authRequired, message: 'No autorizado.', requestId, status: 401 });
        }

        const tenant = await resolveActiveTenantContext();
        if (!tenant) {
            return apiErrorResponse({ code: API_ERROR_CODE.tenantForbidden, message: 'Empresa no válida o no autorizada.', requestId, status: 403 });
        }

        if (tenant.userId !== authenticatedUser.userId || !REVIEWER_ROLE_SET.has(tenant.platformRole || '')) {
            return apiErrorResponse({ code: API_ERROR_CODE.roleForbidden, message: 'Falta de permisos. Solo Arquitectos y Admins pueden guardar para publicación.', requestId, status: 403 });
        }

        const authorized = await getAuthorizedArtifactAdminForTenant(artifactId, tenant);
        if (!authorized) {
            return apiErrorResponse({ code: API_ERROR_CODE.resourceNotFound, message: 'Artefacto no encontrado para esta empresa.', requestId, status: 404 });
        }

        const { admin } = authorized;

        const result = await savePublicationDraft(admin, artifactId, tenant.organizationId, data);
        if (result === 'NOT_FOUND') {
            return apiErrorResponse({ code: API_ERROR_CODE.resourceNotFound, message: 'Artefacto no encontrado para esta empresa.', requestId, status: 404 });
        }
        if (result === 'RECEIVED') {
            return apiErrorResponse({ code: API_ERROR_CODE.conflict, message: 'Academy ya recibió la publicación y aún debe decidir sobre ella.', requestId, status: 409 });
        }
        if (result === 'IN_PROGRESS') {
            return apiErrorResponse({ code: API_ERROR_CODE.conflict, message: 'La publicación está en curso; espera a que termine antes de modificar el borrador.', requestId, status: 409 });
        }

        revalidatePath(`/admin/artifacts/${artifactId}/publish`);
        revalidatePath(`/${tenant.organizationSlug}/admin/artifacts/${artifactId}/publish`);
        revalidatePath(`/admin/artifacts/${artifactId}`);
        revalidatePath(`/${tenant.organizationSlug}/admin/artifacts/${artifactId}`);
        return apiSuccessResponse({}, { requestId });
    } catch (error: unknown) {
        const unavailable = authorizationUnavailableResponse(error, requestId);
        if (unavailable) return unavailable;
        logger.error('publication.draft.failed', error);
        return apiErrorResponse({ code: API_ERROR_CODE.internalError, message: 'No se pudo guardar el borrador.', requestId, retryable: true, status: 500 });
    }
}
