// Only verified chunks of the separation graph are cached. A cancelled
// download can resume without transferring previously verified parts.
const digest='fa888e772a074179bd920223d67c199efbfba1a4df9a97bd1dd93921f81d6485';
const size=45626931,chunk=4*1024*1024;
export const filename='track-'+digest.slice(0,16)+'.bin';
export const parts=[
  '3ea8c8ae665b67661242e4491e7d332e5c0a8ad37ad12b0843b83c3b4efcaadb',
  'fa3fb36b853fdcb2fc5f655dfe388feb307db5417a7b362c0a5516a040958b50',
  '77b44de6bbae94452e50db8508b916109d43644da4b0b6d763407124ea098d09',
  '33fd81bbf4282f2e08cfda07a3a9189ea0d2bde199d5378ca0874aaf3c0d68b9',
  '24312bdd988b9e4e64deb8579a93779a1a859e9b423d166063d9306a83079248',
  'e7faf529139b215f16049db4e2e6b38c7e55625c1df02fa9e1901ba4626f25a7',
  '5e6e28181879b13d1ceff1bec0e6ad3aa801059a060df972f9f2f4b88761ec94',
  '790cac1caa034f04e2f4f100c80f47e6d763aa454f4f57426baaf796de722d44',
  'b298f0b9f929312b4665b545b2a0c0eef9bec1c2ca66e5ee076aa22889740751',
  '6e768accfdcb3469f6859d0aceb4f11afd9997d874737d8335ee099223226615',
  '7205499217cbdd874fa6c44fa5520feec0bf8c1d40bc3402ca7d33ae29f374c4'
].map((hash,index)=>({
  path:'runtime/track-'+hash.slice(0,16)+'.bin',hash,
  offset:index*chunk,length:Math.min(chunk,size-index*chunk),
}));

export async function verified(buffer,{length=size,hash=digest}={}){
  if(buffer.byteLength!==length)return false;
  const bytes=await crypto.subtle.digest('SHA-256',buffer);
  return Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,'0')).join('')===hash;
}

async function readPart(part,url,cache,signal){
  // Each verified part already has a hash in its name. Reuse its local cache
  // across Studio versions, but fetch misses from the active build only.
  const key=new URL('/'+part.path,url).href;
  const hit=await cache?.match(key).catch(()=>null);
  if(hit){
    const saved=await hit.arrayBuffer().catch(()=>null);
    if(saved&&await verified(saved,part))return saved;
    await cache.delete(key).catch(()=>{});
  }
  for(let attempt=0;attempt<3;attempt++){
    signal.throwIfAborted();
    const request=new AbortController();
    const abort=()=>request.abort();
    signal.addEventListener('abort',abort,{once:true});
    let timer;
    function watch(){
      clearTimeout(timer);
      timer=setTimeout(abort,20000);
    }
    try{
      watch();
      const res=await fetch(url,{signal:request.signal,credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer'});
      if(!res.ok)throw Error('Missing model part');
      const reader=res.body.getReader(),data=new Uint8Array(part.length);
      let count=0;
      for(;;){
        const {done,value}=await reader.read();
        if(done)break;
        watch();
        data.set(value,count);
        count+=value.length;
      }
      clearTimeout(timer);
      if(count!==part.length||!await verified(data,part))throw Error('Invalid model part');
      await cache?.put(key,new Response(data)).catch(()=>{});
      return data;
    }catch(error){
      if(attempt===2)throw error;
    }finally{
      clearTimeout(timer);
      signal.removeEventListener('abort',abort);
      abort();
    }
  }
}

export async function loadModel(base,signal,progress,cache){
  const data=new Uint8Array(size),pending=new AbortController();
  const cancel=()=>pending.abort();
  signal.throwIfAborted();
  signal.addEventListener('abort',cancel,{once:true});
  let next=0,loaded=0;
  async function load(){
    while(next<parts.length){
      pending.signal.throwIfAborted();
      const part=parts[next++];
      const bytes=await readPart(part,new URL(part.path,base).href,cache,pending.signal);
      pending.signal.throwIfAborted();
      data.set(new Uint8Array(bytes),part.offset);
      loaded+=part.length;
      progress?.('Downloading model…',Math.floor(100*loaded/size));
    }
  }
  try{
    progress?.('Downloading model…',0);
    await Promise.all([load(),load(),load()]);
    if(!await verified(data))throw Error('Invalid backing model');
    return data.buffer;
  }finally{
    signal.removeEventListener('abort',cancel);
    cancel();
  }
}
