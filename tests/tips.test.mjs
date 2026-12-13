import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const copy=JSON.parse(fs.readFileSync('core/practice.json','utf8'));
const pick=vm.runInNewContext(fs.readFileSync('skills/dexguitar/assets/stage/tips.js','utf8')+'\npracticeTips');
const lesson={events:[{onset:0,slide_to:7},{onset:1.2,vibrato:true},{onset:2},{onset:2},{onset:4,vibrato:true}],
  checks:{fretted:3,targets:4,releases:5,strokes:5}};

test('tips prioritize relevant passages, keep the wire format and leave raw checks intact',()=>{
  const review={input:'audio_video',missed:[[2,1,3,7]],uncertain:Array(150).fill(.3),
    coverage:[{start:3,end:5,estimated:['finger'],unresolved:['vibrato']}]};
  const original=JSON.stringify(review);
  const {tips,note}=pick(lesson,review,copy,true);
  assert.deepEqual(Array.from(tips,t=>t.t),[0,2,4]);
  assert.match(tips[1].cue,/3 弦 7 品/);
  assert.match(note,/推测/);
  assert.match(note,/未完整呈现/);
  assert.doesNotMatch(note,/3\/4|150/);
  assert.equal(JSON.stringify(review),original);
  const en=pick(lesson,review,copy,false);
  assert.match(en.tips[1].cue,/string 3, fret 7/);
  assert.match(en.note,/incomplete/);
});

test('a simple lesson gives one cue without invented failures',()=>{
  const doc={events:[{onset:.1,technique:'pick'}]};
  const plain=pick(doc,{input:'audio_video'},copy,false);
  assert.equal(plain.tips.length,1);
  assert.equal(plain.note,'');
  assert.match(pick(doc,{},copy,true).note,/未核实/);
  const right=pick(doc,{noPick:[.1],input:'frames_features'},copy,false);
  assert.equal(right.tips[0].view,2);
  assert.match(right.note,/sampled frames/);
});
