// A drum pattern often counts eighth notes. Prefer the lesson's beat
// division when an automatically detected grid matches within 1%.
export function lessonTempo(detected,lesson){
  if(!detected)return lesson;
  return [.5,1,2].some(k=>Math.abs(detected*k-lesson)<lesson*.01)?lesson:detected;
}

export function clickSound(context,when,accent,level=1){
  const osc=context.createOscillator(),gain=context.createGain();
  osc.frequency.value=accent?1480:980;
  gain.gain.setValueAtTime(.001,when);
  gain.gain.exponentialRampToValueAtTime((accent ? .24 : .18)*level,when+.002);
  gain.gain.exponentialRampToValueAtTime(.0001,when+.055);
  osc.connect(gain).connect(context.destination);
  osc.start(when);osc.stop(when+.06);
  return osc;
}

// Media time is authoritative. Schedule only a short lookahead so that
// changing the rate, moving the loop or seeking never leaves a free-running click.
export function mediaPulse(){
  let last=null,node=null;
  function reset(){
    if(node){node.disconnect();node=null}
    last=null;
  }
  function sync(ctx,media,bpm,offset,level,end){
    if(!ctx||ctx.state!=='running'||!level||media.paused||media.seeking||media.readyState<3||
       !(bpm>=35&&bpm<=210)||!Number.isFinite(offset)){
      reset();return;
    }
    const now=media.currentTime,period=60/bpm,rate=media.playbackRate;
    const beat=Math.ceil((now-offset-.04*rate)/period);
    if(beat===last)return;
    const at=offset+beat*period;
    const delay=(at-now)/rate;
    if(delay>.085||at<-.001||at>=end)return;
    node=clickSound(ctx,ctx.currentTime+Math.max(0,delay),beat%4===0,level);
    last=beat;
  }
  return {reset,sync};
}
