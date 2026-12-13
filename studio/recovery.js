// Recovery belongs to this signed-in tab. IndexedDB only holds encrypted media
// and lesson packets. Neither the decryption key nor the pairing code goes there.
import {newJob} from './exchange.js';

export const recoverySlot='dg-studio-resume';
export const lifetime=2*60*60*1000;
const block=4*1024*1024;
const validKey=k=>typeof k==='string'&&/^[a-f0-9]{32}$/.test(k);
const keyFor=secret=>crypto.subtle.importKey('raw',Uint8Array.from(secret.match(/../g),s=>parseInt(s,16)),
  'AES-GCM',false,['encrypt','decrypt']);

export async function protect(blob,secret,label,decrypt=false){
  const key=await keyFor(secret),out=[];
  const size=block+(decrypt?28:0);
  const count=Math.ceil(blob.size/size);
  for(let i=0;i<count;i++){
    const bytes=new Uint8Array(await blob.slice(i*size,(i+1)*size).arrayBuffer());
    const iv=decrypt?bytes.subarray(0,12):crypto.getRandomValues(new Uint8Array(12));
    const params={name:'AES-GCM',iv,additionalData:new TextEncoder().encode(label+'/'+i+'/'+count)};
    out.push(decrypt?new Blob([await crypto.subtle.decrypt(params,key,bytes.subarray(12))]):
      new Blob([iv,await crypto.subtle.encrypt(params,key,bytes)]));
  }
  return new Blob(out);
}

let database;
function openDB(){
  if(!database)database=new Promise((resolve,reject)=>{
    const req=indexedDB.open('dexguitar-resume-v1',1);
    req.onupgradeneeded=()=>req.result.createObjectStore('data').createIndex('until','until');
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
    req.onblocked=()=>reject(Error('Storage is busy'));
  });
  return database;
}
async function transaction(mode,fn){
  const db=await openDB();
  return new Promise((resolve,reject)=>{
    const tx=db.transaction('data',mode);
    const result=fn(tx.objectStore('data'));
    tx.oncomplete=()=>resolve(result?.result);
    tx.onabort=()=>reject(tx.error);
  });
}
function sweep(){
  return transaction('readwrite',store=>{
    const req=store.index('until').openKeyCursor(IDBKeyRange.upperBound(Date.now()));
    req.onsuccess=()=>{
      const row=req.result;
      if(row){store.delete(row.primaryKey);row.continue()}
    };
  });
}
const parts=['source','backing','guitar','result'];
function remove(id){
  if(validKey(id))transaction('readwrite',store=>{
    for(const part of parts)store.delete(id+'/'+part);
  }).catch(()=>{});
}

export function createRecovery({build,notify}){
  let owner=null,entry=null,timer,previousFile,previousBand,release,queue=Promise.resolve(),saving=0;
  // Browsers may copy session storage when duplicating a tab. Only the
  // original tab should transfer chunks or acknowledge a pending lesson.
  async function claim(target){
    if(!globalThis.navigator?.locks)return true;
    return new Promise(resolve=>{
      navigator.locks.request('dg-studio-'+target.id,{ifAvailable:true},lock=>{
        if(!lock||entry!==target){resolve(false);return}
        return new Promise(done=>{release=done;resolve(true)});
      }).catch(()=>resolve(true));
    });
  }
  function mark(){
    if(!entry)return;
    try{sessionStorage.setItem(recoverySlot,JSON.stringify(entry))}
    catch{entry.error=true;notify('unavailable')}
  }
  function discard(){
    clearTimeout(timer);
    release?.();release=null;
    if(entry)remove(entry.id);
    entry=null;previousFile=null;previousBand=null;
    try{sessionStorage.removeItem(recoverySlot)}catch{}
    notify('');
  }
  function expire(){
    clearTimeout(timer);
    timer=setTimeout(()=>{
      discard();notify('expired');
    },Math.max(0,entry.until-Date.now()));
  }
  function put(items){
    const target=entry;
    const job=items.some(([part])=>part==='result')&&target.task?.job;
    const stale=()=>entry!==target||job&&job!==target.task?.job;
    saving++;
    notify('saving');
    queue=queue.then(async()=>{
      if(stale())return;
      const values=[];
      for(const [part,blob] of items){
        const name=target.id+'/'+part;
        const bytes=await protect(blob,target.secret,name);
        if(stale())return;
        values.push([name,{bytes,until:target.until}]);
      }
      await transaction('readwrite',store=>{
        for(const [name,value] of values)store.put(value,name);
      });
      if(!stale()){
        if(job)target.ready=true;
        mark();
        if(saving===1)notify(target.error?'unavailable':'saved');
      }
    }).catch(()=>{
      if(entry===target){target.error=true;mark();notify('unavailable')}
    }).finally(()=>{saving--});
    return queue;
  }
  function snapshot(file,form,track){
    if(!owner)return;
    if(!entry||file!==previousFile){
      discard();
      entry={id:newJob(),owner,build,until:Date.now()+lifetime,secret:newJob(32),
        name:file.name,mime:file.type,size:file.size};
      claim(entry);
      expire();
    }
    entry.form=form;
    const items=[];
    if(previousFile!==file)items.push(['source',file]);
    previousFile=file;
    if(track){
      const {blob,guitar,...options}=track;
      entry.track=options;
      if(blob!==previousBand){
        items.push(['backing',blob]);
        if(guitar)items.push(['guitar',guitar]);
        entry.guitar=!!guitar;
        previousBand=blob;
      }
    }
    mark();
    if(items.length)put(items);
  }
  async function restore(uid){
    owner=uid;
    sweep().catch(()=>{});
    let saved;
    try{saved=JSON.parse(sessionStorage.getItem(recoverySlot))}catch{return}
    if(!saved)return;
    if(!uid||saved.owner!==uid||!Number.isSafeInteger(saved.until)||saved.until<=Date.now()||
       !validKey(saved.id)||!saved.form||!/^[a-f0-9]{64}$/.test(saved.secret)||
       saved.task&&!validKey(saved.task.job)){
      discard();
      if(saved.owner===uid)notify('missing');
      return;
    }
    entry=saved;
    const available=await claim(saved);
    if(entry!==saved)return;
    if(!available){
      entry=null;discard();notify('elsewhere');return;
    }
    expire();
    notify('restoring');
    async function read(part){
      const name=saved.id+'/'+part;
      const row=await transaction('readonly',s=>s.get(name));
      if(!row||row.until<=Date.now())throw Error('Recovery expired');
      return protect(row.bytes,saved.secret,name,true);
    }
    try{
      const file=new File([await read('source')],saved.name,{type:saved.mime});
      if(file.size!==saved.size)throw Error('Incomplete source');
      let track,packet,partial=false;
      if(saved.track)try{
        track={...saved.track,blob:(await read('backing')).slice(0,undefined,'audio/wav'),
          guitar:saved.guitar?(await read('guitar')).slice(0,undefined,'audio/wav'):null};
      }catch{delete saved.track;saved.form.separating=true;partial=true}
      if(saved.ready)try{packet=JSON.parse(await (await read('result')).text())}
      catch{saved.ready=false;partial=true}
      if(entry!==saved||owner!==uid)return;
      previousFile=file;previousBand=track?.blob;
      if(partial)mark();
      notify(partial?'partial':'restored');
      return {file,form:saved.form,track,task:saved.task,packet};
    }catch{
      if(entry===saved){discard();notify('missing')}
    }
  }
  return {
    restore,discard,snapshot,
    get active(){return !!entry},
    get saving(){return saving>0},
    get inProgress(){return !!entry?.task},
    get lesson(){return entry?.lesson},
    rememberLesson(id){if(entry){entry.lesson=id;mark()}},
    progress(task){
      if(!entry)return;
      if(!task||entry.task?.job!==task.job){
        entry.ready=false;
        delete entry.lesson;
        const id=entry.id;
        if(entry.task)transaction('readwrite',s=>s.delete(id+'/result')).catch(()=>{});
      }
      entry.task=task;
      mark();
    },
    async result(job,packet){
      if(entry?.task?.job===job)await put([['result',new Blob([JSON.stringify(packet)])]]);
    },
    flush:()=>queue
  };
}
