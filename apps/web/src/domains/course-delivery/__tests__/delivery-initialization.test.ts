import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "../../../app/login/__tests__/source-test-loader";
import { deliveryConfigSchema, emptyDeliveryDocument, type DeliveryWorkspace } from "../types/delivery.schemas";
import * as policy from "../lib/delivery-initialization-policy";
import { deliveryHash } from "../lib/delivery-hash";
import * as statusError from "../../artifacts/lib/artifact-status-error";
import * as videoPolicy from "../../video-duration/video-duration-policy";
import { CANONICAL_PLATFORM_ROLES } from "../../../utils/auth/platform-role";

const workspace = (): DeliveryWorkspace => ({artifact_id:"course",organization_id:"organization",revision:0,document:emptyDeliveryDocument()});

test("modalidades válidas conservan Nexus anterior y no admiten valores inválidos ni sesiones apagadas", () => {
  assert.equal(policy.validateInitialDeliveryConfig(undefined,false).mode,"NEXUS");
  assert.equal(policy.validateInitialDeliveryConfig({mode:"HYBRID",sessionCount:2,sessionMinutes:60},true).mode,"HYBRID");
  assert.throws(()=>policy.validateInitialDeliveryConfig({mode:"SYNCHRONOUS"},false),error=>error instanceof policy.DeliveryInitializationError && error.status===403);
  for(const value of [{mode:"OTHER"},{mode:"HYBRID",sessionCount:0},{mode:"HYBRID",sessionMinutes:14},{mode:"HYBRID",organizationId:"foreign"}]) assert.throws(()=>policy.validateInitialDeliveryConfig(value,true));
  assert.equal(policy.validateInitialDeliveryConfig({mode:"NEXUS",sessionMinutes:0},false).sessionMinutes,90);
});

test("inicializar no muta el documento anterior ni sobrescribe contenido guardado", () => {
  const previous=workspace();
  const config=deliveryConfigSchema.parse({mode:"SYNCHRONOUS",sessionCount:2,sessionMinutes:60});
  const document=policy.initialDeliveryDocument(previous,config)!;
  assert.equal(previous.document.config.mode,"NEXUS");
  assert.equal(document.config.sessionCount,2);
  const saved={...previous,revision:1,document};
  assert.equal(policy.initialDeliveryDocument(saved,config),null);
  assert.throws(()=>policy.initialDeliveryDocument(saved,deliveryConfigSchema.parse({mode:"HYBRID"})),error=>error instanceof policy.DeliveryInitializationError && error.status===409);
});

test("persistencia inicial conserva organización y revisión y propaga el fallo sin confirmar", async () => {
  const effects: string[]=[];
  const current=workspace();
  const admin={};
  let fail=false;
  const service=load<{initializeArtifactDelivery:(admin:object,id:string,org:string,config:unknown)=>Promise<void>}>("src/domains/course-delivery/services/delivery-initialization.ts",{
    "../config/delivery-enabled":{deliveryEnabled:()=>true},
    "../lib/delivery-initialization-policy":policy,
    "./delivery-repository":{
      readDeliveryWorkspace:async(client:object,id:string,org:string)=>{assert.equal(client,admin);assert.equal(id,current.artifact_id);assert.equal(org,current.organization_id);effects.push("read");return current;},
      saveDeliveryWorkspace:async(client:object,previous:DeliveryWorkspace,document:DeliveryWorkspace["document"])=>{assert.equal(client,admin);assert.equal(previous.revision,0);assert.equal(document.config.mode,"SYNCHRONOUS");effects.push("save");if(fail)throw new Error("CONFLICT");},
    },
  });
  await service.initializeArtifactDelivery(admin,"course","organization",{mode:"NEXUS"});
  assert.deepEqual(effects,[]);
  await service.initializeArtifactDelivery(admin,"course","organization",{mode:"SYNCHRONOUS"});
  assert.deepEqual(effects,["read","save"]);
  fail=true;
  await assert.rejects(service.initializeArtifactDelivery(admin,"course","organization",{mode:"SYNCHRONOUS"}),/CONFLICT/);
});

function generationFixture(options: {
  enabled?: boolean;
  failSetup?: boolean;
  previousMode?: "NEXUS" | "SYNCHRONOUS";
  tenant?: { userId: string; organizationId: string; platformRole: string | null } | null;
} = {}) {
  const effects: string[]=[];
  const id="10000000-0000-4000-8000-000000000001";
  const filtros: Array<[string, string, unknown]> = [];
  const organizaciones: Array<[string, unknown]> = [];
  const consultas: string[] = [];
  const metadata = { original_input: { deliveryConfig: { mode: options.previousMode } } };
  const consulta = (operacion: string) => Object.assign(Promise.resolve({ error: null }), {
    eq(campo: string, valor: unknown) {
      filtros.push([operacion, campo, valor]);
      return this;
    },
    select() { return this; },
    async single() { return { data: { id, state: "DRAFT", generation_metadata: metadata }, error: null }; },
    async maybeSingle() { return { data: { id, state: "DRAFT", generation_metadata: metadata }, error: null }; },
  });
  const database = { from(tabla: string) {
    consultas.push(tabla);
    return {
      insert(datos: { organization_id: string }) {
        effects.push("insert");
        organizaciones.push(["insert", datos.organization_id]);
        return { select: () => ({ single: async () => options.previousMode
          ? { data: null, error: { code: "23505" } } : { data: { id }, error: null } }) };
      },
      select: () => consulta("select"),
      update: () => consulta("update"),
    };
  } };
  const action=load<typeof import("../../artifacts/actions/artifact.actions")>("src/domains/artifacts/actions/artifact.actions.ts",{
    "@/lib/server/background-function-client":{dispatchBackgroundFunctionJson:async(_funcion:string,datos:{organizationId:string})=>{
      effects.push("dispatch");
      organizaciones.push(["dispatch", datos.organizationId]);
    }},
    "@/domains/course-sources/course-source-settings":{},"@/domains/course-sources/course-source-error":{},"@/domains/course-sources/course-source-generation":{},
    "@/domains/course-sources/course-source-base-progress":{},"@/domains/course-sources/course-source-generation.service":{},
    "@/lib/server/model-settings":{},"../lib/artifact-base-validation":{},"../lib/artifact-status-error":statusError,
    "../lib/artifact-generation-failure": { markArtifactGenerationFailed: async (
      ...argumentos: Parameters<typeof import("../../artifacts/lib/artifact-generation-failure").markArtifactGenerationFailed>
    ) => {
      effects.push("failed");
      organizaciones.push(["failed", argumentos[6]?.execution.organizationId]);
    } },
    "../../course-delivery/actions/delivery-initialization.actions":{configureCreatedArtifactDeliveryAction:async(artifactId:string)=>{assert.equal(artifactId,id);effects.push("configure");if(options.failSetup)throw new Error("No se pudo configurar");}},
    "../../course-delivery/lib/delivery-initialization-policy":policy,
    "../../course-delivery/lib/delivery-hash":{deliveryHash},
    "../../course-delivery/config/delivery-enabled":{deliveryEnabled:()=>options.enabled!==false},
    "@/lib/pipeline-generation-policy":{},"@/lib/errors":{getErrorMessage:(error:Error)=>error.message},
    "@/utils/supabase/server":{createClient:async()=>database},
    "@/utils/auth/platform-role": { CANONICAL_PLATFORM_ROLES },
    "@/lib/server/tenant-context":{resolveActiveTenantContext:async()=>options.tenant === undefined
      ? { organizationId:"org", userId:"user", platformRole:"CONSTRUCTOR" } : options.tenant},
    "@/lib/server/artifact-action-auth":{getAuthenticatedUser:async()=>({userId:"user"})},
    "@/lib/server/pipeline-dirty-actions":{markDownstreamDirtyAction:async(artifactId:string,step:number)=>{assert.equal(artifactId,id);effects.push(`dirty:${step}`);return {success:true};}},
    "@/domains/video-duration/video-duration-policy":videoPolicy,
  },{console:{...console,error(){}}});
  return {
    effects, filtros, organizaciones, consultas,
    generate: (mode = "SYNCHRONOUS") => action.generateArtifactAction({
      requestId: id, title: "Taller", description: "Descripción", targetAudience: "Equipo", expectedResults: "Aplicar",
      deliveryConfig: { mode } as Parameters<typeof action.generateArtifactAction>[0]["deliveryConfig"],
    }),
    regenerar: () => action.regenerateArtifactAction(id),
    marcarActivos: () => action.updateArtifactAssetsCompleteAction(id, true),
  };
}

test("creación guarda modalidad antes de despachar y Nexus conserva el camino anterior",async()=>{
  const live=generationFixture();assert.equal((await live.generate()).success,true);assert.deepEqual(live.effects,["insert","configure","dispatch"]);
  const legacy=generationFixture();assert.equal((await legacy.generate("NEXUS")).success,true);assert.deepEqual(legacy.effects,["insert","dispatch"]);
  assert.deepEqual(live.organizaciones, [["insert", "org"], ["dispatch", "org"]]);
});

test("configuración inválida o deshabilitada no crea ni genera y un fallo posterior evita despachar",async()=>{
  const disabled=generationFixture({enabled:false});assert.equal((await disabled.generate()).success,false);assert.deepEqual(disabled.effects,[]);
  const invalid=generationFixture();assert.equal((await invalid.generate("INVALID")).success,false);assert.deepEqual(invalid.effects,[]);
  const failed=generationFixture({failSetup:true});assert.equal((await failed.generate()).success,false);assert.deepEqual(failed.effects,["insert","configure","failed"]);
  assert.deepEqual(failed.organizaciones, [["insert", "org"], ["failed", "org"]]);
});

test("reintento confirma configuración idéntica sin otro despacho y rechaza cambiar la modalidad del mismo ID",async()=>{
  const same=generationFixture({previousMode:"SYNCHRONOUS"});assert.equal((await same.generate()).success,true);assert.deepEqual(same.effects,["insert","configure"]);
  assert.ok(same.filtros.some(([operacion, campo, valor]) => operacion === "select" && campo === "organization_id" && valor === "org"));
  const different=generationFixture({previousMode:"NEXUS"});assert.equal((await different.generate()).success,false);assert.deepEqual(different.effects,["insert"]);
});

test("las acciones de edición requieren contexto del actor y rol vigente antes de consultar artefactos", async () => {
  for (const tenant of [null, { organizationId: "org", userId: "otro", platformRole: "ADMIN" },
    { organizationId: "org", userId: "user", platformRole: null }]) {
    const f = generationFixture({ tenant });
    assert.equal((await f.generate()).success, false);
    assert.equal((await f.regenerar()).success, false);
    assert.equal((await f.marcarActivos()).success, false);
    assert.deepEqual(f.consultas, []);
    assert.deepEqual(f.effects, []);
  }
});

test("regenerar y marcar activos filtran la lectura y escritura por la misma organización", async () => {
  const regeneracion = generationFixture();
  assert.equal((await regeneracion.regenerar()).success, true);
  assert.deepEqual(regeneracion.organizaciones, [["dispatch", "org"]]);
  // Regenerar vacía la Base: Temario y siguientes quedan pendientes de revisión.
  assert.ok(regeneracion.effects.includes("dirty:1"));
  const activos = generationFixture();
  assert.equal((await activos.marcarActivos()).success, true);
  for (const f of [regeneracion, activos]) {
    assert.deepEqual(f.filtros.filter(([, campo]) => campo === "organization_id"),
      [["select", "organization_id", "org"], ["update", "organization_id", "org"]]);
  }
});

test("la acción de inicialización obtiene organización del acceso autorizado y rechaza antes de escribir",async()=>{
  const id="10000000-0000-4000-8000-000000000001";
  const effects:string[]=[];
  let allowed=true;
  const admin={};
  const action=load<{configureCreatedArtifactDeliveryAction:(id:string,config:unknown)=>Promise<void>}>("src/domains/course-delivery/actions/delivery-initialization.actions.ts",{
    "../services/delivery-access":{requireDeliveryAccess:async(artifactId:string)=>{assert.equal(artifactId,id);effects.push("authorize");if(!allowed)throw new Error("Curso ajeno");return {tenant:{organizationId:"trusted-organization"},admin};}},
    "../services/delivery-initialization":{initializeArtifactDelivery:async(client:object,artifactId:string,org:string)=>{assert.equal(client,admin);assert.equal(artifactId,id);assert.equal(org,"trusted-organization");effects.push("initialize");}},
  });
  await assert.rejects(action.configureCreatedArtifactDeliveryAction("invalid",{}));
  assert.deepEqual(effects,[]);
  await action.configureCreatedArtifactDeliveryAction(id,{mode:"SYNCHRONOUS"});
  assert.deepEqual(effects,["authorize","initialize"]);
  allowed=false;
  await assert.rejects(action.configureCreatedArtifactDeliveryAction(id,{}),/Curso ajeno/);
  assert.deepEqual(effects,["authorize","initialize","authorize"]);
});
