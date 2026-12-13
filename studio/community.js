import {collection,doc,getDocs,getDoc,query,orderBy,where,limit,startAfter,serverTimestamp,Bytes,
  writeBatch,deleteDoc,setDoc} from 'firebase/firestore/lite';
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

export function community(db,uid){
  const item=id=>{
    requireValid(validId(id));
    return {lesson:doc(db,'users',uid,'lessons',id),grant:doc(db,'users',uid,'grants',id),
      owner:doc(db,'owners',id),post:doc(db,'community',id),body:doc(db,'performances',id),clip:doc(db,'clips',id)};
  };
  async function status(id){
    const ref=item(id);
    const [owner,grant]=await Promise.all([getDoc(ref.owner),getDoc(ref.grant)]);
    return {published:owner.exists(),granted:grant.data()?.policy===termsVersion};
  }
  async function consent(id,on){
    const {grant}=item(id);
    if(on)await setDoc(grant,{policy:termsVersion,purpose:'guitar-fingering-training-evaluation',granted:serverTimestamp()});
    else await deleteDoc(grant);
  }
  async function publish(id,data,form){
    const ref=item(id),batch=writeBatch(db);
    const title=clean(form.title,80),alias=clean(form.alias,32),tags=keywords(form.tags);
    const payload=publicPerformance(data,title);
    requireValid(new TextEncoder().encode(payload).length<=400000);
    const {bpm,duration,events}=data.lesson;
    const post={title,alias,tags,terms:postTerms(title,alias,tags,data.lesson.tone),created:serverTimestamp(),bpm,duration,count:events.length,clip:!!form.clip};
    if(form.clip){
      const {mime,bytes,cover}=form.clip;
      if(cover){
        requireValid(isCover(cover));
        post.cover=Bytes.fromUint8Array(cover);
      }
      requireValid(['video/webm','video/mp4'].includes(mime)&&bytes.length<=clipLimit);
      batch.set(ref.clip,{mime,media:Bytes.fromUint8Array(bytes)});
    }
    batch.set(ref.owner,{uid});batch.set(ref.post,post);batch.set(ref.body,{payload});
    await batch.commit();
  }
  async function remove(id,removePrivate=false){
    const ref=item(id),batch=writeBatch(db);
    if(!removePrivate||(await getDoc(ref.owner)).exists()){
      // Removing a missing clip is allowed in this owner's atomic retraction.
      for(const key of ['clip','body','post','owner'])batch.delete(ref[key]);
    }
    if(removePrivate){batch.delete(ref.grant);batch.delete(ref.lesson)}
    await batch.commit();
  }
  function metadata(snapshot){
    const d=snapshot.data();
    requireValid(d&&validId(snapshot.id));
    const tags=keywords(d.tags);
    // Only project-managed examples can have the official flag. A member
    // cannot assert it via their alias, title, tags, or a normal post write.
    const cover=d.clip===true&&d.cover instanceof Bytes?coverUrl(d.cover.toUint8Array()):'';
    return {id:snapshot.id,cover,official:d.official===true,title:clean(d.title,80),alias:clean(d.alias,32),tags,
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
  async function open(id){
    const ref=item(id);
    const [post,body]=await Promise.all([getDoc(ref.post),getDoc(ref.body)]);
    const meta=metadata(post);
    const contents=body.data();
    const raw=JSON.parse(contents.payload);
    const result=checkPerformance({mode:raw.mode,lesson:raw.lesson,sound:raw.sound,replay:raw.replay,...(raw.review?{review:raw.review}:{})});
    requireValid(result.lesson.title===meta.title);
    if(meta.official&&contents.showcase)meta.showcase=readShowcase(contents.showcase,result.lesson.duration);
    const track=contents.backing;
    if(meta.official&&meta.clip&&track?.mime==='audio/mpeg'&&track.media instanceof Bytes&&
       Number.isInteger(track.offsetMs)&&Math.abs(track.offsetMs)<=2000){
      const bytes=track.media.toUint8Array();
      if(bytes.length>0&&bytes.length<=700*1024)return {meta,result,backing:{bytes,offsetMs:track.offsetMs}};
    }
    return {meta,result};
  }
  async function clip(id){
    const data=(await getDoc(item(id).clip)).data();
    const bytes=data.media.toUint8Array();
    requireValid(bytes.length<=clipLimit&&['video/mp4','video/webm'].includes(data.mime));
    return {mime:data.mime,bytes};
  }
  return {status,consent,publish,remove,list,lookup,open,clip};
}
