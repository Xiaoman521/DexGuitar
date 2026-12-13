import {t,chinese} from './i18n.js';

export function videoInput({submit,skill}){
  const $=id=>document.getElementById(id);
  const zone=$('movieZone'),video=$('moviePreview'),go=$('videoStart');
  let current=null,url='',busy=false,desktop=false,model=false,warning='',clock=0,start=0;
  function status(){
    const zh=chinese();
    $('movieHelp').textContent=desktop?(model?t('The clip goes to your signed-in Codex account for Astra inference. MuJoCo runs on your Mac.'):t('Install Codex and sign in with an Astra account. Restart DexGuitar after installation.')):
      t('In Codex, select GPT-6.3-Astra and attach your video. We recommend a reasoning effort of xhigh or higher.');
    go.textContent=busy?t('Reconstructing…'):desktop?t('Generate with my Astra ↗'):t('Continue in Codex ↗');
    go.disabled=busy||!!warning||(desktop&&(!model||!current))||!!(current&&!video.duration);
    $('movieFile').disabled=busy;
    $('chooseMovie').disabled=busy;
    $('movieClear').disabled=busy;
    $('movieStatus').classList.toggle('warning',!!warning);
    if(busy){
      const elapsed=Math.floor((Date.now()-start)/1000);
      $('movieStatus').textContent=(zh?'正在分析视频和音频并拟合双手，完成前请保持应用打开。':'Analyzing audio and video and fitting both hands. Keep the app open.')+'  '+Math.floor(elapsed/60)+':'+String(elapsed%60).padStart(2,'0');
    }else $('movieStatus').textContent=warning?t(warning):current&&video.duration?
      video.duration.toFixed(2)+' s   ·   '+(current.size/1048576).toFixed(1)+' MB   ·   '+video.videoWidth+' × '+video.videoHeight:'';
  }
  function clear(){
    video.pause();video.removeAttribute('src');video.load();
    if(url)URL.revokeObjectURL(url);
    current=null;url='';warning='';$('movieFile').value='';$('movieName').textContent='';
    $('movieChosen').hidden=true;zone.hidden=false;status();
  }
  function reset(){clearInterval(clock);busy=false;clear()}
  function choose(file){
    if(!file||busy)return;
    clear();
    if(!/\.(mov|mp4|m4v|webm)$/i.test(file.name)||!file.size||file.size>250*1048576){
      warning='Choose an MP4, MOV, M4V or WebM up to 250 MiB.';status();return;
    }
    current=file;
    url=URL.createObjectURL(file);video.src=url;
    $('movieName').textContent=file.name;$('movieChosen').hidden=false;zone.hidden=true;status();
  }
  video.onloadedmetadata=()=>{
    if(!current)return;
    if(!Number.isFinite(video.duration)||video.duration>30.05||video.duration<=.15)warning='Choose a clip up to 30 seconds.';
    status();
  };
  video.onerror=()=>{if(current){warning='This video cannot be decoded. Try an H.264 MP4.';status()}};
  $('chooseMovie').onclick=()=>$('movieFile').click();
  $('movieFile').onchange=e=>choose(e.target.files[0]);
  $('movieClear').onclick=clear;
  for(const type of ['dragover','dragleave','drop'])zone.addEventListener(type,e=>{
    e.preventDefault();zone.classList.toggle('over',type==='dragover');
    if(type==='drop')choose(e.dataTransfer.files[0]);
  });
  go.onclick=async()=>{
    if(go.disabled)return;
    video.pause();
    if(!desktop){skill();return}
    const file=current;
    if(!confirm(t('Send this video to GPT-6.3-Astra using your own Codex quota? The resulting lesson will save to your private library.')))return;
    busy=true;start=Date.now();status();clock=setInterval(status,1000);
    try{await submit(file);if(current===file)reset()}
    catch(e){if(current===file){busy=false;clearInterval(clock);status();$('movieStatus').classList.add('warning');$('movieStatus').textContent=t(e.message)}}
  };
  return {configure(settings){
    desktop=!!settings.videoEngine;model=!!settings.astraAvailable;
    $('downloadLink').hidden=desktop;
    $('getMac').hidden=desktop;$('skillHelp').hidden=desktop;
    status();
  },reset,status,file:()=>current};
}
