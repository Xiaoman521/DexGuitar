import test from 'node:test';
import assert from 'node:assert/strict';
import {windowStarts,chunk,spectrum,blend,frames,width} from '../studio/spectrum.js';
import {estimateGrid,percussion} from '../studio/grid.js';
import {verified} from '../studio/separation-model.js';

test('the last complete window reaches the last sample without a mirrored tail',()=>{
  const step=chunk/2;
  assert.deepEqual(windowStarts(10000),[0]);
  assert.deepEqual(windowStarts(chunk),[0]);
  assert.deepEqual(windowStarts(chunk+step),[0,step]);
  assert.deepEqual(windowStarts(2*chunk+113),[0,step,chunk,chunk+113]);
  assert.equal(windowStarts(300*44100).at(-1)+chunk,300*44100);
});

test('normalized overlap preserves level at the ends and a three-way seam',()=>{
  const stem=new Float32Array(chunk).fill(.25);
  for(const length of [9700,chunk,2*chunk+7]){
    const out=new Float32Array(length),totals=new Float32Array(length);
    for(const start of windowStarts(length))blend(stem,out,totals,start,length);
    assert.ok(totals.every((w,i)=>w>0&&Math.abs(out[i]/w-.25)<1e-6));
  }
});

test('identity complex mask preserves stereo order, sample position and the short-clip boundary',()=>{
  const n=44113,inputs=[new Float32Array(n),new Float32Array(n)];
  for(const [side,x] of inputs.entries()){
    x[0]=.75;x[1001+side*775]=-.6;x[n-1]=.25;
  }
  const fft=spectrum(),mask=new Float32Array(frames*width);
  for(let i=0;i<mask.length;i+=2)mask[i]=1;
  fft.encode(inputs,0);
  const stem=new Float32Array(chunk);
  for(const [side,x] of inputs.entries()){
    fft.reconstruct(mask,side,stem);
    // The inverse transform intentionally rejects DC.
    assert.ok(stem.every((sample,i)=>Math.abs(sample-(x[i]??0))<.001));
  }
  assert.throws(()=>fft.reconstruct(mask.subarray(1),0,stem),/Invalid/);
});

test('percussion emphasizes clicks above sustained low notes without shifting the beat',()=>{
  const sound=Float32Array.from({length:12*44100},(_,i)=>.5*Math.sin(i*2*Math.PI*55/44100));
  for(let i=4410;i<sound.length;i+=22050)sound[i]+=.8;
  const grid=estimateGrid(percussion(sound,sound));
  assert.ok(Math.abs(grid.bpm-120)<.1);
  assert.ok(Math.abs(grid.offsetMs-100)<10);
});

test('reject truncated separation downloads before inference',async()=>{
  assert.equal(await verified(new Uint8Array(32)),false);
});

test('a damaged part is retried independently, subsequent jobs reuse verified parts',async t=>{
  const {readFile}=await import('node:fs/promises');
  const {filename,parts,loadModel}=await import('../studio/separation-model.js');
  const graph=await readFile('.state/'+filename).catch(error=>{
    if(error.code!=='ENOENT')throw error;
  });
  if(!graph)return t.skip('Run npm run build to exercise the full model cache');
  const base='https://example.invalid/',store=new Map(),calls=[];
  const cache={
    put:async(key,value)=>store.set(key,await value.arrayBuffer()),
    match:async key=>store.has(key)?new Response(store.get(key)):null,
    delete:async key=>store.delete(key),
  };
  t.mock.method(globalThis,'fetch',async url=>{
    calls.push(url);
    const part=parts.find(p=>base+p.path===url);
    assert.ok(part);
    if(calls.length===1)return new Response(new Uint8Array(part.length));
    return new Response(graph.subarray(part.offset,part.offset+part.length));
  });
  const run=async(path=base)=>{
    const steps=[];
    const data=await loadModel(path,new AbortController().signal,(_,n)=>steps.push(n),cache);
    assert.equal(Buffer.compare(graph,new Uint8Array(data)),0);
    assert.equal(steps.at(-1),100);
    assert.deepEqual(steps,[...steps].sort((a,b)=>a-b));
  };
  await run();
  assert.equal(calls.length,parts.length+1);
  await run(base+'versions/aaaaaaaaaaaaaaaaaaaaaaaa/app.js');
  assert.equal(calls.length,parts.length+1);
  const damaged=base+parts[3].path;
  store.set(damaged,new ArrayBuffer(98));
  await run();
  assert.equal(calls.length,parts.length+2);
  assert.equal(calls.at(-1),damaged);
});
