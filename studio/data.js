import {rightFields,bendTypes,keywords,checkPerformance,partNotes} from './exchange.js';
const fields = new Set(['time','duration','string','fret','midi','finger','stroke','technique','slide_to','vibrato','spread','bend','bend_type',...Object.keys(rightFields)]);
const tones=['glass','dry','drive','ambient'];
function check(value,msg) { if (!value) throw new Error(msg); }
export function normalize(raw) {
  check(raw && Array.isArray(raw.notes) && raw.notes.length>0,'Provide at least one note.');
  check(Object.keys(raw).every(k=>['notes','title','bpm','tone','instrument'].includes(k)),'Choose a timed score JSON. Remove extra fields and source media.');
  const {title='New lesson',bpm=85,instrument,tone=instrument==='acoustic'?'dry':'glass'}=raw;
  check(instrument===undefined||['electric','acoustic'].includes(instrument),'Unknown guitar type.');
  check(typeof title==='string' && title.trim().length>0 && title.length<=80,'Enter a title up to 80 characters.');
  check(Number.isInteger(bpm)&&bpm>=35&&bpm<=210,'Choose a tempo from 35 to 210 BPM.');
  check(tones.includes(tone),'Choose a valid tone.');
  const notes=raw.notes.map((n,i)=>{
    const fail='Check note '+(i+1)+'.';
    check(n && typeof n==='object' && !Array.isArray(n) && Object.keys(n).every(k=>fields.has(k)),fail);
    for (const [k,v] of Object.entries(n)) {
      if(Object.hasOwn(rightFields,k))check(rightFields[k].includes(v),fail);
      else if(k==='spread')check(Number.isFinite(v)&&v>=.005&&v<=.25&&['roll','strum'].includes(n.motion),fail);
      else if(k==='stroke') check(['down','up'].includes(v),fail);
      else if(k==='technique') check(['pick','hammer','pull','mute','slide'].includes(v),fail);
      else if(k==='vibrato')check(typeof v==='boolean',fail);
      else if(k==='bend')check(Number.isInteger(v*2)&&v>=.5&&v<=4&&n.fret!==0&&!n.slide_to&&!['mute','slide'].includes(n.technique),fail+' Bend a fretted note by ¼ to 2 steps.');
      else if(k==='bend_type')check(bendTypes.includes(v)&&n.bend!==undefined,fail);
      else check(Number.isFinite(v),fail);
    }
    check(n.time>=0 && n.duration>=.03 && n.time+n.duration<=30.00001 && n.duration<=6,fail+' Use seconds within a 30 s phrase.');
    check(n.midi!==undefined || (n.string!==undefined&&n.fret!==undefined),fail+' Specify a MIDI note or a string and fret.');
    return {...n};
  }).sort((a,b)=>a.time-b.time);
  let last=-1,grip=0,strum=false;
  for(const n of notes){
    const ms=Math.round(n.time*1000);
    grip=ms===last?grip+1:1;
    strum=(ms!==last||strum)&&n.motion==='strum'&&Number.isInteger(n.string);
    check(grip<=(instrument==='acoustic'||strum?6:4),'Choose a valid chord.');
    last=ms;
  }
  const result={title:title.trim(),tone,bpm,notes};
  if(instrument)result.instrument=instrument;
  check(new TextEncoder().encode(JSON.stringify(result)).length<=524288,'Maximum score size is 512 KiB.');
  return result;
}
export function checkedResult(data) {
  const sound=data?.sound,lesson=data?.lesson;
  check(['mujoco','browser'].includes(data?.mode) && lesson && sound && Number.isFinite(sound.length) && sound.length>0 && sound.length<31,'Invalid saved lesson.');
  check(Array.isArray(sound.events) && sound.events.length===lesson.events?.length && sound.events.length<=partNotes,'Invalid performance data.');
  check(Number.isInteger(sound.bpm)&&sound.bpm>=35&&sound.bpm<=210&&Array.isArray(sound.fx?.params)&&sound.fx.params.length===5,'Invalid effect settings.');
  for(const e of sound.events)check(Number.isFinite(e.start)&&e.start>=0&&e.start<=31&&Number.isFinite(e.end)&&e.end<=31&&e.end>=0&&Number.isInteger(e.pitch)&&e.pitch>=40&&e.pitch<=86,'Invalid note.');
  check(lesson.duration===sound.length && typeof lesson.title==='string','Invalid lesson.');
  if(data.replay)checkPerformance(data);
  data.score=normalize(data.score);
  check((data.score.instrument||'electric')===(lesson.instrument??'electric')&&
    (sound.instrument??'electric')===(lesson.instrument??'electric'),'Invalid saved lesson.');
  data.keywords=keywords(data.keywords??[]);
  return data;
}
export function record(data,created) {
  checkedResult(data);
  const {title,bpm,tone,duration,events}=data.lesson;
  const payload=JSON.stringify({mode:data.mode,score:data.score,lesson:data.lesson,sound:data.sound,keywords:data.keywords,replay:data.replay,review:data.review});
  check(payload.length<=400000,'The lesson is too large. Split the phrase and try again.');
  return {title,created,schema:1,mode:data.mode,count:events.length,bpm,tone,duration,payload};
}
