import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mediaPulse,lessonTempo} from '../studio/pulse.js';

test('a lesson can disambiguate half and double pulse without overriding another tempo',()=>{
  assert.equal(lessonTempo(169.94,85),85);
  assert.equal(lessonTempo(60,120),120);
  assert.equal(lessonTempo(null,85),85);
  assert.equal(lessonTempo(120,85),120);
});

function clock(){
  const notes=[];
  const ctx={currentTime:5,state:'running',
    createGain:()=>({gain:{setValueAtTime(){},exponentialRampToValueAtTime(){}},connect(){}}),
    createOscillator:()=>({
      frequency:{},connect:n=>n,
      start(when){this.when=when;notes.push(this)},stop(){},disconnect(){this.cancelled=true}
    })};
  return {ctx,notes};
}

test('beat schedule follows media time at half speed, including seek and loop boundaries',()=>{
  const {ctx,notes}=clock(),pulse=mediaPulse();
  const m={currentTime:.10,playbackRate:.5,readyState:4};
  const tick=(end=12)=>pulse.sync(ctx,m,120,.125,.6,end);
  tick();tick();assert.equal(notes.length,1);
  assert.equal(notes[0].frequency.value,1480);
  assert.equal(notes[0].when,5.05);
  m.currentTime=.60;ctx.currentTime=6;
  tick(.62);assert.equal(notes.length,1);
  tick();assert.equal(notes[1].when,6.05);
  assert.equal(notes[1].frequency.value,980);
  m.seeking=true;tick();assert.equal(notes[1].cancelled,true);
  m.seeking=false;m.currentTime=.10;ctx.currentTime=7;
  tick();assert.equal(notes[2].when,7.05);
  m.paused=true;tick();assert.equal(notes[2].cancelled,true);
  tick();assert.equal(notes.length,3);
});

test('late ticks do not replay missed beats and silence cancels pending clicks',()=>{
  const {ctx,notes}=clock(),pulse=mediaPulse();
  const m={currentTime:3.2,playbackRate:1,readyState:4};
  pulse.sync(ctx,m,120,0,1,10);
  assert.equal(notes.length,0);
  m.currentTime=4;
  pulse.sync(ctx,m,120,0,1,10);
  assert.equal(notes.length,1);
  pulse.sync(ctx,m,120,0,0,10);
  assert.equal(notes[0].cancelled,true);
  m.readyState=2;
  pulse.sync(ctx,m,120,0,1,10);
  assert.equal(notes.length,1);
});
