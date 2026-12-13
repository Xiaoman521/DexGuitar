import test from 'node:test';
import assert from 'node:assert/strict';
import {encodeBacking,decodeBacking} from '../studio/backing-codec.js';
import {readSavedBacking,readSavedGuitar} from '../studio/cloud-backing.js';
import {wav} from '../studio/wav.js';

test('cloud compression preserves both channels and exact beat timing across a chunk boundary',async()=>{
  const length=48000*76+7713;
  const tone=f=>Float32Array.from({length},(_,i)=>.42*Math.sin(2*Math.PI*f*i/48000));
  const left=tone(440),right=tone(673),stream=await encodeBacking(left,right);
  assert.ok(stream.bytes.length>912000&&stream.bytes.length<920000);
  assert.equal(stream.bytes.length,Math.ceil((stream.skip+length)/960)*240);
  const audio=await decodeBacking(stream),output=new Int16Array(audio,44);
  assert.equal(output.length,2*length);
  for(const start of [0,48000*76-2000,length-4096]){
    for(const [channel,src] of [left,right].entries()){
      let error=0;
      for(let i=start;i<start+4096;i++)error+=(src[i]-output[2*i+channel]/32768)**2;
      assert.ok(Math.sqrt(error/4096)<.07);
    }
  }
  await assert.rejects(decodeBacking({...stream,bytes:stream.bytes.slice(1)}));
});

test('older exports restore matched stereo stems without using the video',async()=>{
  const channel=new Float32Array(44100),pcm=wav(44100,channel,channel);
  const audio='data:audio/wav;base64,'+Buffer.from(pcm).toString('base64');
  const settings={bpm:91,manual:true,click:true,level:.7,offset:-4.5};
  const html=data=>new File(['<script id="dg-backing" type="application/octet-stream">',
    JSON.stringify({...settings,...data}),'</script>'],'lesson.html');
  const track=await readSavedBacking(html({audio,video:'ignored'}),1,120);
  assert.equal(track.blob.size,pcm.byteLength);
  assert.equal(track.blob.type,'audio/wav');
  assert.equal(track.guitar,undefined);
  const both=await readSavedBacking(html({audio,guitar:audio}),1,120);
  assert.equal(both.guitar.size,track.blob.size);
  assert.equal((await readSavedGuitar(html({guitar:audio}),track.blob,1)).size,pcm.byteLength);
  await assert.rejects(readSavedGuitar(html({audio}),track.blob,1));
  await assert.rejects(readSavedBacking(html({audio,guitar:'bad'}),1,120));
  await assert.rejects(readSavedGuitar(new File([pcm.slice(0,800)],'bad.wav'),track.blob,1));
  for(const [key,value] of Object.entries(settings))assert.equal(track[key],value);
  const source=new File([pcm],'backing.wav');
  assert.equal((await readSavedBacking(source,1,120)).bpm,120);
  await assert.rejects(readSavedBacking(source,4,120));
  await assert.rejects(readSavedBacking(html({guitar:audio}),1,120));
  await assert.rejects(readSavedBacking(html({audio,bpm:999}),1,120));
  await assert.rejects(readSavedBacking(new File(['garbage'],'broken.wav'),1,120));
});
