import {t} from './i18n.js';
import {backingPlayer} from './backing.js';

export function videoInput({submit,skill,separate,identify}){
  const $=id=>document.getElementById(id);
  const zone=$('movieZone'),video=$('moviePreview'),go=$('videoStart');
  let current=null,url='',busy=false,desktop=false,model=false,warning='',clock=0,start=0;
  const band=backingPlayer($,video);
  let enabled=false,audioOnly=false,auto=false,task=null,ready=false,error='';
  let web=false,percent=null,phase='';
  let probe=null,kind='';
  const choice=$('videoInstrument');
  async function previewInstrument(){
    if(!desktop||!current||warning||busy||audioOnly||!video.duration||video.duration>30.05||
       choice.value!=='auto'||probe||kind)return;
    const request=probe=new AbortController();
    status();
    try{
      const result=await identify(current,request.signal);
      if(probe===request)kind=['acoustic','electric'].includes(result)?result:'unknown';
    }catch{if(probe===request)kind='unknown'}
    finally{if(probe===request){probe=null;status()}}
  }
  choice.onchange=()=>{
    if(choice.value!=='auto'){probe?.abort();probe=null}
    status();previewInstrument();
  };
  function status(){
    const practiceOnly=enabled&&(audioOnly||video.duration>30.05);
    $('route').hidden=practiceOnly;
    const valid=enabled&&current&&!warning&&video.duration;
    $('backingEntry').hidden=!enabled;
    $('backing').hidden=!valid;
    $('backingStart').hidden=ready;
    $('backingStart').disabled=busy||!!task;
    $('backingHint').textContent=t(web?'Video or audio · 5 min · 250 MiB · First use downloads a 39 MiB model.':
      'Video or audio · 5 min · 250 MiB · First use downloads a 105 MiB model.');
    const progress=percent!==null?t(phase)+' '+percent+'%':
      t(web?'Preparing the separation model in your browser…':'Separating guitar on this Mac… Keep Studio open.');
    $('backingStatus').textContent=error?t(error):task?progress:ready?'':t(web?
      'Local processing · First use downloads a 39 MiB model.':'Local processing · First use downloads a 105 MiB model.');
    $('backingStatus').classList.toggle('warning',!!error);
    go.hidden=$('movieHelp').hidden=$('guitarChoice').hidden=practiceOnly;
    choice.disabled=busy;
    const label=$('guitarResult');
    label.hidden=practiceOnly||choice.value!=='auto'||(!probe&&!kind);
    label.textContent=t(probe?'Checking the guitar on this Mac… First use downloads a 12 MiB model.':
      kind==='acoustic'?'Detected an acoustic guitar.':kind==='electric'?'Detected an electric guitar.':
      'Guitar unclear. Choose a type or let Astra check the full video.');
    if(ready)band.paint();
    $('movieHelp').textContent=desktop?(model?t('The clip goes to your signed-in Codex account for Astra inference. MuJoCo runs on your Mac.'):t('Install Codex and sign in with an Astra account. Restart DexGuitar after installation.')):
      t('In Codex, select GPT-6.3-Astra and attach your video. We recommend a reasoning effort of xhigh or higher.');
    go.textContent=busy?t('Reconstructing…'):desktop?t('Generate with my Astra ↗'):t('Continue in Codex ↗');
    go.disabled=busy||!!task||!!probe||practiceOnly||!!warning||(desktop&&(!model||!current))||!!(current&&!video.duration);
    $('movieFile').disabled=busy;
    $('chooseMovie').disabled=busy;
    $('movieClear').disabled=busy;
    $('movieStatus').classList.toggle('warning',!!warning);
    if(busy){
      const elapsed=Math.floor((Date.now()-start)/1000);
      const detect=$('videoInstrument').value==='auto';
      $('movieStatus').textContent=(detect?t('Identifying the guitar, transcribing and fitting both hands…'):t('Transcribing and fitting both hands…'))+'  '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
    }else $('movieStatus').textContent=warning?t(warning):current&&video.duration?
      video.duration.toFixed(2)+' s   ·   '+(current.size/1048576).toFixed(1)+' MB'+(audioOnly?'':'   ·   '+video.videoWidth+' × '+video.videoHeight):'';
  }
  function clear(){
    probe?.abort();probe=null;kind='';
    if(current)$('videoInstrument').value='auto';
    task?.abort();task=null;ready=false;auto=false;error='';audioOnly=false;
    band.reset();video.hidden=false;video.classList.remove('audioOnly');$('backingFile').value='';
    video.pause();video.removeAttribute('src');video.load();
    if(url)URL.revokeObjectURL(url);
    current=null;url='';warning='';$('movieFile').value='';$('movieName').textContent='';
    $('movieChosen').hidden=true;zone.hidden=false;status();
  }
  function reset(){clearInterval(clock);busy=false;clear()}
  function choose(file,practice=false){
    if(!file||busy)return;
    clear();
    audioOnly=enabled&&/\.(wav|mp3|m4a|aac|aiff?|flac)$/i.test(file.name);
    if((!audioOnly&&!/\.(mov|mp4|m4v|webm)$/i.test(file.name))||!file.size||file.size>250*1048576){
      warning=enabled?'Choose MP4, MOV, WebM, WAV, MP3, M4A, AAC, AIFF or FLAC up to 250 MiB.':'Choose an MP4, MOV, M4V or WebM up to 250 MiB.';status();return;
    }
    auto=practice||audioOnly;video.classList.toggle('audioOnly',audioOnly);
    current=file;
    url=URL.createObjectURL(file);video.src=url;
    $('movieName').textContent=file.name;$('movieChosen').hidden=false;zone.hidden=true;status();
  }
  video.onloadedmetadata=()=>{
    if(!current)return;
    if(!Number.isFinite(video.duration)||video.duration>(enabled?300.05:30.05)||video.duration<=.15)
      warning=enabled?'Choose audio or video up to 5 minutes.':'Choose a clip up to 30 seconds.';
    status();
    if(auto&&!warning){auto=false;generate()}
    else previewInstrument();
  };
  video.onerror=()=>{if(current){warning=audioOnly?'Cannot decode audio. Try MP4 or WAV up to 5 minutes.':'This video cannot be decoded. Try an H.264 MP4.';status()}};
  async function generate(){
    if(!enabled||!current||busy||task||warning||ready)return;
    video.pause();error='';percent=null;
    const controller=task=new AbortController();status();
    try{
      const data=await separate(current,controller.signal,(label,p)=>{
        if(task===controller){phase=label;percent=p;status()}
      });
      if(controller.signal.aborted)return;
      band.load(data,video.duration,audioOnly);ready=true;
    }catch(e){
      if(!controller.signal.aborted)error=e instanceof TypeError?'Could not separate the guitar. Try another recording.':e.message;
    }finally{
      if(task===controller){task=null;status()}
    }
  }
  $('chooseBacking').onclick=()=>$('backingFile').click();
  $('backingFile').onchange=e=>choose(e.target.files[0],true);
  $('backingStart').onclick=generate;
  $('chooseMovie').onclick=()=>$('movieFile').click();
  $('movieFile').onchange=e=>choose(e.target.files[0]);
  $('movieClear').onclick=clear;
  for(const type of ['dragover','dragleave','drop'])zone.addEventListener(type,e=>{
    e.preventDefault();zone.classList.toggle('over',type==='dragover');
    if(type==='drop')choose(e.dataTransfer.files[0]);
  });
  go.onclick=async()=>{
    if(go.disabled)return;
    band.pause();
    const instrument=$('videoInstrument').value;
    if(!desktop){skill(instrument);return}
    const file=current;
    if(!confirm(t('Send this video to GPT-6.3-Astra using your own Codex quota? The resulting lesson will save to your private library.')))return;
    busy=true;start=Date.now();status();clock=setInterval(status,1000);
    try{await submit(file,instrument);if(current===file)reset()}
    catch(e){if(current===file){busy=false;clearInterval(clock);status();$('movieStatus').classList.add('warning');$('movieStatus').textContent=t(e.message)}}
  };
  return {configure(settings){
    desktop=!!settings.videoEngine;model=!!settings.astraAvailable;
    web=!!settings.webBacking;
    enabled=web||settings.backingEngine;
    $('downloadLink').hidden=desktop;
    $('getMac').hidden=desktop;$('skillHelp').hidden=desktop;
    status();
  },reset,status,pause:band.pause,file:()=>audioOnly||warning||video.duration>30.05?null:current,
    backing:file=>file===current?band.snapshot():null};
}
