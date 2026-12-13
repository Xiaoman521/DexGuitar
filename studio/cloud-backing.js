// Only the selected accompaniment and its beat grid leave this tab. The lesson
// row stores a small manifest so the library never downloads audio on listing.
import {Bytes,doc,getDoc,runTransaction,serverTimestamp} from 'firebase/firestore/lite';
import {checkAudioCapacity} from './quota.js';

const chunk=912000,limit=4*chunk;
const meter=(db,uid)=>doc(db,'users',uid,'limits','audio');
const part=(row,index)=>doc(row,'backing',String(index));
const check=value=>{if(!value)throw Error('Invalid private backing.')};
const digest=async bytes=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',bytes)),
  n=>n.toString(16).padStart(2,'0')).join('');
function codec(data){
  return new Promise((resolve,reject)=>{
    const worker=new Worker(new URL('./codec-worker.js'+new URL(import.meta.url).search,import.meta.url),{type:'module'});
    const timeout=setTimeout(()=>finish(),180000);
    function finish(value){
      clearTimeout(timeout);worker.terminate();
      if(!value||value.error)reject(Error('Audio conversion failed.'));
      else resolve(value);
    }
    worker.onerror=()=>finish();
    worker.onmessage=e=>finish(e.data);
    worker.postMessage(data,Object.values(data).filter(ArrayBuffer.isView).map(a=>a.buffer));
  });
}

// For older cloud lessons accept only the WAV from Studio or the backing
// field of a saved HTML. Never execute the file or read its video/guitar fields.
export async function readSavedBacking(file,duration,bpm){
  const html=/\.html$/i.test(file.name);
  check(file.size>0&&file.size<=(html?256:60)*1024*1024);
  let blob=file,settings={bpm,offset:0,level:.6,click:true};
  if(html){
    const raw=await file.text();
    const entry=raw.match(/<script id="dg-backing" type="application\/octet-stream">([^<]+)<\/script>/);
    const data=JSON.parse(entry[1]);
    check(typeof data.audio==='string'&&data.audio.startsWith('data:audio/wav;base64,')&&data.audio.length<80000000);
    const binary=atob(data.audio.slice('data:audio/wav;base64,'.length)),buf=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)buf[i]=binary.charCodeAt(i);
    blob=new Blob([buf]);
    settings={bpm:data.bpm||bpm,offset:data.offset,level:data.level,click:data.click,manual:!!data.manual};
  }
  const head=new DataView(await blob.slice(0,44).arrayBuffer()),rate=head.getUint32(24,true);
  check(head.getUint32(0)===0x52494646&&head.getUint32(8)===0x57415645&&head.getUint32(36)===0x64617461&&
    head.getUint16(20,true)===1&&head.getUint16(22,true)===2&&head.getUint16(34,true)===16&&
    [44100,48000].includes(rate)&&head.getUint32(40,true)===blob.size-44&&
    Math.abs((blob.size-44)/(4*rate)-duration)<=.12);
  validateGrid({...settings,manual:!!settings.manual});
  return {...settings,blob:new Blob([blob],{type:'audio/wav'}),recording:'backing',selected:true};
}

export async function compressBacking(track,duration,bpm){
  const context=new OfflineAudioContext(2,1,48000);
  const audio=await context.decodeAudioData(await track.blob.arrayBuffer());
  check(audio.duration<=300.1&&Math.abs(audio.duration-duration)<=.12);
  const left=audio.getChannelData(0).slice(),right=audio.getChannelData(audio.numberOfChannels>1?1:0).slice();
  const {bytes,samples,skip}=await codec({left,right});
  const manifest={codec:'opus-v1',samples,skip,size:bytes.length,hash:await digest(bytes),
    bpm:track.bpm||bpm,manual:!!track.manual,click:!!track.click,level:track.level,offset:track.offset};
  validate(manifest,duration);
  return {bytes,manifest};
}

function validate(m,duration){
  check(m?.codec==='opus-v1'&&Number.isInteger(m.samples)&&m.samples>0&&m.samples<=14404800&&
    Math.abs(m.samples/48000-duration)<=.12&&Number.isInteger(m.skip)&&m.skip>=0&&m.skip<960&&
    m.size===240*Math.ceil((m.samples+m.skip)/960)&&m.size<=limit&&/^[a-f0-9]{64}$/.test(m.hash));
  validateGrid(m);
}

function validateGrid(m){
  check([m.bpm,m.offset,m.level].every(Number.isFinite)&&m.bpm>=35&&m.bpm<=210&&
    m.offset>=-304&&m.offset<=3.5&&m.level>=0&&m.level<=1&&
    typeof m.manual==='boolean'&&typeof m.click==='boolean');
}

// The limit document and all chunks commit together. A repeated confirmation
// after a lost response must never charge the same lesson twice.
export async function storeBacking(db,uid,id,{bytes,manifest}){
  const row=doc(db,'users',uid,'lessons',id),usage=meter(db,uid);
  validate(manifest,manifest.samples/48000);
  check(bytes.length===manifest.size&&await digest(bytes)===manifest.hash);
  await runTransaction(db,async tx=>{
    const lesson=await tx.get(row);
    check(lesson.exists());
    if(lesson.get('backing')){
      check(lesson.get('backing.hash')===manifest.hash);
      return;
    }
    const used=(await tx.get(usage)).get('bytes')??0;
    await checkAudioCapacity(tx,db,uid,used+manifest.size);
    tx.set(usage,{id,bytes:used+manifest.size,at:serverTimestamp()});
    tx.update(row,{backing:{...manifest,at:serverTimestamp()}});
    for(let pos=0;pos<bytes.length;pos+=chunk)
      tx.set(part(row,pos/chunk),{audio:Bytes.fromUint8Array(bytes.subarray(pos,pos+chunk))});
  });
}

export async function restoreBacking(row,manifest,duration){
  validate(manifest,duration);
  const bytes=new Uint8Array(manifest.size);
  await Promise.all(Array.from({length:Math.ceil(manifest.size/chunk)},async(_,i)=>{
    const data=(await getDoc(part(row,i))).get('audio')?.toUint8Array();
    check(data?.length===Math.min(chunk,bytes.length-i*chunk));
    bytes.set(data,i*chunk);
  }));
  check(await digest(bytes)===manifest.hash);
  const {samples,skip,bpm,manual,level,offset,click}=manifest;
  const wav=await codec({bytes,samples,skip});
  check(wav.byteLength===44+4*samples);
  return {blob:new Blob([wav],{type:'audio/wav'}),bpm,manual,level,offset,click,selected:true,recording:'backing'};
}

// Call after other reads and before any writes in the deletion transaction.
export async function removeBacking(tx,db,uid,row){
  const manifest=(await tx.get(row)).get('backing');
  if(!manifest)return;
  const usage=meter(db,uid),used=(await tx.get(usage)).get('bytes');
  check(used>=manifest.size&&manifest.size>0&&manifest.size<=limit);
  tx.set(usage,{id:row.id,bytes:used-manifest.size,at:serverTimestamp()});
  for(let i=0;i*chunk<manifest.size;i++)tx.delete(part(row,i));
}
