import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {newJob,instruction,receive,decodePacket,musicSummary,keywords,splitTags,
  suggestedTags,searchIndex,normalizeTerm,publicPerformance} from '../studio/exchange.js';

test('keywords from a Studio task reach the bilingual search index',()=>{
  const tags=decodePacket({format:'dexguitar-tags-v1',keywords:['滑音','Slide','ＳＬＩＤＥ','揉弦','Vibrato']},true);
  assert.deepEqual(tags,['滑音','Slide','揉弦','Vibrato']);
  assert.deepEqual(splitTags('滑音，Slide, 揉弦、Vibrato'),tags);
  const terms=searchIndex('山谷练习曲','Evening Sky',tags);
  for(const query of ['练习','滑音','揉弦','SLIde','vib','evening sky','sky'])assert.ok(terms.includes(normalizeTerm(query)));
  assert.ok(searchIndex('长'.repeat(80),'昵称',tags).length<=384);
  for(const invalid of [['<b>'],['join@example.com'],['https://example.com'],['x'.repeat(25)],Array(11).fill('tag')])
    assert.throws(()=>keywords(invalid));
  assert.throws(()=>decodePacket({format:'dexguitar-tags-v1',keywords:tags,video:'data'},true));
});

test('Studio requests tags on transcription and sends only musical facts when retagging',()=>{
  const lesson={title:'Private draft',bpm:85,duration:1,tone:'glass',events:[
    {onset:0,technique:'pick',slide_to:8,fret:3,vibrato:true},{onset:0,technique:'pick',fret:4}]};
  const summary=musicSummary(lesson),job=newJob();
  assert.match(job,/^[a-f0-9]{32}$/);
  assert.match(instruction(job),/Chinese and English search keywords/);
  assert.match(instruction(job,'',true),/中英文/);
  assert.match(instruction(job,summary),/--keywords-only/);
  assert.doesNotMatch(instruction(job,summary),/Private draft/);
  assert.deepEqual(JSON.parse(summary).frets,[3,4]);
  assert.deepEqual(suggestedTags(lesson),['和弦','Chords','滑音','Slide','揉弦','Vibrato']);
  assert.throws(()=>instruction('invalid'));
});

test('the browser accepts only a response signed for this task',async t=>{
  const job=newJob(),key=Buffer.from(job,'hex');
  const data=JSON.stringify({format:'dexguitar-tags-v1',keywords:['滑音','Slide']});
  const mac=createHmac('sha256',key).update(data).digest('hex');
  let response=data;
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    assert.equal(url,'http://127.0.0.1:8769/v1/receive');
    assert.equal(options.credentials,'omit');
    assert.equal(options.body,createHash('sha256').update(key).digest('hex'));
    return new Response(response,{headers:{'X-DexGuitar-Mac':mac}});
  });
  assert.deepEqual(decodePacket(await receive(job),true),['滑音','Slide']);
  response=data.replace('Slide','Chords');
  assert.equal(await receive(job),null);
});

test('invalid performance data cannot be published or imported',()=>{
  const result={mode:'mujoco',lesson:{title:'Test',duration:1,tone:'drive',bpm:85,events:[]},sound:{}};
  assert.throws(()=>publicPerformance(result,'Test'));
  assert.throws(()=>decodePacket({format:'dexguitar-lesson-v1',keywords:[],result}));
});
