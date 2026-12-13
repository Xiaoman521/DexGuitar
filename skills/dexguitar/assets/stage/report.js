// Keep the disclosure with the offline file. Use only validated, allowlisted evidence fields.
(()=>{
  const r=review, zh=(document.documentElement.lang||'').startsWith('zh')||navigator.language.startsWith('zh');
  const tr=(en,cn)=>zh?cn:en;
  const panel=$('reviewDialog'),button=$('reviewOpen'),list=$('reviewList');
  const row=(tag,value,cls='')=>{const item=document.createElement(tag);item.textContent=value;item.className=cls;list.append(item);return item};
  const details={pitch:'音高',timing:'节奏',string:'弦号',fret:'品位',finger:'指号',stroke:'拨弦方向',technique:'技法',slide:'滑音落点',vibrato:'揉弦幅度',mute:'闷音',missing:'遗漏音符'};
  const label=fields=>fields.map(f=>zh?details[f]:f).join(zh?'、':', ');
  const jump=(t,text,cls='')=>{
    const line=row('button',clock(t)+'   '+text,'moment '+cls);
    line.onclick=()=>{panel.close();pause();if(loop>=0)$('repeat').click();seek(t);stage?.setView(1)};
  };
  const problems=checks.targets-checks.fretted+checks.strokes-checks.releases;
  button.textContent=tr('Review','核对报告')+(problems?' · '+problems:'');
  const inferred=r.coverage?.some(c=>c.estimated.length||c.unresolved.length);
  if(!problems&&inferred)button.textContent+=tr(' · Estimates',' · 含推断');
  button.classList.toggle('attention',!!problems||!!r.uncertain?.length||!!inferred);
  button.onclick=()=>{pause();panel.showModal()};
  $('reviewClose').onclick=()=>panel.close();
  row('h2',tr('What needs a closer look','哪些地方要再看一遍'));
  row('p',tr('Tap a timestamp to jump to the fingering. Check it at half speed with Original selected.','点时间跳到对应指法。切到原声和半速，和原片对照。'));
  row('p',tr('Fretting','按弦')+'  '+checks.fretted+'/'+checks.targets+'     ·     '+tr('Pick release','拨片离弦')+'  '+checks.releases+'/'+checks.strokes,'summary');
  row('p',tr('These counts measure simulated contact. They cannot confirm that a person used the same fingers.','这些数字只表示仿真中的接触。无法据此确认演奏者也用了同样的指法。'));
  if(r.input==='frames_features')row('p',tr('Only sampled frames and measured audio features were available. No direct listening check.','本次仅使用采样画面和音频特征，未直接听辨原声。'),'issue');
  if(!r.input||r.input==='unknown')row('p',tr('Direct video and listening evidence was not recorded. Treat the hand positions as suggestions.','没有记录直接视听依据。请把手型当作练习建议。'),'issue');
  row('h3',tr('Unresolved contacts','仍未实现的接触'));
  for(const [t,k,s,f] of r.missed||[])jump(t,tr('String '+s+' · fret '+f+' · finger '+k+' did not contact its target.',s+' 弦 '+f+' 品，'+k+' 指未检测到目标接触。'),'issue');
  for(const t of r.noPick||[])jump(t,tr('No pick release detected. Estimated sound only.','未检测到离弦，使用估计起音。'),'issue');
  if(!problems)row('p',tr('All planned contacts were detected.','已检测到所有计划接触。'));
  else row('p',tr('You may still hear these notes in the synthesized track.','仿真音轨中仍可能听到这些音。'));
  for(const [t,field] of r.removed||[])jump(t,tr('Could not reproduce the proposed '+field+'. A playable substitute is shown.',label([field])+'无法按原估计实现，已改用可播放的方案。'),'issue');
  for(const t of r.pitchCheck||[])jump(t,tr('Pitch differs from nearby spectral peaks. Check the original audio.','单音与附近的频谱峰值不吻合，建议听原声核对。'));
  row('h3',tr('Visibility and estimates','画面与推断'));
  const names={both:'双手入镜',fret:'仅按弦手清楚',pick:'仅拨弦手清楚',neither:'手部被挡或出画',unknown:'细节未核实'};
  for(const part of r.coverage||[]){
    const flags=[(zh?names[part.visibility]:({both:'Both hands in frame',fret:'Fretting hand only',pick:'Picking hand only',neither:'Hands obscured',unknown:'Visibility unverified'})[part.visibility])];
    for(const [key,name] of [['estimated',tr('Estimated','推断')],['unresolved',tr('Unresolved','未还原')],['corrected',tr('Revised','已修订')]]){
      if(part[key]?.length)flags.push(name+' '+label(part[key]));
    }
    jump(part.start,'– '+clock(part.end)+'   '+flags.join(' · '));
  }
  row('h3',tr('Repairs and timing checks','修复与节奏检查'));
  if(Number.isInteger(r.before))row('p',tr('First pass','首次按弦命中')+' '+r.before+' → '+checks.fretted+' / '+checks.targets);
  for(const t of r.changed||[])jump(t,tr('Different fingering after testing a barre. Same pitches and strings.','比较横按后更改指号，保留弦品和音高。'));
  for(const t of r.offbeat||[])jump(t,tr('No nearby audio transient. Check the timing.','未找到邻近的音频起音，请复核节奏。'));
  const flags=r.uncertain||[];
  if(flags.length){
    row('h3',tr('Check these attacks','建议复核的起音')+' · '+flags.length);
    for(const t of flags)jump(t,'','chip');
  }
  row('p',tr('Slide curves, vibrato depth, wrist paths and pick pressure are approximations.','滑音曲线、揉弦幅度、腕部轨迹和拨弦力度均为教学近似。'));
  $('saveReview').textContent=tr('Save report ↓','下载报告 ↓');
  $('saveReview').onclick=()=>{
    const body=Array.from(list.children,x=>x.textContent).join('\n');
    const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([body],{type:'text/plain;charset=utf-8'}));
    a.download='DexGuitar-review.txt';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  };
})();
