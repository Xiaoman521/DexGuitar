import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import test from 'node:test';
import vm from 'node:vm';

const source=await readFile(new URL('../tools/review-mail/Code.gs',import.meta.url),'utf8');
function harness(){
  const state={pending:[],sent:[],jobs:[],properties:new Map(),locked:false,quota:25,status:200};
  const job=handler=>({getHandlerFunction:()=>handler});
  const globals={
    console:{log(){}},
    Session:{getEffectiveUser:()=>({getEmail:()=>'owner@example.test'})},
    ScriptApp:{
      AuthMode:{FULL:'full'},
      requireAllScopes(mode){
        assert.equal(mode,'full');
        if(state.partialConsent)throw Error('Consent required');
      },
      getOAuthToken:()=>'local-only',getProjectTriggers:()=>state.jobs,
      newTrigger:name=>({timeBased:()=>({everyMinutes:n=>({create(){
        assert.equal(n,5);state.jobs.push(job(name));
      }})})}),
      deleteTrigger:entry=>state.jobs.splice(state.jobs.indexOf(entry),1)
    },
    MailApp:{
      getRemainingDailyQuota:()=>state.quota,
      sendEmail(item){if(state.failure)throw Error('temporary error');state.sent.push(item)}
    },
    PropertiesService:{getUserProperties:()=>({
      getProperty:key=>state.properties.get(key),setProperty:(key,value)=>state.properties.set(key,value)
    })},
    LockService:{getUserLock:()=>({
      tryLock:()=>!state.locked&&(state.locked=true),releaseLock:()=>{state.locked=false}
    })},
    UrlFetchApp:{fetch(url,options){
      assert.match(url,/^https:\/\/firestore\.googleapis\.com\/v1\/projects\/[\w-]+\/databases\/\(default\)\/documents:runQuery$/);
      assert.equal(options.followRedirects,false);
      const {structuredQuery:q}=JSON.parse(options.payload);
      assert.deepEqual(q.from,[{collectionId:'submissions'}]);
      assert.deepEqual(q.select,{fields:[{fieldPath:'created'}]});
      assert.deepEqual(q.orderBy.map(x=>x.field.fieldPath),['created','__name__']);
      const prefix=url.split('/v1/')[1].split(':')[0]+'/submissions/';
      const cursor=q.startAt?.values;
      if(cursor)assert.equal(q.startAt.before,false);
      const entries=state.pending.filter(([time,id])=>!cursor||time>cursor[0].timestampValue||
        (time===cursor[0].timestampValue&&prefix+id>cursor[1].referenceValue)).slice(0,q.limit);
      return {
        getResponseCode:()=>state.status,
        getContentText:()=>JSON.stringify([...entries.map(([time,id])=>({
          document:{name:prefix+id,fields:{created:{timestampValue:time},title:{stringValue:'<untrusted>'}}}
        })),{readTime:'2026-10-03T10:00:00.000Z'}])
      };
    }}
  };
  vm.runInNewContext(source,globals);
  return Object.assign(state,{install:globals.installDexGuitar,tick:globals.notifyDexGuitar,stop:globals.stopDexGuitar,job});
}

test('incomplete OAuth consent stops installation before the first query',()=>{
  const s=harness();
  s.partialConsent=true;s.status=403;
  assert.throws(()=>s.install(),/Consent required/);
  assert.equal(s.jobs.length,0);assert.equal(s.sent.length,0);
  s.partialConsent=false;s.status=200;s.install();
  assert.equal(s.jobs.length,1);
});

test('installation is idempotent and never sends an email for an empty queue',()=>{
  const s=harness();s.jobs.push(s.job('unrelated'));
  s.status=403;assert.throws(()=>s.install(),/403/);assert.equal(s.jobs.length,1);
  s.status=200;s.install();s.install();s.tick();
  assert.deepEqual(s.jobs.map(j=>j.getHandlerFunction()),['unrelated','notifyDexGuitar']);
  assert.equal(s.sent.length,0);s.stop();assert.equal(s.jobs.length,1);
});

test('coalesces new submissions, preserves equal timestamps and recognizes resubmissions',()=>{
  const s=harness();
  const t='2026-10-03T10:00:00.000Z';
  s.pending=[[t,'private1'],[t,'private2']];
  s.tick();s.tick();s.install();s.tick();
  assert.equal(s.sent.length,1);
  const msg=s.sent[0];
  assert.equal(msg.to,'owner@example.test');assert.match(msg.subject,/2 份/);
  assert.match(msg.body,/https:\/\/[\w-]+\.web\.app\/#review/);
  assert.doesNotMatch(JSON.stringify(msg),/private1|private2|untrusted|local-only/);
  s.pending=[[t,'private3']];s.tick();
  s.pending=[['2026-10-03T10:00:00.001Z','private1']];s.tick();
  assert.equal(s.sent.length,3);
});

test('overlap, quota, fetch and mail failures keep pending work retryable',()=>{
  const s=harness();s.pending=[['2026-10-03T10:00:00Z','abc']];
  s.locked=true;s.tick();s.locked=false;s.quota=0;s.tick();s.quota=1;
  s.status=503;assert.throws(()=>s.tick(),/503/);s.status=200;
  s.failure=true;assert.throws(()=>s.tick(),/temporary/);s.failure=false;
  assert.equal(s.locked,false);assert.equal(s.sent.length,0);assert.equal(s.properties.size,0);
  s.tick();s.tick();assert.equal(s.sent.length,1);
});

test('a burst beyond the batch size is continued on the next check',()=>{
  const s=harness();
  s.pending=Array.from({length:101},(_,i)=>['2026-10-03T10:00:00Z',String(i+100)]);
  s.tick();s.tick();s.tick();
  assert.equal(s.sent.length,2);
  assert.match(s.sent[0].subject,/100 份/);assert.match(s.sent[1].subject,/1 份/);
});
