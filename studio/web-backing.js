import {wav} from './wav.js';
import {loadModel} from './separation-model.js';

const rate=44100;

async function model(signal,progress){
  try{
    const cache=await globalThis.caches?.open('dexguitar-separation-v3').catch(()=>null);
    return await loadModel(import.meta.url,signal,progress,cache);
  }catch{
    signal.throwIfAborted();
    throw Error('Cannot load the separation model. Check your connection and retry.');
  }
}

async function decode(file,limit){
  try{
    const ctx=new OfflineAudioContext(2,1,rate);
    const data=await ctx.decodeAudioData(await file.arrayBuffer());
    if(data.duration<=.15||data.duration>limit+.1)throw Error();
    const left=data.getChannelData(0).slice();
    const right=data.numberOfChannels>1?data.getChannelData(1).slice():left.slice();
    return [left,right];
  }catch{throw Error('Cannot decode audio. Try MP4 or WAV up to 5 minutes.')}
}

// An official backing is compressed to keep the community document small.
// Decode it once to the same PCM format used by local practice.
async function preparedTrack(bytes,duration){
  const channels=await decode(new Blob([bytes],{type:'audio/mpeg'}),duration);
  if(Math.abs(channels[0].length/rate-duration)>.08)throw Error('Invalid backing duration');
  return new Blob([wav(rate,...channels)],{type:'audio/wav'});
}

export async function preparedTracks({bytes,guitar},duration){
  const [blob,solo]=await Promise.all([bytes,guitar].map(data=>
    data?preparedTrack(data,duration).catch(()=>null):null));
  // A missing or mismatched guitar must not disable a usable backing.
  // Both decoded WAVs have identical PCM format, so size compares frame counts.
  return blob?{blob,guitar:solo?.size===blob.size?solo:null}:null;
}

export async function webBacking(file,signal,progress){
  const [left,right]=await decode(file,300);
  signal.throwIfAborted();
  const weights=await model(signal,progress);
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./separation/backing-worker.js'+new URL(import.meta.url).search,import.meta.url));
    const abort=()=>finish(null,Error('Cancelled'));
    // Bound stalled work per window, independently of the length of a song.
    let timeout;
    function watch(){
      clearTimeout(timeout);
      timeout=setTimeout(()=>finish(null,Error('Separation timed out. Try a shorter clip.')),300000);
    }
    watch();
    function finish(result,error){
      clearTimeout(timeout);worker.terminate();signal.removeEventListener('abort',abort);
      if(error)reject(error);else resolve(result);
    }
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>finish(null,Error('Could not separate the guitar. Try another recording.'));
    worker.onmessage=({data})=>{
      if(data.error)return finish(null,Error(data.error));
      if(data.audio){
        const asWav=bytes=>new Blob([bytes],{type:'audio/wav'});
        return finish({blob:asWav(data.audio),guitar:data.guitar?asWav(data.guitar):null,grid:data.grid,warning:data.warning});
      }
      if(!Number.isInteger(data.percent))return;
      watch();
      progress?.(data.cpu?'Separating guitar on CPU…':'Separating guitar…',data.percent);
    };
    worker.postMessage({left,right,weights},[left.buffer,right.buffer,weights]);
  });
}
