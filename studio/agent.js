import {newJob,instruction,installRequest,announce,receive,maxLessonBytes} from './exchange.js';
import {decodeStudioPacket} from './song.js';
import {sections} from './lesson-range.js';
import {chinese,t} from './i18n.js';

export function agentDialog({acceptLesson,acceptTags}){
  const $=id=>document.getElementById(id);
  const dialog=$('agent');
  let pending=null;
  function info(message,warn=false){
    $('agentState').classList.toggle('warning',warn);
    $('agentState').textContent=t(message);
  }
  function stopListening(p){
    clearTimeout(p.timer);
    p.channel?.close();
    p.channel=null;
    p.controller?.abort();
  }
  function reset(){
    if(pending)stopListening(pending);
    pending=null;
    $('taskPreview').textContent='';
    $('acceptResult').hidden=true;
    $('agentModel').hidden=false;
    $('agentActions').hidden=false;
    $('toggleSetup').hidden=false;
    $('launch').removeAttribute('href');
    $('taskFile').value='';
  }
  function cancel(){reset();dialog.close()}
  dialog.addEventListener('close',()=>{if(!dialog.open)reset()});
  function submit(p,result){
    if(p!==pending)return;
    cancel();
    if(p.tags)acceptTags(result);else acceptLesson(result,p.range);
  }
  function decode(p,packet){
    const result=decodeStudioPacket(packet,p.tags);
    if(p.range?.units>1?(result.song?.units!==p.range.units||result.song.totalMs!==p.range.to-p.range.from):
      result.song&&(result.song.units!==1||(p.range&&Math.abs(result.song.totalMs-p.range.to+p.range.from)>80)))
      throw Error('This lesson does not match the selected sections.');
    return result;
  }
  // A plain sentence cannot bind a specific chat to a tab. Show the local
  // result before saving it to the signed-in account or replacing any tags.
  function preview(p,result){
    p.result=result;
    $('agentTitle').textContent=t(p.tags?'Keywords ready':'Lesson ready');
    $('agentExplain').textContent=t(p.tags?'Check these suggestions before using them.':'Check the lesson before saving it to your private library.');
    $('taskPreview').textContent=p.tags?result.join(' · '):result.lesson.title+' · '+result.lesson.duration.toFixed(1)+' s';
    $('agentModel').hidden=true;
    $('agentActions').hidden=true;
    $('toggleSetup').hidden=true;
    $('acceptResult').textContent=t(p.tags?'Use keywords':'Save to private library');
    $('acceptResult').hidden=false;
    $('agentReturn').textContent='';
    info('');
  }
  $('acceptResult').onclick=()=>{if(pending?.result)submit(pending,pending.result)};

  async function poll(p){
    if(pending!==p||!p.channel)return;
    if(Date.now()>p.expires){
      stopListening(p);
      info('The waiting period ended. Import the result file or start again.',true);
      return;
    }
    const controller=p.controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),3000);
    try{
      await announce(p.nonce,p.tags,controller.signal);
    }catch{
      // The loopback listener exists only during final delivery.
    }finally{clearTimeout(timer)}
    if(pending===p&&p.channel)p.timer=setTimeout(()=>poll(p),2000);
  }
  async function collect(p,key){
    if(pending!==p||!p.channel||typeof key!=='string'||!/^[a-f0-9]{32}$/.test(key))return;
    stopListening(p);
    const controller=p.controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),8000);
    try{
      const packet=await receive(key,controller.signal);
      if(!packet)throw Error();
      if(pending===p)preview(p,decode(p,packet));
    }catch{
      if(pending===p)info('Open the HTML to practice or import the result here.',true);
    }finally{clearTimeout(timer)}
  }
  function listen(p){
    if(pending!==p||p.setup||p.channel)return;
    if(!window.BroadcastChannel){
      info('Open the HTML to practice or import the result here.');
      return;
    }
    p.nonce=newJob(32);
    p.channel=new BroadcastChannel('dexguitar-'+p.nonce);
    p.channel.onmessage=event=>collect(p,event.data);
    p.expires=Date.now()+30*60*1000;
    p.timer=setTimeout(()=>poll(p),2000);
  }

  $('launch').onclick=()=>{if(pending)listen(pending)};
  $('copyTask').onclick=async()=>{
    const p=pending;
    if(!p)return;
    try{
      await navigator.clipboard.writeText(p.prompt);
      if(pending!==p)return;
      info('Copied. Paste this sentence into your chat.');
    }catch{
      if(pending!==p)return;
      const selection=window.getSelection();
      selection.selectAllChildren($('taskPreview'));
      info('Copy the selected sentence into your chat.');
    }
    listen(p);
  };
  $('taskImport').onclick=()=>$('taskFile').click();
  $('taskFile').onchange=async e=>{
    const p=pending,file=e.target.files[0];e.target.value='';
    if(!p||!file)return;
    try{
      if(file.size>(p.tags?400000:maxLessonBytes))throw Error();
      const packet=JSON.parse(await file.text());
      if(pending!==p)return;
      if(file.size>400000&&packet?.format!=='dexguitar-sections-v1')throw Error();
      preview(p,decode(p,packet));
    }catch(err){if(pending===p)info(err.message==='This lesson does not match the selected sections.'?err.message:'Invalid lesson or keywords.',true)}
  };
  $('toggleSetup').onclick=()=>open(pending.summary,!pending.setup,pending.instrument,pending.range);

  function open(summary='',setup=false,instrument='auto',range=null){
    reset();
    const tags=!!summary;
    let prompt=setup?installRequest(chinese()):instruction(summary,chinese());
    if(!setup&&!tags)prompt+=t(({
      acoustic:' Use the acoustic guitar profile.',
      electric:' Use the electric guitar profile.'
    })[instrument]||' Identify the lead guitar as acoustic or electric before transcribing.');
    if(!setup&&!tags)prompt+=chinese()?'请逐段判断右手用手指、拨片还是混合拨弦，按画面还原琶音、扫弦和换法，看不清的动作标明推测。':
      ' Check each passage for fingerstyle, pick or hybrid playing. Model arpeggios, strums and changes of technique. Mark uncertain movements as estimates.';
    if(!setup&&!tags&&range){
      const a=range.from/1000,b=range.to/1000;
      if(range.units>1){
        const spans=sections(b,a,range.units).map(r=>r.from/1000+'–'+r.to/1000).join(', ');
        const flag='--combine … --duration-ms '+(range.to-range.from);
        prompt+=chinese()?'请按原视频时间分成 '+range.units+' 段（秒） '+spans+'。每段从 0 秒开始转谱，保留休止，用 DexGuitar 的 '+flag+' 合并为一门连续的 3D 课程，返回合并后的 .dglesson 和 HTML。':
          ' Transcribe these '+range.units+' sections of the source video in seconds ('+spans+'). Start each at zero, preserving rests. Use DexGuitar '+flag+' to return one continuous 3D lesson as a combined .dglesson and HTML.';
      }else prompt+=chinese()?'只制作原视频第 '+a+' 秒至第 '+b+' 秒的 3D 课程，片段起点记作 0 秒。':
          ' Make the 3D lesson only for seconds '+a+' to '+b+' of the original video. Set the start of this section to zero.';
    }
    pending={summary,tags,setup,prompt,instrument,range};
    if(setup){
      $('agentTitle').textContent=t('Set up DexGuitar');
      $('agentExplain').textContent=t('Send this sentence once to install DexGuitar.');
      $('agentReturn').textContent=t('After setup, start a fresh local chat and attach your video.');
    }else if(tags){
      $('agentTitle').textContent=t('Generate keywords');
      $('agentExplain').textContent=t('Only tempo, tone, duration, fret range and techniques are included. No video or title.');
      $('agentReturn').textContent=t('Review the suggested keywords before publishing.');
    }else{
      $('agentTitle').textContent=t('Make a video lesson');
      $('agentExplain').textContent=t(range?.units>1?'Attach the original video in Codex. Send this request with the latest DexGuitar skill.':'Attach your guitar video in Astra and send this sentence.');
      $('agentReturn').textContent=t('Open the HTML to practice offline. Keep this tab open to save the lesson privately. Uses your Codex quota.');
    }
    $('taskPreview').textContent=prompt;
    $('launch').href='codex://threads/new?prompt='+encodeURIComponent(prompt);
    $('toggleSetup').textContent=t(setup?'Already set up? Continue':'First time? Set up DexGuitar');
    $('taskImport').hidden=setup;
    $('taskFile').accept=tags?'.dgtags,application/json':'.dglesson,application/json';
    info('');
    if(!dialog.open)dialog.showModal();
  }
  return {open,cancel};
}
