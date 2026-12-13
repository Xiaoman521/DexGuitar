import {coverSampler} from './cover.js';
import {clipLimit} from './community.js';

// Re-encode a short public excerpt. The original file, its name and its
// metadata never enter the publication record. Audio goes to the recorder only.
export async function prepareClip(file,duration,signal,primedAudio){
  const player=document.createElement('video');
  const canvas=document.createElement('canvas');
  const supported=['video/webm;codecs=vp8,opus','video/mp4','video/webm'].find(m=>globalThis.MediaRecorder?.isTypeSupported(m));
  if(!supported||!canvas.captureStream||!window.AudioContext||!file.type.startsWith('video/')){
    primedAudio?.close().catch(()=>{});
    throw Error('Video compression is unavailable. Try a desktop browser or publish without a video.');
  }
  const audio=primedAudio||new AudioContext(),url=URL.createObjectURL(file);
  let stream,timer,startTimeout,draw,recorder;
  try{
    player.playsInline=true;
    const source=audio.createMediaElementSource(player),sink=audio.createMediaStreamDestination();
    source.connect(sink);
    // A file picker can consume Safari's transient activation. Bound the
    // resume promise so a blocked context always leaves a usable retry.
    await new Promise((resolve,reject)=>{
      startTimeout=setTimeout(()=>reject(Error('Select Prepare preview to allow local playback.')),1800);
      signal.addEventListener('abort',()=>reject(Error('Cancelled')),{once:true});
      audio.resume().then(resolve,reject);
    });
    clearTimeout(startTimeout);
    if(signal.aborted)throw Error('Cancelled');
    await new Promise((resolve,reject)=>{
      player.onloadeddata=resolve;
      player.onerror=()=>reject(Error('Cannot read this clip.'));
      startTimeout=setTimeout(()=>reject(Error('Cannot read this clip.')),15000);
      signal.addEventListener('abort',()=>reject(Error('Cancelled')),{once:true});
      player.src=url;player.load();
    });
    clearTimeout(startTimeout);
    if(signal.aborted)throw Error('Cancelled');
    const seconds=Math.min(30,duration,Number.isFinite(player.duration)?player.duration:30);
    if(seconds<.1||!player.videoWidth||!player.videoHeight)throw Error('Cannot read this clip.');
    const scale=Math.min(1,(seconds>18?432:576)/Math.max(player.videoWidth,player.videoHeight));
    canvas.width=Math.max(2,2*Math.round(scale*player.videoWidth/2));
    canvas.height=Math.max(2,2*Math.round(scale*player.videoHeight/2));
    const ctx=canvas.getContext('2d',{alpha:false});
    const sampler=coverSampler(seconds);
    const paint=()=>{
      ctx.drawImage(player,0,0,canvas.width,canvas.height);
      sampler.sample(player);
    };
    paint();stream=canvas.captureStream(18);
    for(const track of sink.stream.getAudioTracks())stream.addTrack(track);
    recorder=new MediaRecorder(stream,{mimeType:supported,videoBitsPerSecond:Math.min(720000,Math.floor(4470000/seconds)),audioBitsPerSecond:40000});
    const parts=[];
    await new Promise((resolve,reject)=>{
      const stop=()=>{if(recorder.state!=='inactive')recorder.stop()};
      signal.addEventListener('abort',()=>{stop();reject(Error('Cancelled'))},{once:true});
      recorder.ondataavailable=e=>{if(e.data.size)parts.push(e.data)};
      recorder.onstop=resolve;recorder.onerror=()=>reject(Error('Cannot read this clip.'));
      player.onended=stop;
      player.onerror=()=>reject(Error('Cannot read this clip.'));
      draw=setInterval(()=>{if(player.currentTime>=seconds)stop();else paint()},1000/20);
      timer=setTimeout(()=>{if(player.currentTime<seconds-.4)reject(Error('Keep Studio visible while preparing the clip.'));stop()},seconds*1000+2600);
      recorder.start();
      player.play().catch(err=>reject(Error(err.name==='NotAllowedError'?
        'Select Prepare preview to allow local playback.':'Cannot read this clip.')));
    });
    const mime=supported.split(';')[0],blob=new Blob(parts,{type:mime});
    if(blob.size>clipLimit||!blob.size)throw Error('The compressed clip exceeds 900 KiB. Trim it and retry.');
    if(signal.aborted)throw Error('Cancelled');
    const cover=await sampler.finish();
    return {mime,bytes:new Uint8Array(await blob.arrayBuffer()),blob,cover};
  }finally{
    clearTimeout(timer);clearTimeout(startTimeout);clearInterval(draw);
    if(recorder?.state==='recording')recorder.stop();
    player.pause();player.removeAttribute('src');player.load();URL.revokeObjectURL(url);
    stream?.getTracks().forEach(track=>track.stop());audio.close().catch(()=>{});
  }
}
