import {newJob,instruction,installRequest,announce,receive,maxLessonBytes} from './exchange.js';
import {decodeStudioPacket} from './song.js';
import {sections,spanLabel} from './lesson-range.js';
import {chinese,t} from './i18n.js';
import {startHandoff} from './handoff.js';

const phases={
  waiting:[-1,'Waiting for you to send the draft in local Codex.'],
  delayed:[-1,'Still waiting. Send the draft, allow local network access and check that the Skill is up to date.'],
  receiving:[0,'Transferring video on this computer'],
  transcribing:[1,'Video received. Waiting for Codex to finish transcription.'],
  simulating:[2,'Simulating both hands in MuJoCo…'],
  reviewing:[2,'Simulation complete. Checking fingering and timing…'],
  combining:[3,'Joining the 3D lesson…'],
  exporting:[3,'Preparing the lesson for Studio…'],
  ready:[4,'Lesson received.'],
  retry:[2,'This render failed. See Codex for details. Waiting for a retry.'],
  disconnected:[-1,'Connection interrupted. Reconnecting… You can also import the finished .dglesson.'],
  expired:[-1,'This connection expired. Import the finished .dglesson or start again.'],
  failed:[-1,'Codex could not complete this lesson. Check the conversation for details.'],
  invalid:[-1,'This lesson does not match the selected sections.'],
  unreadable:[-1,'This file is no longer readable. Choose the original video again.']
};

export function agentDialog({acceptLesson,acceptTags,recovery}){
  const $=id=>document.getElementById(id);
  const dialog=$('agent');
  let pending=null;
  function info(message,warn=false){
    $('agentState').classList.toggle('warning',warn);
    $('agentState').textContent=t(message);
  }
  function stopListening(p){
    p.stop?.();p.stop=null;
    clearTimeout(p.timer);
    p.channel?.close();
    p.channel=null;
    p.controller?.abort();
  }
  function reset(keep=false){
    if(!keep&&pending?.job)recovery?.progress(null);
    if(pending)stopListening(pending);
    pending=null;
    $('sourceName').textContent=$('sourceRange').textContent='';
    $('agentSource').hidden=$('jobProgress').hidden=$('restartAgent').hidden=true;
    $('requestDetails').open=true;
    $('requestSummary').hidden=true;
    $('launch').textContent=t('Open in Codex ↗');
    $('copyTask').textContent=t('Copy sentence');
    $('taskPreview').textContent='';
    $('acceptResult').hidden=true;
    $('agentModel').hidden=false;
    $('agentActions').hidden=false;
    $('toggleSetup').hidden=false;
    $('launch').removeAttribute('href');
    $('taskFile').value='';
  }
  function cancel(keep=false){reset(keep);dialog.close()}
  function dismiss(){
    if(pending?.stop&&!confirm(t('Disconnect this tab? Codex will lose access to the temporary video.')))return;
    cancel();
  }
  $('closeAgent').onclick=dismiss;
  dialog.addEventListener('cancel',event=>{event.preventDefault();dismiss()});
  dialog.addEventListener('close',()=>{if(!dialog.open)reset()});
  function submit(p,result){
    if(p!==pending)return;
    cancel(true);
    if(p.tags)acceptTags(result);else acceptLesson(result,p.range,p.source?.file);
  }
  function decode(p,packet){
    const result=decodeStudioPacket(packet,p.tags);
    const expected=p.range?p.range.to-p.range.from:Math.round(p.source?.duration*1000);
    if(p.job&&Math.abs(result.lesson.duration*1000-expected)>80)
      throw Error('This lesson does not match the selected sections.');
    if(p.range?.units>1?(result.song?.units!==p.range.units||result.song.totalMs!==p.range.to-p.range.from):
      result.song&&(result.song.units!==1||(p.range&&Math.abs(result.song.totalMs-p.range.to+p.range.from)>80)))
      throw Error('This lesson does not match the selected sections.');
    return result;
  }
  // Review the result before saving it to the account or replacing tags.
  function preview(p,result){
    stopListening(p);
    if(p.job)showProgress(p,'ready');
    $('restartAgent').hidden=$('taskImport').hidden=$('requestSummary').hidden=true;
    $('requestDetails').open=true;
    p.result=result;
    $('agentTitle').textContent=t(p.tags?'Keywords ready':'Lesson ready');
    $('agentExplain').textContent=t(p.tags?'Check these suggestions before using them.':p.source?.hasBacking?
      'Save the lesson and its backing to your private library. The original video and isolated guitar stay on this device.':
      'Check the lesson before saving it to your private library.');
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

  function showProgress(p,stage,section,received){
    if(pending!==p)return;
    const [index,label]=phases[stage];
    $('jobProgress').hidden=false;
    $('agentModel').hidden=true;
    $('agentTitle').textContent=t('Making your lesson');
    const waiting=stage==='waiting'||stage==='delayed';
    $('agentExplain').textContent=waiting?t('Keep this tab open. If the browser asks, allow local network access on this computer.'):'';
    if(!waiting){
      $('agentReturn').textContent=p.source.hasBacking?
        t('The backing will be saved with your private lesson.'):
        t('Keep this tab open for progress and the finished lesson. Uses your Codex quota. Only a lesson you confirm is saved privately.');
    }
    const error=['expired','invalid','failed','unreadable'].includes(stage);
    $('agentActions').hidden=!waiting;
    $('toggleSetup').hidden=!waiting;
    $('requestDetails').hidden=!waiting&&stage!=='ready';
    $('restartAgent').hidden=!(error||stage==='disconnected')||stage==='unreadable';
    if(error){p.stop=null;$('agentTitle').textContent=t('Lesson interrupted')}
    for(const [i,li] of [...$('jobSteps').children].entries()){
      li.classList.toggle('done',index>i);
      if(i===index)li.setAttribute('aria-current','step');else li.removeAttribute('aria-current');
    }
    let detail=t(label);
    $('jobBytes').hidden=stage!=='receiving';
    if(stage==='receiving'){
      $('jobBytes').max=p.source.file.size;
      $('jobBytes').value=received;
      detail+=' · '+Math.floor(100*received/p.source.file.size)+'%';
    }else if(p.range?.units>1&&(index===1||index===2))detail=section+' / '+p.range.units+' · '+detail;
    $('jobLabel').classList.toggle('warning',error||['retry','delayed','disconnected'].includes(stage));
    if($('jobLabel').textContent!==detail)$('jobLabel').textContent=detail;
    if(!waiting)info('');
  }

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
    if(pending!==p||p.setup||p.channel||p.stop||p.result)return;
    if(p.job){
      if(!p.selecting)$('requestDetails').open=false;
      p.stop=startHandoff({job:p.job,file:p.source.file,resume:p.task.flight,
        checkpoint:flight=>{
          if(pending!==p)return;
          p.task.flight=flight;
          recovery?.progress(p.task);
        },
        progress:(stage,section=1,received=0)=>{
          if(pending!==p)return;
          Object.assign(p.task,{stage,section,received});
          recovery?.progress(p.task);
          showProgress(p,stage,section,received);
        },
        complete:async packet=>{
          const result=decode(p,packet);
          await recovery?.result(p.job,packet);
          if(pending!==p||p.result)return;
          p.stop=null;
          preview(p,result);
        }});
      return;
    }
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
  $('taskPreview').oncopy=()=>{
    const p=pending;
    if(p?.job)setTimeout(()=>listen(p),0);
  };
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
      p.selecting=true;
      $('requestDetails').open=true;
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
      const result=decode(p,packet);
      if(p.job){
        stopListening(p);
        recovery?.progress(p.task);
        await recovery?.result(p.job,packet);
      }
      if(pending===p)preview(p,result);
    }catch(err){if(pending===p)info(err.message==='This lesson does not match the selected sections.'?err.message:'Invalid lesson or keywords.',true)}
  };
  $('toggleSetup').onclick=()=>pending.setup&&!pending.source&&!pending.tags?cancel():
    open(pending.summary,!pending.setup,pending.instrument,pending.range,pending.source);
  $('restartAgent').onclick=()=>open('',false,pending.instrument,pending.range,pending.source);

  function open(summary='',setup=false,instrument='auto',range=null,source=null,saved=null){
    reset();
    const tags=!!summary;
    const job=source&&!setup&&!tags?(saved?.job||newJob()):null;
    let prompt=setup?installRequest(chinese()):instruction(summary,chinese());
    if(job)prompt=chinese()?
      '请用 DexGuitar 制作网页版 3D 吉他教程。视频已在网页选好，无需附件。请先运行技能的 studio.py --connect '+job+' 自动接收原片。若缺少此功能，请从 https://github.com/Xiaoman521/DexGuitar 最新正式版安装或更新技能并继续。每次仿真和最终交付都用 --job 加同一编号，向原网页回报进度并返回课程。':
      'Use DexGuitar to make a 3D Studio lesson. The video is selected in the browser. No attachment is needed. First run the Skill’s studio.py --connect '+job+'. If unavailable, install or update the Skill from the latest release of https://github.com/Xiaoman521/DexGuitar and continue. Use --job with that same ID on each render and final delivery to report progress and return the lesson to the original tab.';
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
    if(job&&(!range||range.units===1)){
      const duration=range?(range.to-range.from)/1000:Math.min(30,Math.round(source.duration*1000)/1000);
      prompt+=chinese()?'保留休止，inspection.duration 设为 '+duration+' 秒。':
        ' Preserve rests and set inspection.duration to '+duration+' seconds.';
    }
    pending={summary,tags,setup,prompt,instrument,range,source,job,task:saved||{job,instrument,range}};
    $('requestDetails').hidden=false;
    if(job){
      recovery?.progress(pending.task);
      $('agentSource').hidden=false;
      $('sourceName').textContent=source.file.name;
      $('sourceRange').textContent=spanLabel(range||{from:0,to:Math.round(source.duration*1000)})+
        ' · '+(source.file.size/1048576).toFixed(1)+' MiB'+(range?.units>1?' · '+range.units+' '+t('sections'):'')+
        (source.hasBacking?' · '+t('Backing will sync with the lesson'):'');
      $('requestSummary').hidden=false;
      $('requestDetails').open=false;
      $('launch').textContent=t('Open in local Codex ↗');
      $('copyTask').textContent=t('Copy request');
    }
    if(setup){
      $('agentTitle').textContent=t('Set up DexGuitar');
      $('agentExplain').textContent=t('Send this sentence once to install DexGuitar.');
      $('agentReturn').textContent=t('After setup, return here to continue with your video.');
    }else if(tags){
      $('agentTitle').textContent=t('Generate keywords');
      $('agentExplain').textContent=t('Only tempo, tone, duration, fret range and techniques are included. No video or title.');
      $('agentReturn').textContent=t('Review the suggested keywords before publishing.');
    }else{
      $('agentTitle').textContent=t('Make a video lesson');
      $('agentExplain').textContent=t('Press Send in local Codex. The draft shows only text. The Skill then receives the original video automatically, with no second file selection.');
      $('agentReturn').textContent=t('Keep this tab open for progress and the finished lesson. Uses your Codex quota. Only a lesson you confirm is saved privately.');
    }
    $('taskPreview').textContent=prompt;
    $('launch').href='codex://threads/new?prompt='+encodeURIComponent(prompt);
    $('toggleSetup').textContent=t(setup?'Already set up? Continue':'Install or update DexGuitar');
    $('taskImport').hidden=setup;
    $('taskImport').textContent=t(tags?'Import file':'Import .dglesson');
    $('taskFile').accept=tags?'.dgtags,application/json':'.dglesson,application/json';
    info('');
    if(!dialog.open)dialog.showModal();
  }
  function restore({task,packet},source){
    if(!task||pending)return;
    open('',false,task.instrument,task.range,source,task);
    const p=pending;
    try{
      if(packet){preview(p,decode(p,packet));return}
      if(task.stage)showProgress(p,task.stage,task.section,task.received);
      if(task.flight&&!['expired','invalid','failed','unreadable'].includes(task.stage))listen(p);
    }catch{showProgress(p,'invalid')}
  }
  return {open,cancel,restore,busy:()=>!!pending?.job};
}
