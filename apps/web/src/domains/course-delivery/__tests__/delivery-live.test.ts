import { academyAgenda } from "../lib/agenda-targets";
import {test} from "node:test";
import assert from "node:assert/strict";
import {load} from "../../../app/login/__tests__/source-test-loader";
import {buildEnginePreparation} from "../services/delivery-live-payload";
import {engineSessionManifestSchema} from "../types/engine-preparation.contract";
import {emptyDeliveryDocument,type DeliveryWorkspace} from "../types/delivery.schemas";
const id=(n:number)=>`00000000-0000-4000-8000-${String(n).padStart(12,"0")}`;
function fixture(){
  const document=emptyDeliveryDocument();
  document.config.mode="SYNCHRONOUS";
  document.agenda=[{id:id(2),title:"Sesión",minutes:60,objectives:["Aplicar"],coverage:[{lessonId:"lesson-1",scope:"Completo",review:false}],evidence:"Práctica"}];
  document.plans[id(2)]={blocks:[{id:"actividad-1",purpose:"Aplicar",minutes:60,explanation:"Explicación privada",activity:"Resolver",criteria:["Justifica"],resources:[]}],nexusLinks:[]};
  document.materials[id(2)]={quizzes:[{id:"quiz-1",blockId:"actividad-1",question:"¿Cómo justificas el caso?",options:["Con evidencia","Sin evidencia","Sin datos","Por intuición"],correct:0,explanation:"EXPLICACION RESERVADA",sourceRefs:["source"]}],concepts:[],preparation:{understand:"PRIVADO",explain:"",conduct:"",deepen:"",expand:""},slides:[{title:"Concepto",points:["Idea pública"],notes:"NOTA PRIVADA",sourceRefs:[]}],activities:[{id:"actividad-1",title:"Práctica",instructions:"Resuelve",template:"Plantilla",answer:"RESPUESTA PRIVADA",criteria:["CRITERIO PRIVADO"],sourceRefs:[]}]};
  return {workspace:{artifact_id:id(1),organization_id:id(3),revision:7,document} satisfies DeliveryWorkspace,target:{organization_slug:"empresa",course_id:id(4),session_id:id(5)}};
}
test("entrega revisión estable, preparación privada y recursos públicos separados",()=>{
  const {workspace,target}=fixture();
  const result=buildEnginePreparation(workspace,id(2),target,id(6));
  assert.deepEqual(result,buildEnginePreparation(workspace,id(2),target,id(6)));
  assert.equal(result.manifest.course_id,target.course_id);
  assert.equal(result.manifest.quizzes.length,1);
  assert.equal(result.manifest.quizzes[0].correct,0);
  assert.equal(result.manifest.quizzes[0].question,"¿Cómo justificas el caso?");
  assert.doesNotMatch(JSON.stringify(result),/EXPLICACION RESERVADA/);
  assert.equal(result.manifest.scenes[0].description,"Idea pública");
  assert.match(result.manifest.revision,/:7$/);
  assert.doesNotMatch(JSON.stringify([result.manifest.scenes,result.manifest.practices]),/PRIVAD/);
  assert.equal(result.manifest.preparation?.speaker_notes[0].content,"NOTA PRIVADA");
  assert.equal(result.manifest.preparation?.blocks[0].practice_ids[0],result.manifest.practices[0].id);
  assert.doesNotMatch(JSON.stringify(result),/RESPUESTA PRIVADA/);
  workspace.revision++;
  const next=buildEnginePreparation(workspace,id(2),target,id(6));
  assert.equal(next.manifest.scenes[0].id,result.manifest.scenes[0].id);
  assert.equal(next.manifest.quizzes[0].id,result.manifest.quizzes[0].id);
  assert.notEqual(next.manifest.revision,result.manifest.revision);
});
test("rechaza sesión ajena y exceso de límites sin truncar la preparación",()=>{
  const {workspace,target}=fixture();
  assert.throws(()=>buildEnginePreparation(workspace,id(9),target,id(6)),/sesión/);
  workspace.document.materials[id(2)].slides[0].points=["x".repeat(501)];
  assert.throws(()=>buildEnginePreparation(workspace,id(2),target,id(6)),/500 caracteres/);
  workspace.document.materials[id(2)].slides=Array.from({length:13},()=>({title:"Título",points:["Texto"],notes:"",sourceRefs:[]}));
  assert.throws(()=>buildEnginePreparation(workspace,id(2),target,id(6)),/12 láminas/);
});
test("cambiar a Nexus no permite entregar materiales síncronos anteriores",()=>{
  const {workspace,target}=fixture();workspace.document.config.mode="NEXUS";
  assert.throws(()=>buildEnginePreparation(workspace,id(2),target,id(6)),/Nexus/);
});

test("rechaza tiempos incompatibles y notas vinculadas a escenas ajenas",()=>{
  const {workspace,target}=fixture();
  workspace.document.plans[id(2)].blocks[0].minutes=59;
  assert.throws(()=>buildEnginePreparation(workspace,id(2),target,id(6)),/tiempos/);
  workspace.document.plans[id(2)].blocks[0].minutes=60;
  const {manifest}=buildEnginePreparation(workspace,id(2),target,id(6));
  manifest.preparation!.speaker_notes[0].scene_id=id(99);
  assert.equal(engineSessionManifestSchema.safeParse(manifest).success,false);
});

test("reutiliza una preparación aprobada en dos aulas y distingue la revisión obsoleta de la falta de aprobación", async () => {
  const { workspace, target } = fixture();
  let ready = true;
  const posts: ReturnType<typeof buildEnginePreparation>[] = [];
  const proposals: unknown[] = [];
  const { deliverLivePreparation, sendLiveAgenda } = load<typeof import("../services/delivery-live")>(
    "src/domains/course-delivery/services/delivery-live.ts",
    {
      "../../course-sources/course-source-publication": { assertCourseSourcePublication: async () => null },
      "../../../lib/server/env": { getOptionalServerEnvValue: () => "https://academy.example.test" },
      "./delivery-access": { requireDeliveryAccess: async () => ({
        admin: {}, tenant: { userId: id(6), organizationId: id(3), organizationSlug: target.organization_slug },
      }) },
      "./delivery-repository": { readDeliveryWorkspace: async () => workspace, readDeliveryContext: async () => ({ title: "Curso", sources: [{ id: "source", lessonId: "lesson-1" }] }) },
      "./delivery-readiness": { deliveryReadiness: () => ({ materialsReady: ready }) },
      "../config/delivery-enabled": { deliveryEnabled: () => true },
      "./delivery-live-payload": { buildEnginePreparation },
      "../lib/agenda-targets": { academyAgenda },
      "../types/engine-preparation.contract": {},
      "../types/engine-session-documents.contract": { ENGINE_PREPARATION_MAX_BYTES: 256 * 1024 },
    },
    { Uint8Array, AbortSignal, fetch: async (_url: URL, options: { body: string }) => {
      const payload = JSON.parse(options.body);
      if (payload.type === "agenda") {
        proposals.push(payload);
        return Response.json({ artifact_id: payload.artifact_id, revision: payload.revision });
      }
      const post = JSON.parse(options.body) as ReturnType<typeof buildEnginePreparation>;
      posts.push(post);
      return Response.json({ delivered: true, session_id: post.session_id, engine_revision: post.manifest.revision });
    } },
  );
  await sendLiveAgenda(workspace.artifact_id, workspace.revision);
  assert.deepEqual(proposals, [{ type: "agenda", actor_id: id(6), organization_slug: "empresa",
    artifact_id: id(1), revision: 7, title: "Curso", agenda: academyAgenda(workspace.document.agenda) }]);
  await assert.rejects(sendLiveAgenda(workspace.artifact_id, 6), /revisión/);
  const second = { ...target, session_id: id(7) };
  for (const destination of [target, second]) {
    assert.equal((await deliverLivePreparation(workspace.artifact_id, workspace.revision, id(2), destination)).sessionId, destination.session_id);
  }
  assert.equal(posts.length, 2);
  assert.equal(posts[1].session_id, second.session_id);
  assert.deepEqual(posts[1].manifest, posts[0].manifest);
  await assert.rejects(deliverLivePreparation(workspace.artifact_id, workspace.revision - 1, id(2), second), /Actualiza el estado/);
  ready = false;
  await assert.rejects(sendLiveAgenda(workspace.artifact_id, 7), /aprobación/);
  assert.equal(proposals.length, 1);
  await assert.rejects(deliverLivePreparation(workspace.artifact_id, workspace.revision, id(2), second), /aprueba los materiales/);
  assert.equal(posts.length, 2);
});
