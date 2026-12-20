import {readOfficial} from './official.js';
import {removeBacking} from './cloud-backing.js';
import {meteredWrite,releaseQuota} from './quota.js';
import {collection,doc,getDocs,getDoc,query,orderBy,where,limit,startAfter,serverTimestamp,Bytes,
  deleteDoc,setDoc,runTransaction} from 'firebase/firestore/lite';
import {keywords,normalizeTerm,publicPerformance,checkPerformance,validId} from './exchange.js';
import {isCover,coverUrl} from './cover.js';
import {indexedTone,postTerms} from './catalog.js';

export const clipLimit=900*1024;
export const termsVersion='research-v1';
const requireValid=value=>{if(!value)throw new Error('Invalid community lesson.')};
function clean(s,length){
  requireValid(typeof s==='string'&&s.trim().length>0&&s.length<=length&&!/[\p{C}<>@]/u.test(s));
  return s.trim();
}

// Optional, bounded, human-labelled chapters for a project-managed performance.
// Old posts and imperfect annotations still work with the automatic phrase map.
export function readShowcase(data,duration){
  try{
    requireValid(Array.isArray(data.segments)&&data.segments.length>0&&data.segments.length<=64);
    let next=0;
    const segments=data.segments.map(({start,end,title,chord,guide})=>{
      requireValid(start===next&&Number.isFinite(end)&&end>start&&end<=duration);
      next=end;
      return {start,end,title:clean(title,64),chord:clean(chord,32),guide:clean(guide,300)};
    });
    requireValid(next===duration);
    return {credit:clean(data.credit,80),segments};
  }catch{return null}
}

// Only curated videos may ship prepared audio. Older demos have backing only.
export function readBacking(meta,track){
  if(!meta.official||!meta.clip||track?.mime!=='audio/mpeg'||
     !Number.isInteger(track.offsetMs)||Math.abs(track.offsetMs)>2000)return null;
  const stem=value=>{
    if(!(value instanceof Bytes))return null;
    const data=value.toUint8Array();
    return data.length&&data.length<=700*1024?data:null;
  };
  const bytes=stem(track.media);
  return bytes?{bytes,guitar:stem(track.guitar),offsetMs:track.offsetMs}:null;
}

export function community(db,uid){
  const item=id=>{
    requireValid(validId(id));
    return {lesson:doc(db,'users',uid,'lessons',id),grant:doc(db,'users',uid,'grants',id),
      owner:doc(db,'owners',id),pending:doc(db,'submissions',id),post:doc(db,'community',id),body:doc(db,'performances',id),clip:doc(db,'clips',id)};
  };
  async function status(id){
    const ref=item(id);
    const [owner,grant]=await Promise.all([getDoc(ref.owner),getDoc(ref.grant)]);
    const data=owner.data();
    const state=data?.state??(owner.exists()?'approved':'private');
    return {state,reason:data?.reason||'',granted:grant.data()?.policy===termsVersion};
  }
  async function consent(id,on){
    const {grant}=item(id);
    if(on)await setDoc(grant,{policy:termsVersion,purpose:'guitar-fingering-training-evaluation',granted:serverTimestamp()});
    else await deleteDoc(grant);
  }
  async function submit(id,data,form){
    const ref=item(id);
    let clipData;
    const title=clean(form.title,80),alias=clean(form.alias,32),tags=keywords(form.tags);
    const payload=publicPerformance(data,title);
    requireValid(new TextEncoder().encode(payload).length<=400000);
    const {bpm,duration,events}=data.lesson;
    const post={title,alias,tags,terms:postTerms(title,alias,tags,data.lesson.tone,data.lesson.instrument),created:serverTimestamp(),bpm,duration,count:events.length,clip:!!form.clip};
    if(form.clip){
      const {mime,bytes,cover}=form.clip;
      if(cover){
        requireValid(isCover(cover));
        post.cover=Bytes.fromUint8Array(cover);
      }
      requireValid(['video/webm','video/mp4'].includes(mime)&&bytes.length<=clipLimit);
      clipData={mime,media:Bytes.fromUint8Array(bytes)};
    }
    await meteredWrite(db,uid,id,'post',[id],tx=>{
      if(clipData)tx.set(ref.clip,clipData);
      tx.set(ref.owner,{uid,state:'pending'});tx.set(ref.pending,post);tx.set(ref.body,{payload});
    });
  }
  async function remove(id,removePrivate=false,expected,version){
    const ref=item(id);
    await runTransaction(db,async tx=>{
      const binding=await tx.get(ref.owner);
      const state=binding.data()?.state??(binding.exists()?'approved':'private');
      if(expected&&state!==expected)throw Error('Status changed. Reopen sharing to see the latest decision.');
      if(removePrivate)await removeBacking(tx,db,uid,ref.lesson);
      if(binding.exists()){
        if(state!=='rejected'){
          const listing=state==='pending'?ref.pending:ref.post;
          // A different submission can now have the same lesson ID and state.
          if(version&&!(await tx.get(listing)).get('created')?.isEqual(version))
            throw Error('Status changed. Reopen sharing to see the latest decision.');
          tx.delete(ref.clip);tx.delete(ref.body);tx.delete(listing);
        }
        tx.delete(ref.owner);
      }
      if(removePrivate){tx.delete(ref.grant);tx.delete(ref.lesson)}
    });
    await releaseQuota(db,uid,[id],true);
    if(removePrivate)await releaseQuota(db,uid,[id]);
  }
  // Read only this account's small ownership records for the status filters.
  // Legacy publications have no explicit state. They are still manageable.
  async function mine(cursor){
    const args=[where('uid','==',uid),limit(20)];
    if(cursor)args.push(startAfter(cursor));
    const result=await getDocs(query(collection(db,'owners'),...args));
    const items=result.docs.filter(row=>validId(row.id)).map(row=>({
      id:row.id,state:row.get('state')||'approved',reason:row.get('reason')||'',
      reviewed:row.get('reviewed')?.toMillis()||0
    }));
    return {items,more:result.size===20?result.docs.at(-1):null};
  }
  async function summary({id,state,reviewed}){
    const ref=item(id);
    // Review copies are deleted on rejection. Only the private title remains.
    const target=state==='pending'?ref.pending:state==='approved'?ref.post:ref.lesson;
    const snapshot=await getDoc(target);
    if(!snapshot.exists())throw Error('Status changed. Reopen sharing to see the latest decision.');
    const {title,bpm,duration,created}=snapshot.data();
    if(state==='rejected')return {title,bpm,duration,created:reviewed};
    try{return {...metadata(snapshot),version:created}}
    catch{return {title,bpm,duration,version:created,created:created?.toMillis()||0}}
  }
  function metadata(snapshot){
    const d=snapshot.data();
    requireValid(d&&validId(snapshot.id));
    const tags=keywords(d.tags);
    // Only project-managed examples can have the official flag. A member
    // cannot assert it via their alias, title, tags, or a normal post write.
    const cover=d.clip===true&&d.cover instanceof Bytes?coverUrl(d.cover.toUint8Array()):'';
    return {id:snapshot.id,cover,official:d.official===true,title:clean(d.title,80),alias:clean(d.alias,32),tags,
      instrument:['acoustic','electric'].find(k=>d.terms?.includes('instrument:'+k))||'',
      created:d.created?.toMillis()||0,tone:indexedTone(d.terms),bpm:d.bpm,duration:d.duration,count:d.count,clip:d.clip===true};
  }
  async function list(term,cursor){
    const key=normalizeTerm(term).slice(0,80);
    const args=[key?where('terms','array-contains',key):orderBy('created','desc'),limit(12)];
    if(cursor)args.push(startAfter(cursor));
    const snapshots=await getDocs(query(collection(db,'community'),...args));
    const items=[];
    for(const snapshot of snapshots.docs){
      try{items.push(metadata(snapshot))}catch{/* One invalid publication cannot hide the rest. */}
    }
    return {items,more:snapshots.size===12?snapshots.docs.at(-1):null};
  }
  async function lookup(id){
    const post=await getDoc(item(id).post);
    return post.exists()?metadata(post):null;
  }
  async function open(id,progress){
    const ref=item(id);
    const [post,body]=await Promise.all([getDoc(ref.post),getDoc(ref.body)]);
    const bundle=body.get('bundle');
    if(bundle){
      const meta=metadata(post);
      const {result,reference,backing}=await readOfficial(meta,bundle,async key=>{
        const bytes=(await getDoc(doc(ref.body,'assets',key))).get('media');
        requireValid(bytes instanceof Bytes);
        return bytes.toUint8Array();
      },progress);
      meta.showcase=readShowcase(body.get('showcase'),result.lesson.duration);
      return {meta,result,reference,backing};
    }
    return decode(post,body);
  }
  function decode(post,body){
    const meta=metadata(post);
    const contents=body.data();
    const raw=JSON.parse(contents.payload);
    const result=checkPerformance({mode:raw.mode,lesson:raw.lesson,sound:raw.sound,replay:raw.replay,...(raw.review?{review:raw.review}:{})});
    requireValid(result.lesson.title===meta.title);
    if(meta.official&&contents.showcase)meta.showcase=readShowcase(contents.showcase,result.lesson.duration);
    const backing=readBacking(meta,contents.backing);
    return backing?{meta,result,backing}:{meta,result};
  }
  async function clip(id){
    const data=(await getDoc(item(id).clip)).data();
    const bytes=data.media.toUint8Array();
    requireValid(bytes.length<=clipLimit&&['video/mp4','video/webm'].includes(data.mime));
    return {mime:data.mime,bytes};
  }
  async function canReview(){
    const role=await getDoc(doc(db,'reviewers',uid));
    return role.data()?.enabled===true;
  }
  async function queue(cursor){
    const args=[orderBy('created','asc'),limit(12)];
    if(cursor)args.push(startAfter(cursor));
    const result=await getDocs(query(collection(db,'submissions'),...args));
    const items=result.docs.map(row=>{
      const submitted=row.get('created');
      try{return {...metadata(row),submitted}}
      catch{return {id:row.id,submitted,invalid:true,tags:[],title:row.id,alias:''}}
    });
    return {items,more:result.size===12?result.docs.at(-1):null};
  }
  function verifyVersion(snap,entry){
    if(!snap.exists()||!snap.get('created')?.isEqual(entry.submitted))
      throw Error('This submission has changed. Refresh the queue.');
  }
  async function preview(entry){
    const ref=item(entry.id);
    const [pending,body]=await Promise.all([getDoc(ref.pending),getDoc(ref.body)]);
    verifyVersion(pending,entry);
    const result=decode(pending,body);
    const reference=result.meta.clip?await clip(entry.id):null;
    return {...result,reference};
  }
  async function decide(entry,approve,comment=''){
    requireValid(typeof approve==='boolean'&&(!approve||!entry.invalid));
    const ref=item(entry.id),reason=comment.trim();
    requireValid(reason.length<=240);
    // Checking the server timestamp also prevents approval of a withdrawn
    // and resubmitted lesson under the same ID from a stale preview.
    await runTransaction(db,async transaction=>{
      const snap=await transaction.get(ref.pending);
      verifyVersion(snap,entry);
      if(approve){
        metadata(snap);
        transaction.set(ref.post,{...snap.data(),created:serverTimestamp()});
        transaction.update(ref.owner,{state:'approved',reviewed:serverTimestamp()});
      }else{
        transaction.delete(ref.body);
        if(snap.get('clip'))transaction.delete(ref.clip);
        transaction.update(ref.owner,{state:'rejected',reviewed:serverTimestamp(),reason});
      }
      transaction.delete(ref.pending);
    });
  }
  return {status,consent,submit,remove,mine,summary,list,lookup,open,clip,canReview,queue,preview,decide};
}
