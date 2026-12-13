import {estimateGrid} from './grid.js';
import {wav} from './wav.js';

const rate=44100,hop=441;
function envelope(left,right){
  const out=new Float32Array(Math.floor(left.length/hop));
  for(let i=0;i<out.length;i++){
    let energy=0;
    for(let j=i*hop;j<(i+1)*hop;j++)energy+=left[j]**2+right[j]**2;
    out[i]=Math.sqrt(energy/(2*hop));
  }
  return out;
}
function energy(samples){
  let sum=0;
  for(let i=0;i<samples.length;i++)sum+=samples[i]*samples[i];
  return sum;
}
function alloc(engine,bytes){
  const ptr=engine._malloc(bytes);
  if(!ptr)throw Error('Memory limit');
  return ptr;
}

async function separate({left,right,weights}){
  const length=left.length;
  const input=envelope(left,right),power=energy(input);
  if(power<input.length*1e-10)throw Error('silent');
  importScripts('./demucs_onnx_simd.js');
  const engine=await self.libdemucs();
  const model=alloc(engine,weights.byteLength);
  engine.HEAPU8.set(new Uint8Array(weights),model);
  engine._modelInit(model,weights.byteLength);
  engine._free(model);

  // Bound the WASM heap independently of song length. One worker owns
  // the model and its 14 channel buffers until completion or cancellation.
  const size=30*rate,overlap=rate,step=size-overlap;
  const pointers=Array.from({length:14},()=>alloc(engine,4*Math.min(length,size)));
  const band=[new Float32Array(length),new Float32Array(length)];
  const drums=new Float32Array(input.length);
  let guitarPower=0;
  for(let first=0;first<length;first+=step){
    const n=Math.min(size,length-first);
    engine.HEAPF32.set(left.subarray(first,first+n),pointers[0]/4);
    engine.HEAPF32.set(right.subarray(first,first+n),pointers[1]/4);
    postMessage({first,n,length});
    // HTDemucs 6s order: drums, bass, other, vocals, guitar, piano.
    engine._modelDemixSegment(pointers[0],pointers[1],n,...pointers.slice(2),0,1,0);
    const channels=pointers.slice(2).map(p=>engine.HEAPF32.subarray(p/4,p/4+n));
    for(let side=0;side<2;side++){
      const [d,b,o,v,g,p]=channels.filter((_,i)=>i%2===side);
      const out=band[side];
      for(let i=0;i<n;i++){
        const j=first+i,mix=d[i]+b[i]+o[i]+v[i]+p[i];
        if(first&&i<overlap)out[j]+=(mix-out[j])*i/overlap;
        else{out[j]=mix;guitarPower+=g[i]*g[i]}
      }
    }
    drums.set(envelope(channels[0],channels[1]),first/hop);
    if(first+n===length)break;
  }
  const grid=(energy(drums)>power*.03**2&&estimateGrid(drums))||estimateGrid(input);
  const warning=energy(envelope(...band))<power*.01?'quiet':guitarPower<2*hop*power*.04**2?'weak':'';
  let peak=.98;
  for(const side of band)for(let i=0;i<length;i++)peak=Math.max(peak,Math.abs(side[i]));
  if(peak>.98)for(const side of band)for(let i=0;i<length;i++)side[i]*=.98/peak;
  const audio=wav(rate,...band);
  postMessage({audio,grid,warning},[audio]);
}
self.onmessage=({data})=>separate(data).catch(e=>postMessage({error:e.message==='silent'?'The audio track is silent.':'Could not separate the guitar. Try another recording.'}));
