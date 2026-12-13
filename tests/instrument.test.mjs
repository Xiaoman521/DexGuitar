import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {normalize,checkedResult,record} from '../studio/data.js';
import {checkPerformance,publicPerformance,decodePacket} from '../studio/exchange.js';
import {postTerms,matches} from '../studio/catalog.js';
import synth from '../core/engine/strings.js';

const study=()=>JSON.parse(readFileSync(new URL('../studio/studies/driftwood.json',import.meta.url)));
test('acoustic guitar travels with score, community payload and sound',()=>{
  const data=study();
  data.lesson.instrument=data.sound.instrument='acoustic';
  data.score=normalize({instrument:'acoustic',notes:data.lesson.events.map(e=>({midi:e.midi,time:e.onset,duration:.1}))});
  assert.equal(data.score.tone,'dry');
  const packet=decodePacket({format:'dexguitar-lesson-v1',keywords:[],result:data});
  assert.equal(checkedResult(JSON.parse(record(packet,1).payload)).sound.instrument,'acoustic');
  const shared=JSON.parse(publicPerformance(packet,'New lesson'));
  assert.equal(checkPerformance(shared).lesson.instrument,'acoustic');
  assert(!('score' in shared));
  shared.sound.instrument='electric';
  assert.throws(()=>checkPerformance(shared));
  data.score.instrument='electric';
  assert.throws(()=>checkedResult(data));
  assert.throws(()=>normalize({instrument:'auto',notes:data.score.notes}));
  assert.equal(checkPerformance(study()).lesson.instrument,undefined);
});
test('instrument search markers stay in the bounded community index',()=>{
  const terms=postTerms('Test','A',[],'dry','acoustic');
  assert.ok(terms.includes('instrument:acoustic')&&terms.includes('木吉他')&&terms.includes('acoustic guitar'));
  assert.ok(matches({title:'Test',alias:'A',tags:[],tone:'dry',instrument:'acoustic'},'木吉他'));
  assert.ok(postTerms('长'.repeat(80),'A',['hello'],'dry','acoustic').length<=384);
});
test('acoustic soundboard has its own dry signal and ignores electric pickup selection',()=>{
  const spec=study().sound;spec.fx.off=true;
  const legacy=synth(spec).out;
  assert.deepEqual(synth({...spec,instrument:'electric'}).out,legacy);
  const wood=synth({...spec,instrument:'acoustic'}).out;
  assert.equal(legacy.length,wood.length);
  assert.ok(wood.every(x=>Number.isFinite(x)&&Math.abs(x)<1));
  assert.ok(wood.some((v,i)=>Math.abs(v-legacy[i])>.1));
  assert.deepEqual(synth({...spec,instrument:'acoustic',pickup:2}).out,wood);
  assert.deepEqual(synth(spec).out,legacy);
});
