import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {record,normalize} from '../studio/data.js';
import {checkPerformance,decodePacket,publicPerformance} from '../studio/exchange.js';
import synth from '../core/engine/strings.js';

function lesson(){
  const data=JSON.parse(readFileSync('studio/studies/driftwood.json'));
  data.score=normalize({notes:data.lesson.events.map(e=>({midi:e.midi,time:e.onset,duration:.1}))});
  const i=data.sound.events.findIndex(x=>x.pick);
  Object.assign(data.lesson.events[i],{rightHand:'fingerstyle',motion:'single',pluck:'i'});
  Object.assign(data.score.notes[i],{rightHand:'fingerstyle',motion:'single',pluck:'i'});
  Object.assign(data.sound.events[i],{pick:false,pluck:'i'});
  data.review={markers:[],wave:Array(420).fill(.04),uncertain:[]};
  data.review.coverage=[{start:0,end:data.lesson.duration,visibility:'both',handCue:'free_fingers',
    estimated:['pluck','motion'],unresolved:[],corrected:['rightHand']}];
  return {data,i};
}

test('save, import and share independent finger attacks',()=>{
  const {data,i}=lesson();
  const packet=decodePacket({format:'dexguitar-lesson-v1',keywords:[],result:data});
  const saved=JSON.parse(record(packet,1).payload);
  assert.equal(saved.score.notes[i].pluck,'i');
  const shared=checkPerformance(JSON.parse(publicPerformance(saved,'Exercise')));
  assert.equal(shared.lesson.events[i].rightHand,'fingerstyle');
  assert.equal(shared.sound.events[i].pluck,'i');
  assert.equal(shared.sound.events[i].pick,false);
  assert.equal(shared.review.coverage[0].handCue,'free_fingers');
});

test('reject unrecognized digits and mismatched grip or sound',()=>{
  const {data,i}=lesson();
  assert.throws(()=>normalize({notes:[{midi:67,time:0,duration:.3,pluck:'untrusted'}]}));
  const e=data.lesson.events[i],x=data.sound.events[i];
  x.pick=true;
  assert.throws(()=>checkPerformance(data));
  x.pick=false;
  e.rightHand='hybrid';
  assert.throws(()=>checkPerformance(data));
  e.thumbPick=true;
  checkPerformance(data);
  x.pluck=e.pluck='unknown';
  assert.throws(()=>checkPerformance(data));
});

test('fingerstyle has its own attack, distinct from pick and legato',()=>{
  const {data,i}=lesson();
  const spec={...data.sound,length:.4,fx:{...data.sound.fx,off:true}};
  const render=extra=>synth({...spec,events:[{...spec.events[i],muted:false,slide:null,
    vibrato:null,start:0,end:.35,glide:false,deflection:.83,...extra}]}).out;
  const index=render({});
  assert.ok(index.every(Number.isFinite));
  for(const alt of [{pluck:'pick',pick:true},{pluck:undefined,pick:false},{pluck:'p'}])
    assert.ok(render(alt).some((x,j)=>Math.abs(x-index[j])>.01));
});
