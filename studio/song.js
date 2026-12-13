import {checkedResult,record} from './data.js';
import {sections} from './lesson-range.js';
import {decodePacket,checkPerformance} from './exchange.js';

const check=ok=>{if(!ok)throw Error('Invalid lesson section.')};
const timed=['uncertain','changed','noPick','offbeat','pitchCheck'];
const maxPieces=200;

// Standard files use the 30 s grid. A dense unit may supply smaller contiguous
// millisecond lengths. Never let a piece straddle a user-selected boundary.
function timeline(totalMs,lengths){
  check(Number.isInteger(totalMs)&&totalMs>=200&&totalMs<=300000);
  const units=sections(totalMs/1000);
  if(lengths===undefined){check(units.length>1);return units}
  check(Array.isArray(lengths)&&lengths.length>=2&&lengths.length<=maxPieces);
  let i=0,from=0;
  const ranges=lengths.map(ms=>{
    const to=from+ms;
    check(Number.isInteger(ms)&&ms>=30&&to<=units[i]?.to);
    const range={from,to,unit:i+1};
    from=to;if(to===units[i].to)i++;
    return range;
  });
  check(from===totalMs);
  return ranges;
}

export function decodeStudioPacket(packet,tagsOnly=false){
  if(tagsOnly||packet?.format!=='dexguitar-sections-v1')return decodePacket(packet,tagsOnly);
  check(Object.keys(packet).every(k=>['format','totalMs','parts','lengths'].includes(k))&&
    Array.isArray(packet.parts)&&timeline(packet.totalMs,packet.lengths).length===packet.parts.length);
  const parts=packet.parts.map(p=>{
    if(p===null)return null;
    check(new TextEncoder().encode(JSON.stringify(p)).length<=400000);
    const data=decodePacket(p);
    record(data,null);
    return data;
  });
  return joinSong(parts,packet.totalMs,packet.lengths);
}

// Only a local planner worker can produce browser previews. File imports
// always pass through decodePacket, which requires a simulated lesson.
export function renderResult(result,browser=false){
  if(result?.format!=='dexguitar-sections-v1')return checkedResult(result);
  if(!browser)return decodeStudioPacket(result);
  const parts=result.parts.map(p=>{
    check(p.result.mode==='browser'&&!p.result.replay);
    return checkPerformance(p.result);
  });
  return joinSong(parts,result.totalMs,result.lengths);
}

// Keep the individual, validated 30 s lessons for persistence. Only the
// viewer receives this continuous timeline, never the public packet decoder.
export function joinSong(parts,totalMs,lengths){
  const ranges=timeline(totalMs,lengths);
  check(Array.isArray(parts)&&ranges.length===parts.length);
  if(!lengths&&parts.some(p=>p?.song)){
    const flat=[],ms=[];
    for(const [i,p] of parts.entries()){
      const duration=ranges[i].to-ranges[i].from;
      if(!p?.song){flat.push(p);ms.push(duration);continue}
      check(p.song.lengths&&p.song.units===1&&Math.abs(duration-p.song.totalMs)<=80);
      flat.push(...p.song.parts);ms.push(...p.song.lengths);
      ms[ms.length-1]+=duration-p.song.totalMs;
    }
    return joinSong(flat,totalMs,ms);
  }
  const played=parts.filter(Boolean);
  if(!played.length)throw Error('No reliable guitar notes in the selected sections.');
  const mode=played[0].mode;
  for(const data of played){
    checkedResult(data);
    check(data.mode===mode&&(mode==='mujoco'?!!data.replay:!data.replay));
  }
  const first=played[0],duration=totalMs/1000;
  const tempos=played.map(d=>d.lesson.bpm).sort((a,b)=>a-b);
  const bpm=tempos[Math.floor((tempos.length-1)/2)];
  const checks={targets:0,fretted:0,strokes:0,releases:0};
  const lesson={...first.lesson,duration,bpm,events:[],checks:mode==='mujoco'?checks:null};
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
      gaps.push(ranges[i].unit||i+1);
      review.coverage.push({start,end,visibility:'unknown',estimated:[],corrected:[],unresolved:['missing']});
      continue;
    }
    check(Math.abs(part.lesson.duration-(end-start))<=.08);
    check((part.lesson.instrument||'electric')===(lesson.instrument||'electric'));
    if(lesson.checks)for(const k of Object.keys(checks))checks[k]+=part.lesson.checks[k];
    for(const note of part.score.notes)score.notes.push({...note,time:shift(note.time)});
    for(const e of part.lesson.events){
      const row={...e};
      for(const k of ['onset','time','end','slide_start','slide_end'])if(k in e)row[k]=shift(e[k]);
      lesson.events.push(row);
    }
    for(const e of part.sound.events){
      const points=curve=>curve?.map(([t,y])=>[shift(t),y])??null;
      sound.events.push({...e,start:shift(e.start),end:shift(e.end),slide:points(e.slide),vibrato:points(e.vibrato),...(e.bend?{bend:points(e.bend)}:{})});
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
  return {mode,lesson,score,sound,review,replay:mode==='mujoco'?replay:null,keywords:first.keywords,
    song:{parts,totalMs,gaps,lengths,units:sections(duration).length}};
}

// Store ordinary, independently playable private lesson records in one
// batch. The optional private audio is linked to the first non-empty row.
function songPrefix(key,{totalMs,parts,lengths}){
  const bits=parts.map(p=>p?'1':'0').join('');
  const prefix=lengths?'song2-'+key+'-'+lengths.map((ms,i)=>(parts[i]?'':'n')+ms).join('_')+'-':
    'song1-'+key+'-'+totalMs+'-'+bits+'-';
  check(/^[a-zA-Z0-9]{20}$/.test(key));
  return prefix;
}

export function backingRow(key,data){
  return data.song?songPrefix(key,data.song)+data.song.parts.findIndex(Boolean):key;
}

export function songRecords(key,data,created){
  const prefix=songPrefix(key,data.song);
  return data.song.parts.flatMap((p,i)=>{
    if(!p)return [];
    const row=record(p,created);
    return [{id:prefix+i,value:{...row,title:data.lesson.title}}];
  });
}

export function songInfo(id){
  const dense=/^song2-([a-zA-Z0-9]{20})-([0-9n_]{3,1399})-(0|[1-9]\d{0,2})$/.exec(id);
  if(dense){
    const raw=dense[2].split('_');
    if(!raw.every(s=>/^n?[1-9]\d{1,4}$/.test(s))||!raw[+dense[3]]||raw[+dense[3]].startsWith('n'))return null;
    const lengths=raw.map(s=>Number(s.replace(/^n/,'')));
    const totalMs=lengths.reduce((a,b)=>a+b,0);
    try{timeline(totalMs,lengths)}catch{return null}
    const prefix=id.slice(0,-dense[3].length);
    return {key:dense[1],totalMs,lengths,units:sections(totalMs/1000).length,
      ids:raw.map((s,i)=>s.startsWith('n')?null:prefix+i)};
  }
  const m=/^song1-([a-zA-Z0-9]{20})-(\d{5,6})-([01]{2,10})-(\d)$/.exec(id);
  if(!m||m[3][+m[4]]!=='1'||+m[2]>300000||+m[2]<=30000||Math.ceil(+m[2]/30000)!==m[3].length)return null;
  return {key:m[1],totalMs:+m[2],ids:[...m[3]].map((bit,i)=>bit==='1'?id.slice(0,-1)+i:null)};
}
