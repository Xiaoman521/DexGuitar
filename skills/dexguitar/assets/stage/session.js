'use strict';
const importedProject=JSON.parse(new TextDecoder().decode(bytes64(document.querySelector('#dg-session').textContent)));
const session=importedProject.format==='dexguitar-sections-v1'?dgSections.decodeStudioPacket(importedProject):importedProject;
const {lesson,sound,review={}}=session;
const origin=0,duration=lesson.duration,sourceTempo=lesson.bpm;
const analysis={wave:review.wave||new Array(420).fill(.04)};
const events=lesson.events.map((e,i)=>{
  const x=sound.events[i];
  return {release:e.time,rightHand:e.rightHand,pluck:e.pluck,thumbPick:e.thumbPick,motion:e.motion,stroke:e.stroke,t:e.onset,end:e.end,s:e.string,f:e.fret,d:e.finger,pitch:e.midi,muted:x.muted,
    slide:x.slide,vibrato:x.vibrato,bend:x.bend||null,bendAmount:e.bend,bendType:e.bend_type,uncertain:!!review.uncertain?.includes(e.onset)||
      !!review.coverage?.some(c=>e.onset>=c.start&&e.onset<c.end&&(c.estimated.length||c.unresolved.length)),
    tech:({hammer:'Hammer-on',pull:'Pull-off',mute:'Mute',slide:'Slide in',pick:['i','m','a','p','c'].includes(e.pluck)?e.pluck:'Pick'})[e.technique]};
});
rig.attacks=Object.fromEntries(sound.events.flatMap((x,i)=>(x.pick||x.pluck)?[[i,{at:x.start,stroke:x.stroke,
  contact:x.deflection?[x.s,x.start,x.start,x.deflection]:null}]]:[]));
const anchors=Array.from({length:Math.ceil(duration*sourceTempo/120)+1},(_,i)=>120*i/sourceTempo);
document.title=lesson.title+' · DexGuitar';
document.querySelector('h1').textContent=lesson.title;
if(session.showcase?.credit){
  const credit=document.querySelector('.song > div');
  credit.textContent=session.showcase.credit+' · '+credit.textContent;
}
document.querySelector('#bpm').value=sourceTempo;
document.querySelector('#position').max=duration;
const checks=lesson.checks;
document.querySelector('#impact').textContent=checks.fretted+'/'+checks.targets+' fretted contacts · '+checks.releases+'/'+checks.strokes+' string releases';
const groups=[];
for(const ev of events){
  if(groups.at(-1)?.[0].t!==ev.t)groups.push([]);
  groups.at(-1).push(ev);
}
function soundPoints(group){
  const targets=[[],[],[],[]];
  for(const e of group)if(e.d)targets[e.d-1].push(e);
  const base=group.find(e=>e.d)||group[0];
  return [...targets.map((a,i)=>a.length
    ?[a[0].f,Math.max(...a.map(e=>e.s)),0,Math.max(...a.map(e=>e.s))-Math.min(...a.map(e=>e.s))]
    :[Math.max(1,Math.min(22,base.f+i+1-(base.d||1))),base.s,7,0]),[Math.max(1,base.f-1),6,9,0]];
}
const keyframes=[];
groups.forEach((g,i)=>{
  const t=g[0].t,next=groups[i+1]?.[0].t??duration;
  const a=soundPoints(g),hold=Math.min(next-.015,Math.max(...g.map(e=>e.end)));
  keyframes.push({time:t,anchors:a});
  if(hold>t)keyframes.push({time:hold,anchors:a});
});
const sections=[0];
for(const g of groups){
  if(g[0].t-sections.at(-1)>=240/sourceTempo-.10 && duration-g[0].t>.55)sections.push(g[0].t);
}
const segments=session.showcase?.segments??sections.map((start,i)=>{
  const end=sections[i+1]??duration;
  const phrase=events.filter(e=>e.t>=start&&e.t<end);
  const lead=phrase.find(e=>!e.muted)||phrase[0]||events[0];
  const slide=phrase.some(e=>e.slide),vib=phrase.some(e=>e.vibrato),bend=phrase.some(e=>e.bend);
  const title=bend?'Bend':slide?'Slide':vib?'Vibrato':phrase.some(e=>e.muted)?'Muted strokes':
     phrase.some((e,j)=>e.t===phrase[j-1]?.t)?'Chord changes':'Picking';
  const guide=bend?'Push the string until it reaches the target pitch, then hold it steady.':slide?'Follow the same finger into the next position.':vib?'Listen to the pitch movement after the attack.':
    'Check which strings the right hand plays and compare both hands with the video.';
  return {start,end,title,chord:'S'+lead.s+' · F'+lead.f,guide};
});
