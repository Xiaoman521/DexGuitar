import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHmac,createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {newJob,instruction,installRequest,announce,receive,decodePacket,musicSummary,keywords,splitTags,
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

test('setup and lesson requests match the separate one-line README examples',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8');
  const skill=read('skills/dexguitar/SKILL.md').split('---')[1];
  assert.equal(instruction('',true),'请用DexGuitar，给我这段视频的教程');
  for(const zh of [true,false]){
    const lesson=instruction('',zh),setup=installRequest(zh);
    const examples=read(zh?'README.md':'README.en.md').split('```text\n').slice(1,3).map(x=>x.split('\n```')[0]);
    assert.deepEqual(examples,[setup,lesson]);
    if(zh)for(const example of examples)assert.ok(read('README.zh-CN.md').includes(example));
    assert.match(setup,/https:\/\/github.com\/Xiaoman521\/DexGuitar/);
    assert.ok(skill.includes(lesson));
    assert.doesNotMatch(lesson,/\$|--|task ID|script|Studio|\n|https?:/i);
  }
});

test('a waiting tab advertises a separate random address, with no credentials',async t=>{
  const nonce=newJob(32);
  const paths=[];
  t.mock.method(globalThis,'fetch',async(url,options)=>{
    paths.push(url);
    assert.equal(options.credentials,'omit');
    assert.equal(options.body,nonce);
    assert.equal(options.redirect,'error');
    return new Response(null,{status:204});
  });
  await announce(nonce,false);
  await announce(nonce,true);
  await assert.rejects(announce(newJob(),false));
  assert.deepEqual(paths,['http://127.0.0.1:8769/v1/wait/lesson','http://127.0.0.1:8769/v1/wait/tags']);
});

test('Studio sends only musical facts when retagging',()=>{
  const lesson={title:'Private draft',bpm:85,duration:1,tone:'glass',events:[
    {onset:0,technique:'pick',slide_to:8,fret:3,vibrato:true},{onset:0,technique:'pick',fret:4}]};
  const summary=musicSummary(lesson);
  assert.match(instruction(summary,true),/中英文关键词.*85 BPM.*3–4/);
  assert.match(instruction(summary),/bilingual keywords.*85 BPM.*slide/);
  assert.doesNotMatch(instruction(summary),/Private draft|--|task ID|[{}]/);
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

test('community lessons keep the review but omit private tracking points and waveform',()=>{
  const lesson={title:'Private',duration:1,bpm:85,tone:'glass',checks:{targets:1,fretted:0,strokes:1,releases:0},
    events:[{string:1,fret:3,finger:1,midi:67,end:.5,technique:'pick',time:.1,onset:.1,stroke:'down',vibrato:false}]};
  const sound={length:1,bpm:85,pickup:1,fx:{off:false,params:[8,72,75,19,66]},
    events:[{s:1,f:3,pitch:67,start:.1,end:.5,slide:null,vibrato:null,muted:false,pick:true,stroke:-1,deflection:0,glide:false}]};
  const review={markers:[{time:.1,x:.5,y:.4}],wave:Array(420).fill(.7),uncertain:[.1],missed:[[.1,1,1,3]],
    noPick:[.1],before:0,removed:[],pitchCheck:[],input:'frames_features',
    coverage:[{start:0,end:1,visibility:'pick',estimated:['finger'],corrected:[],unresolved:['finger']}]};
  const record={lesson,sound,review,mode:'mujoco',replay:'YQ=='};
  const published=JSON.parse(publicPerformance(record,'Study'));
  assert.deepEqual(published.review.markers,[]);
  assert.equal(published.review.wave[0],.04);
  assert.equal(published.review.missed.length,1);
  assert.equal(published.lesson.title,'Study');
  assert.equal(published.replay,record.replay);
  review.coverage[0].estimated.push('unsupported');
  assert.throws(()=>publicPerformance(record,'Study'));
});
