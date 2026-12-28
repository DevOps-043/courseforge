import { readCourseSourcePolicy } from "../../course-sources/course-source-settings";
import type { SupabaseClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import { DELIVERY_LIMITS } from "../config/delivery.config";
import { agendaSchema, deliveryConfigSchema, deliveryDocumentSchema, sessionPlanSchema, sessionMaterialsSchema, type DeliveryWorkspace, type DeliveryOperation } from "../types/delivery.schemas";
import { agendaIssues, completeSessionPlan, materialIssues, reviewSessionMaterials, planIssues, sessionSources } from "../lib/delivery-policy";
import { deliveryHash } from "../lib/delivery-hash";
import { readDeliveryContext, saveDeliveryWorkspace, type DeliveryContext } from "./delivery-repository";
import { resolveDeliverySettings } from "./delivery-settings";
import { hybridRouteSchema } from "../types/delivery.schemas";
import { hybridPlanIssues, hybridRouteIssues, routeIssues } from "../lib/hybrid-route";
import { z } from "zod";
import { academyScope, assertAcademyPlans } from "../lib/academy-scope";
import { assertAcademyMaterialsCurrent } from "./academy-scope.server";
import { deliveryReadiness, planContentHash, sessionPlanInputHash, sessionMaterialInputHash } from "./delivery-readiness";
import { setInstructionalPlanStatus } from "../../plan/services/plan-status.service";
import { applyMaterialsQaDecision, readOrganizationMaterials, submitMaterialsToQa } from "../../materials/services/materials-qa.service";
import { buildHybridSessionTemplate } from "./delivery-live-payload";
import { deliverySqlError } from "../lib/delivery-sql-error";

function requireValid(issues: string[]) { if (issues.length) throw new Error(issues.join(" ")); }

/** Recupera autoría conservada; las aprobaciones y el plan de Academy se revisan por separado. */
export async function previewDeliveryRestore(admin: SupabaseClient, workspace: DeliveryWorkspace, sourceRevision: number) {
  if (!Number.isSafeInteger(sourceRevision) || sourceRevision < 1 || sourceRevision >= workspace.revision) {
    throw new Error("Elige una revisión anterior del taller.");
  }
  const { data, error } = await admin.from("course_delivery_versions").select("document")
    .eq("artifact_id", workspace.artifact_id).eq("organization_id", workspace.organization_id)
    .eq("revision", sourceRevision).maybeSingle();
  if (error || !data) throw new Error("La revisión no está disponible en este curso y organización. Solo se conservan las 20 revisiones más recientes y las que tienen plan y materiales aprobados.");
  const document = deliveryDocumentSchema.parse(data.document);
  const context = await readDeliveryContext(admin, workspace.artifact_id, workspace.organization_id);
  if (workspace.document.config.mode !== "HYBRID" || document.config.mode !== "HYBRID" ||
      !context.syllabusApproved || document.syllabusHash !== context.syllabusHash) {
    throw new Error("La revisión requiere el mismo temario híbrido aprobado.");
  }
  if (!document.planApproval || !document.materialsApproval ||
      document.planApproval.syllabus !== document.syllabusHash ||
      document.materialsApproval.syllabus !== document.syllabusHash ||
      document.planApproval.nexus !== document.materialsApproval.nexus ||
      document.planApproval.content !== planContentHash(document) ||
      document.materialsApproval.content !== deliveryHash(document.materials)) {
    throw new Error("La revisión no conserva un plan y materiales aprobados coherentes.");
  }
  requireValid(routeIssues(document, context.lessons));
  requireValid(completeSessionPlan(document, context.lessons));
  const sourceHash = deliveryHash(document);
  document.planApproval = null;
  document.materialsApproval = null;
  document.restoredFrom = { revision: sourceRevision, documentHash: sourceHash };
  document.stalePlans = document.agenda.filter(session => document.stalePlans.includes(session.id) ||
    document.planInputHashes[session.id] !== sessionPlanInputHash(document, session, context)).map(session => session.id);
  document.staleMaterials = document.agenda.filter(session => document.staleMaterials.includes(session.id) ||
    document.materialInputHashes[session.id] !== sessionMaterialInputHash(document, session, context) ||
    !document.materials[session.id] || reviewSessionMaterials(document, session, document.materials[session.id],
      sessionSources(session, context.sources).map(source => source.id), context.lessons).qa_metadata.human_review_required).map(session => session.id);
  return { document, sourceHash, sourceRevision, academyPlanMatches: data.document.planApproval.nexus === context.nexusHash };
}

export async function restoreDeliveryDraft(admin: SupabaseClient, workspace: DeliveryWorkspace, sourceRevision: number, sourceHash: string) {
  const preview = await previewDeliveryRestore(admin, workspace, sourceRevision);
  if (preview.sourceHash !== sourceHash) throw new Error("La revisión consultada cambió. Vuelve a previsualizarla.");
  return saveDeliveryWorkspace(admin, workspace, preview.document);
}

export async function editDelivery(admin: SupabaseClient, workspace: DeliveryWorkspace, kind: "CONFIG" | "AGENDA" | "HYBRID_ROUTE" | "PLAN" | "MATERIALS", value: unknown, sessionId?: string, syllabusHash?: string) {
  const document = structuredClone(workspace.document);
  const context = await readDeliveryContext(admin, workspace.artifact_id, workspace.organization_id);
  if (kind === "CONFIG") {
    document.config = deliveryConfigSchema.parse(value);
    if (deliveryHash(document.config) === deliveryHash(workspace.document.config)) return workspace.revision;
    delete document.academyDistribution;
    document.stalePlans = document.agenda.map(session => session.id);
    document.staleMaterials = document.agenda.map(session => session.id);
  } else {
    const changed = Boolean(document.syllabusHash && document.syllabusHash !== context.syllabusHash);
    const replacingAgenda = kind === "HYBRID_ROUTE" || (kind === "AGENDA" && document.config.mode === "SYNCHRONOUS");
    if (!context.syllabusApproved || (syllabusHash && syllabusHash !== context.syllabusHash) ||
        (changed && !(replacingAgenda && syllabusHash === context.syllabusHash))) {
      throw new Error("El temario cambió. Actualiza la ficha y vuelve a proponer la agenda.");
    }
    if (kind === "HYBRID_ROUTE") {
      if (document.config.mode !== "HYBRID") throw new Error("El recorrido combinado requiere modalidad híbrida.");
      const parsed = z.object({ agenda: agendaSchema, route: hybridRouteSchema }).strict().parse(value);
      requireValid(agendaIssues(parsed.agenda, context.lessons, document.config.sessionCount, false));
      requireValid(hybridRouteIssues(parsed.route, parsed.agenda, context.lessons));
      if (!changed && document.hybridRoute && deliveryHash(parsed.agenda) === deliveryHash(document.agenda) && deliveryHash(parsed.route) === deliveryHash(document.hybridRoute)) return workspace.revision;
      document.agenda = parsed.agenda;
      document.hybridRoute = parsed.route;
      document.syllabusHash = context.syllabusHash;
      const previous = workspace.document;
      delete document.academyDistribution;
      if (previous.hybridRoute && previous.syllabusHash === context.syllabusHash && !routeIssues(previous, context.lessons).length) {
        const before = academyScope(previous, context.modules);
        const after = academyScope(document, context.modules);
        if (before.routeHash && after.distributionFingerprint && before.distributionFingerprint === after.distributionFingerprint) {
          document.academyDistribution = { fingerprint: after.distributionFingerprint, routeHash: before.routeHash };
        }
      }

      const previousSessions = new Map(previous.agenda.map(session => [session.id, session]));
      const pendingMaterials = new Set(previous.staleMaterials);
      document.stalePlans = document.agenda.flatMap(session => {
        const oldSession = previousSessions.get(session.id);
        const plan = previous.plans[session.id];
        if (changed || !oldSession || deliveryHash(oldSession) !== deliveryHash(session)) {
          pendingMaterials.add(session.id);
          return [session.id];
        }
        if (!plan || previous.stalePlans.includes(session.id) ||
            previous.planInputHashes[session.id] !== sessionPlanInputHash(previous, oldSession, context) ||
            planIssues(session, plan, document.config, context.lessons).length || hybridPlanIssues(document, session, plan).length) {
          return [session.id];
        }
        // La aprobación del recorrido se renueva. El plan validado conserva el contenido y sus materiales.
        document.planInputHashes[session.id] = sessionPlanInputHash(document, session, context);
        return [];
      });
      document.staleMaterials = document.agenda.filter(session => pendingMaterials.has(session.id)).map(session => session.id);
    } else if (kind === "AGENDA") {
      document.agenda = agendaSchema.parse(value);
      requireValid(agendaIssues(document.agenda, context.lessons, document.config.sessionCount, document.config.mode !== "HYBRID"));
      if (document.config.mode === "HYBRID" && document.hybridRoute) requireValid(hybridRouteIssues(document.hybridRoute, document.agenda, context.lessons));
      document.syllabusHash = context.syllabusHash;
      for (const session of document.agenda) {
        const previous = workspace.document.agenda.find(item => item.id === session.id);
        if (changed || !previous || deliveryHash(previous) !== deliveryHash(session)) {
          document.stalePlans = [...new Set([...document.stalePlans, session.id])];
          document.staleMaterials = [...new Set([...document.staleMaterials, session.id])];
        }
      }
    } else {
      const session = document.agenda.find(item => item.id === sessionId);
      if (!session) throw new Error("Sesión ajena al curso.");
      if (kind === "PLAN") {
        const plan = sessionPlanSchema.parse(value);
        if (deliveryHash(plan) !== deliveryHash(document.plans[session.id] ?? null)) {
          document.staleMaterials = [...new Set([...document.staleMaterials, session.id])];
        }
        document.plans[session.id] = plan;
        document.planInputHashes[session.id] = sessionPlanInputHash(document, session, context);
        document.stalePlans = document.stalePlans.filter(id => id !== session.id);
      }
      else {
        const material = sessionMaterialsSchema.parse(value);
        if (!document.plans[session.id]) throw new Error("Falta el plan de sesión.");
        requireValid(materialIssues(document.plans[session.id], material, sessionSources(session, context.sources).map(source => source.id), false));
        document.materials[session.id] = material;
        document.materialInputHashes[session.id] = sessionMaterialInputHash(document, session, context);
        document.staleMaterials = document.staleMaterials.filter(id => id !== session.id);
      }
    }
  }
  // Las revisiones anteriores se conservan en snapshots de ejecución; editar no dispara IA.
  if (kind !== "MATERIALS") document.planApproval = null;
  document.materialsApproval = null;
  return saveDeliveryWorkspace(admin, workspace, document);
}
export async function approveDelivery(admin: SupabaseClient, workspace: DeliveryWorkspace, operation: "PLAN" | "MATERIALS", userId: string, reviewerEmail?: string | null) {
  const document = structuredClone(workspace.document);
  let context = await readDeliveryContext(admin, workspace.artifact_id, workspace.organization_id);
  requireValid(completeSessionPlan(document, context.lessons));
  if (document.agenda.some(session => document.stalePlans.includes(session.id))) throw new Error("Hay planes de sesión pendientes de actualizar.");
  if (document.agenda.some(session => document.planInputHashes[session.id] !== sessionPlanInputHash(document, session, context))) throw new Error("Las entradas del plan cambiaron. Actualiza las sesiones afectadas.");
  if (!context.syllabusApproved || document.syllabusHash !== context.syllabusHash) throw new Error("El plan no corresponde al temario aprobado actual.");
  if (document.config.mode === "HYBRID") assertAcademyPlans(academyScope(document, context.modules), context.nexus);
  if (operation === "MATERIALS") {
    if (document.config.mode === "HYBRID") await assertAcademyMaterialsCurrent(admin, workspace.artifact_id);
    if (!deliveryReadiness(document, context).planReady || context.curation?.state !== "PHASE2_APPROVED") throw new Error("Aprueba el plan y la curación vigentes antes de aprobar materiales.");
    for (const session of document.agenda) {
      if (document.staleMaterials.includes(session.id)) throw new Error("Hay materiales de sesión pendientes de actualizar.");
      if (document.materialInputHashes[session.id] !== sessionMaterialInputHash(document, session, context)) throw new Error("Las fuentes o el plan de una sesión cambiaron. Actualiza sus materiales.");
      if (!document.materials[session.id]) throw new Error(`Faltan materiales de ${session.title}.`);
      if (!document.materials[session.id].documents) throw new Error(`Actualiza los documentos de ${session.title} antes de aprobar materiales.`);
      requireValid(reviewSessionMaterials(document, session, document.materials[session.id],
        sessionSources(session, context.sources).map(source => source.id), context.lessons).qa_metadata.warnings);
      buildHybridSessionTemplate(workspace, session.id, context);
    }
  }
  // Una intención de aprobación coordina los casos de uso QA de plan y materiales con sus
  // validadores, sin escrituras SQL de estado propias. La ruta ya verificó identidad, rol
  // revisor y organización (requireDeliveryAccess con review=true).
  if (document.config.mode === "HYBRID") {
    if (operation === "PLAN" && context.nexusState !== "STEP_APPROVED") {
      const result = await setInstructionalPlanStatus(admin, {
        artifactId: workspace.artifact_id, organizationId: workspace.organization_id, status: "STEP_APPROVED", reviewerEmail,
      });
      if (!result.success) throw new Error(result.error || "El plan Nexus no cumple sus controles.");
    }
    if (operation === "MATERIALS" && context.materials?.state !== "PHASE3_APPROVED") {
      if (!context.materials?.id) throw new Error("Faltan materiales Nexus.");
      let materials = await readOrganizationMaterials(admin, context.materials.id, workspace.organization_id);
      if (!materials) throw new Error("Faltan materiales Nexus.");
      if (materials.state !== "PHASE3_READY_FOR_QA") {
        const submitted = await submitMaterialsToQa(admin, { artifactId: workspace.artifact_id, materials });
        if (!submitted.success) throw new Error(submitted.error || "Nexus no está listo para QA.");
        // El envío cambia estado y fecha: la decisión compara contra el paquete releído.
        materials = await readOrganizationMaterials(admin, context.materials.id, workspace.organization_id);
        if (!materials) throw new Error("Faltan materiales Nexus.");
      }
      const result = await applyMaterialsQaDecision(admin, {
        artifactId: workspace.artifact_id, materials, decision: "APPROVED", reviewedBy: reviewerEmail || userId,
      });
      if (!result.success) throw new Error(result.error || "Los materiales Nexus no cumplen sus controles.");
    }
    context = await readDeliveryContext(admin, workspace.artifact_id, workspace.organization_id);
  }
  requireValid(completeSessionPlan(document, context.lessons));
  if (!context.syllabusApproved || document.syllabusHash !== context.syllabusHash) throw new Error("El temario cambió durante la aprobación.");
  if (document.config.mode === "HYBRID") assertAcademyPlans(academyScope(document, context.modules), context.nexus);
  const approval = {
    revision: workspace.revision, userId, syllabus: context.syllabusHash, nexus: context.nexusHash,
    sources: context.sourcesHash, content: operation === "PLAN" ? planContentHash(document) : deliveryHash(document.materials),
  };
  if (operation === "PLAN") { document.planApproval = approval; document.materialsApproval = null; }
  else document.materialsApproval = approval;
  const sourceSettings = await readCourseSourcePolicy(admin, workspace.artifact_id);
  if (sourceSettings && sourceSettings.policy !== "WEB_ONLY") {
    const sourceApproval = await admin.rpc("assert_course_source_delivery", { p_artifact: workspace.artifact_id, p_phase: operation });
    if (sourceApproval.error) throw new Error("El contenido de sesión necesita respaldo documental vigente antes de aprobarse.");
  }
  const { data, error } = await admin.rpc("approve_course_delivery", {
    p_artifact_id: workspace.artifact_id, p_organization_id: workspace.organization_id, p_revision: workspace.revision,
    p_document: document, p_syllabus: context.modules, p_nexus: context.nexus, p_materials: context.materials,
    p_sources: context.allSources, p_phase: operation,
  });
  if (error) throw deliverySqlError("APPROVE", error);
  return data;
}
export interface DeliveryRunUnit { id: string; ready: boolean; model?: string; error?: string; attempts?: number; generating?: boolean; retryable?: boolean }
export interface DeliveryRunSnapshot {
  slideIteration?: { sessionId: string; instructions: string };
  locked?: string[];
  document: DeliveryWorkspace["document"];
  context: Pick<DeliveryContext, "title" | "modules" | "lessons" | "syllabusHash" | "nexusHash" | "sourcesHash" | "sources">;
  settings: Awaited<ReturnType<typeof resolveDeliverySettings>>;
}
export async function reserveDeliveryRun(admin: SupabaseClient, workspace: DeliveryWorkspace, operation: DeliveryOperation, locked: string[] = [], slideIteration?: DeliveryRunSnapshot["slideIteration"]) {
  const context = await readDeliveryContext(admin, workspace.artifact_id, workspace.organization_id);
  const document = workspace.document;
  if (slideIteration && (operation !== "MATERIALS" ||
    !document.agenda.some(session => session.id === slideIteration.sessionId) || !document.materials[slideIteration.sessionId])) {
    throw new Error("La sesión no tiene diapositivas disponibles para iterar.");
  }
  if (document.config.mode === "NEXUS") throw new Error("Selecciona modalidad sincrónica o híbrida antes de generar sesiones.");
  if (!context.syllabusApproved) throw new Error("Aprueba el temario antes de generar sesiones.");
  if (locked.length && (operation !== "AGENDA" || document.syllabusHash !== context.syllabusHash ||
    locked.some(id => !document.agenda.some(item => item.id === id)))) throw new Error("Revisa las sesiones protegidas y el temario vigente.");
  if (!context.lessons.length || context.lessons.length > DELIVERY_LIMITS.lessons) throw new Error("El temario supera los límites de lecciones admitidos o está vacío.");
  if (operation === "AGENDA" && (document.config.sessionCount || context.modules.length) > DELIVERY_LIMITS.sessions) throw new Error("Configura una cantidad de sesiones dentro del límite antes de generar la agenda.");
  if (operation !== "AGENDA" && document.syllabusHash !== context.syllabusHash) throw new Error("Regenera la agenda: el temario cambió.");
  if (operation === "PLAN") {
    requireValid(agendaIssues(document.agenda, context.lessons, document.config.sessionCount, document.config.mode !== "HYBRID"));
    requireValid(routeIssues(document, context.lessons));
  }
  if (operation === "MATERIALS") {
    if (!deliveryReadiness(document, context).planReady || context.curation?.state !== "PHASE2_APPROVED") throw new Error("Se requieren plan y fuentes aprobados y vigentes.");
    for (const session of document.agenda) {
      if (!context.sources.some(source => session.coverage.some(coverage => coverage.lessonId === source.lessonId))) throw new Error(`Faltan fuentes aprobadas para ${session.title}.`);
    }
  }
  const snapshot: DeliveryRunSnapshot = {
    ...(slideIteration ? { slideIteration } : {}),
    locked,
    document: structuredClone(document),
    context: { title: context.title, modules: context.modules, lessons: context.lessons, syllabusHash: context.syllabusHash, nexusHash: context.nexusHash, sourcesHash: context.sourcesHash, sources: context.sources },
    settings: await resolveDeliverySettings(admin, workspace.organization_id, operation),
  };
  const units: DeliveryRunUnit[] = operation === "AGENDA" ? [{ id: randomUUID(), ready: false }] :
    document.agenda.map(session => ({ id: session.id, ready: slideIteration ? session.id !== slideIteration.sessionId : operation === "PLAN"
      ? Boolean(document.plans[session.id]) && !document.stalePlans.includes(session.id) && document.planInputHashes[session.id] === sessionPlanInputHash(document, session, context)
        && !planIssues(session, document.plans[session.id], document.config, context.lessons).length && !hybridPlanIssues(document, session, document.plans[session.id]).length
      : Boolean(document.materials[session.id]?.documents) && !document.staleMaterials.includes(session.id) && document.materialInputHashes[session.id] === sessionMaterialInputHash(document, session, context) &&
        !reviewSessionMaterials(document, session, document.materials[session.id],
          sessionSources(session, context.sources).map(source => source.id), context.lessons).qa_metadata.human_review_required }));
  if (units.every(unit => unit.ready)) throw new Error("Las sesiones ya tienen contenido. Edita la unidad que requiere cambios o modifica su agenda antes de generar pendientes.");
  const { data, error } = await admin.rpc("reserve_course_delivery_run", {
    p_artifact_id: workspace.artifact_id, p_organization_id: workspace.organization_id, p_revision: workspace.revision,
    p_operation: operation, p_snapshot: snapshot, p_units: units,
  });
  if (error) throw deliverySqlError("RESERVE", error);
  return data as string;
}
