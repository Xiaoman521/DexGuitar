import {estimateGrid,percussion} from './grid.js';
import {wav} from './wav.js';
import {spectrum,chunk,frames,width,windowStarts,blend} from './spectrum.js';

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

async function separate({left,right,weights}){
  const length=left.length,channels=[left,right];
  const input=envelope(left,right),power=energy(input);
  if(power<input.length*1e-10)throw Error('silent');

  const base=new URL('../runtime/'+__SEPARATION_RUNTIME__+'/',self.location.href).href;
  importScripts(base+'ort.webgpu.min.js');
  const ort=self.ort;
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths=base;
  ort.env.logLevel='error';
  const graph=new Uint8Array(weights);
  let gpu=!!self.navigator.gpu,session;
  const starts=windowStarts(length),transform=spectrum(),stem=new Float32Array(chunk);
  const band=[new Float32Array(length),new Float32Array(length)],totals=new Float32Array(length);
  async function predict(mix){
    session??=await ort.InferenceSession.create(graph,{
      executionProviders:[gpu?'webgpu':'wasm'],enableCpuMemArena:false,enableMemPattern:false,
    });
    const x=new ort.Tensor('float32',mix,[frames,width]);
    try{
      const result=await session.run({mix:x});
      return result[session.outputNames[0]];
    }finally{x.dispose()}
  }
  for(const [index,start] of starts.entries()){
    const percent=Math.floor(100*index/starts.length);
    postMessage({percent,cpu:!gpu});
    const mix=transform.encode(channels,start);
    // On a lost or unsupported GPU retry this window on CPU. The model
    // and prior windows stay the same. Never mix in a different separator.
    let mask;
    try{mask=await predict(mix)}
    catch(err){
      if(!gpu)throw err;
      await session?.release().catch(()=>{});
      gpu=false;session=null;
      postMessage({percent,cpu:true});
      mask=await predict(mix);
    }
    try{
      for(let side=0;side<2;side++){
        transform.reconstruct(mask.data,side,stem);
        blend(stem,band[side],side===0?totals:null,start,length);
      }
    }finally{mask.dispose()}
  }
  await session.release();
  let guitarPower=0,peak=.98;
  for(let side=0;side<2;side++){
    const out=band[side],source=channels[side];
    for(let i=0;i<length;i++){
      const guitar=out[i]/totals[i];
      guitarPower+=guitar*guitar;
      // Reuse the transferred input buffers for the isolated instrument.
      out[i]=source[i]-guitar;
      source[i]=guitar;
      peak=Math.max(peak,Math.abs(out[i]),Math.abs(guitar),Math.abs(out[i]+guitar));
    }
  }
  if(!Number.isFinite(peak))throw Error('Invalid output');
  const accompaniment=envelope(...band),level=energy(accompaniment);
  const grid=(level>power*.01&&(estimateGrid(percussion(...band))||estimateGrid(accompaniment)))||estimateGrid(input);
  const warning=level<power*.01?'quiet':guitarPower<2*hop*power*.04**2?'weak':'';
  if(peak>.98)for(const side of [...band,...channels])for(let i=0;i<length;i++)side[i]*=.98/peak;
  const audio=wav(rate,...band),guitar=wav(rate,...channels);
  postMessage({audio,guitar,grid,warning},[audio,guitar]);
}
self.onmessage=({data})=>separate(data).catch(e=>postMessage({error:e.message==='silent'?'The audio track is silent.':'Could not separate the guitar. Try another recording.'}));
