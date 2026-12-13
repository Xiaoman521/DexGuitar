// Private stereo stems share one beat grid and sample clock. Listing the
// library fetches only metadata. The original movie is never part of a write.
import {Bytes,doc,getDoc,runTransaction,serverTimestamp} from 'firebase/firestore/lite';
import {wav} from './wav.js';
import {checkAudioCapacity} from './quota.js';

const chunk=912000,limit=4*chunk;
const meter=(db,uid)=>doc(db,'users',uid,'limits','audio');
const part=(row,stem,index)=>doc(row,stem,String(index));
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

// Only accept the embedded audio fields, never execute imported HTML or
// extract the video. A standalone WAV represents the stem the user selected.
async function readExport(file){
  const html=/\.html$/i.test(file.name);
  check(file.size>0&&file.size<=(html?256:60)*1024*1024);
  if(!html)return null;
  const raw=await file.text();
  const entry=raw.match(/<script id="dg-backing" type="application\/octet-stream">([^<]+)<\/script>/);
  check(entry);
  return JSON.parse(entry[1]);
}

async function readWav(value,duration){
  let blob=value;
  if(typeof value==='string'){
    const prefix='data:audio/wav;base64,';
    check(value.startsWith(prefix)&&value.length<80000000);
    const binary=atob(value.slice(prefix.length)),buf=new Uint8Array(binary.length);
    for(let i=0;i<binary.length;i++)buf[i]=binary.charCodeAt(i);
    blob=new Blob([buf]);
  }
  check(blob instanceof Blob&&blob.size>=44&&(blob.size-44)%4===0);
  const head=new DataView(await blob.slice(0,44).arrayBuffer()),rate=head.getUint32(24,true);
  check(head.getUint32(0)===0x52494646&&head.getUint32(8)===0x57415645&&head.getUint32(36)===0x64617461&&
    head.getUint16(20,true)===1&&head.getUint16(22,true)===2&&head.getUint16(34,true)===16&&
    [44100,48000].includes(rate)&&head.getUint32(40,true)===blob.size-44&&
    Math.abs((blob.size-44)/(4*rate)-duration)<=.12);
  return {blob:new Blob([blob],{type:'audio/wav'}),rate};
}

export async function alignGuitar(backing,guitar,duration){
  const {rate}=await readWav(backing,duration);
  const {blob,rate:inputRate}=await readWav(guitar,duration);
  if(rate===inputRate){check(blob.size===backing.size);return blob}
  // Old exports use 44.1 kHz, while restored cloud recordings use 48 kHz.
  const ctx=new OfflineAudioContext(2,1,rate);
  const buffer=await ctx.decodeAudioData(await blob.arrayBuffer());
  const samples=(backing.size-44)/4;
  check(Math.abs(buffer.length-samples)<=2);
  const channel=i=>{
    const pcm=new Float32Array(samples);
    pcm.set(buffer.getChannelData(i).subarray(0,samples));
    return pcm;
  };
  return new Blob([wav(rate,channel(0),channel(1))],{type:'audio/wav'});
}

export async function readSavedGuitar(file,backing,duration){
  const data=await readExport(file);
  return alignGuitar(backing,data?data.guitar:file,duration);
}

export async function readSavedBacking(file,duration,bpm){
  const data=await readExport(file);
  const {blob}=await readWav(data?data.audio:file,duration);
  const settings=data?{bpm:data.bpm||bpm,offset:data.offset,level:data.level,click:data.click,manual:!!data.manual}:
    {bpm,offset:0,level:.6,click:true,manual:false};
  validateGrid(settings);
  const guitar=data?.guitar?await alignGuitar(blob,data.guitar,duration):undefined;
  return {...settings,blob,guitar,recording:'backing',selected:true};
}

export async function compressBacking(track,duration,bpm,stem='backing'){
  const context=new OfflineAudioContext(2,1,48000);
  const blob=stem==='guitar'?track.guitar:track.blob;
  const audio=await context.decodeAudioData(await blob.arrayBuffer());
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
export async function storeBacking(db,uid,id,{bytes,manifest},stem='backing'){
  check(stem==='backing'||stem==='guitar');
  const row=doc(db,'users',uid,'lessons',id),usage=meter(db,uid);
  validate(manifest,manifest.samples/48000);
  check(bytes.length===manifest.size&&await digest(bytes)===manifest.hash);
  await runTransaction(db,async tx=>{
    const lesson=await tx.get(row);
    check(lesson.exists());
    if(stem==='guitar'){
      const grid=lesson.get('backing');
      check(grid&&['codec','size','samples','skip'].every(key=>grid[key]===manifest[key]));
    }
    if(lesson.get(stem)){
      check(lesson.get(stem).hash===manifest.hash);
      return;
    }
    const used=(await tx.get(usage)).get('bytes')??0;
    await checkAudioCapacity(tx,db,uid,used+manifest.size);
    tx.set(usage,{id,bytes:used+manifest.size,at:serverTimestamp()});
    const info=stem==='guitar'?{hash:manifest.hash}:manifest;
    tx.update(row,{[stem]:{...info,at:serverTimestamp()}});
    for(let pos=0;pos<bytes.length;pos+=chunk)
      tx.set(part(row,stem,pos/chunk),{audio:Bytes.fromUint8Array(bytes.subarray(pos,pos+chunk))});
  });
}

async function restoreStem(row,manifest,duration,stem){
  validate(manifest,duration);
  const bytes=new Uint8Array(manifest.size);
  await Promise.all(Array.from({length:Math.ceil(manifest.size/chunk)},async(_,i)=>{
    const data=(await getDoc(part(row,stem,i))).get('audio')?.toUint8Array();
    check(data?.length===Math.min(chunk,bytes.length-i*chunk));
    bytes.set(data,i*chunk);
  }));
  check(await digest(bytes)===manifest.hash);
  const {samples,skip}=manifest;
  const pcm=await codec({bytes,samples,skip});
  check(pcm.byteLength===44+4*samples);
  return new Blob([pcm],{type:'audio/wav'});
}

export async function restoreBacking(row,manifest,duration){
  const {bpm,manual,level,offset,click}=manifest;
  const blob=await restoreStem(row,manifest,duration,'backing');
  return {blob,bpm,manual,level,offset,click,selected:true,recording:'backing'};
}

export function restoreGuitar(row,manifest,guitar,duration){
  return restoreStem(row,{...manifest,hash:guitar.hash},duration,'guitar');
}

// Call after other reads and before any writes in the deletion transaction.
export async function removeBacking(tx,db,uid,row){
  const lesson=await tx.get(row),manifest=lesson.get('backing');
  if(!manifest)return;
  const usage=meter(db,uid),used=(await tx.get(usage)).get('bytes');
  const stems=lesson.get('guitar')?['backing','guitar']:['backing'];
  const total=manifest.size*stems.length;
  check(used>=total&&manifest.size>0&&manifest.size<=limit);
  tx.set(usage,{id:row.id,bytes:used-total,at:serverTimestamp()});
  for(const stem of stems)for(let i=0;i*chunk<manifest.size;i++)tx.delete(part(row,stem,i));
}
