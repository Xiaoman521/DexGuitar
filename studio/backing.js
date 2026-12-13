import {t} from './i18n.js';
import {mediaPulse} from './pulse.js';

const clock=seconds=>Math.floor(seconds/60)+':'+String(Math.floor(seconds%60)).padStart(2,'0');
const pressed=(button,value)=>button.setAttribute('aria-pressed',String(value));
const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));

export function backingPlayer($,video){
  const track=$('backingAudio'),guitar=new Audio(),seek=$('bandSeek'),tempo=$('bandTempo'),offset=$('bandOffset');
  const pulse=mediaPulse();
  let master=track,url='',guitarUrl='',ctx,timer,loop=false,click=true,start=0,end=0,duration=0;
  let warning='',hint='',result=null,manual=false;
  function paint(){
    $('bandPlay').textContent=t(master.paused?'Play':'Pause');
    $('markA').textContent='A · '+start.toFixed(2);
    $('markB').textContent='B · '+end.toFixed(2);
    pressed($('bandLoop'),loop);pressed($('bandClick'),click);
    pressed($('justBand'),master===track);pressed($('justGuitar'),master===guitar);pressed($('fullMix'),master===video);
    $('gridHint').textContent=[warning,hint].filter(Boolean).map(t).join(' ');
    seek.setAttribute('aria-label',t('Playback position'));
    $('bandRate').setAttribute('aria-label',t('Playback speed'));
  }
  function time(){
    seek.value=master.currentTime;
    $('bandTime').textContent=clock(master.currentTime)+' / '+clock(duration);
  }
  function pause(){
    clearInterval(timer);pulse.reset();
    track.pause();guitar.pause();video.pause();paint();
  }
  function jump(dest){
    pulse.reset();
    master.currentTime=dest;
    if(master!==video&&!video.hidden)video.currentTime=dest;
    time();
  }
  function update(){
    if(master.paused)return;
    if(loop&&master.currentTime>=end){jump(start);return}
    if(master!==video&&!video.hidden&&!video.seeking){
      if(Math.abs(video.currentTime-master.currentTime)>.065)video.currentTime=master.currentTime;
      if(video.paused&&!video.ended)video.play().catch(()=>{});
    }
    pulse.sync(ctx,master,+tempo.value,+offset.value/1000,click?Number($('bandGain').value)/100:0,loop?end:duration);
    time();
  }
  function sound(){
    if(!click)return;
    try{
      ctx??=new AudioContext();
      ctx.resume().catch(()=>{hint='Audio unavailable. Try again.';paint()});
    }catch{hint='Audio unavailable. Try again.';paint()}
  }
  function play(){
    if(!result)return;
    if(master.ended||master.currentTime>=duration-.01||(loop&&(master.currentTime<start||master.currentTime>=end)))jump(loop?start:0);
    sound();
    if(master!==video&&!video.hidden)video.play().catch(()=>{});
    master.play().catch(e=>{
      if(e.name==='AbortError')return;
      pause();hint='Audio unavailable. Try again.';paint();
    });
    clearInterval(timer);timer=setInterval(update,20);paint();
  }
  function switchTo(next){
    if(next===master)return;
    const point=master.currentTime,resume=!master.paused;
    pause();master=next;video.muted=master!==video;
    jump(point);paint();if(resume)play();
  }
  for(const media of [track,guitar,video]){
    media.addEventListener('ended',()=>{
      if(result&&master===media){
        if(loop){jump(start);play()}else{pause();time()}
      }
    });
    media.addEventListener('waiting',()=>{if(master===media)pulse.reset()});
    media.addEventListener('playing',()=>{if(result&&master===media)update()});
  }
  function rate(){
    pulse.reset();
    for(const m of [video,track,guitar]){m.preservesPitch=true;m.playbackRate=parseFloat($('bandRate').value)}
  }
  function fullRange(){
    start=0;end=duration;loop=false;pulse.reset();paint();
  }
  $('bandPlay').onclick=()=>master.paused?play():pause();
  $('justBand').onclick=()=>switchTo(track);
  $('justGuitar').onclick=()=>{if(result?.guitar)switchTo(guitar)};
  $('fullMix').onclick=()=>switchTo(video);
  $('bandRate').onchange=rate;
  seek.oninput=()=>{
    const point=+seek.value;
    if(loop&&(point<start||point>=end)){loop=false;paint()}
    jump(point);
  };
  $('bandLoop').onclick=()=>{
    loop=!loop;pulse.reset();
    if(loop&&(master.currentTime<start||master.currentTime>=end))jump(start);
    paint();
  };
  $('markA').onclick=()=>{
    start=Math.min(duration-.15,master.currentTime);
    if(end-start<.15)end=duration;
    pulse.reset();paint();
  };
  $('markB').onclick=()=>{
    end=clamp(master.currentTime,start+.15,duration);loop=true;jump(start);paint();
  };
  $('resetAB').onclick=fullRange;
  $('bandClick').onclick=()=>{
    click=!click;pulse.reset();if(!master.paused)sound();paint();
  };
  $('alignBeat').onclick=()=>{
    const bar=240/+tempo.value;
    offset.value=Math.round(1000*(master.currentTime-Math.round(master.currentTime/bar)*bar));
    pulse.reset();hint='';paint();
  };
  tempo.onchange=()=>{tempo.value=clamp(+tempo.value||85,35,210);manual=true;pulse.reset();hint='';paint()};
  offset.onchange=()=>{offset.value=clamp(Math.round(+offset.value),-3500,3500);pulse.reset()};
  $('bandGain').oninput=pulse.reset;
  window.addEventListener('pagehide',pause);
  document.addEventListener('visibilitychange',()=>{if(document.hidden&&result)pause()});
  function reset(){
    pause();result=null;master=track;
    ctx?.close().catch(()=>{});ctx=null;
    track.removeAttribute('src');track.load();
    $('backingSave').removeAttribute('href');
    if(url)URL.revokeObjectURL(url);
    if(guitarUrl)URL.revokeObjectURL(guitarUrl);
    guitarUrl='';guitar.removeAttribute('src');guitar.load();$('justGuitar').hidden=true;
    url='';video.muted=false;video.controls=true;video.playbackRate=1;
    $('backingControls').hidden=true;
  }
  function load(data,seconds,audioOnly){
    // Automatic separation can finish while the player is previewing a section.
    const resume=!video.paused&&!video.ended;
    const point=video.ended?0:clamp(video.currentTime,0,seconds);
    pause();result=data;master=track;click=true;manual=false;
    track.src=$('backingSave').href=url=URL.createObjectURL(data.blob);
    $('justGuitar').hidden=!data.guitar;
    if(data.guitar)guitar.src=guitarUrl=URL.createObjectURL(data.guitar);
    duration=seconds;seek.max=duration;
    video.muted=true;video.controls=false;video.hidden=audioOnly;
    warning=({quiet:'Very little accompaniment detected. A solo guitar may leave only the click.',
      weak:'Little guitar detected. Compare with the original mix.'})[data.warning]||'';
    hint=data.grid?'Estimated tempo. Adjust BPM or align the click to a beat.':'Tempo unclear. Set BPM and align the first beat.';
    tempo.value=data.grid?.bpm??85;offset.value=data.grid?.offsetMs??0;
    $('bandRate').value='1×';rate();fullRange();jump(point);
    $('backingControls').hidden=false;
    if(resume)play();
  }
  // Only the aligned backing and beat grid are synced with a confirmed private lesson.
  function snapshot(forRecovery=false){
    return result&&{blob:result.blob,guitar:result.guitar,recording:master===guitar?'guitar':master===video?'mix':'backing',bpm:result.grid||manual?+tempo.value:null,manual,offset:+offset.value/1000,
      ...(forRecovery?{loop,start,end,speed:$('bandRate').value}:{}),
      level:+$('bandGain').value/100,click,selected:master===track};
  }
  function restore(saved,seconds,audioOnly){
    const grid=saved.bpm?{bpm:saved.bpm,offsetMs:Math.round(saved.offset*1000)}:null;
    load({...saved,grid},seconds,audioOnly);
    click=saved.click;manual=saved.manual;
    if(saved.start>=0&&saved.end<=seconds&&saved.end>saved.start){
      start=saved.start;end=saved.end;loop=!!saved.loop;
    }
    if([...$('bandRate').options].some(o=>o.value===saved.speed)){
      $('bandRate').value=saved.speed;rate();
    }
    offset.value=Math.round(saved.offset*1000);
    $('bandGain').value=Math.round(saved.level*100);
    if(saved.recording==='mix')switchTo(video);
    if(saved.recording==='guitar'&&saved.guitar)switchTo(guitar);
    paint();
  }
  return {load,pause,reset,paint,snapshot,restore,
    position:()=>result?master.currentTime:video.currentTime,
    loopRange:()=>({start,end})};
}
