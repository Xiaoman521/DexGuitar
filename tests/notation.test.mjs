import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';

const tabNotation=vm.runInNewContext(fs.readFileSync('skills/dexguitar/assets/stage/notation.js','utf8')+'\ntabNotation');
const random=seed=>()=>(seed=(seed*16807)%2147483647)/2147483647;
// Notes at the given beats, each ringing until the next one.
function play(beats,bpm,{jitter=0,seed=7,start=.2,last=1}={}){
  const rnd=random(seed);
  const ts=beats.map(b=>start+b*60/bpm+(rnd()-.5)*2*jitter);
  return ts.map((t,k)=>({t,end:ts[k+1]??t+last*60/bpm,s:3,f:5}));
}
const rhythm=n=>n.items.filter(it=>it.kind!=='rest').map(it=>(it.kind==='tie'?'~':'')+it.base+(it.dot?'.':'')+(it.tuplet?'T':'')).join(' ');

test('steady eighths and quarters fill 4/4 bars despite human timing',()=>{
  const beats=[0,.5,1,1.5,2,2.5,3,3.5,4,5,6,7];
  const n=tabNotation(play(beats,90,{jitter:.012}),90,10);
  assert.equal(n.free,false);
  // Two full bars and the closing barline.
  assert.equal(n.bars.length,3);
  assert.equal(rhythm(n),'8 8 8 8 8 8 8 8 q q q q');
  assert.ok(n.items.filter(it=>it.kind==='note').every(it=>it.group?it.base==='8':it.base==='q'));
  assert.equal(Math.round(60/n.beat),90);
});

test('eighth-note triplets get a bracketed beat and keep the tempo',()=>{
  const beats=[0,.5,1,1+1/3,1+2/3,2,2.5,3,4,4+1/3,4+2/3,5,6,7];
  const n=tabNotation(play(beats,100,{jitter:.004}),100,6);
  assert.equal(n.free,false);
  assert.equal(n.tuplets.length,2);
  assert.ok(n.tuplets.every(t=>t.items.length===3&&t.items.every(it=>it.base==='8'&&it.tuplet)));
  assert.equal(Math.round(60/n.beat),100);
});

test('two eighths before the first long downbeat are a pickup',()=>{
  const n=tabNotation(play([3,3.5,4,6,8,10,12,13,14,15,16],80,{last:2,jitter:.005}),80,16);
  assert.equal(n.free,false);
  assert.equal(n.items[0].tick%192,144,'the pickup sits on beat 4');
  assert.equal(n.items[0].bar,0);
  assert.equal(n.items[2].barline,true);
  assert.equal(n.items[2].base,'h');
});

test('a syncopated note held over the barline is tied into the next bar',()=>{
  const n=tabNotation(play([0,1,2,3,3.5,5,6,7,8,9,10,11],80,{jitter:.005}),80,12);
  const ties=n.items.filter(it=>it.kind==='tie');
  assert.equal(ties.length,1);
  assert.deepEqual([ties[0].barline,ties[0].base,ties[0].onset],[true,'q',4]);
});

test('a transcribed tempo off by 12% still finds the grid',()=>{
  const beats=Array.from({length:16},(_,k)=>k/2);
  const n=tabNotation(play(beats,112,{jitter:.008}),100,6);
  assert.equal(n.free,false);
  assert.ok(Math.abs(60/n.beat-112)<3);
});

test('improvised timing switches to freestyle with no bars or rhythm',()=>{
  let freeCount=0;
  for(let seed=1;seed<=20;seed++){
    const rnd=random(seed*31);
    let t=.2;
    const events=[];
    for(let k=0;k<48;k++){const gap=Math.exp(Math.log(.3)+(rnd()-.5)*1.8);events.push({t,end:t+gap,s:2,f:3});t+=gap}
    const n=tabNotation(events,90,t+1);
    if(n.free){
      freeCount++;
      assert.deepEqual([n.bars.length,n.items.length,n.tuplets.length],[0,0,0]);
    }
  }
  assert.ok(freeCount>=16,'random timing reads as freestyle ('+freeCount+'/20)');
});

test('short or empty input stays metered',()=>{
  assert.equal(tabNotation([],90,1).free,false);
  const n=tabNotation([{t:.1,end:.4,s:1,f:0},{t:.9,end:1.6,s:1,f:2}],90,2);
  assert.equal(n.free,false);
  assert.ok(n.bars.length>=1);
});
