import {wav} from './wav.js';

const rate=44100;
const url='https://raw.githubusercontent.com/bengfarrell/demucs-wasm/35c8bd5b74c56f630082058179cd8f57cb192fb2/models/htdemucs_6s.ort.gzipped';
const digest='57ae738153b5873c8b2fa1cfe291a38f3e08d2679ad83e7138adb2b5503bd03e';

async function download(signal,progress){
  const res=await fetch(url,{signal,credentials:'omit',referrerPolicy:'no-referrer'});
  if(!res.ok)throw Error();
  const reader=res.body.getReader(),bytes=new Uint8Array(40603166);
  let count=0,percent=-1;
  for(;;){
    const {done,value}=await reader.read();
    if(done)break;
    bytes.set(value,count);
    count+=value.length;
    const next=Math.floor(count*100/bytes.length);
    if(percent!==next)progress?.('Downloading model…',percent=next);
  }
  if(count!==bytes.length)throw Error();
  return bytes.buffer;
}

async function model(signal,progress){
  try{
    // Cache only the pinned model, never an input file or generated track.
    const cache=await globalThis.caches?.open('dexguitar-6s-v1').catch(()=>null);
    const hit=await cache?.match(url).catch(()=>null);
    const bytes=hit?await hit.arrayBuffer():await download(signal,progress);
    const hash=await crypto.subtle.digest('SHA-256',bytes);
    if(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,'0')).join('')!==digest){
      await cache?.delete(url);
      throw Error();
    }
    if(!hit)await cache?.put(url,new Response(bytes)).catch(()=>{});
    return bytes;
  }catch{throw Error('Cannot load the separation model. Check your connection and retry.')}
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
export async function preparedTrack(bytes,duration){
  const channels=await decode(new Blob([bytes],{type:'audio/mpeg'}),30);
  if(Math.abs(channels[0].length/rate-duration)>.08)throw Error('Invalid backing duration');
  return new Blob([wav(rate,...channels)],{type:'audio/wav'});
}

export async function webBacking(file,signal,progress){
  const [left,right]=await decode(file,300);
  signal.throwIfAborted();
  const weights=await model(signal,progress);
  signal.throwIfAborted();
  return new Promise((resolve,reject)=>{
    const worker=new Worker('./separation/backing-worker.js'+new URL(import.meta.url).search);
    const abort=()=>finish(null,Error('Cancelled'));
    const timeout=setTimeout(()=>finish(null,Error('Separation timed out. Try a shorter clip.')),1200000);
    function finish(result,error){
      clearTimeout(timeout);worker.terminate();signal.removeEventListener('abort',abort);
      if(error)reject(error);else resolve(result);
    }
    let chunk,percent=-1;
    signal.addEventListener('abort',abort,{once:true});
    worker.onerror=()=>finish(null,Error('Could not separate the guitar. Try another recording.'));
    worker.onmessage=({data})=>{
      if(data.error)return finish(null,Error(data.error));
      if(data.audio)return finish({blob:new Blob([data.audio],{type:'audio/wav'}),grid:data.grid,warning:data.warning});
      if(data.length)chunk=data;
      else if(!chunk||data.msg!=='PROGRESS_UPDATE')return;
      const {first,n,length}=chunk;
      const next=Math.min(99,Math.floor(100*(first+(data.data||0)*n)/length));
      if(next>percent)progress?.('Separating guitar…',percent=next);
    };
    worker.postMessage({left,right,weights},[left.buffer,right.buffer,weights]);
  });
}
