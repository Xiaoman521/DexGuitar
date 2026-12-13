import {t} from './i18n.js';
import {backingPlayer} from './backing.js';
import {lessonRange,spanLabel,sections} from './lesson-range.js';

export function videoInput({submit,skill,separate,identify,recovery}){
  const $=id=>document.getElementById(id);
  const zone=$('movieZone'),video=$('moviePreview'),go=$('videoStart');
  let current=null,url='',busy=false,desktop=false,model=false,warning='',clock=0,start=0;
  const band=backingPlayer($,video);
  let enabled=false,audioOnly=false,auto=false,task=null,ready=false,error='';
  let web=false,percent=null,phase='';
  let probe=null,kind='',previewTimer=0,preparing=false,rangeNotice='';
  const choice=$('videoInstrument');
  const from=$('sectionStart'),length=$('sectionLength');
  const longVideo=()=>!!current&&!audioOnly&&!warning&&video.duration>30.05;
  const mode=$('sectionMode'),count=$('sectionCount');
  let pending=null,step=0;
  let restoring=null;
  function remember(){
    if(!desktop&&current&&!restoring&&!warning&&video.readyState>=1){
      recovery?.snapshot(current,{instrument:choice.value,mode:mode.value,count:count.value,
        from:from.value,length:length.value,separating:!!task},band.snapshot(true));
    }
  }
  for(const event of ['input','change','click'])$('backingControls').addEventListener(event,remember);
  function selection(){
    if(!longVideo())return [];
    if(mode.value==='whole')return sections(video.duration);
    if(mode.value==='units')return sections(video.duration,from.valueAsNumber,+count.value);
    const r=lessonRange(video.duration,from.valueAsNumber,length.valueAsNumber);
    return r?[r]:[];
  }
  function unitChoices(){
    const limit=sections(video.duration,from.valueAsNumber).length;
    if(count.options.length===limit)return;
    const previous=+count.value||2;
    count.replaceChildren(...Array.from({length:limit},(_,i)=>new Option(String(i+1),String(i+1))));
    count.value=String(Math.min(previous,limit));
  }
  const signature=ranges=>JSON.stringify([choice.value,ranges]);
  const resumable=ranges=>pending?.signature===signature(ranges)&&pending.parts.length;
  const requests=n=>t('Up to {n} Astra requests').replace('{n}',n);
  function cancelPreview(){
    clearTimeout(previewTimer);previewTimer=0;
    probe?.abort();probe=null;kind='';
  }
  function rangeChanged(message=''){
    cancelPreview();rangeNotice=message;
    unitChoices();
    if(desktop&&selection().length&&choice.value==='auto'){
      previewTimer=setTimeout(()=>{previewTimer=0;previewInstrument()},300);
    }
    status();
    remember();
  }
  function setRange(start,seconds,message){
    from.value=(Math.round(start*1000)/1000).toString();
    length.value=(Math.round(seconds*1000)/1000).toString();
    rangeChanged(message);
  }
  from.oninput=length.oninput=()=>rangeChanged();
  mode.onchange=count.onchange=()=>rangeChanged();
  $('stopSections').onclick=()=>{if(pending){pending.stop=true;status()}};
  $('jumpToLesson').onclick=()=>{
    $('lessonRange').scrollIntoView({block:'center'});
    from.focus({preventScroll:true});
  };
  $('fromPosition').onclick=()=>{
    const seconds=mode.value==='single'&&selection().length?length.valueAsNumber:30;
    const at=band.position();
    setRange(video.duration-at<.201?Math.max(0,video.duration-seconds):at,seconds);
  };
  $('fromLoop').onclick=()=>{
    const {start,end}=band.loopRange();
    mode.value='single';
    setRange(start,Math.min(30,end-start),end-start>30?'A/B exceeds 30 seconds. The first 30 seconds are selected.':'');
  };
  $('nextSection').onclick=()=>{
    const range=selection().at(-1);
    if(range)setRange(range.to/1000,mode.value==='single'?length.valueAsNumber:30);
  };
  async function previewInstrument(){
    const range=selection()[0];
    if(!desktop||!current||warning||busy||audioOnly||!video.duration||(longVideo()&&!range)||
       choice.value!=='auto'||probe||kind)return;
    const request=probe=new AbortController();
    status();
    try{
      const result=await identify(current,request.signal,range);
      if(probe===request)kind=['acoustic','electric'].includes(result)?result:'unknown';
    }catch{if(probe===request)kind='unknown'}
    finally{if(probe===request){probe=null;status()}}
  }
  choice.onchange=()=>{
    if(choice.value!=='auto')cancelPreview();
    status();previewInstrument();remember();
  };
  function status(){
    const practiceOnly=audioOnly;
    const long=longVideo(),ranges=selection(),multi=ranges.length>1;
    const range=ranges.length?{from:ranges[0].from,to:ranges.at(-1).to}:null;
    const whole=mode.value==='whole',units=mode.value==='units';
    const done=resumable(ranges)||0;
    $('lessonChoices').hidden=!long;
    $('unitsLabel').hidden=!units;
    $('lengthLabel').hidden=units||whole;
    $('startLabel').hidden=$('fromPosition').hidden=$('nextSection').hidden=whole;
    mode.disabled=count.disabled=busy;
    $('stopSections').hidden=!busy||!multi||step>=ranges.length-1;
    $('stopSections').disabled=!!pending?.stop;
    $('stopSections').textContent=t(pending?.stop?'Stopping after this section…':'Stop after this section');
    $('batchSummary').hidden=!multi;
    $('batchSummary').textContent=multi?ranges.length+' '+t('sections')+' · '+(desktop?requests(ranges.length-done):t('Combine in Codex with the latest DexGuitar skill'))+
      (done?' · '+t('Completed')+' '+done+'/'+ranges.length:''):'';
    $('jumpToLesson').hidden=$('lessonRange').hidden=!long;
    $('jumpToLesson').disabled=busy;
    $('rangeTimes').textContent=range?spanLabel(range):'';
    $('rangeHelp').textContent=t(multi?'Each section is up to 30 seconds. The final section ends with the video. One continuous 3D lesson will be saved.':desktop?
      'Up to 30 seconds per lesson. Only this section of the original video goes to Astra. Your full backing stays here.':
      'Up to 30 seconds per lesson. The Codex request will include these start and end times.');
    $('sectionError').hidden=!long||!!range&&!rangeNotice;
    $('sectionError').textContent=t(range?rangeNotice:'Choose a video section between 0.2 and 30 seconds.');
    $('fromLoop').hidden=!ready;
    from.disabled=length.disabled=$('fromPosition').disabled=$('fromLoop').disabled=busy;
    $('nextSection').disabled=busy||!range||Math.floor(video.duration*1000)-range.to<200;
    $('videoLimit').textContent=t('Video up to 5 minutes · 3D lessons in 30-second sections · 250 MiB');
    $('route').hidden=practiceOnly;
    const valid=enabled&&current&&!warning&&video.duration;
    $('backingEntry').hidden=!enabled;
    $('backing').hidden=!valid;
    $('backingStart').hidden=ready;
    $('backingStart').textContent=t(task&&web?'Cancel separation':error?'Retry separation':'Remove guitar & practice');
    $('backingStart').disabled=busy||!!task&&!web;
    $('backingHint').textContent=t(web?'Backing starts automatically on this device. First use downloads 44 MiB. Video or audio up to 5 min and 250 MiB.':
      'Video or audio · 5 min · 250 MiB · First use downloads a 105 MiB model.');
    const progress=percent!==null?t(phase)+' '+percent+'%':
      t(web?'Preparing the separation model in your browser…':'Separating guitar on this Mac… Keep Studio open.');
    $('backingStatus').textContent=error?t(error):task?progress+
      (web&&!audioOnly?' · '+t('You can start your lesson now. The backing will load automatically.'):''):ready?'':t(web?
      'Local processing · First use downloads a 44 MiB model.':'Local processing · First use downloads a 105 MiB model.');
    $('backingStatus').classList.toggle('warning',!!error);
    go.hidden=$('movieHelp').hidden=$('guitarChoice').hidden=practiceOnly;
    choice.disabled=busy;
    const label=$('guitarResult');
    label.hidden=practiceOnly||choice.value!=='auto'||(!probe&&!previewTimer&&!kind);
    label.textContent=t(probe||previewTimer?'Checking the guitar on this Mac… First use downloads a 12 MiB model.':
      kind==='acoustic'?'Detected an acoustic guitar.':kind==='electric'?'Detected an electric guitar.':
      'Guitar unclear. Choose a type or let Astra check the full video.');
    if(ready)band.paint();
    $('movieHelp').textContent=desktop?(model?t('The clip goes to your signed-in Codex account for Astra inference. MuJoCo runs on your Mac.'):t('Install Codex and sign in with an Astra account. Restart DexGuitar after installation.')):
      t(current?'Send the draft in local Codex. The Skill receives this video automatically and reports progress here.':
        'Choose a video here to send it automatically to the DexGuitar Skill on this computer.');
    go.textContent=busy?(multi&&step>=ranges.length?t('Joining the 3D lesson…'):
      (multi?(step+1)+' / '+ranges.length+' · ':'')+t(preparing?'Preparing the section on this Mac…':'Reconstructing…')):
      !desktop?t('Continue in Codex ↗'):t(multi?(done?'Resume the 3D lesson ↗':'Generate one continuous 3D lesson ↗'):
        long?'Generate a 3D lesson from this section ↗':'Generate a 3D lesson with Astra ↗');
    // Only the native renderer shares a single job slot with separation.
    go.disabled=busy||(!!task&&desktop&&!web)||!!probe||!!previewTimer||practiceOnly||!!warning||(long&&!range)||
      !current||(desktop&&!model)||!video.duration;
    $('movieFile').disabled=busy;
    $('chooseMovie').disabled=busy;
    $('movieClear').disabled=busy;
    $('movieStatus').classList.toggle('warning',!!warning);
    if(busy){
      const elapsed=Math.floor((Date.now()-start)/1000);
      const detect=$('videoInstrument').value==='auto';
      $('movieStatus').textContent=(preparing?t('Preparing the section on this Mac…'):detect?t('Identifying the guitar, transcribing and fitting both hands…'):t('Transcribing and fitting both hands…'))+'  '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
    }else $('movieStatus').textContent=warning?t(warning):current&&video.duration?
      video.duration.toFixed(2)+' s   ·   '+(current.size/1048576).toFixed(1)+' MB'+(audioOnly?'':'   ·   '+video.videoWidth+' × '+video.videoHeight):'';
  }
  function clear(){
    if(current&&!desktop)recovery?.discard();
    restoring=null;
    if(pending)pending.stop=true;
    pending=null;step=0;mode.value='single';count.replaceChildren();
    cancelPreview();preparing=false;rangeNotice='';from.value='0';length.value='30';
    if(current)$('videoInstrument').value='auto';
    task?.controller.abort();task=null;ready=false;auto=false;error='';audioOnly=false;
    band.reset();video.hidden=false;video.classList.remove('audioOnly');$('backingFile').value='';
    video.pause();video.removeAttribute('src');video.load();
    if(url)URL.revokeObjectURL(url);
    current=null;url='';warning='';$('movieFile').value='';$('movieName').textContent='';
    $('movieChosen').hidden=true;zone.hidden=false;status();
  }
  function reset(){clearInterval(clock);busy=false;clear()}
  function choose(file,resume=null){
    if(!file||busy)return;
    clear();
    audioOnly=enabled&&/\.(wav|mp3|m4a|aac|aiff?|flac)$/i.test(file.name);
    if((!audioOnly&&!/\.(mov|mp4|m4v|webm)$/i.test(file.name))||!file.size||file.size>250*1048576){
      warning=enabled?'Choose MP4, MOV, WebM, WAV, MP3, M4A, AAC, AIFF or FLAC up to 250 MiB.':'Choose an MP4, MOV, M4V or WebM up to 250 MiB.';status();return;
    }
    restoring=resume;
    auto=enabled&&(!resume||resume.form.separating);
    video.classList.toggle('audioOnly',audioOnly);
    current=file;
    url=URL.createObjectURL(file);video.src=url;
    $('movieName').textContent=file.name;$('movieChosen').hidden=false;zone.hidden=true;status();
  }
  video.onloadedmetadata=()=>{
    if(!current)return;
    if(!Number.isFinite(video.duration)||video.duration>300.05||video.duration<=.15)
      warning='Choose audio or video up to 5 minutes.';
    from.max=String(Math.max(0,video.duration-.2));
    const saved=restoring;restoring=null;
    if(saved&&!warning){
      const form=saved.form;
      choice.value=form.instrument;from.value=form.from;length.value=form.length;mode.value=form.mode;
      unitChoices();count.value=form.count;
      if(saved.track){band.restore(saved.track,video.duration,audioOnly);ready=true;auto=false}
    }
    unitChoices();
    status();
    if(auto&&!warning){auto=false;generate()}
    else if(!saved)remember();
    if(saved&&!warning)saved.loaded(source());
    previewInstrument();
  };
  video.onerror=()=>{if(current){warning=audioOnly?'Cannot decode audio. Try MP4 or WAV up to 5 minutes.':'This video cannot be decoded. Try an H.264 MP4.';status()}};
  const backing=()=>band.snapshot()||task?.done;
  function source(){
    return {file:current,duration:video.duration,hasBacking:ready||!!task};
  }
  function generate(){
    if(!enabled||!current||busy||task||warning||ready)return;
    video.pause();error='';percent=null;
    const job=task={controller:new AbortController()};
    status();remember();
    job.done=extract(job);
  }
  async function extract(job){
    const {controller}=job;
    try{
      const data=await separate(current,controller.signal,(label,p)=>{
        if(task===job){phase=label;percent=p;status()}
      });
      if(task!==job||controller.signal.aborted)return null;
      band.load(data,video.duration,audioOnly);ready=true;
      return band.snapshot();
    }catch(e){
      if(!controller.signal.aborted)error=e instanceof TypeError?'Could not separate the guitar. Try another recording.':e.message;
    }finally{
      if(task===job){
        task=null;status();
        // The lesson may have saved and cleared recovery before the audio arrived.
        if(recovery?.active)remember();
        if(!previewTimer)previewInstrument();
      }
    }
  }
  $('chooseBacking').onclick=()=>$('backingFile').click();
  $('backingFile').onchange=e=>choose(e.target.files[0]);
  $('backingStart').onclick=()=>{
    if(!task)return generate();
    if(web){task.controller.abort();task=null;status();remember()}
  };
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
    const ranges=selection(),multi=ranges.length>1;
    const range=ranges.length?{from:ranges[0].from,to:ranges.at(-1).to}:null;
    if(longVideo()&&!range)return;
    if(!desktop){remember();skill(instrument,range&&{...range,units:ranges.length},source());return}
    const file=current;
    const done=resumable(ranges)||0;
    const message=multi?spanLabel(range)+' · '+ranges.length+' '+t('sections')+'\n'+
      requests(ranges.length-done)+'\n'+
      t('Process the selected video in order using your Codex quota and save one continuous lesson to your private library?'):
      range?spanLabel(range)+'\n'+t('Send only this section to GPT-6.3-Astra using your Codex quota? The lesson will save to your private library.'):
      t('Send this video to GPT-6.3-Astra using your own Codex quota? The resulting lesson will save to your private library.');
    if(!confirm(message))return;
    if(!multi||!done)pending={signature:signature(ranges),parts:[],
      wholeSource:range?.from===0&&video.duration*1000-range.to<=1};
    pending.stop=false;step=done;
    busy=true;rangeNotice='';preparing=!!range;start=Date.now();status();clock=setInterval(status,1000);
    let failure='';
    try{
      await submit(file,instrument,ranges,backing(),pending,(index,cutting)=>{
        if(current===file){step=index;preparing=cutting;status()}
      });
      if(current===file)pending=null;
      // Returning from a section should restore the source and full-length backing.
      if(current===file&&!range&&!task)reset();
    }catch(e){failure=e.message}
    finally{
      if(current===file){
        if(range)rangeNotice=failure;
        busy=false;preparing=false;clearInterval(clock);status();
        if(failure&&!range){$('movieStatus').classList.add('warning');$('movieStatus').textContent=t(failure)}
      }
    }
  };
  return {configure(settings){
    desktop=!!settings.videoEngine;model=!!settings.astraAvailable;
    web=!!settings.webBacking;
    enabled=web||settings.backingEngine;
    $('downloadLink').hidden=desktop;
    $('getMac').hidden=desktop;$('skillHelp').hidden=desktop;
    status();
  },reset,status,pause:band.pause,file:range=>audioOnly||warning||(video.duration>30.05&&!range)?null:current,
    processing:()=>!!(task||busy||restoring),
    restore(saved,loaded){if(!current&&!desktop)choose(saved.file,{...saved,loaded})},
    backing:file=>file===current?backing():null};
}
