// One Studio tab and one local Skill share a fresh random key from the draft.
// No URL to a recording, file path or account credential is passed to Codex.
import {maxLessonBytes} from './exchange.js';

const chunkSize=2*1024*1024;
const utf8=new TextEncoder();
const stages=new Set(['waiting','receiving','transcribing','simulating','reviewing','combining','exporting','retry','failed']);
function join(a,b){
  const bytes=new Uint8Array(a.length+b.length);
  bytes.set(a);bytes.set(b,a.length);
  return bytes;
}

export async function transport(job,origin){
  if(!/^[a-f0-9]{32}$/.test(job))throw Error('Invalid job');
  const raw=Uint8Array.from(job.match(/../g),part=>parseInt(part,16));
  const port=17000+new DataView(await crypto.subtle.digest('SHA-256',raw)).getUint16(0)%10000;
  const key=await crypto.subtle.importKey('raw',raw,'AES-GCM',false,['encrypt','decrypt']);
  return async function request(action,body=new Uint8Array(),signal){
    const path='/v2/'+action;
    const nonce=crypto.getRandomValues(new Uint8Array(12));
    const context=path+':'+origin;
    const encrypted=await crypto.subtle.encrypt({name:'AES-GCM',iv:nonce,
      additionalData:utf8.encode('request:'+context)},key,body);
    const r=await fetch('http://127.0.0.1:'+port+path,{
      method:'POST',body:join(nonce,new Uint8Array(encrypted)),headers:{'Content-Type':'application/octet-stream'},
      cache:'no-store',credentials:'omit',referrerPolicy:'no-referrer',redirect:'error',signal
    });
    const size=Number(r.headers.get('Content-Length'));
    if(!r.ok||!(size>=28&&size<=maxLessonBytes+28))throw Error('Connection unavailable');
    const bytes=new Uint8Array(await r.arrayBuffer());
    if(bytes.length!==size)throw Error('Incomplete reply');
    const reply=await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.subarray(0,12),
      additionalData:join(utf8.encode('response:'+context),nonce)},key,bytes.subarray(12));
    if(action==='ack'||action==='cancel')return;
    const data=JSON.parse(new TextDecoder().decode(reply));
    if(reply.byteLength>400000&&data?.format!=='dexguitar-sections-v1')throw Error('Invalid reply');
    return data;
  };
}

export function startHandoff({job,file,progress,complete,checkpoint=()=>{},resume}){
  const ext=file.name.split('.').pop().toLowerCase();
  let request,timer,controller,stopped=false,busy=false,connected=false,received=0,sent=0;
  const started=Date.now();
  let expires=started+30*60*1000,lastContact=started;
  if(resume){
    ({sent,received,connected,expires}=resume);
    if(![sent,received,expires].every(Number.isSafeInteger)||received<0||sent<received||sent>file.size)
      throw Error('Invalid transfer checkpoint');
  }
  function save(){checkpoint({sent,received,connected,expires})}
  function stop(action='cancel'){
    if(stopped)return;
    stopped=true;
    clearTimeout(timer);
    controller?.abort();
    document.removeEventListener('visibilitychange',wake);
    window.removeEventListener('beforeunload',warn);
    if(connected&&request)request(action,undefined,AbortSignal.timeout(5000)).catch(()=>{});
  }
  async function exchange(action,body){
    controller=new AbortController();
    const deadline=setTimeout(()=>controller.abort(),action==='status'&&!connected?12000:20000);
    try{return await request(action,body,controller.signal)}
    finally{clearTimeout(deadline)}
  }
  async function poll(){
    if(stopped||busy)return;
    clearTimeout(timer);
    if(Date.now()>expires){
      stop();progress('expired');return;
    }
    busy=true;
    try{
      request??=await transport(job,location.origin);
      if(stopped)return;
      let data=await exchange('status');
      while(!stopped){
        lastContact=Date.now();
        if(!connected){connected=true;expires=lastContact+2*60*60*1000}
        if(data?.format){
          if(sent!==file.size){stop();progress('invalid');return}
          try{await complete(data);stop('ack')}
          catch{stop();progress('invalid')}
          return;
        }
        if(!stages.has(data?.stage)||!Number.isInteger(data.section)||data.section<1||data.section>10||
           !Number.isInteger(data.received)||data.received<received||data.received>sent){
          stop();progress('invalid');return;
        }
        received=data.received;
        save();
        if(data.stage==='failed'){stop('ack');progress('failed');return}
        if(data.stage!=='waiting'&&data.stage!=='receiving'){
          if(received!==file.size){stop();progress('invalid');return}
          progress(data.stage,data.section,received);
          break;
        }
        if(received===file.size){stop();progress('invalid');return}
        progress('receiving',1,received);
        const part=new Uint8Array(await file.slice(received,received+chunkSize).arrayBuffer());
        if(stopped)return;
        if(!part.length){stop();progress('unreadable');return}
        sent=received+part.length;
        save();
        const header=utf8.encode(JSON.stringify([received,file.size,ext])+'\n');
        data=await exchange('chunk',join(header,part));
      }
    }catch(err){
      if(stopped)return;
      if(err.name==='NotReadableError'||err.name==='NotFoundError'){
        stop();progress('unreadable');return;
      }
      if(Date.now()-lastContact>(connected?10000:45000))progress(connected?'disconnected':'delayed');
    }finally{
      busy=false;
      if(!stopped)timer=setTimeout(poll,connected?1800:1300);
    }
  }
  function wake(){if(!document.hidden)poll()}
  function warn(event){event.preventDefault();event.returnValue=true}
  window.addEventListener('beforeunload',warn);
  document.addEventListener('visibilitychange',wake);
  save();
  if(!resume?.connected)progress('waiting');
  poll();
  return stop;
}
