import assert from 'node:assert/strict';
import {test} from 'node:test';
import {readFile,readdir} from 'node:fs/promises';
import {clampTempo,indexedTone,matches,postTerms,savedIds,selectLessons,studyInfo,
  topTags,visibleTags} from '../studio/catalog.js';

const archive=new URL('../studio/studies/',import.meta.url);
const rows=[
  {id:'old',bpm:79,duration:13,created:10,tags:['Slide','滑音']},
  {id:'medium',tone:'drive',bpm:80,duration:3,created:4,clip:true,tags:['Slide','滑音']},
  {id:'quick',tone:'glass',bpm:110,duration:9,created:7,tags:['Vibrato','揉弦']},
  {id:'fast',tone:'drive',bpm:111,duration:11,created:25,clip:true,tags:['Vibrato','揉弦']}
];
test('study catalogue is original, playable and contains no creator records or uploaded media',async()=>{
  const files=await readdir(archive);
  assert.equal(files.length,6);
  for(const file of files){
    const data=JSON.parse(await readFile(new URL(file,archive)));
    assert.deepEqual(Object.keys(data).sort(),['lesson','mode','replay','sound']);
    const item=studyInfo(file.split('.')[0],data);
    assert.equal(item.study,true);assert.equal(item.clip,false);
    assert.equal(data.mode,'mujoco');assert.ok(data.replay.length>100);
    assert.equal(item.count,data.sound.events.length);
    const {fretted,targets,strokes,releases}=data.lesson.checks;
    assert.ok(fretted>0&&strokes>0);assert.equal(fretted,targets);assert.equal(releases,strokes);
    assert.ok(matches(item,item.title.toUpperCase()));
    for(const tag of item.tags)assert.ok(matches(item,tag));
  }
});
test('bilingual tone index is bounded and leaves previous publications unspecified',()=>{
  const terms=postTerms('Clean phrase','Morgan',['Shuffle','节奏'],'drive');
  assert.equal(indexedTone(terms),'drive');
  for(const x of ['blues drive','蓝调过载','shuffle','morgan','节奏'])assert.ok(terms.includes(x));
  const crowded=postTerms('绕'.repeat(80),'作者',Array.from({length:10},(_,i)=>String.fromCodePoint(0x4e12+i).repeat(20)+i),'dry');
  assert.ok(crowded.length<=384);assert.equal(indexedTone(crowded),'dry');
  assert.equal(indexedTone(['dry','glass','tone clean']),'');
  assert.ok(!matches({title:'Blues',alias:'Jo',tags:[]},'glass clean'));
});
test('combines speed, preset and video filters with stable ordering and no mutation',()=>{
  const ids=opt=>selectLessons(rows,opt).map(r=>r.id);
  assert.deepEqual(ids({tempo:'mid'}),['medium','quick']);
  assert.deepEqual(ids({tempo:'fast',clip:true,tone:'drive'}),['fast']);
  assert.deepEqual(ids({tempo:'slow'}),['old']);
  assert.deepEqual(ids({tone:'glass',clip:true}),[]);
  assert.deepEqual(ids({order:'short'}),['medium','quick','fast','old']);
  assert.deepEqual(ids({order:'fast'}),['fast','quick','medium','old']);
  assert.deepEqual(ids({order:'recent'}),['fast','old','quick','medium']);
  assert.deepEqual(ids({}),['old','medium','quick','fast']);
});
test('tag browser uses real keywords and falls back to the original language',()=>{
  assert.deepEqual(topTags(rows,true),[{tag:'滑音',count:2},{tag:'揉弦',count:2}]);
  assert.deepEqual(visibleTags(['摇滚','Rock'],false),['Rock']);
  assert.deepEqual(visibleTags(['Fingerstyle'],true),['Fingerstyle']);
});
test('saved IDs are account-local, deduplicated, and cannot supply arbitrary paths',()=>{
  const id='0123456789aBCdeFghiJ';
  const value=JSON.stringify([id,'driftwood',null,id,4,'../private','https://example.com','not-a-study']);
  assert.deepEqual([...savedIds(value,[{id:'driftwood'}])],[id,'driftwood']);
  assert.equal(savedIds('corrupt',[]).size,0);assert.equal(savedIds('{}',[]).size,0);
});
test('metronome accepts all score tempos and clamps taps',()=>{
  assert.deepEqual([1,68.8,85,120,252,''].map(clampTempo),[35,69,85,120,210,85]);
});
