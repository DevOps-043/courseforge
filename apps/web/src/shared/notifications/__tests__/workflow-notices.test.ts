import assert from 'node:assert/strict';
import { test } from 'node:test';
import { registerWorkflowIdentityBoundary, getWorkflowIdentitySnapshot } from '../workflow-identity';
import { reportWorkflowFailure, workflowOccurrenceKey, dismissAllWorkflowNotices, dismissWorkflowNotice, resolveWorkflowOccurrence, getWorkflowNoticesSnapshot, getServerWorkflowNoticesSnapshot, subscribeWorkflowNoticeAdditions } from '../workflow-notices';
import { UNCONFIRMED_WORKFLOW_MESSAGE, type WorkflowFailure } from '../workflow-notice.types';

const notice = (id='curso-a', operation='Guardar', attempt?: string): WorkflowFailure => ({
  flow:'Base', operation, kind:'failure', message:'Fallo idéntico', resource:{type:'curso',id,title:'Título del curso'}, attempt,
});

test('El canal accesible emite solo altas; rechaza objetos y contextos tardíos sin resolver otra identidad', () => {
  const unmount=registerWorkflowIdentityBoundary({userId:'eventos',organizationId:'a'});
  const context=getWorkflowIdentitySnapshot();
  const additions: number[]=[];
  const unsubscribe=subscribeWorkflowNoticeAdditions(value=>additions.push(value.serial));
  const key=reportWorkflowFailure(notice(),context)!;
  reportWorkflowFailure(notice(),context);
  dismissWorkflowNotice(key); reportWorkflowFailure(notice(),context);
  assert.equal(additions.length,1);
  resolveWorkflowOccurrence(key,context); reportWorkflowFailure(notice(),context);
  assert.equal(additions.length,2);
  assert.equal(reportWorkflowFailure({...notice('objeto'),message:{} as string},context),null);
  const next=registerWorkflowIdentityBoundary({userId:'eventos',organizationId:'b'});
  reportWorkflowFailure(notice(),getWorkflowIdentitySnapshot());
  resolveWorkflowOccurrence(key,context);
  assert.equal(getWorkflowNoticesSnapshot().length,1);
  assert.equal(additions.length,3);
  unsubscribe(); unmount(); next();
});
test('Identidad por recurso y operación, contador, cierres y nueva racha', () => {
  const unmount=registerWorkflowIdentityBoundary({userId:'notices-u',organizationId:'a'});
  const context=getWorkflowIdentitySnapshot();
  const key=reportWorkflowFailure(notice(),context)!;
  reportWorkflowFailure(notice(),context); reportWorkflowFailure(notice(),context);
  assert.equal(getWorkflowNoticesSnapshot().length,1);
  assert.equal(getWorkflowNoticesSnapshot()[0].count,3);
  const stable=getWorkflowNoticesSnapshot(); assert.equal(stable,getWorkflowNoticesSnapshot());
  reportWorkflowFailure(notice('curso-b'),context);
  reportWorkflowFailure(notice('curso-a','Publicar'),context);
  assert.equal(getWorkflowNoticesSnapshot().length,3);
  dismissWorkflowNotice(key); reportWorkflowFailure(notice(),context);
  assert.equal(getWorkflowNoticesSnapshot().length,2);
  resolveWorkflowOccurrence(key,context); reportWorkflowFailure(notice(),context);
  assert.equal(getWorkflowNoticesSnapshot().length,3);
  dismissAllWorkflowNotices(); assert.equal(getWorkflowNoticesSnapshot().length,0);
  reportWorkflowFailure(notice('curso-a','Guardar','intento-2'),context);
  assert.equal(getWorkflowNoticesSnapshot().length,1);
  const serial=getWorkflowNoticesSnapshot()[0].serial;
  reportWorkflowFailure(notice('curso-a','Guardar','intento-3'),context);
  assert.notEqual(getWorkflowNoticesSnapshot()[0].serial,serial);
  resolveWorkflowOccurrence(key,context,'intento-2');
  assert.equal(getWorkflowNoticesSnapshot().length,1,'Una resolución de intento anterior no borra el actual');
  assert.equal(key,workflowOccurrenceKey(notice()));
  unmount();
});

test('Sin fronteras se oculta y rechaza; misma identidad conserva, otra identidad vacía y descarta respuestas tardías', () => {
  const a=registerWorkflowIdentityBoundary({userId:'owner',organizationId:'a'});
  const context=getWorkflowIdentitySnapshot(); reportWorkflowFailure(notice(),context);
  a(); assert.equal(getWorkflowNoticesSnapshot().length,0);
  assert.equal(reportWorkflowFailure(notice('curso-b'),context),null);
  const architect=registerWorkflowIdentityBoundary({userId:'owner',organizationId:'a'});
  assert.equal(getWorkflowNoticesSnapshot().length,1);
  const b=registerWorkflowIdentityBoundary({userId:'owner',organizationId:'b'});
  assert.equal(getWorkflowNoticesSnapshot().length,0);
  assert.equal(reportWorkflowFailure(notice(),context),null);
  architect(); b();
  const other=registerWorkflowIdentityBoundary({userId:'otro',organizationId:null});
  assert.equal(getWorkflowNoticesSnapshot().length,0);
  assert.equal(reportWorkflowFailure(notice(),context),null);
  other();
  const returned=registerWorkflowIdentityBoundary({userId:'owner',organizationId:'a'});
  assert.equal(reportWorkflowFailure(notice(),context),null,'Tampoco resucita una respuesta de una sesión anterior A→B→A');
  returned();
});

test('Mensaje neutral, texto literal, SSR vacío estable y sin límite de descarte', () => {
  const unmount=registerWorkflowIdentityBoundary({userId:'neutral',organizationId:null});
  const context=getWorkflowIdentitySnapshot();
  reportWorkflowFailure({...notice(),kind:'unconfirmed',message:'Falló y fue cancelado'},context);
  assert.equal(getWorkflowNoticesSnapshot()[0].message,UNCONFIRMED_WORKFLOW_MESSAGE);
  reportWorkflowFailure({...notice('html'),message:'<script>texto literal</script>'},context);
  assert.equal(getWorkflowNoticesSnapshot()[1].message,'<script>texto literal</script>');
  for(let i=0;i<120;i++)reportWorkflowFailure(notice('lote-'+i),context);
  assert.equal(getWorkflowNoticesSnapshot().length,122);
  assert.deepEqual(getServerWorkflowNoticesSnapshot(),[]);
  assert.equal(getServerWorkflowNoticesSnapshot(),getServerWorkflowNoticesSnapshot());
  unmount();
});
