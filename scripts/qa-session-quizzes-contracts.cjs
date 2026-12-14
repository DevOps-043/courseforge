// Cruce local de contratos reales. No consulta servidores ni escribe cursos.
const assert = require('node:assert/strict');
const { resolve, join, posix } = require('node:path');
const { execFileSync } = require('node:child_process');
const { existsSync, mkdirSync } = require('node:fs');
const { build } = require('esbuild');

const [learningCheckout, hubCheckout, academyRef] = process.argv.slice(2);
if (!learningCheckout || !hubCheckout) {
  console.error('Uso: node scripts/qa-session-quizzes-contracts.cjs <checkout-Academy> <checkout-Hub> [revision-Academy]');
  process.exitCode = 1;
} else {
  const academyContract = join(resolve(learningCheckout), 'apps/web/src/features/live/engine-preparation.contract.ts');
  const academyDomain = join(resolve(learningCheckout), 'apps/web/src/features/live/live-studio-domain.ts');
  const hubContract = join(resolve(hubCheckout), 'src/shared/live-studio.contract.ts');
  const academyResponse = join(resolve(learningCheckout), 'apps/web/src/features/live/studio-response.ts');
  const academyStudioContract = join(resolve(learningCheckout), 'apps/web/src/features/live/live-studio.contract.ts');
  for (const file of [academyContract, academyDomain, hubContract]) assert.ok(existsSync(file), `Falta el contrato local: ${file}`);
  const academyGit = args => execFileSync('git', ['-C', resolve(learningCheckout), ...args], { encoding: 'utf8', maxBuffer: 8 * 1024 * 1024 });
  const academyRevision = academyGit(['rev-parse', '--verify', `${academyRef || 'HEAD'}^{commit}`]).trim();
  const hubRevision = execFileSync('git', ['-C', resolve(hubCheckout), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
  console.log(JSON.stringify({ academyRevision, academyScope: academyRef ? 'revision-git-con-negociacion' : 'working-tree-proyeccion-dominio', hubRevision }));
  const plugins = [];
  if (academyRef) {
    // Resuelve código de Git sin cambiar la rama ni escribir en el checkout de Academy.
    const files = new Set(academyGit(['ls-tree', '-r', '--name-only', academyRevision, '--', 'apps/web/src']).trim().split('\n'));
    const entryPaths = new Map([[academyContract, 'engine-preparation.contract.ts'], [academyDomain, 'live-studio-domain.ts'], [academyResponse, 'studio-response.ts'], [academyStudioContract, 'live-studio.contract.ts']].map(([path, file]) => [path, `apps/web/src/features/live/${file}`]));
    plugins.push({ name: 'revision-academy', setup(build) {
      build.onResolve({ filter: /.*/ }, args => {
        if (entryPaths.has(args.path)) return { path: entryPaths.get(args.path), namespace: 'revision-academy' };
        if (args.namespace !== 'revision-academy' || !args.path.startsWith('.')) return;
        const base = posix.normalize(posix.join(posix.dirname(args.importer), args.path));
        const path = [base, base + '.ts', base + '.tsx', base + '/index.ts'].find(candidate => candidate.startsWith('apps/web/src/') && files.has(candidate));
        if (!path) throw Error(`No se resolvió la dependencia de Academy: ${base}`);
        return { path, namespace: 'revision-academy' };
      });
      build.onLoad({ filter: /.*/, namespace: 'revision-academy' }, args => ({ contents: academyGit(['show', `${academyRevision}:${args.path}`]), loader: args.path.endsWith('.tsx') ? 'tsx' : 'ts', resolveDir: join(resolve(learningCheckout), posix.dirname(args.path)) }));
    } });
  }
  mkdirSync('.tmp', { recursive: true });
  const code = `
    import assert from 'node:assert/strict';
    import {documentFixture} from './apps/web/src/domains/course-delivery/__tests__/delivery-documents.fixture';
    import {buildEnginePreparation} from './apps/web/src/domains/course-delivery/services/delivery-live-payload';
    import {enginePreparationSchema} from ${JSON.stringify(academyContract)};
    import * as academyStudioContract from ${JSON.stringify(academyStudioContract)};
    import {applyStudioCommand,emptyStudioState,projectStudioState} from ${JSON.stringify(academyDomain)};
    import {projectStudioResponse} from ${JSON.stringify(academyResponse)};
    import {studioSnapshotSchema,studioResponseSchema,STUDIO_QUIZ_HEADER} from ${JSON.stringify(hubContract)};
    const {workspace,id,context,material}=documentFixture();const uid=n=>'10000000-0000-4000-8000-'+String(n).padStart(12,'0');
    material.quizzes.push({...material.quizzes[0],id:'segunda-pregunta',question:'¿Qué permite comprobar la evidencia?'});
    const actor={id:uid(9),name:'Instructor QA',canManage:true,courseId:id,status:'scheduled'};
    const student={...actor,id:uid(8),name:'Participante QA',canManage:false};
    const preparation=enginePreparationSchema.parse(buildEnginePreparation(workspace,id,{organization_slug:'empresa',session_id:id,course_id:id},actor.id,context));
    const manifest=preparation.manifest;
    const duplicate=structuredClone(preparation);duplicate.manifest.quizzes[1].id=duplicate.manifest.quizzes[0].id;
    assert.equal(enginePreparationSchema.safeParse(duplicate).success,false);
    if(${Boolean(academyRef)})assert.equal(academyStudioContract.STUDIO_QUIZ_HEADER,STUDIO_QUIZ_HEADER);
    const now=new Date().toISOString();let state=applyStudioCommand(emptyStudioState(),{type:'import_engine',manifest},actor,uid(10),now,()=>uid(11));
    assert.equal(state.quizzes.length,2);assert.equal(state.active_quiz_id,null);
    const capabilities={participation:true,preparation:true,preparationReceipt:true,documents:true,rooms:true,tutor:true,tutorSettings:true,clockAlarm:true,lifecycle:true,rating:true,quizSets:true};
    const snapshot=a=>{const raw={session_id:id,user_id:a.id,can_manage:a.canManage,title:'Clase QA',server_time:now,state:projectStudioState(state,a,now),asset_urls:{}};return ${academyRef ? 'projectStudioResponse({snapshot:raw},capabilities).snapshot' : 'raw'};};
    assert.equal(studioSnapshotSchema.safeParse(snapshot(actor)).success,true);
    const unpublishedParticipantAccepted=studioSnapshotSchema.safeParse(snapshot(student)).success;
    assert.throws(()=>applyStudioCommand(state,{type:'answer_quiz',quiz_id:state.quizzes[0].id,answer:0},student,uid(21),now,()=>uid(22)),/disponibles/);
    assert.throws(()=>applyStudioCommand(emptyStudioState(),{type:'import_engine',manifest},{...actor,courseId:uid(30)},uid(23),now,()=>uid(24)),/curso/);
    assert.throws(()=>applyStudioCommand(emptyStudioState(),{type:'import_engine',manifest},student,uid(25),now,()=>uid(26)),/permisos/);
    state=applyStudioCommand(state,{type:'publish_quiz',quiz_id:state.quizzes[0].id},actor,uid(12),now,()=>uid(13));
    assert.equal(studioSnapshotSchema.safeParse(snapshot(student)).success,true,'El snapshot del participante tras publicar debe contener solo el quiz activo y ser compatible con Hub.');
    assert.equal('correct' in projectStudioState(state,student,now).quizzes[0],false);
    state=applyStudioCommand(state,{type:'answer_quiz',quiz_id:state.quizzes[0].id,answer:0},student,uid(14),now,()=>uid(15));
    assert.equal(state.answers[0].answer,0);assert.throws(()=>applyStudioCommand(state,{type:'import_engine',manifest},actor,uid(16),now,()=>uid(17)),/trabajo/);
    assert.throws(()=>applyStudioCommand(state,{type:'answer_quiz',quiz_id:state.quizzes[0].id,answer:0},student,uid(27),now,()=>uid(28)),/Ya respondiste/);
    state=applyStudioCommand(state,{type:'quiz',quiz:{...state.quizzes[0],id:uid(18)}},actor,uid(19),now,()=>uid(20));assert.equal(state.quizzes.length,3);
    assert.equal(studioSnapshotSchema.safeParse(snapshot(student)).success,true);
    state=applyStudioCommand(state,{type:'publish_quiz',quiz_id:null},actor,uid(29),now,()=>uid(31));
    assert.equal(studioResponseSchema.safeParse({snapshot:snapshot(student)}).success,true);
    if(${Boolean(academyRef)})assert.equal(snapshot(student).state.quizzes.length,0);
    assert.equal(state.answers.length,1);
    console.log(JSON.stringify({academyRevision:${JSON.stringify(academyRevision)},academyScope:${JSON.stringify(academyRef ? 'revision-git-con-negociacion' : 'working-tree-proyeccion-dominio')},hubRevision:${JSON.stringify(hubRevision)},academyImport:true,instructorHubContract:true,participantAfterPublish:true,answerStored:true,privateKeyHidden:true,reimportWithAnswersRejected:true,additionalQuiz:true,closedQuizAccepted:true,duplicateAnswerRejected:true,invalidAudienceAndCourseRejected:true,duplicateIdsRejected:true,unpublishedParticipantAccepted}));
    if(!unpublishedParticipantAccepted){console.error('Compatibilidad pendiente: Academy incluye quizzes inactivos en el snapshot del participante que Hub rechaza.');process.exitCode=1;}
  `;
  const output = resolve('.tmp/session-quizzes-contracts-check.cjs');
  build({ stdin: { contents: code, resolveDir: process.cwd(), loader: 'ts' }, outfile: output, bundle: true, platform: 'node', format: 'cjs', plugins, logLevel: 'warning' })
    .then(() => require(output)).catch(error => { console.error(error); process.exitCode = 1; });
}
