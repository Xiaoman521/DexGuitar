import test from 'node:test';
import assert from 'node:assert/strict';
import {coverLimit,coverSampler,frameScore,isCover,jpegFrame,coverUrl,snapshot} from '../studio/cover.js';
import {Bytes} from 'firebase/firestore/lite';
import {readShowcase,readBacking} from '../studio/community.js';

function scene(gray,width=96,height=96){
  const data=new Uint8ClampedArray(width*height*4);
  for(let i=0;i<width*height;i++){
    data.fill(gray(i%width,Math.floor(i/width)),4*i,4*i+3);
    data[4*i+3]=255;
  }
  return data;
}
const sharp=scene((x,y)=>(x+y)%2?175:85),blurred=scene(x=>85+x),black=scene(()=>0);
const jpeg=Uint8Array.of(255,216,18,255,217);
test('sharp, exposed frames outrank motion blur, fades and dark leader frames',()=>{
  assert.ok(frameScore(sharp,96,96)>frameScore(blurred,96,96));
  for(const value of [0,2,120,254,255])assert.equal(frameScore(scene(()=>value),96,96),-Infinity);
  assert.equal(frameScore(scene(x=>x%2?255:0),96,96),-Infinity);
});
test('only bounded JPEG bytes can be turned into inline artwork',async()=>{
  assert.equal(coverLimit,49152);
  for(const bad of [null,'https://example.com',new Uint8Array(10),jpeg.slice(0,-1),jpeg.slice(1),
    Uint8Array.of(255,216,...new Uint8Array(49152),255,217)]){
    assert.equal(isCover(bad),false);
    assert.equal(coverUrl(bad),'');
  }
  assert.equal(coverUrl(jpeg),'data:image/jpeg;base64,'+Buffer.from(jpeg).toString('base64'));
  const sizes=[];
  const canvas={toBlob(callback,mime,q){
    sizes.push(q);assert.equal(mime,'image/jpeg');
    callback(new Blob([q>.75?new Uint8Array(coverLimit+1):jpeg]));
  }};
  assert.deepEqual(await jpegFrame(canvas),jpeg);
  assert.equal(sizes.length,2);
  assert.equal(await jpegFrame({toBlob(cb){cb(null)}}),null);
});
test('sampling stays inside the shared excerpt, keeps its strongest frame and handles missing pixels',async t=>{
  const original=globalThis.document;
  t.after(()=>{if(original===undefined)delete globalThis.document;else globalThis.document=original});
  let captures=0;
  globalThis.document={createElement(){
    let data,at;
    return {getContext:()=>({
      drawImage(video){data=video.rgba;at=video.currentTime;captures++},
      getImageData(){if(!data)throw Error('Unavailable');return {data}}
    }),toBlob(cb){cb(new Blob([Uint8Array.of(255,216,Math.round(at*10),255,217)]))}};
  }};
  const video={readyState:2,currentTime:0,videoWidth:96,videoHeight:96,rgba:black};
  assert.equal(snapshot(video,true),null);
  const sampler=coverSampler(10);
  for(const [currentTime,rgba] of [[.1,sharp],[1,black],[2.3,blurred],[3.9,sharp],[5.5,null],[7,blurred]]){
    sampler.sample({...video,currentTime,rgba});
  }
  const count=captures;
  sampler.sample({...video,currentTime:10,rgba:sharp});
  sampler.sample({...video,currentTime:15,rgba:sharp});
  assert.equal(captures,count);
  assert.deepEqual(await sampler.finish(),Uint8Array.of(255,216,39,255,217));
  const dark=coverSampler(2);
  dark.sample({...video,currentTime:.9});
  assert.equal(await dark.finish(),null);
  const tall=snapshot({...video,videoWidth:1080,videoHeight:1920});
  assert.equal(tall.height,720);assert.equal(tall.width,405);
});
test('curated chapters require contiguous times and plain, bounded labels',()=>{
  const part={start:0,end:1,title:'Upbeat',chord:'F♯m',guide:'Hold the shape.'};
  const data={credit:'Practice',segments:[part,{...part,start:1,end:2}]};
  assert.deepEqual(readShowcase(data,2),data);
  for(const edit of [{start:.1},{end:0},{end:1.2},{title:'<bad>'},{guide:'x'.repeat(301)}]){
    assert.equal(readShowcase({...data,segments:[{...part,...edit},data.segments[1]]},2),null);
  }
  assert.equal(readShowcase(data,3),null);
  assert.equal(readShowcase(null,1),null);
});

test('only official clips can supply a prepared pair and older backing-only demos still work',()=>{
  const meta={official:true,clip:true};
  const bytes=Uint8Array.of(1,2),guitar=Uint8Array.of(3,4);
  const track={mime:'audio/mpeg',media:Bytes.fromUint8Array(bytes),offsetMs:6,guitar:Bytes.fromUint8Array(guitar)};
  assert.deepEqual(readBacking(meta,track),{bytes,guitar,offsetMs:6});
  for(const edit of [{official:false},{clip:false}])assert.equal(readBacking({...meta,...edit},track),null);
  for(const edit of [{media:null},{mime:'audio/wav'},{offsetMs:2001},{offsetMs:1.2}])
    assert.equal(readBacking(meta,{...track,...edit}),null);
  for(const bad of [undefined,'url',Bytes.fromUint8Array(new Uint8Array()),Bytes.fromUint8Array(new Uint8Array(700*1024+1))])
    assert.deepEqual(readBacking(meta,{...track,guitar:bad}),{bytes,guitar:null,offsetMs:6});
});
