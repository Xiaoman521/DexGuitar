import {test} from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';

const {frames,bones,length,bpm}=JSON.parse(await readFile(new URL('../studio/poses.json',import.meta.url),'utf8'));

test('every TAB attack belongs to the highest held fret on its string',()=>{
  assert.equal(frames[0].beat,0);
  assert.ok(bpm>0);
  const played=new Set();
  for(const frame of frames){
    assert.equal(frame.strings.length,4);
    assert.ok(frame.pluck.length);
    for(const finger of frame.pluck){
      const string=frame.strings[finger-1];
      assert.ok(string>=1 && string<=6);
      assert.equal(frame.strings.lastIndexOf(string),finger-1);
      played.add(string);
    }
  }
  assert.equal(played.size,6);
});

test('the continuous loop lifts crossing fingers and preserves contact during slides',()=>{
  bones.forEach(({parent},i)=>assert.ok(parent<i));
  const slides=[];
  for(const [index,frame] of frames.entries()){
    const next=frames[(index+1)%frames.length];
    assert.ok(frame.beat<(next.beat || length));
    for(const pose of frame.via ? [frame,frame.via] : [frame]){
      assert.equal(pose.rotations.length,bones.length);
      for(const q of pose.rotations)assert.ok(Math.abs(Math.hypot(...q)-1)<1e-5);
    }
    const crossing=frame.strings.some((s,i)=>s && next.strings[i] && s!==next.strings[i]);
    if(crossing)assert.ok(frame.via);
    if(frame.base!==next.base){
      assert.deepEqual(frame.strings,next.strings);
      assert.deepEqual(frame.pluck,next.pluck);
      const shift=Math.sign(next.base-frame.base);
      assert.equal(Math.sign(frame.palm[0]-next.palm[0]),shift);
      slides.push(shift);
    }
  }
  assert.ok(slides.includes(1) && slides.includes(-1));
});
