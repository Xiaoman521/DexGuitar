import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {blockSize,readOfficial} from '../studio/official.js';

function fixture(){
  const result=JSON.parse(readFileSync(new URL('../studio/studies/driftwood.json',import.meta.url)));
  result.lesson.duration=result.sound.length=30;
  result.score={notes:result.lesson.events.map(e=>({time:e.onset,duration:.2,midi:e.midi}))};
  const unit={format:'dexguitar-lesson-v1',result,keywords:[]};
  const packet={format:'dexguitar-sections-v1',totalMs:60000,parts:[unit,unit]};
  const meta={official:true,clip:true,title:result.lesson.title,bpm:result.lesson.bpm,duration:60,count:result.lesson.events.length*2};
  const manifest={version:1,offsetMs:455},chunks=new Map();
  const data={packet:new TextEncoder().encode(JSON.stringify(packet)),video:new Uint8Array(blockSize+7).fill(5),
    backing:Uint8Array.of(7,8),guitar:Uint8Array.of(9,10)};
  data.video[blockSize]=8;
  for(const [name,bytes] of Object.entries(data)){
    manifest[name]={size:bytes.length,sha256:createHash('sha256').update(bytes).digest('hex')};
    for(let i=0;i<bytes.length;i+=blockSize)chunks.set(name+'-'+i/blockSize,bytes.slice(i,i+blockSize));
  }
  return {meta,manifest,data,read:async id=>chunks.get(id)};
}

test('an official performance reassembles all sections, video and separate recordings',async()=>{
  const {meta,manifest,data,read}=fixture(),progress=[];
  const post=await readOfficial(meta,manifest,read,value=>progress.push(value));
  assert.equal(post.result.lesson.duration,60);
  assert.deepEqual(post.reference.bytes,data.video);
  assert.deepEqual(post.backing,{bytes:data.backing,guitar:data.guitar,offsetMs:455});
  assert.equal(progress.at(-1),100);
  assert.equal(progress.length,5);
});

test('invalid summaries and oversized manifests cannot initiate reads',async()=>{
  const {meta,manifest}=fixture();
  let calls=0;
  const read=()=>{calls++};
  for(const patch of [{official:false},{clip:false},{duration:301}]){
    await assert.rejects(readOfficial({...meta,...patch},manifest,read));
  }
  for(const patch of [{offsetMs:9999},{version:2},{video:{...manifest.video,size:1e9}},{guitar:null}]){
    await assert.rejects(readOfficial(meta,{...manifest,...patch},read));
  }
  assert.equal(calls,0);
});

test('a missing, cut, swapped or mismatched recording cannot reach the player',async()=>{
  const {meta,manifest,read}=fixture();
  for(const change of [()=>null,bytes=>bytes.slice(1),()=>read('guitar-0')]){
    await assert.rejects(readOfficial(meta,manifest,async key=>key==='backing-0'?change(await read(key)):read(key)));
  }
  await assert.rejects(readOfficial({...meta,title:'Another lesson'},manifest,read));
});
