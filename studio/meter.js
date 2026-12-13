import {clampTempo} from './catalog.js';

export function metronome($,label,icon){
  let context,beat=0,next=0,timer,starting=false,revision=0,taps=[],bpm=85;
  const lights=[...$('beats').children],start=$('startPulse'),slider=$('meterSlide'),field=$('meterBpm');
  function tempo(value){
    bpm=clampTempo(value);slider.value=field.value=bpm;
    slider.style.setProperty('--amount',(bpm-35)/175*100+'%');
  }
  function paint(){
    start.setAttribute('aria-pressed',String(!!timer));
    start.replaceChildren(icon(timer?'stop':'play'),timer?label('Stop','停止'):label('Start','开始'));
  }
  function stop(){
    revision++;starting=false;clearInterval(timer);timer=null;beat=0;taps=[];
    if(context){context.close().catch(()=>{});context=null}
    lights.forEach(dot=>dot.classList.remove('lit'));paint();
  }
  function schedule(){
    const now=context.currentTime;
    if(next<now)next=now;
    if(next>now+.1)return;
    const osc=context.createOscillator(),gain=context.createGain(),ticket=revision,index=beat++%4;
    osc.frequency.value=index?980:1480;
    gain.gain.setValueAtTime(.001,next);
    gain.gain.exponentialRampToValueAtTime(index ? .18 : .24,next+.002);
    gain.gain.exponentialRampToValueAtTime(.0001,next+.055);
    osc.connect(gain).connect(context.destination);
    osc.start(next);osc.stop(next+.06);
    setTimeout(()=>{if(ticket===revision)lights.forEach((dot,i)=>dot.classList.toggle('lit',i===index))},(next-now)*1000);
    next+=60/bpm;
  }
  start.onclick=async()=>{
    if(timer||starting)return stop();
    starting=true;const ticket=revision;$('beatError').hidden=true;
    try{
      context=new AudioContext();await context.resume();
      if(ticket!==revision)return;
      starting=false;next=context.currentTime+.01;schedule();timer=setInterval(schedule,25);paint();
    }catch{if(ticket===revision){stop();$('beatError').hidden=false}}
  };
  $('tapTempo').onclick=()=>{
    const now=performance.now();
    if(now-taps.at(-1)>1900)taps=[];
    if(now-taps.at(-1)<190)return;
    taps=[...taps.slice(-4),now];
    if(taps.length>1)tempo(60000*(taps.length-1)/(now-taps[0]));
    if(timer){beat=0;next=context.currentTime+.01}
  };
  field.onchange=()=>tempo(field.value);
  slider.oninput=()=>tempo(slider.value);
  $('slower').onclick=()=>tempo(bpm-1);
  $('faster').onclick=()=>tempo(bpm+1);
  document.addEventListener('visibilitychange',()=>{if(document.hidden)stop()});
  window.addEventListener('pagehide',stop);
  tempo(bpm);paint();
  return {tempo,stop,paint};
}
