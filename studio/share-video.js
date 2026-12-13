import {snapshot,jpegFrame,coverUrl} from './cover.js';
import {prepareClip} from './clip.js';

// The attachment only lives in this dialog. A lesson's opt-out survives
// reopening the dialog, but never crosses a sign-out or a new browser session.
export function shareVideo({$,text,changed,prepare=prepareClip}){
  const include=$('shareOriginal'),input=$('clipFile'),player=$('clipPreview');
  const optedOut=new Set();
  let lesson=null,audio=null,task=null,file=null,clip=null,url='',choosing=false;

  function releaseAudio(){
    audio?.close().catch(()=>{});audio=null;
  }
  // Safari needs a user gesture before the file picker or the status lookup.
  function prime(){
    releaseAudio();
    if(globalThis.AudioContext){
      try{audio=new AudioContext();audio.resume().catch(()=>{})}catch{releaseAudio()}
    }
  }
  function primeLesson(id,video){
    if(video&&!optedOut.has(id))prime();
  }
  function drawCover(){
    $('coverPreview').hidden=!clip;
    if(!clip){
      $('coverStill').removeAttribute('src');player.removeAttribute('poster');return;
    }
    const custom=clip.cover!==clip.automatic;
    $('coverStill').hidden=!clip.cover;
    if(clip.cover)$('coverStill').src=coverUrl(clip.cover);
    else $('coverStill').removeAttribute('src');
    text('coverMode',custom?'Custom cover':clip.cover?'Automatic cover':'Default artwork');
    $('restoreStill').hidden=!custom;
  }
  function discard(){
    task?.abort();task=null;file=null;clip=null;choosing=false;
    player.pause();player.removeAttribute('src');player.load();player.hidden=true;
    if(url)URL.revokeObjectURL(url);
    url='';input.value='';$('retryClip').hidden=true;
    drawCover();text('clipState','');
  }
  function close(){
    lesson=null;releaseAudio();discard();changed();
  }
  function reset(){
    optedOut.clear();close();
  }
  function open(id,duration,original){
    lesson={id,duration,original};
    include.checked=!optedOut.has(id);
    select(include.checked?original:null);
  }
  async function select(source){
    const context=audio;audio=null;
    discard();
    $('clipDetails').hidden=$('chooseClip').hidden=!include.checked;
    $('clipExcluded').hidden=include.checked;
    $('clipMissing').hidden=!!source;
    text('chooseClip',source?'Replace video':'Choose video');
    if(!source||!include.checked||!lesson){
      context?.close().catch(()=>{});changed();return;
    }
    file=source;
    const request=task=new AbortController();
    text('clipState','Preparing preview locally… Keep this tab visible.');
    changed();
    try{
      const data=await prepare(source,lesson.duration,request.signal,context);
      if(task!==request||!include.checked)return;
      url=URL.createObjectURL(data.blob);
      clip={...data,automatic:data.cover};drawCover();
      if(data.cover)player.poster=$('coverStill').src;
      player.src=url;player.hidden=false;
      text('clipState','Review the clip and its audio before publishing.');
    }catch(err){
      if(task!==request)return;
      clip=null;$('retryClip').hidden=false;
      text('clipState',err instanceof DOMException?'Cannot read this clip.':err.message);
    }finally{
      if(task===request)changed();
    }
  }
  include.onchange=()=>{
    if(!lesson||include.disabled)return;
    if(include.checked)optedOut.delete(lesson.id);
    else optedOut.add(lesson.id);
    return select(include.checked?lesson.original:null);
  };
  $('chooseClip').onclick=()=>{if(include.checked&&lesson)input.click()};
  input.onclick=prime;input.oncancel=releaseAudio;
  input.onchange=()=>{
    if(input.files[0]&&lesson&&include.checked)return select(input.files[0]);
    releaseAudio();
  };
  $('retryClip').onclick=()=>select(file);
  $('pickStill').onclick=async()=>{
    const current=clip;
    if(!current||choosing||include.disabled)return;
    choosing=true;changed();
    try{
      player.pause();
      const canvas=!player.seeking&&snapshot(player,true);
      const bytes=canvas&&await jpegFrame(canvas);
      if(!bytes)throw Error();
      if(clip!==current)return;
      current.cover=bytes;drawCover();
      text('clipState','Review the clip and its audio before publishing.');
    }catch{
      if(clip===current)text('clipState','Choose another frame once the preview is ready.');
    }finally{
      if(clip===current){choosing=false;changed()}
    }
  };
  $('restoreStill').onclick=()=>{
    if(!clip||choosing||include.disabled)return;
    clip.cover=clip.automatic;drawCover();changed();
  };

  // undefined blocks publication, null means the lesson will be shared alone.
  // Never expose the source File, the local preview URL or discarded frames.
  function attachment(id){
    if(!lesson||lesson.id!==id||choosing)return undefined;
    if(!include.checked)return null;
    if(!clip)return undefined;
    const {mime,bytes,cover}=clip;
    return {mime,bytes,cover};
  }
  return {open,close,reset,primeLesson,attachment,get choosing(){return choosing}};
}
