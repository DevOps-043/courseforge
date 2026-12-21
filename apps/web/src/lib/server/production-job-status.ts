import { jwtVerify } from "jose";
import { createClient as createSupabaseAdminClient } from "@supabase/supabase-js";
import {
  getSupabaseServiceRoleKey,
  getSupabaseUrl,
} from "@/lib/server/env";
import { createClient } from "@/utils/supabase/server";
import {
  getAuthenticatedUser,
  getServiceRoleClient,
} from "@/lib/server/artifact-action-auth";
import { API_ERROR_CODE } from "@/lib/server/api-contract";
import { apiErrorResponse } from "@/lib/server/api-response";
import { createOperationalLogger } from "@/lib/server/operational-logger";

type AdminClient = ReturnType<typeof getServiceRoleClient>;

export interface ProductionJobReader {
  user: { id: string; email?: string };
  organizationIds: string[];
  admin: AdminClient;
}

export interface ProductionJobStatusView {
  id: string;
  status: unknown;
  progress: unknown;
  output_snapshot: unknown;
  provider_error: unknown;
  started_at: unknown;
  completed_at: unknown;
  failed_at: unknown;
}

export function isUuid(value: string | undefined | null): value is string {
  return Boolean(
    value &&
      /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value),
  );
}

async function readOrganizationIds(admin: AdminClient, userId: string) {
  const organizationIds = new Set<string>();
  const { data: profile } = await admin
    .from("profiles")
    .select("organization_id")
    .eq("id", userId)
    .maybeSingle();
  if (typeof profile?.organization_id === "string") organizationIds.add(profile.organization_id);

  const { data: roleRows } = await admin
    .from("organization_user_roles")
    .select("organization_id")
    .eq("user_id", userId);
  for (const row of roleRows || []) {
    if (typeof row.organization_id === "string") organizationIds.add(row.organization_id);
  }
  return Array.from(organizationIds);
}

async function readBearerReader(request: Request): Promise<ProductionJobReader | null> {
  const token = request.headers.get("authorization")?.split(" ")[1];
  if (!token) return null;

  const jwtSecret = process.env.COURSEFORGE_JWT_SECRET;
  if (jwtSecret) {
    try {
      const secretKey = new TextEncoder().encode(jwtSecret);
      const { payload } = await jwtVerify(token, secretKey, { algorithms: ["HS256"] });
      if (payload.sub) {
        const appMetadata = payload.app_metadata as Record<string, unknown> | undefined;
        const rawOrganizationIds = appMetadata?.organization_ids;
        return {
          user: { id: String(payload.sub), email: typeof payload.email === "string" ? payload.email : undefined },
          organizationIds: Array.isArray(rawOrganizationIds)
            ? rawOrganizationIds.filter((id): id is string => typeof id === "string")
            : [],
          admin: getServiceRoleClient(),
        };
      }
    } catch {
      // Fall through to Supabase token auth.
    }
  }

  const tokenClient = createSupabaseAdminClient(getSupabaseUrl(), getSupabaseServiceRoleKey());
  const {
    data: { user },
  } = await tokenClient.auth.getUser(token);
  if (!user) return null;

  const admin = getServiceRoleClient();
  return {
    user: { id: user.id, email: user.email || undefined },
    organizationIds: await readOrganizationIds(admin, user.id),
    admin,
  };
}

/** Resuelve quién consulta el estado de un trabajo: bearer de Courseforge o de Supabase, o la sesión web. */
export async function authenticateProductionJobReader(request: Request): Promise<ProductionJobReader | null> {
  const bearerReader = await readBearerReader(request);
  if (bearerReader) return bearerReader;

  const supabase = await createClient();
  const authenticatedUser = await getAuthenticatedUser(supabase);
  if (!authenticatedUser) return null;

  const admin = getServiceRoleClient();
  return {
    user: { id: authenticatedUser.userId, email: authenticatedUser.email || undefined },
    organizationIds: await readOrganizationIds(admin, authenticatedUser.userId),
    admin,
  };
}

export async function getProductionJobStatus(
  admin: AdminClient,
  jobId: string,
  organizationIds: string[],
): Promise<ProductionJobStatusView> {
  const { data: job, error } = await admin
    .from("production_jobs")
    .select("id, status, progress, output_snapshot, provider_error, started_at, completed_at, failed_at, organization_id")
    .eq("id", jobId)
    .maybeSingle();

  if (error || !job) throw new Error("JOB_NOT_FOUND");
  if (job.organization_id && !organizationIds.includes(job.organization_id)) {
    throw new Error("FORBIDDEN: You do not have access to this job");
  }

  return {
    id: job.id,
    status: job.status,
    progress: job.progress,
    output_snapshot: job.output_snapshot,
    provider_error: job.provider_error,
    started_at: job.started_at,
    completed_at: job.completed_at,
    failed_at: job.failed_at,
  };
}

export function mapProductionJobStatusError(error: unknown, requestId: string) {
  const message = error instanceof Error ? error.message : String(error);
  if (message.includes("FORBIDDEN")) {
    return apiErrorResponse({ code: API_ERROR_CODE.roleForbidden, message, requestId, status: 403 });
  }
  if (message.includes("NOT_FOUND")) {
    return apiErrorResponse({ code: API_ERROR_CODE.resourceNotFound, message, requestId, status: 404 });
  }
  createOperationalLogger("production-jobs.status", { correlationId: requestId })
    .error("production_job_status.unexpected_error", error);
  return apiErrorResponse({
    code: API_ERROR_CODE.internalError,
    message: "Internal server error",
    requestId,
    retryable: true,
    status: 500,
  });
}
