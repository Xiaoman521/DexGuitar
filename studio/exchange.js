// Legacy result and keyword exchange. Selected videos use the separate handoff protocol.
const fail=()=>{throw new Error('Invalid lesson or keywords.')};
// Chunk budgets apply to rendered pieces, never to a player's selection.
export const partNotes=360, maxLessonBytes=20000000;
const ensure=v=>{if(!v)fail()};
const numeric=(x,min,max)=>Number.isFinite(x)&&x>=min&&x<=max;
const integer=(x,min,max)=>Number.isInteger(x)&&numeric(x,min,max);
const obj=(value,keys)=>ensure(value&&typeof value==='object'&&!Array.isArray(value)&&Object.keys(value).every(k=>keys.includes(k)));
export const rightFields={
  rightHand:['pick','fingerstyle','hybrid'],pluck:['pick','p','i','m','a','c'],
  motion:['single','strum','pinch','roll'],thumbPick:[true]
};
export const bendTypes=['bend','release','prebend','prebend_release'];
const time=x=>numeric(x,0,31);
export const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9]{20}$/.test(id);
export function keywords(raw){
  ensure(Array.isArray(raw)&&raw.length<=10);
  const result=[],seen=new Set();
  for(const s of raw){
    ensure(typeof s==='string');
    const word=s.trim().normalize('NFKC');
    ensure(word&&word.length<=24&&!/[@<>/,:，#\p{C}]/u.test(word));
    const key=word.toLowerCase();
    if(!seen.has(key)){seen.add(key);result.push(word)}
  }
  return result;
}
export function splitTags(value){return keywords(value.split(/[,，、\n]+/).map(x=>x.trim()).filter(Boolean))}
export function normalizeTerm(text){
  return text.normalize('NFKC').toLowerCase().replace(/[^\p{L}\p{N}+#]+/gu,' ').trim().replace(/\s+/g,' ');
}
// Index title words, keyword phrases, CJK substrings and short Latin prefixes.
// Both reads and the number of generated index entries are bounded.
export function searchIndex(title,alias,tags){
  const fields=[title,alias,...tags].map(normalizeTerm).filter(Boolean);
  const terms=new Set(fields);
  const words=fields.flatMap(s=>s.split(' '));
  for(const word of words)terms.add(word);
  for(const word of words){
    const letters=Array.from(word);
    const cjk=/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(word);
    for(let n=1;n<=Math.min(letters.length,8);n++){
      for(let i=0;i+n<=letters.length&&(cjk||i===0);i++){
        if(terms.size>=384)return [...terms].slice(0,384);
        terms.add(letters.slice(i,i+n).join(''));
      }
    }
  }
  return [...terms].slice(0,384);
}

export function suggestedTags(lesson){
  const set=new Set();
  const add=(a,b)=>{set.add(a);set.add(b)};
  const events=lesson.events;
  if(events.some((e,i)=>i&&e.onset===events[i-1].onset))add('和弦','Chords');
  if(events.some(e=>e.slide_to||e.technique==='slide'))add('滑音','Slide');
  if(events.some(e=>e.bend))add('推弦','Bend');
  if(events.some(e=>e.vibrato))add('揉弦','Vibrato');
  if(events.some(e=>['hammer','pull'].includes(e.technique)))add('击勾弦','Legato');
  if(events.some(e=>e.technique==='mute'))add('闷音','Mute');
  if(!set.size)add('指法','Fingering');
  return [...set];
}

// Treat every file and every community record as untrusted. Only numeric
// performance controls and bounded enums can reach the synthesizer / player.
export function checkPerformance(data){
  obj(data,['mode','score','lesson','sound','keywords','review','replay']);
  if(data.replay!==undefined)ensure(data.mode==='mujoco'&&typeof data.replay==='string'&&
    data.replay.length<=340000&&/^[a-zA-Z0-9+/]+=*$/.test(data.replay));
  if(data.review!==undefined){
    const r=data.review;
    obj(r,['markers','wave','uncertain','missed','noPick','before','input','coverage','changed','offbeat','removed','pitchCheck','instrumentSource']);
    if('instrumentSource' in r)ensure(['manual','visual','estimated','fallback'].includes(r.instrumentSource));
    if('before' in r)ensure(integer(r.before,0,partNotes));
    if('input' in r)ensure(['audio_video','frames_features','unknown'].includes(r.input));
    for(const key of ['noPick','changed','offbeat','pitchCheck']){
      if(key in r)ensure(Array.isArray(r[key])&&r[key].length<=partNotes&&r[key].every(time));
    }
    if('removed' in r){
      ensure(Array.isArray(r.removed)&&r.removed.length<=720);
      for(const item of r.removed)ensure(Array.isArray(item)&&item.length===2&&time(item[0])&&
        ['finger','slide','vibrato','technique','bend'].includes(item[1]));
    }
    if('missed' in r){
      ensure(Array.isArray(r.missed)&&r.missed.length<=partNotes);
      for(const issue of r.missed)ensure(Array.isArray(issue)&&issue.length===4&&time(issue[0])&&integer(issue[1],1,4)&&integer(issue[2],1,6)&&integer(issue[3],0,22));
    }
    if('coverage' in r){
      ensure(Array.isArray(r.coverage)&&r.coverage.length<=201);
      for(const row of r.coverage){
        obj(row,['start','end','visibility','estimated','unresolved','corrected','handCue']);
        if('handCue' in row)ensure(['pick_edge','free_fingers','pick_and_fingers','thumb_pick','unclear'].includes(row.handCue));
        ensure(time(row.start)&&time(row.end)&&row.end>row.start&&['both','pick','fret','neither','unknown'].includes(row.visibility));
        for(const key of ['estimated','unresolved','corrected'])ensure(Array.isArray(row[key])&&row[key].length<=14&&row[key].every(
          x=>['pitch','timing','string','fret','finger','stroke','technique','slide','vibrato','mute','missing','rightHand','pluck','motion','bend'].includes(x)));
      }
    }
    ensure(Array.isArray(r.markers)&&r.markers.length<=500&&Array.isArray(r.wave)&&r.wave.length===420&&
      r.wave.every(v=>numeric(v,0,1))&&Array.isArray(r.uncertain)&&r.uncertain.length<=500&&r.uncertain.every(time));
    for(const mark of r.markers){obj(mark,['time','x','y']);ensure(time(mark.time)&&numeric(mark.x,0,1)&&numeric(mark.y,0,1))}
  }
  const {mode,lesson:l,sound:s}=data;
  ensure(['mujoco','browser'].includes(mode));
  obj(l,['title','duration','tone','bpm','events','checks','instrument']);
  if('instrument' in l)ensure(['electric','acoustic'].includes(l.instrument));
  ensure(typeof l.title==='string'&&l.title.trim()&&l.title.length<=80&&numeric(l.duration,.03,30.3));
  ensure(integer(l.bpm,35,210)&&['ambient','drive','dry','glass'].includes(l.tone));
  ensure(Array.isArray(l.events)&&integer(l.events.length,1,partNotes));
  if(l.checks!=null){
    obj(l.checks,['targets','fretted','strokes','releases']);
    for(const key of ['targets','fretted','strokes','releases'])ensure(integer(l.checks[key],0,partNotes));
    ensure(l.checks.fretted<=l.checks.targets&&l.checks.releases<=l.checks.strokes);
  }
  ensure(mode==='mujoco'?!!l.checks:!l.checks);
  obj(s,['length','bpm','events','pickup','fx','instrument']);
  ensure(s.instrument===l.instrument);
  if(data.score)ensure((data.score.instrument??'electric')===(l.instrument??'electric'));
  ensure(s.length===l.duration&&s.bpm===l.bpm&&s.pickup===1&&Array.isArray(s.events)&&s.events.length===l.events.length);
  obj(s.fx,['off','params']);
  ensure(typeof s.fx.off==='boolean'&&Array.isArray(s.fx.params)&&s.fx.params.length===5&&s.fx.params.every(p=>numeric(p,0,100)));
  let last=-1;
  for(const [i,e] of l.events.entries()){
    obj(e,['string','fret','finger','midi','end','technique','time','onset','stroke','vibrato','slide_to','slide_start','slide_end','bend','bend_type',...Object.keys(rightFields)]);
    ensure(integer(e.string,1,6)&&integer(e.fret,0,22)&&integer(e.finger,0,4)&&integer(e.midi,40,86));
    ensure(time(e.onset)&&e.onset>=last&&numeric(e.time,e.onset,l.duration)&&numeric(e.end,e.time,l.duration));
    last=e.onset;
    ensure(['pick','mute','hammer','pull','slide'].includes(e.technique)&&['up','down',null].includes(e.stroke)&&typeof e.vibrato==='boolean');
    if('slide_to' in e||'slide_start' in e||'slide_end' in e)
      ensure(integer(e.slide_to,0,22)&&time(e.slide_start)&&time(e.slide_end)&&e.slide_end>e.slide_start);
    const x=s.events[i];
    obj(x,['s','f','pitch','start','end','slide','vibrato','muted','pick','stroke','deflection','glide','pluck','bend']);
    // Bends are in half steps on a fretted note. The sound keeps the cents curve.
    ensure(('bend' in e)===('bend_type' in e)&&('bend' in e)===('bend' in x));
    if('bend' in e){
      ensure(Number.isInteger(e.bend*2)&&numeric(e.bend,.5,4)&&bendTypes.includes(e.bend_type)&&e.fret>0&&['pick','hammer','pull'].includes(e.technique));
      ensure(Array.isArray(x.bend)&&integer(x.bend.length,2,16));
      let prior=-1;
      for(const point of x.bend){
        ensure(Array.isArray(point)&&point.length===2&&time(point[0])&&point[0]>=prior&&numeric(point[1],0,400));
        prior=point[0];
      }
    }
    if(Object.keys(rightFields).some(k=>k in e)){
      for(const [k,v] of Object.entries(rightFields))if(k!=='thumbPick'||k in e)ensure(v.includes(e[k]));
      ensure(e.stroke&&['pick','mute'].includes(e.technique)&&x.pick===(e.pluck==='pick'));
      if(e.thumbPick)ensure(e.rightHand==='hybrid'&&e.pluck!=='p');
      else if(e.rightHand==='hybrid')ensure(!['p','i'].includes(e.pluck));
      else ensure((e.rightHand==='pick')===(e.pluck==='pick'));
    }
    ensure(x.pluck===e.pluck);
    ensure(x.s===e.string&&x.f===e.fret&&x.pitch===e.midi&&time(x.start)&&time(x.end)&&numeric(x.deflection,-20,20));
    ensure(integer(x.stroke,-1,1)&&[x.muted,x.pick,x.glide].every(v=>typeof v==='boolean'));
    for(const points of [x.slide,x.vibrato]){
      if(points===null)continue;
      ensure(Array.isArray(points)&&integer(points.length,2,210));
      let prior=-1;
      for(const point of points){
        ensure(Array.isArray(point)&&point.length===2&&time(point[0])&&point[0]>=prior&&numeric(point[1],-100,100));
        prior=point[0];
      }
    }
  }
  return data;
}
export function decodePacket(packet,tagsOnly=false){
  obj(packet,['format','keywords',...(tagsOnly?[]:['result'])]);
  const tags=keywords(packet.keywords);
  if(tagsOnly){ensure(packet.format==='dexguitar-tags-v1'&&tags.length);return tags}
  ensure(packet.format==='dexguitar-lesson-v1'&&packet.result?.mode==='mujoco');
  const data=checkPerformance(packet.result);
  ensure(data.score&&data.score.notes?.length===data.lesson.events.length);
  return {...data,keywords:tags};
}

export function publicPerformance(data,title){
  const {lesson,sound,mode,replay,review}=checkPerformance(data);
  return JSON.stringify({mode,lesson:{...lesson,title},sound,replay,review:review?{...review,markers:[],wave:Array(420).fill(.04)}:undefined});
}

export function musicSummary(lesson){
  const facts={bpm:lesson.bpm,tone:lesson.tone,duration:lesson.duration,
    techniques:[...new Set(lesson.events.map(e=>e.technique))],
    vibrato:lesson.events.some(e=>e.vibrato),slide:lesson.events.some(e=>e.slide_to),bend:lesson.events.some(e=>e.bend),
    chord:lesson.events.some((e,i)=>i&&e.onset===lesson.events[i-1].onset),
    frets:[Math.min(...lesson.events.map(n=>n.fret)),Math.max(...lesson.events.map(n=>n.fret))]};
  return JSON.stringify(facts);
}
const hex=b=>Array.from(new Uint8Array(b),v=>v.toString(16).padStart(2,'0')).join('');
export function newJob(bytes=16){return hex(crypto.getRandomValues(new Uint8Array(bytes)))}
export function instruction(summary='',zh=false){
  if(!summary)return zh?'请用DexGuitar，给我这段视频的教程':'Please use DexGuitar to make a lesson from this video.';
  const facts=JSON.parse(summary);
  const techniques=[...facts.techniques];
  if(facts.bend)techniques.push('bend');
  if(facts.vibrato)techniques.push('vibrato');
  if(facts.slide)techniques.push('slide');
  if(facts.chord)techniques.push('chords');
  const detail=[facts.bpm+' BPM',facts.tone,facts.duration+' s',
    (zh?'品位 ':'frets ')+facts.frets.join('–'),...[...new Set(techniques)]].join(zh?'，':', ');
  return zh?'请用DexGuitar，为这段吉他练习生成中英文关键词（'+detail+'）':
    'Please use DexGuitar to suggest bilingual keywords for this guitar exercise ('+detail+').';
}
export function installRequest(zh=false){
  return zh?'请安装或更新 https://github.com/Xiaoman521/DexGuitar 的最新正式版，配好依赖并测试示例。':
    'Install the latest release of https://github.com/Xiaoman521/DexGuitar and test the demo.';
}

// Advertise a random return address only. The local renderer sends the
// signing key to the matching tab through the browser, outside the prompt.
export async function announce(nonce,tags,signal){
  ensure(/^[a-f0-9]{64}$/.test(nonce));
  await fetch('http://127.0.0.1:8769/v1/wait/'+(tags?'tags':'lesson'),{
    method:'POST',body:nonce,headers:{'Content-Type':'application/octet-stream'},
    cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal
  });
}
export async function receive(job,signal){
  ensure(/^[a-f0-9]{32}$/.test(job));
  const key=Uint8Array.from(job.match(/../g),x=>parseInt(x,16));
  const challenge=hex(await crypto.subtle.digest('SHA-256',key));
  const r=await fetch('http://127.0.0.1:8769/v1/receive',{method:'POST',body:challenge,
    headers:{'Content-Type':'application/octet-stream'},cache:'no-store',credentials:'omit',
    referrerPolicy:'no-referrer',redirect:'error',signal});
  const mac=r.headers.get('X-DexGuitar-Mac')||'';
  if(!r.ok||!/^[0-9a-f]{64}$/.test(mac)||Number(r.headers.get('Content-Length'))>maxLessonBytes)return null;
  const bytes=await r.arrayBuffer();
  if(bytes.byteLength>maxLessonBytes)return null;
  const k=await crypto.subtle.importKey('raw',key,{name:'HMAC',hash:'SHA-256'},false,['verify']);
  const sig=Uint8Array.from(mac.match(/../g),x=>parseInt(x,16));
  if(!await crypto.subtle.verify('HMAC',k,sig,bytes))return null;
  const packet=JSON.parse(new TextDecoder().decode(bytes));
  if(bytes.byteLength>400000&&packet?.format!=='dexguitar-sections-v1')return null;
  return packet;
}
