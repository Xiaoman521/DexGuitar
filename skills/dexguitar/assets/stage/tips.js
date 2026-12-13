// Keep existing .dglesson files usable. Derive the short view without modifying the evidence.
function practiceTips(doc,r,copy,zh){
  const tr=(en,cn)=>zh?cn:en;
  const offers=new Map(),notes=doc.events,windows=r.coverage||[];
  function offer(key,t,spot){
    if(!offers.has(key))offers.set(key,{t,spot});
  }
  for(const t of r.pitchCheck||[])offer('pitch',t);
  for(const t of r.offbeat||[])offer('timing',t);
  for(const t of r.noPick||[])offer('pick',t);
  for(const [t,,s,f] of r.missed||[]){
    const chord=notes.filter(n=>Math.abs(n.onset-t)<.01).length>1;
    offer(chord?'grip':'fret',t,tr('string '+s+', fret '+f,s+' 弦 '+f+' 品'));
  }
  for(const w of windows){
    for(const n of notes){
      if(n.onset<w.start||n.onset>=w.end)continue;
      if(w.unresolved.includes('vibrato')&&n.vibrato)offer('vibrato',n.onset);
      if(w.unresolved.includes('bend')&&n.bend)offer('bend',n.onset);
      if(w.unresolved.includes('slide')&&'slide_to' in n)offer('slide',n.onset);
    }
  }
  for(const n of notes){
    if(n.rightHand==='hybrid')offer('hybrid',n.onset);
    if(n.motion==='single'&&n.rightHand==='fingerstyle')offer('fingerstyle',n.onset);
    if(['strum','roll','pinch'].includes(n.motion))offer(n.motion,n.onset);
    if('slide_to' in n||n.technique==='slide')offer('slide',n.onset);
    if(n.bend)offer('bend',n.onset);
    if(n.vibrato)offer('vibrato',n.onset);
    if(['hammer','pull'].includes(n.technique))offer('legato',n.onset);
    if(n.technique==='mute')offer('mute',n.onset);
  }
  if(!offers.size)offer('phrase',notes[0].onset);
  const tips=[];
  for(const key of Object.keys(copy)){
    if(!offers.has(key))continue;
    const {t,spot}=offers.get(key);
    if(tips.some(item=>Math.abs(t-item.t)<.6))continue;
    const [title,cue]=copy[key][zh?0:1];
    tips.push({t,title,cue:cue.replace('{spot}',spot||''),view:['pick','fingerstyle','hybrid','pinch','strum','roll'].includes(key)?2:1});
    if(tips.length===3)break;
  }
  const fields=new Set(windows.flatMap(w=>[...w.estimated,...w.unresolved]));
  const bits=[],gaps=[],c=doc.checks||{};
  if(!r.input||r.input==='unknown'){
    bits.push(tr('Hand positions are unverified. Use the fingering and pick direction as a guide.','手部细节未核实，指法和拨向供参考。'));
  }else if(r.input==='frames_features'){
    bits.push(tr('Fingering is estimated from sampled frames and audio features. Check the recording.','根据采样画面和音频特征推测指法，建议对照原声。'));
  }else if(fields.size||r.uncertain?.length||r.changed?.length){
    const parts=[];
    if(['finger','string','fret'].some(k=>fields.has(k))||r.changed?.length)parts.push(tr('fingerings','指法'));
    if(['rightHand','pluck','motion'].some(k=>fields.has(k)))parts.push(tr('right-hand actions','右手动作'));
    if(fields.has('stroke'))parts.push(tr('pick directions','拨向'));
    if(fields.has('slide'))parts.push(tr('slide targets','滑音落点'));
    if(fields.has('bend'))parts.push(tr('bend amounts','推弦幅度'));
    if(fields.has('vibrato'))parts.push(tr('vibrato depths','揉弦幅度'));
    const names=new Intl.ListFormat(zh?'zh-CN':'en').format(parts.slice(0,3));
    bits.push(tr('Some '+(names||'details')+' are estimates.','部分'+(names||'演奏细节')+'为推测。'));
  }
  if(r.missed?.length||c.fretted<c.targets)gaps.push(tr('fretting motions','按弦'));
  if(r.noPick?.length||c.releases<c.strokes)gaps.push(tr('pick strokes','拨弦'));
  if(fields.has('missing'))gaps.push(tr('notes','音符'));
  if(gaps.length)bits.push(tr('Some '+new Intl.ListFormat('en').format(gaps)+' are incomplete.','有些'+gaps.join('和')+'未完整呈现。'));
  else if(r.removed?.length)bits.push(tr('Some moves use an alternative technique.','部分动作采用替代示范。'));
  return {tips:tips.sort((a,b)=>a.t-b.t),note:bits.join(zh?'':' ')};
}
