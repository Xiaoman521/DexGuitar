// The same short practice card is shown in Studio, the offline lesson and the text export.
(()=>{
  const r=review,zh=(document.documentElement.lang||navigator.language).startsWith('zh');
  const tr=(en,cn)=>zh?cn:en;
  const panel=$('reviewDialog'),open=$('reviewOpen'),list=$('reviewList');
  function add(parent,tag,value='',cls=''){
    const node=document.createElement(tag);
    node.textContent=value;node.className=cls;parent.append(node);
    return node;
  }
  function jump(t,view){
    panel.close();pause();
    if(loop>=0)$('repeat').click();
    seek(t);stage?.setView(view);
  }
  const title=tr('Practice tips','练习提示');
  $('reviewTitle').textContent=open.textContent=title;
  open.onclick=()=>{pause();panel.showModal();panel.scrollTop=0};
  $('reviewClose').setAttribute('aria-label',tr('Close','关闭'));
  $('reviewClose').onclick=()=>panel.close();
  const {tips,note}=practiceTips(lesson,r,practiceCopy,zh);
  add(list,'p',tr('Tap a passage to see the fingering. Try it at 0.5×.','点选片段查看手型，建议先用半速练习。'),'tipIntro');
  const exportText=[title+'  ·  '+lesson.title,''];
  for(const item of tips){
    const row=add(list,'button','','practiceCue');
    add(row,'span',clock(item.t),'cueTime');
    const words=add(row,'span');
    add(words,'strong',item.title);
    add(words,'span',item.cue);
    add(row,'span','›','nextCue').setAttribute('aria-hidden','true');
    row.onclick=()=>jump(item.t,item.view);
    exportText.push(clock(item.t)+'  '+item.title+'　'+item.cue);
  }
  if(note){
    add(list,'p',note,'tipNote');
    exportText.push('',note);
  }
  // Surface specific teaching limitations on demand, grouped by time rather than by solver.
  const detailNames={
    rightHand:['right-hand style','右手奏法'],pluck:['plucking finger','拨弦手指'],motion:['plucking motion','拨弦动作'],
    pitch:['pitch','音高'],timing:['timing','节奏'],string:['string','弦号'],fret:['fret','品位'],
    finger:['fingering','指法'],stroke:['pick direction','拨向'],technique:['technique','技法'],
    slide:['slide target','滑音落点'],vibrato:['vibrato depth','揉弦幅度'],mute:['muting','闷音'],missing:['notes','音符']
  };
  const labels=fields=>fields.map(k=>detailNames[k][zh?1:0]).join(zh?'、':', ');
  const moments=new Map();
  function at(t,text,view=1){
    if(!moments.has(t))moments.set(t,{t,texts:new Set(),view});
    moments.get(t).texts.add(text);
  }
  for(const [t,k,s,f] of r.missed||[]){
    at(t,tr('String '+s+', fret '+f+' · finger '+k+' contact incomplete',s+' 弦 '+f+' 品，'+k+' 指按弦未完整呈现'));
  }
  for(const t of r.noPick||[])at(t,tr('String release estimated','离弦时刻为估计值'),2);
  for(const [t,k] of r.removed||[])at(t,tr('Alternative '+labels([k]),labels([k])+'采用替代示范'));
  for(const t of r.pitchCheck||[])at(t,tr('Compare the pitch with the recording','对照原声确认音高'));
  for(const t of r.offbeat||[])at(t,tr('Compare the timing with the recording','对照原声确认节奏'));
  for(const t of r.changed||[])at(t,tr('Alternative fingering with the same pitches','指法有调整，音高不变'));
  const spans=[];
  for(const w of r.coverage||[]){
    const fields=w.estimated.filter(k=>!w.unresolved.includes(k));
    const parts=[];
    if(w.unresolved.length)parts.push(tr('Unconfirmed ','未能确认')+labels(w.unresolved));
    if(fields.length)parts.push(tr('Estimated ','推测')+labels(fields));
    if(!parts.length)continue;
    const text=parts.join(' · ');
    const prev=spans.at(-1);
    if(prev&&prev.text===text&&prev.end===w.start)prev.end=w.end;
    else spans.push({t:w.start,end:w.end,text,view:fields.some(k=>['stroke','rightHand','pluck','motion'].includes(k))?2:1});
  }
  // A single sentence covers all stretches with no hand-level observation.
  const fallback=(r.coverage||[]).filter(w=>w.visibility==='unknown'&&!w.unresolved.length&&
    w.estimated.every(k=>['finger','fret','string','stroke'].includes(k)));
  const generic=new Set(fallback.map(w=>w.start));
  const rows=[...moments.values(),...spans.filter(w=>!generic.has(w.t))].sort((a,b)=>a.t-b.t);
  if(rows.length||fallback.length){
    const extra=add(list,'details','','practiceDetails');
    panel.addEventListener('close',()=>{extra.open=false});
    add(extra,'summary',tr('Performance details','演奏细节'));
    if(fallback.length)add(extra,'p',tr('Where hand details are unverified, the string, fret, finger and pick direction are suggested.','未核实手部细节的片段中，弦号、品位、指法和拨向均为推测。'));
    for(const line of rows){
      const row=add(extra,'button','','detailMoment');
      const stamp=clock(line.t)+(line.end?' – '+clock(line.end):'');
      add(row,'span',stamp);
      add(row,'span',line.text||[...line.texts].join(' · '));
      row.onclick=()=>jump(line.t,line.view);
    }
    if(r.missed?.length||r.noPick?.length)add(extra,'p',tr('You may hear a planned note even when the hand motion is incomplete.','动作未完整呈现时，合成音仍可能按谱面播放。'));
  }
  $('saveReview').textContent=tr('Save tips ↓','保存提示 ↓');
  $('saveReview').onclick=()=>{
    const a=document.createElement('a');
    a.href=URL.createObjectURL(new Blob([exportText.join('\n')+'\n'],{type:'text/plain;charset=utf-8'}));
    a.download='DexGuitar-'+tr('practice-tips','练习提示')+'.txt';a.click();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
})();
