import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const model=JSON.parse(await readFile(new URL('../studio/poses.json',import.meta.url),'utf8'));

test('chord grips spell the displayed chords with a consistent left-hand chain',()=>{
  const notes={Cmaj7:[0,4,7,11],Dm:[2,5,9],G:[2,7,11]};
  const tuning=[null,64,59,55,50,45,40];
  assert.deepEqual(model.chords.map(v=>v.name),Object.keys(notes));
  assert.equal(model.bones[0].name,'palm');
  model.bones.forEach(({parent},i)=>assert.ok(parent<i));
  for(const {name,grip,dots,down,up} of model.chords){
    const pitches=grip.map(([string,fret])=>(tuning[string]+fret)%12).sort((a,b)=>a-b);
    assert.deepEqual(pitches,notes[name]);
    assert.equal(grip.length,dots.length);
    for(const frame of [down,up]){
      assert.equal(frame.rotations.length,model.bones.length);
      for(const q of frame.rotations)assert.ok(Math.abs(Math.hypot(...q)-1)<1e-5);
    }
  }
});
