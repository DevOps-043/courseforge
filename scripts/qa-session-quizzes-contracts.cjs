// Cruce local de contratos reales. No consulta servidores ni escribe cursos.
const assert = require('node:assert/strict');
const { resolve, join } = require('node:path');
const { existsSync, mkdirSync } = require('node:fs');
const { buildSync } = require('esbuild');

const [learningCheckout, hubCheckout] = process.argv.slice(2);
if (!learningCheckout || !hubCheckout) {
  console.error('Uso: node scripts/qa-session-quizzes-contracts.cjs <checkout-Academy> <checkout-Hub>');
  process.exitCode = 1;
} else {
  const academyContract = join(resolve(learningCheckout), 'apps/web/src/features/live/engine-preparation.contract.ts');
  const academyDomain = join(resolve(learningCheckout), 'apps/web/src/features/live/live-studio-domain.ts');
  const hubContract = join(resolve(hubCheckout), 'src/shared/live-studio.contract.ts');
  for (const file of [academyContract, academyDomain, hubContract]) assert.ok(existsSync(file), `Falta el contrato local: ${file}`);
  mkdirSync('.tmp', { recursive: true });
  const code = `
    import assert from 'node:assert/strict';
    import {documentFixture} from './apps/web/src/domains/course-delivery/__tests__/delivery-documents.fixture';
    import {buildEnginePreparation} from './apps/web/src/domains/course-delivery/services/delivery-live-payload';
    import {enginePreparationSchema} from ${JSON.stringify(academyContract)};
    import {applyStudioCommand,emptyStudioState,projectStudioState} from ${JSON.stringify(academyDomain)};
    import {studioSnapshotSchema} from ${JSON.stringify(hubContract)};
    const {workspace,id,context}=documentFixture();const uid=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
    const actor={id:uid(9),name:'Instructor QA',canManage:true,courseId:id,status:'scheduled'};
    const student={...actor,id:uid(8),name:'Participante QA',canManage:false};
    const manifest=enginePreparationSchema.parse(buildEnginePreparation(workspace,id,{organization_slug:'empresa',session_id:id,course_id:id},actor.id,context)).manifest;
    const now=new Date().toISOString();let state=applyStudioCommand(emptyStudioState(),{type:'import_engine',manifest},actor,uid(10),now,()=>uid(11));
    assert.equal(state.quizzes.length,1);assert.equal(state.active_quiz_id,null);
    const snapshot=a=>({session_id:id,user_id:a.id,can_manage:a.canManage,title:'Clase QA',server_time:now,state:projectStudioState(state,a,now),asset_urls:{}});
    assert.equal(studioSnapshotSchema.safeParse(snapshot(actor)).success,true);
    const unpublishedParticipantAccepted=studioSnapshotSchema.safeParse(snapshot(student)).success;
    state=applyStudioCommand(state,{type:'publish_quiz',quiz_id:state.quizzes[0].id},actor,uid(12),now,()=>uid(13));
    assert.equal(studioSnapshotSchema.safeParse(snapshot(student)).success,true);
    assert.equal('correct' in projectStudioState(state,student,now).quizzes[0],false);
    state=applyStudioCommand(state,{type:'answer_quiz',quiz_id:state.quizzes[0].id,answer:0},student,uid(14),now,()=>uid(15));
    assert.equal(state.answers[0].answer,0);assert.throws(()=>applyStudioCommand(state,{type:'import_engine',manifest},actor,uid(16),now,()=>uid(17)),/trabajo/);
    state=applyStudioCommand(state,{type:'quiz',quiz:{...state.quizzes[0],id:uid(18)}},actor,uid(19),now,()=>uid(20));assert.equal(state.quizzes.length,2);
    console.log(JSON.stringify({academyImport:true,instructorHubContract:true,participantAfterPublish:true,answerStored:true,privateKeyHidden:true,reimportWithAnswersRejected:true,additionalQuiz:true,unpublishedParticipantAccepted}));
    if(!unpublishedParticipantAccepted){console.error('Compatibilidad pendiente: Academy incluye quizzes inactivos en el snapshot del participante que Hub rechaza.');process.exitCode=1;}
  `;
  const output = resolve('.tmp/session-quizzes-contracts-check.cjs');
  buildSync({ stdin: { contents: code, resolveDir: process.cwd(), loader: 'ts' }, outfile: output, bundle: true, platform: 'node', format: 'cjs', logLevel: 'warning' });
  require(output);
}
