import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import { test, after } from 'node:test';
const { PGlite } = await import(pathToFileURL(resolve(process.env.COURSE_DELIVERY_PGLITE_PATH || '.tmp/sql-verification/node_modules/@electric-sql/pglite/dist/index.js')).href);
const db = new PGlite();
after(() => db.close());
await db.exec(`CREATE ROLE anon; CREATE ROLE authenticated; CREATE ROLE service_role;
CREATE TABLE soflia_bundle_conversations(id uuid PRIMARY KEY,organization_id uuid,artifact_kind text,status text,updated_at timestamptz);
CREATE TABLE soflia_bundle_messages(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid,organization_id uuid,role text,content_redacted text,metadata jsonb,created_by uuid,created_at timestamptz DEFAULT clock_timestamp());
CREATE TABLE soflia_bundle_specs(id uuid PRIMARY KEY DEFAULT gen_random_uuid(),conversation_id uuid,organization_id uuid,version_number integer,spec_json jsonb,spec_hash text,created_by uuid,UNIQUE(conversation_id,version_number));`);
await db.exec(await readFile('supabase/migrations/20261223200000_atomic_slide_template_ai_design.sql','utf8'));
const org=randomUUID(), user=randomUUID();
async function fixture(actor=user) {
 const conversation=randomUUID();
 await db.query("INSERT INTO soflia_bundle_conversations VALUES($1,$2,'slide_template','DRAFTING',now())",[conversation,org]);
 await db.query("INSERT INTO soflia_bundle_messages(conversation_id,organization_id,role,content_redacted,metadata,created_by) VALUES($1,$2,'USER','Estética ficticia','{}',$3)",[conversation,org,actor]);
 return conversation;
}
const reserve=async (conversation,actor=user,organization=org,mode='create') => (await db.query('SELECT reserve_slide_template_ai_design($1,$2,$3,$4,$5) result',[conversation,organization,actor,mode,randomUUID()])).rows[0].result;
const finish=async (conversation,job,status='DONE',metadata={},spec={importedDesign:{},generatedDesign:{revision:1}},actor=user) => (await db.query('SELECT finish_slide_template_ai_design($1,$2,$3,$4,$5,$6,$7,$8,$9) result',[conversation,org,actor,job,status,'Resultado simulado',JSON.stringify(metadata),status==='DONE'?JSON.stringify(spec):null,status==='DONE'?'hash-simulado':null])).rows[0].result;
const jobRow=async job => (await db.query("SELECT metadata FROM soflia_bundle_messages WHERE metadata->'aiDesignJob'->>'id'=$1",[job])).rows[0].metadata;

test('reserva concurrente: una sola solicitud obtiene el trabajo',async()=>{
 const c=await fixture();const jobs=await Promise.all([reserve(c),reserve(c)]);
 assert.deepEqual(jobs.map(x=>x.status).sort(),['CONFLICT','PENDING']);
});
test('otra organización y roles de cliente no pueden usar la reserva',async()=>{
 const c=await fixture();await assert.rejects(()=>reserve(c,user,randomUUID()),/organización/);
 const privileges=(await db.query("SELECT has_function_privilege('authenticated','reserve_slide_template_ai_design(uuid,uuid,uuid,text,uuid)','EXECUTE') client,has_function_privilege('service_role','reserve_slide_template_ai_design(uuid,uuid,uuid,text,uuid)','EXECUTE') backend")).rows[0];
 assert.equal(privileges.client,false);assert.equal(privileges.backend,true);
});
test('un job caducado termina con issues y no puede guardar por encima del nuevo',async()=>{
 const c=await fixture(),a=await reserve(c);
 await db.query("UPDATE soflia_bundle_messages SET metadata=jsonb_set(metadata,'{aiDesignJob,requestedAt}',to_jsonb(to_char(now()-interval '16 minutes','YYYY-MM-DD\"T\"HH24:MI:SS.MS\"Z\"'))) WHERE metadata->'aiDesignJob'->>'id'=$1",[a.id]);
 const b=await reserve(c);assert.equal(b.status,'PENDING');
 assert.equal((await finish(c,a.id)).status,'SKIPPED');
 const expired=await jobRow(a.id);assert.equal(expired.aiDesignJob.status,'FAILED');assert.ok(expired.issues.length);
 assert.equal((await finish(c,b.id)).status,'DONE');
 assert.equal((await finish(c,b.id)).status,'SKIPPED');
 assert.equal((await db.query('SELECT count(*)::int n FROM soflia_bundle_specs WHERE conversation_id=$1',[c])).rows[0].n,1);
});
test('no sobrescribe una edición que cambió el spec de partida',async()=>{
 const c=await fixture(),a=await reserve(c);
 await db.query("INSERT INTO soflia_bundle_specs(conversation_id,organization_id,version_number,spec_json,spec_hash,created_by) VALUES($1,$2,1,'{}','edicion',$3)",[c,org,user]);
 assert.equal((await finish(c,a.id)).status,'FAILED');assert.ok((await jobRow(a.id)).issues.length);
 assert.equal((await db.query('SELECT count(*)::int n FROM soflia_bundle_specs WHERE conversation_id=$1',[c])).rows[0].n,1);
});
test('todos los fallos tienen issues y otro actor no puede finalizar',async()=>{
 const c=await fixture(),a=await reserve(c);
 assert.equal((await finish(c,a.id,'FAILED',{},undefined,randomUUID())).status,'SKIPPED');
 assert.equal((await finish(c,a.id,'FAILED')).status,'FAILED');assert.ok((await jobRow(a.id)).issues.length);
});
test('cupo horario permanece al terminar trabajos y se comparte entre conversaciones',async()=>{
 const actor=randomUUID();
 for(let i=0;i<12;i++){const c=await fixture(actor),job=await reserve(c,actor);assert.equal(job.status,'PENDING');assert.equal((await finish(c,job.id,'FAILED',{},undefined,actor)).status,'FAILED');}
 const c=await fixture(actor);assert.equal((await reserve(c,actor)).status,'LIMIT');
});
test('una finalización inválida revierte el spec y conserva el trabajo pendiente',async()=>{
 const c=await fixture(),a=await reserve(c);
 await assert.rejects(()=>db.query("SELECT finish_slide_template_ai_design($1,$2,$3,$4,'DONE','', '{}',NULL,NULL)",[c,org,user,a.id]),/especificación/);
 assert.equal((await jobRow(a.id)).aiDesignJob.status,'PENDING');
 assert.equal((await db.query('SELECT count(*)::int n FROM soflia_bundle_specs WHERE conversation_id=$1',[c])).rows[0].n,0);
});
