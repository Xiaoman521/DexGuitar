import test from 'node:test';
import assert from 'node:assert/strict';
import {estimateGrid} from '../studio/grid.js';

function regular(bpm,duration,delay){
  const env=new Float32Array(duration*100);
  for(let t=delay;t<duration;t+=60/bpm)env[Math.floor(t*100)]=.5;
  return env;
}

test('browser onset estimates keep the lead-in and fractional tempo',()=>{
  for(const bpm of [85,113.7,120,127.5]){
    const grid=estimateGrid(regular(bpm,22,.125));
    assert.ok(Math.abs(grid.bpm-bpm)<.08);
    assert.ok(Math.abs(grid.offsetMs-125)<8);
  }
});
test('browser grid stays aligned through five minutes of music',()=>{
  const grid=estimateGrid(regular(128,300,.215));
  const last=grid.offsetMs/1000+639*60/grid.bpm;
  assert.ok(Math.abs(last-(.215+639*60/128))<.02);
});
test('no invented tempo for silence, sustained sound or sparse cues',()=>{
  assert.equal(estimateGrid(new Float32Array(3000)),null);
  assert.equal(estimateGrid(new Float32Array(3000).fill(.3)),null);
  assert.equal(estimateGrid(regular(60,3,0)),null);
});
