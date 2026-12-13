import {newJob,instruction,receive,decodePacket} from './exchange.js';
import {chinese,t} from './i18n.js';

export function agentDialog({acceptLesson,acceptTags}){
  const $=id=>document.getElementById(id);
  const dialog=$('agent');
  let pending=null;
  const info=(message,warn=false)=>{
    $('agentState').classList.toggle('warning',warn);
    $('agentState').textContent=t(message);
  };
  function reset(){
    if(pending){
      clearTimeout(pending.timer);
      pending.controller?.abort();
    }
    pending=null;
    $('taskPreview').textContent='';
    $('launch').removeAttribute('href');
    $('taskFile').value='';
  }
  function cancel(){reset();dialog.close()}
  dialog.addEventListener('close',()=>{if(!dialog.open)reset()});
  function submit(p,packet){
    if(p!==pending)return;
    const result=decodePacket(packet,p.tags);
    cancel();
    if(p.tags)acceptTags(result);else acceptLesson(result);
  }
  async function poll(p){
    if(pending!==p)return;
    if(Date.now()>p.expires){info('The waiting period ended. Import the result file or start again.',true);p.started=false;return}
    p.controller=new AbortController();
    const timer=setTimeout(()=>p.controller.abort(),3400);
    let packet;
    try{packet=await receive(p.job,p.controller.signal)}catch{/* Engine runs only after transcription. */}
    finally{clearTimeout(timer)}
    if(pending!==p)return;
    if(packet){
      try{submit(p,packet)}catch{info('Invalid lesson or keywords.',true)}
      return;
    }
    p.timer=setTimeout(()=>poll(p),4200);
  }
  function listen(p,copied){
    if(pending!==p)return;
    info(copied?'Copied. Send it in Codex. Waiting for your computer…':'Waiting for your computer… If Codex did not open, copy the request.');
    if(p.started)return;
    p.started=true;p.expires=Date.now()+30*60*1000;
    p.timer=setTimeout(()=>poll(p),5000);
  }
  $('launch').onclick=()=>{if(pending)listen(pending,false)};
  $('copyTask').onclick=async()=>{
    const p=pending;
    try{await navigator.clipboard.writeText(p.prompt);listen(p,true)}
    catch{
      if(p!==pending)return;
      dialog.querySelector('details').open=true;
      listen(p,false);info('Select and copy the request above. Waiting for the result…');
    }
  };
  $('taskImport').onclick=()=>$('taskFile').click();
  $('taskFile').onchange=async e=>{
    const p=pending,file=e.target.files[0];e.target.value='';
    if(!p||!file)return;
    try{
      if(file.size>400000)throw Error();
      submit(p,JSON.parse(await file.text()));
    }catch{if(pending===p)info('Invalid lesson or keywords.',true)}
  };
  function open(summary=''){
    reset();
    const job=newJob(),tags=!!summary,prompt=instruction(job,summary,chinese());
    pending={job,tags,prompt,started:false};
    $('agentTitle').textContent=t(tags?'Use Astra for keywords ↗':'Use my Astra');
    $('agentExplain').textContent=t(tags?'Only tempo, tone, duration, fret range and techniques are included. No video or title.':'Attach your guitar clip in Codex. Astra transcribes up to 30 seconds and suggests bilingual search keywords.');
    $('agentReturn').textContent=t(tags?'Review the suggested keywords before publishing.':'The local CPU runs MuJoCo. The returned lesson and keywords will save to your private library automatically.');
    $('taskPreview').textContent=prompt;
    $('launch').href='codex://threads/new?prompt='+encodeURIComponent(prompt);
    $('taskFile').accept=tags?'.dgtags,application/json':'.dglesson,application/json';
    dialog.querySelector('details').open=false;
    info('');dialog.showModal();
  }
  return {open,cancel};
}
