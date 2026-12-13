import {checkedResult,record} from './data.js';
import {sections} from './lesson-range.js';
import {decodePacket} from './exchange.js';

const check=ok=>{if(!ok)throw Error('Invalid lesson section.')};
const timed=['uncertain','changed','noPick','offbeat','pitchCheck'];

export function decodeStudioPacket(packet,tagsOnly=false){
  if(tagsOnly||packet?.format!=='dexguitar-sections-v1')return decodePacket(packet,tagsOnly);
  check(Object.keys(packet).every(k=>['format','totalMs','parts'].includes(k))&&
    Array.isArray(packet.parts)&&packet.parts.length>=2&&packet.parts.length<=10);
  const parts=packet.parts.map(p=>{
    if(p===null)return null;
    check(JSON.stringify(p).length<=400000);
    const data=decodePacket(p);
    record(data,null);
    return data;
  });
  return joinSong(parts,packet.totalMs);
}

// Keep the individual, validated 30 s lessons for persistence. Only the
// viewer receives this continuous timeline, never the public packet decoder.
export function joinSong(parts,totalMs){
  const ranges=sections(totalMs/1000);
  check(Number.isInteger(totalMs)&&totalMs<=300000&&totalMs>30000&&
    Array.isArray(parts)&&ranges.length===parts.length);
  const played=parts.filter(Boolean);
  if(!played.length)throw Error('No reliable guitar notes in the selected sections.');
  for(const data of played){
    checkedResult(data);
    check(!!data.replay&&data.mode==='mujoco');
  }
  const first=played[0],duration=totalMs/1000;
  const tempos=played.map(d=>d.lesson.bpm).sort((a,b)=>a-b);
  const bpm=tempos[Math.floor((tempos.length-1)/2)];
  const checks={targets:0,fretted:0,strokes:0,releases:0};
  const lesson={...first.lesson,duration,bpm,events:[],checks};
  const sound={...first.sound,length:duration,bpm,events:[]};
  const score={...first.score,bpm,notes:[]};
  const review={before:0,markers:[],coverage:[],removed:[],missed:[],wave:[],
    instrumentSource:first.review?.instrumentSource,input:first.review?.input};
  for(const key of timed)review[key]=[];
  const replay=[],gaps=[];
  for(const [i,{from,to}] of ranges.entries()){
    const part=parts[i],start=from/1000,end=to/1000;
    const shift=t=>Math.min(end,Math.round((start+t)*1e5)/1e5);
    replay.push({start,end,encoded:part?.replay||null,duration:part?.lesson.duration||0});
    if(!part){
      gaps.push(i+1);
      review.coverage.push({start,end,visibility:'unknown',estimated:[],corrected:[],unresolved:['missing']});
      continue;
    }
    check(Math.abs(part.lesson.duration-(end-start))<=.08);
    check((part.lesson.instrument||'electric')===(lesson.instrument||'electric'));
    for(const k of Object.keys(checks))checks[k]+=part.lesson.checks[k];
    for(const note of part.score.notes)score.notes.push({...note,time:shift(note.time)});
    for(const e of part.lesson.events){
      const row={...e};
      for(const k of ['onset','time','end','slide_start','slide_end'])if(k in e)row[k]=shift(e[k]);
      lesson.events.push(row);
    }
    for(const e of part.sound.events){
      const points=curve=>curve?.map(([t,y])=>[shift(t),y])??null;
      sound.events.push({...e,start:shift(e.start),end:shift(e.end),slide:points(e.slide),vibrato:points(e.vibrato)});
    }
    const r=part.review||{};
    review.before+=r.before||0;
    for(const k of timed)for(const t of r[k]||[])review[k].push(shift(t));
    for(const k of ['missed','removed'])for(const [t,...detail] of r[k]||[])review[k].push([shift(t),...detail]);
    for(const p of r.markers||[])review.markers.push({...p,time:shift(p.time)});
    for(const p of r.coverage||[])review.coverage.push({...p,start:shift(p.start),end:shift(p.end)});
  }
  for(let n=0;n<420;n++){
    const at=(n+.5)*totalMs/420,i=ranges.findIndex(r=>r.to>at);
    const {from,to}=ranges[i];
    review.wave.push(parts[i]?.review?.wave?.[Math.floor(420*(at-from)/(to-from))]??.04);
  }
  return {mode:'mujoco',lesson,score,sound,review,replay,keywords:first.keywords,song:{parts,totalMs,gaps}};
}

// Store ordinary, independently playable private lesson records in one
// batch. Only the ID encodes grouping. Never store the recording or backing.
export function songRecords(key,data,created){
  const {totalMs,parts}=data.song;
  const bits=parts.map(p=>p?'1':'0').join('');
  const prefix='song1-'+key+'-'+totalMs+'-'+bits+'-';
  check(/^[a-zA-Z0-9]{20}$/.test(key));
  return parts.flatMap((p,i)=>{
    if(!p)return [];
    const row=record(p,created);
    return [{id:prefix+i,value:{...row,title:data.lesson.title}}];
  });
}

export function songInfo(id){
  const m=/^song1-([a-zA-Z0-9]{20})-(\d{5,6})-([01]{2,10})-(\d)$/.exec(id);
  if(!m||m[3][+m[4]]!=='1'||+m[2]>300000||+m[2]<=30000||Math.ceil(+m[2]/30000)!==m[3].length)return null;
  return {key:m[1],totalMs:+m[2],ids:[...m[3]].map((bit,i)=>bit==='1'?id.slice(0,-1)+i:null)};
}
