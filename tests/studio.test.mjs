import {test} from 'node:test';
import assert from 'node:assert/strict';
import {normalize,record} from '../studio/data.js';
import {wav} from '../studio/wav.js';

test('preserve observed strings and sort by onset without mutating the input',()=>{
  const r={notes:[{time:1,duration:.5,midi:62},{time:0,duration:.5,string:2,fret:8,finger:2}]};
  assert.equal(normalize(r).notes[0].fret,8);
  assert.equal(r.notes[0].time,1);
});
test('the score editor accepts dense phrases, keeping all voices',()=>{
  const notes=Array.from({length:408},(_,i)=>({time:Math.floor(i/6)*.4,duration:.2,string:i%6+1,fret:0}));
  assert.deepEqual(normalize({instrument:'acoustic',notes}).notes,notes);
  assert.throws(()=>normalize({notes}));
});
test('reject media, secrets and impossible simultaneous voices before saving',()=>{
  const row={time:0,duration:.4,midi:67};
  for(const item of [{notes:[row],video:'clip.mov'},{notes:[{...row,token:'do not store'}]},
    {notes:[{...row,technique:{url:'external'}}]},{notes:[row],bpm:240},{notes:Array(181).fill(row)}])
    assert.throws(()=>normalize(item));
});
test('library document carries the data needed to remake a lesson',()=>{
  const data={mode:'mujoco',score:{notes:[{time:0,duration:.5,midi:67}]},
    lesson:{title:'Study',duration:1,tone:'glass',bpm:85,events:[{}]},
    sound:{length:1,bpm:85,events:[{pitch:67,start:.01,end:.5,deflection:.17}],fx:{params:[8,72,75,19,66]}},
    unrelated:'not saved'};
  const item=record(data,new Date());
  assert.equal(JSON.parse(item.payload).sound.events[0].deflection,.17);
  assert.equal(item.payload.includes('unrelated'),false);
});
test('wave export writes 16-bit stereo PCM',()=>{
  const b=wav(32000,[.5,-.5],[-1,1]);
  assert.equal(b.byteLength,52);
  assert.equal(new DataView(b).getUint32(24,true),32000);
  assert.equal(new DataView(b).getInt16(46,true),-32766);
  assert.throws(()=>wav(32000,[NaN],[0]));
});
