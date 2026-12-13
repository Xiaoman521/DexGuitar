// Browser-side discovery runs on public summaries only. Reading a post is a separate action.
import {checkPerformance,normalizeTerm,searchIndex,suggestedTags,validId} from './exchange.js';

export const tones={glass:'Glass Clean',drive:'Blues Drive',ambient:'Ambient',dry:'Dry'};
const toneNames={glass:'玻璃清音',drive:'蓝调过载',ambient:'氛围延音',dry:'干声'};
export const presetName=(id,zh)=>Object.hasOwn(tones,id)?(zh?toneNames:tones)[id]:'';

// Reserve a non-searchable entry in the existing bounded index for the public preset.
// Older versions send no marker. They remain discoverable without assigning a tone.
export function postTerms(title,alias,tags,tone,instrument){
  const kind=instrument==='acoustic'?['Acoustic guitar','木吉他']:instrument==='electric'?['Electric guitar','电吉他']:[];
  const terms=searchIndex(title,alias,[...tags,tones[tone],toneNames[tone],...kind]);
  const markers=['tone:'+tone];
  if(kind.length)markers.push('instrument:'+instrument);
  return [...terms.slice(0,384-markers.length),...markers];
}
export function indexedTone(terms){
  return Object.keys(tones).find(t=>terms?.includes('tone:'+t))||'';
}

const extras={
  'open-skies':['Arpeggio','分解和弦'],
  'sixteenth-street':['Alternate picking','交替拨弦'],
  'copper-wire':['Rhythm','节奏'],
};
export function studyInfo(slug,data){
  const {lesson:l}=checkPerformance(data);
  const tags=[...(extras[slug]||[]),...suggestedTags(l)];
  return {id:slug,study:true,alias:'DexGuitar',title:l.title,tags,clip:false,
    count:l.events.length,bpm:l.bpm,duration:l.duration,tone:l.tone};
}
export function matches(item,term){
  const key=normalizeTerm(term);
  if(!key)return true;
  if(!item.tone)return searchIndex(item.title,item.alias,item.tags).includes(key);
  return postTerms(item.title,item.alias,item.tags,item.tone,item.instrument).includes(key);
}
export function selectLessons(rows,{tempo,tone,clip,order}){
  const filtered=rows.filter(r=>(!clip||r.clip)&&(!tone||tone===r.tone)&&
    (!tempo||(tempo==='slow'?r.bpm<80:tempo==='mid'?r.bpm>=80&&r.bpm<=110:r.bpm>110)));
  const sort={slow:(a,b)=>a.bpm-b.bpm,fast:(a,b)=>b.bpm-a.bpm,short:(a,b)=>a.duration-b.duration,
    recent:(a,b)=>(b.created||0)-(a.created||0)};
  return sort[order]?filtered.sort(sort[order]):filtered;
}
export function visibleTags(tags,zh){
  const same=tags.filter(s=>/\p{Script=Han}/u.test(s)===zh);
  return same.length?same:tags;
}
export function topTags(items,zh){
  const counts=new Map();
  for(const i of items)for(const tag of visibleTags(i.tags,zh)){
    const key=normalizeTerm(tag);
    if(!key)continue;
    if(!counts.has(key))counts.set(key,{tag,count:0});
    counts.get(key).count++;
  }
  return [...counts.values()].sort((a,b)=>b.count-a.count).slice(0,10);
}
export function savedIds(value,studies){
  try{
    const data=JSON.parse(value);
    if(Array.isArray(data))return new Set(data.filter(x=>validId(x)||studies.some(s=>s.id===x)));
  }catch{/* Ignore corrupt local preferences. */}
  return new Set();
}
export const clampTempo=value=>Math.max(35,Math.min(210,Math.round(Number(value)||85)));
