import {test} from 'node:test';
import assert from 'node:assert/strict';
import {lessonBacking,lessonRange,spanLabel,sections} from '../studio/lesson-range.js';
import {backingRow,decodeStudioPacket,joinSong,songRecords,songInfo} from '../studio/song.js';
import {readFileSync} from 'node:fs';
import {wav} from '../studio/wav.js';

test('unit count bounds, nonzero source offset and a partial last unit',()=>{
  assert.deepEqual(sections(182.391,6.94,2),[{from:6940,to:36940},{from:36940,to:66940}]);
  assert.equal(sections(182.391).length,7);
  assert.deepEqual(sections(182.391).at(-1),{from:180000,to:182391});
  for(const duration of [30.11,60.001,75.23,119.98,182.391,300]){
    const ranges=sections(duration);
    assert.equal(ranges[0].from,0);
    assert.equal(ranges.at(-1).to,Math.round(duration*1000));
    for(const [i,{from,to}] of ranges.entries()){
      if(i)assert.equal(from,ranges[i-1].to);
      assert(to-from<=30000&&to-from>=200);
    }
  }
  assert.deepEqual(sections(120,20,0),[]);
  assert.deepEqual(sections(120,20,11),[]);
  assert.deepEqual(sections(120,120,1),[]);
});

function piece(){
  const raw=JSON.parse(readFileSync(new URL('../studio/studies/driftwood.json',import.meta.url)));
  raw.lesson.duration=raw.sound.length=30;
  raw.score={notes:raw.lesson.events.map(e=>({time:e.onset,duration:.2,midi:e.midi}))};
  raw.review={wave:Array(420).fill(.2),markers:[{time:.3,x:.2,y:.6}],uncertain:[.25]};
  return raw;
}

test('private Studio imports validate every section and never accept a batch as keywords',()=>{
  const p={format:'dexguitar-lesson-v1',result:piece(),keywords:[]};
  const packet={format:'dexguitar-sections-v1',totalMs:90000,parts:[p,null,p]};
  assert.equal(decodeStudioPacket(packet).lesson.duration,90);
  assert.throws(()=>decodeStudioPacket(packet,true));
  assert.throws(()=>decodeStudioPacket({...packet,parts:[p,null,null,p]}));
  assert.throws(()=>decodeStudioPacket({...packet,parts:[p,null,{...p,keywords:['<bad>']}]}));
  assert.throws(()=>decodeStudioPacket({...packet,totalMs:89123}));
  assert.throws(()=>decodeStudioPacket({...packet,video:'local'}));
});

test('dense pieces preserve the user selection, nested offsets and cloud grouping',()=>{
  const part=piece();part.lesson.duration=part.sound.length=15;
  const p={format:'dexguitar-lesson-v1',result:part,keywords:[]};
  const packet={format:'dexguitar-sections-v1',totalMs:30000,lengths:[15000,15000],parts:[p,p]};
  const dense=decodeStudioPacket(packet);
  assert.equal(dense.song.units,1);
  assert.equal(dense.lesson.events[part.lesson.events.length].onset,15.1);
  const song=joinSong([null,dense,piece()],90000);
  assert.equal(song.song.units,3);
  assert.deepEqual(song.song.gaps,[1]);
  assert.deepEqual(song.replay.map(p=>p.start),[0,30,45,60]);
  const rows=songRecords('a'.repeat(20),song,1);
  assert.equal(backingRow('a'.repeat(20),song),rows[0].id);
  const info=songInfo(rows[1].id);
  assert.equal(info.units,3);
  assert.deepEqual(info.ids,[null,...rows.map(r=>r.id)]);
  const reopened=joinSong([null,...rows.map(r=>JSON.parse(r.value.payload))],info.totalMs,info.lengths);
  assert.deepEqual(reopened.lesson.events,song.lesson.events);
  assert.equal(songInfo(rows[0].id.replace(/-1$/,'-0')),null);
  for(const lengths of [[15000,14999],[15000,15001],['15000',15000],[0,30000],null])
    assert.throws(()=>decodeStudioPacket({...packet,lengths}));
  assert.throws(()=>decodeStudioPacket({...packet,totalMs:60000,parts:[p,p,p,p],lengths:[15000,15010,14990,15000]}));
});

test('a combined lesson aligns TAB, synth, markers, gaps and independent private records',()=>{
  const a=piece(),b=piece();
  const mix=joinSong([a,null,b],90000);
  const n=a.lesson.events.length;
  assert.equal(mix.lesson.duration,90);assert.equal(mix.sound.length,90);
  assert.equal(mix.lesson.events[n].onset,60.1);
  assert.equal(mix.sound.events[n].start,60+b.sound.events[0].start);
  assert.deepEqual(mix.review.uncertain,[.25,60.25]);
  assert.equal(mix.review.markers[1].time,60.3);
  assert.equal(mix.replay[1].encoded,null);
  assert.deepEqual(mix.song.gaps,[2]);
  const rows=songRecords('a'.repeat(20),mix,1);
  assert.equal(backingRow('a'.repeat(20),mix),rows[0].id);
  assert.equal(backingRow('single',a),'single');
  assert.equal(rows.length,2);
  const meta=songInfo(rows[1].id);
  assert.deepEqual(meta.ids,[rows[0].id,null,rows[1].id]);
  assert.equal(meta.totalMs,90000);
  assert.equal(songInfo('a'.repeat(20)),null);
  assert.equal(songInfo(rows[0].id+'X'),null);
  assert.throws(()=>joinSong([a,b],45000));
  assert.throws(()=>joinSong([null,null],60000));
  assert.equal(b.lesson.events[0].onset,.1);
});

test('3D sections have start-relative, millisecond-accurate bounds including the final partial section',()=>{
  const range=lessonRange(182.39,6.94,30);
  assert.deepEqual(range,{from:6940,to:36940});
  assert.equal(spanLabel(range),'0:06.94 – 0:36.94');
  assert.equal(spanLabel(lessonRange(182.39,170,30)),'2:50 – 3:02.39');
  for(const invalid of [[301,0,30],[182,-1,20],[182,0,31],[182,181.99,20],[182,180,.1],[180,NaN,1]]){
    assert.equal(lessonRange(...invalid),null);
  }
});

test('backing follows the selected frames and keeps the original beat phase and session settings',async()=>{
  const signal=new Float32Array(44100*3);
  signal[44100]=.75;signal[0]=-.7;
  const blob=new Blob([wav(44100,signal,signal)],{type:'audio/wav'});
  const track={bpm:105.07,offset:.125,manual:true,click:true,level:.6,blob};
  const section=await lessonBacking(track,lessonRange(182.39,1,1.5));
  assert.equal(track.blob.size,44+44100*3*4);
  assert.equal(track.offset,.125);
  assert.equal(section.offset,-.875);
  assert.equal(section.bpm,track.bpm);assert.equal(section.manual,true);
  assert.equal(section.blob.size,44+44100*1.5*4);
  const view=new DataView(await section.blob.arrayBuffer());
  assert.equal(view.getUint32(4,true),view.byteLength-8);
  assert.equal(view.getUint32(40,true),view.byteLength-44);
  assert.equal(view.getInt16(44,true),Math.round(.75*32766));
  assert.equal(await lessonBacking(track,null),track);
  assert.equal(await lessonBacking(null,{from:0,to:1000}),null);
  await assert.rejects(lessonBacking({blob:new Blob(['bad'])},{from:0,to:300}));
});

test('the guitar and backing retain the same cut, phase and samples',async()=>{
  const samples=new Float32Array(44100*3);
  samples[44100]=.5;
  const toBlob=channels=>new Blob([wav(44100,channels,channels)],{type:'audio/wav'});
  const track={blob:toBlob(samples),guitar:toBlob(samples.map(x=>-x)),offset:.125,recording:'guitar'};
  const section=await lessonBacking(track,{from:1000,to:2500});
  assert.equal(section.offset,-.875);
  assert.equal(section.recording,'guitar');
  assert.equal(section.guitar.size,section.blob.size);
  const first=async blob=>new DataView(await blob.arrayBuffer()).getInt16(44,true);
  assert.equal(await first(section.guitar),-await first(section.blob));
  assert.ok(await first(section.guitar)<0);
  await assert.rejects(lessonBacking({...track,guitar:track.guitar.slice(4)},{from:1000,to:2000}),/align/);
});
