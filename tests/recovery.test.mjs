import {test} from 'node:test';
import assert from 'node:assert/strict';
import {protect,createRecovery,recoverySlot,lifetime} from '../studio/recovery.js';
import {newJob} from '../studio/exchange.js';

test('session media uses independent authenticated chunks bound to the source and key',async()=>{
  const secret=newJob(32),label=newJob()+'/source';
  const bytes=new Uint8Array(4*1024*1024+37);
  bytes.set([1,2,3],bytes.length-3);
  const original=new Blob([bytes]),encrypted=await protect(original,secret,label);
  assert.equal(encrypted.size,original.size+56);
  const decrypted=await protect(encrypted,secret,label,true);
  assert.deepEqual(new Uint8Array(await decrypted.arrayBuffer()),bytes);
  await assert.rejects(protect(encrypted,secret,label+'2',true));
  await assert.rejects(protect(encrypted,newJob(32),label,true));
  await assert.rejects(protect(encrypted.slice(0,encrypted.size-1),secret,label,true));
});

test('expired or foreign sessions cannot resume and unavailable storage does not block a handoff',async t=>{
  const storage=new Map();
  globalThis.sessionStorage={getItem:k=>storage.get(k),removeItem:k=>storage.delete(k),setItem:(k,v)=>storage.set(k,v)};
  const messages=[],make=()=>createRecovery({build:'a'.repeat(24),notify:m=>messages.push(m)});
  const local=make();
  t.after(()=>{local.discard();delete globalThis.sessionStorage});
  await local.restore('owner');
  local.snapshot(new File(['media'],'video.mp4'),{from:'12'},null);
  const job=newJob();
  local.progress({job,stage:'transcribing'});
  await local.flush();
  assert.ok(messages.includes('unavailable'));
  const entry=JSON.parse(storage.get(recoverySlot));
  assert.equal(entry.task.job,job);
  assert.equal(entry.form.from,'12');
  assert.ok(entry.until<=Date.now()+lifetime);
  assert.equal(await make().restore('other'),undefined);
  assert.ok(!storage.has(recoverySlot));
  storage.set(recoverySlot,JSON.stringify({...entry,until:Date.now()-1}));
  assert.equal(await make().restore('owner'),undefined);
  assert.ok(!storage.has(recoverySlot));
});
