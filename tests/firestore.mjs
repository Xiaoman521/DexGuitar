import {createHash} from 'node:crypto';
import {storeBacking,removeBacking} from '../studio/cloud-backing.js';
import {runTransaction,setLogLevel} from 'firebase/firestore/lite';
import {saveRows,releaseQuota} from '../studio/quota.js';
// Targets the two local emulators only. Never runs against a live project.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp} from 'firebase/app';
import {initializeAuth, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser} from 'firebase/auth';
import {getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, deleteDoc,
  getDocs, collection, query, where, limit, serverTimestamp, writeBatch, Bytes} from 'firebase/firestore/lite';

function encoded(duration,value=0){
  const samples=duration*48000,skip=312,size=Math.ceil((samples+skip)/960)*240;
  const bytes=new Uint8Array(size).fill(value),hash=createHash('sha256').update(bytes).digest('hex');
  return {bytes,manifest:{hash,size,samples,skip,codec:'opus-v1',bpm:85,manual:true,click:true,level:.6,offset:-15}};
}

function setup(){
  const app=initializeApp({projectId:'demo-dexguitar',appId:'1:123:web:test',apiKey:'demo-key'},randomUUID());
  const auth=initializeAuth(app);
  connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  const db=getFirestore(app);
  connectFirestoreEmulator(db,'127.0.0.1',8787);
  return {auth,db};
}
setLogLevel('silent'); // Permission failures can otherwise dump whole audio buffers.
const a=setup(),b=setup(),visitor=setup();
const denied=p=>assert.rejects(p,err=>err.code==='permission-denied');
const signup=async c=>(await createUserWithEmailAndPassword(c.auth,randomUUID()+'@example.com',randomUUID())).user;
const owner=await signup(a),guest=await signup(b);
const prefix='users/'+owner.uid+'/lessons',path=prefix+'/'+doc(collection(a.db,prefix)).id;
const ref=doc(a.db,path);
const example={title:'Smoke test',schema:1,created:serverTimestamp(),mode:'browser',count:1,
  bpm:85,tone:'glass',duration:.5,payload:'{}'};
try{
  await denied(setDoc(ref,example));
  await saveRows(a.db,owner.uid,ref.id,[{id:ref.id,value:example}]);
  const dense=doc(collection(a.db,prefix));
  await saveRows(a.db,owner.uid,dense.id,[{id:dense.id,value:{...example,count:360}}]);
  assert.equal((await getDoc(dense)).data().count,360);
  await deleteDoc(dense);
  await denied(setDoc(dense,{...example,count:361}));
  assert.equal((await getDoc(ref)).data().title,example.title);
  await denied(setDoc(doc(a.db,prefix+'/'+randomUUID()),{...example,rawVideo:'forbidden'}));
  await denied(setDoc(doc(a.db,prefix+'/'+randomUUID()),{...example,payload:'!'.repeat(400001)}));
  await denied(setDoc(ref,{...example,title:'mutate'}));
  for(const other of [b,visitor]){
    await denied(getDoc(doc(other.db,path)));
    await denied(getDocs(query(collection(other.db,prefix),limit(12))));
    await denied(setDoc(doc(other.db,prefix+'/'+randomUUID()),example));
    await denied(deleteDoc(doc(other.db,path)));
  }
  console.log('PASS: owner access, account isolation, unauthenticated requests, document constraints');
  const audio=doc(a.db,'users',owner.uid,'limits','audio');
  const segment=doc(ref,'backing','0');
  const {bytes,manifest}=encoded(.5);
  const solo=doc(ref,'guitar','0'),guitar=encoded(.5,1);
  await denied(setDoc(solo,{audio:Bytes.fromUint8Array(bytes)}));
  await assert.rejects(storeBacking(a.db,owner.uid,ref.id,guitar,'guitar'));
  await denied(setDoc(segment,{audio:Bytes.fromUint8Array(bytes)}));
  await denied(setDoc(audio,{bytes:0,at:serverTimestamp(),id:ref.id}));
  for(const type of ['missing','truncated','extra','modified','overcharge']){
    const batch=writeBatch(a.db);
    batch.update(ref,{backing:{...manifest,at:serverTimestamp()},...(type==='modified'?{title:'overwrite'}:{})});
    batch.set(audio,{id:ref.id,at:serverTimestamp(),bytes:manifest.size+(type==='overcharge'?1:0)});
    if(type!=='missing')batch.set(segment,{audio:Bytes.fromUint8Array(type==='truncated'?bytes.slice(1):bytes)});
    if(type==='extra')batch.set(doc(ref,'backing','1'),{audio:Bytes.fromUint8Array(bytes)});
    await denied(batch.commit());
  }
  await storeBacking(a.db,owner.uid,ref.id,{bytes,manifest});
  await storeBacking(a.db,owner.uid,ref.id,{bytes,manifest});
  assert.equal((await getDoc(audio)).get('bytes'),manifest.size);
  assert.equal((await getDoc(ref)).get('backing.hash'),manifest.hash);
  assert.equal((await getDoc(segment)).get('audio').toUint8Array().length,bytes.length);
  for(const other of [b,visitor]){
    await denied(getDoc(doc(other.db,segment.path)));
    await denied(getDoc(doc(other.db,audio.path)));
    await denied(deleteDoc(doc(other.db,segment.path)));
  }
  await denied(getDocs(collection(ref,'backing')));
  await denied(deleteDoc(ref));
  await denied(deleteDoc(segment));
  await denied(setDoc(segment,{audio:Bytes.fromUint8Array(bytes)}));
  for(const failure of ['undercount','short','extra','metadata','missing','retitle']){
    const batch=writeBatch(a.db);
    batch.update(ref,{guitar:{hash:guitar.manifest.hash,at:serverTimestamp(),...(failure==='metadata'?{title:'forbidden'}:{})},
      ...(failure==='retitle'?{title:'overwrite'}:{})});
    batch.set(audio,{id:ref.id,at:serverTimestamp(),bytes:manifest.size*(failure==='undercount'?1:2)});
    if(failure!=='missing')batch.set(solo,{audio:Bytes.fromUint8Array(failure==='short'?guitar.bytes.slice(1):guitar.bytes)});
    if(failure==='extra')batch.set(doc(ref,'guitar','1'),{audio:Bytes.fromUint8Array(guitar.bytes)});
    await denied(batch.commit());
  }
  await assert.rejects(storeBacking(a.db,owner.uid,ref.id,encoded(1),'guitar'));
  await storeBacking(a.db,owner.uid,ref.id,guitar,'guitar');
  await storeBacking(a.db,owner.uid,ref.id,guitar,'guitar');
  await assert.rejects(storeBacking(a.db,owner.uid,ref.id,encoded(.5,2),'guitar'));
  assert.equal((await getDoc(audio)).get('bytes'),2*manifest.size);
  assert.equal((await getDoc(ref)).get('backing.hash'),manifest.hash);
  assert.equal((await getDoc(ref)).get('guitar.hash'),guitar.manifest.hash);
  assert.equal((await getDoc(solo)).get('audio').toUint8Array()[0],1);
  for(const other of [b,visitor]){
    await denied(getDoc(doc(other.db,solo.path)));
    await denied(deleteDoc(doc(other.db,solo.path)));
    await denied(setDoc(doc(other.db,solo.path),{audio:Bytes.fromUint8Array(bytes)}));
  }
  await denied(getDocs(collection(ref,'guitar')));
  await denied(deleteDoc(solo));
  await denied(setDoc(solo,{audio:Bytes.fromUint8Array(bytes)}));
  for(const failure of ['orphan','overcredit']){
    const batch=writeBatch(a.db);
    batch.delete(ref);batch.delete(segment);
    if(failure==='overcredit')batch.delete(solo);
    batch.set(audio,{id:ref.id,bytes:failure==='orphan'?0:manifest.size,at:serverTimestamp()});
    await denied(batch.commit());
  }
  // A five-minute timeline uses eight audio chunks on the first of ten sections.
  const key=doc(collection(a.db,prefix)).id;
  const group=Array.from({length:10},(_,i)=>doc(a.db,prefix+'/song1-'+key+'-300000-1111111111-'+i));
  const song=group[0];
  await saveRows(a.db,owner.uid,key,group.map(section=>({id:section.id,value:{...example,duration:30}})));
  await denied(setDoc(doc(a.db,'users',owner.uid,'grants',song.id),{
    policy:'research-v1',purpose:'guitar-fingering-training-evaluation',granted:serverTimestamp()}));
  const long=encoded(300);
  await storeBacking(a.db,owner.uid,song.id,long);
  await storeBacking(a.db,owner.uid,song.id,encoded(300,1),'guitar');
  assert.equal((await getDoc(audio)).get('bytes'),2*(manifest.size+long.bytes.length));
  assert.equal((await getDoc(doc(song,'backing','3'))).get('audio').toUint8Array().length,long.bytes.length-3*912000);
  for(const row of [song,ref]){
    await runTransaction(a.db,async tx=>{
      await removeBacking(tx,a.db,owner.uid,row);
      for(const section of row===song?group:[row]){
        tx.delete(section);
        if(row===song)tx.delete(doc(a.db,'users',owner.uid,'grants',section.id));
      }
    });
    assert.equal((await getDoc(doc(row,'backing','0'))).exists(),false);
  }
  assert.equal((await getDoc(audio)).get('bytes'),0);
  assert.equal((await getDoc(group[9])).exists(),false);
  await releaseQuota(a.db,owner.uid,group.map(row=>row.id));
  const usage=(await getDoc(doc(a.db,'users',owner.uid,'limits','usage'))).data();
  assert.ok(group.every(row=>!usage.small.includes(row.id)));
  assert.equal((await getDoc(doc(song,'backing','3'))).exists(),false);
  assert.equal((await getDoc(doc(song,'guitar','3'))).exists(),false);
  assert.equal((await getDoc(solo)).exists(),false);
  console.log('PASS: isolated private stems, exact chunk sizes, no double charge, eight-part cleanup');
}finally{
  await deleteUser(owner);
  await deleteUser(guest);
}

// A second simulation exercises the exact Studio publication / revocation methods.
const {community}=await import('../studio/community.js');
const {getDoc:read,updateDoc}=await import('firebase/firestore/lite');
// The emulator's local admin endpoint stands in for trusted owner provisioning.
const mod=setup(),reviewer=await signup(mod);
const project='demo-dexguitar';
const admin=async(url,body,method='POST')=>{
  const reply=await fetch(url,{method,headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.ok(reply.ok,await reply.text());
};
await admin('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:update',
  {localId:reviewer.uid,emailVerified:true});
await reviewer.reload();await reviewer.getIdToken(true);
const role='http://127.0.0.1:8787/v1/projects/'+project+'/databases/(default)/documents/reviewers/'+reviewer.uid;
await admin(role,{fields:{enabled:{booleanValue:true}}},'PATCH');
const R=community(mod.db,reviewer.uid);
assert.equal(await R.canReview(),true);
const uidA=(await signup(a)).uid,uidB=(await signup(b)).uid;
const A=community(a.db,uidA),B=community(b.db,uidB);
await admin('http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:update',
  {localId:uidB,emailVerified:true});
await b.auth.currentUser.reload();await b.auth.currentUser.getIdToken(true);
assert.equal(await B.canReview(),false);
const id=doc(collection(a.db,'community')).id;
const privateRef=doc(a.db,'users',uidA,'lessons',id);
{
  const key=doc(collection(b.db,'community')).id;
  const root=role.split('/reviewers/')[0];
  const block='performances/'+key+'/assets/video-0',ref=doc(b.db,block);
  await admin(root+'/'+block,{fields:{media:{bytesValue:'AQI='}}},'PATCH');
  const listing=async (official,clip)=>admin(root+'/community/'+key,
    {fields:{official:{booleanValue:official},clip:{booleanValue:clip}}},'PATCH');
  await denied(getDoc(ref));
  await listing(false,true);await denied(getDoc(ref));
  await listing(true,false);await denied(getDoc(ref));
  await listing(true,true);
  assert.deepEqual((await getDoc(ref)).get('media').toUint8Array(),Uint8Array.of(1,2));
  await denied(getDoc(doc(visitor.db,block)));
  await denied(getDocs(ref.parent));
  await denied(getDoc(doc(ref.parent,'unknown-0')));
  await denied(setDoc(ref,{media:Bytes.fromUint8Array(Uint8Array.of(5))}));
  await denied(setDoc(doc(ref.parent,'video-1'),{media:Bytes.fromUint8Array(Uint8Array.of(5))}));
  await denied(deleteDoc(ref));
  await admin(root+'/community/'+key,undefined,'DELETE');
  await denied(getDoc(ref));
  await admin(root+'/'+block,undefined,'DELETE');
  console.log('PASS: long official recordings require a published video and an authenticated reader');
}

const sample={
  mode:'browser',score:{title:'personal'},keywords:['民谣'],
  lesson:{title:'Private title',duration:1,tone:'glass',bpm:85,checks:null,events:[
    {time:0,onset:0,end:.7,fret:3,string:1,midi:67,finger:1,technique:'pick',stroke:'down',vibrato:false}]},
  sound:{length:1,bpm:85,pickup:1,events:[{pitch:67,s:1,f:3,start:0,end:.7,deflection:0,slide:null,vibrato:null,muted:false,pick:true,stroke:-1,glide:false}],fx:{off:false,params:[8,72,75,19,66]}}};
const form={title:'岸边练习',alias:'Cloud',tags:['摇滚乐','Guitar']};
try{
  await denied(A.consent(id,true));
  await saveRows(a.db,uidA,id,[{id,value:example}]);
  assert.deepEqual(await A.status(id),{state:'private',reason:'',granted:false});
  await storeBacking(a.db,uidA,id,encoded(.5));
  const audioRef=doc(privateRef,'backing','0'),soloRef=doc(privateRef,'guitar','0');
  await storeBacking(a.db,uidA,id,encoded(.5,1),'guitar');
  await denied(read(doc(mod.db,soloRef.path)));
  await A.consent(id,true);
  await denied(read(doc(mod.db,audioRef.path)));
  await denied(read(doc(b.db,'users',uidA,'grants',id)));
  assert.equal((await read(doc(b.db,'community',id))).exists(),false);
  await denied(deleteDoc(privateRef));
  await denied(setDoc(doc(a.db,'reviewers',uidA),{enabled:true}));
  await denied(setDoc(doc(mod.db,'reviewers',uidB),{enabled:true}));
  await denied(getDoc(doc(mod.db,'users',uidA,'lessons',id)));
  await A.submit(id,sample,form);
  assert.equal((await A.status(id)).state,'pending');
  const mine=async()=> (await A.mine()).items.find(i=>i.id===id);
  const pending=await mine();
  assert.equal(pending.state,'pending');
  const original=await A.summary(pending);
  assert.equal(original.title,form.title);
  assert.equal(original.alias,form.alias);
  assert.deepEqual((await B.mine()).items,[]);
  await denied(getDocs(query(collection(a.db,'owners'),limit(20))));
  await denied(getDocs(query(collection(b.db,'owners'),where('uid','==',uidA),limit(20))));
  await denied(getDocs(query(collection(mod.db,'owners'),where('uid','==',uidA),limit(20))));
  await denied(getDocs(query(collection(visitor.db,'owners'),where('uid','==',uidA),limit(20))));
  await denied(getDocs(query(collection(a.db,'owners'),where('uid','==',uidA),limit(21))));
  await denied(getDocs(query(collection(a.db,'owners'),where('uid','==',uidA))));
  await denied(B.summary(pending));
  await denied(A.queue());await denied(B.queue());
  const entry=async()=>{const e=(await R.queue()).items.find(x=>x.id===id);assert.ok(e);return e};
  const first=await entry();
  await denied(A.decide(first,true));await denied(B.decide(first,false));
  await denied(updateDoc(doc(a.db,'owners',id),{state:'approved'}));
  await denied(setDoc(doc(a.db,'community',id),{...form,created:serverTimestamp()}));
  await denied(updateDoc(doc(a.db,'submissions',id),{title:'edited'}));
  await denied(setDoc(doc(a.db,'clips',id),{mime:'video/mp4',media:Bytes.fromUint8Array(Uint8Array.of(1))}));
  await assert.rejects(A.submit(id,sample,form),/already saved|permission/i);
  assert.equal(await B.lookup(id),null);
  assert.ok(!(await B.list('Cloud')).items.some(x=>x.id===id));
  await denied(B.open(id));
  await denied(read(doc(visitor.db,'submissions',id)));
  await denied(read(doc(b.db,'submissions',id)));
  await denied(read(doc(b.db,'performances',id)));
  assert.equal((await R.preview(first)).meta.title,form.title);
  await A.remove(id,false,'pending',original.version);
  assert.ok((await read(audioRef)).exists());
  assert.ok((await read(soloRef)).exists());
  assert.equal(await mine(),undefined);
  assert.equal((await A.status(id)).granted,true);
  assert.equal((await A.status(id)).state,'private');
  await A.submit(id,sample,form);
  await assert.rejects(A.remove(id,false,'pending',original.version),/Status changed/);
  await assert.rejects(R.decide(first,true),/changed/);
  const second=await entry();
  const bad=writeBatch(mod.db);
  bad.set(doc(mod.db,'community',id),{...(await read(doc(mod.db,'submissions',id))).data(),title:'Edited',created:serverTimestamp()});
  bad.update(doc(mod.db,'owners',id),{state:'approved',reviewed:serverTimestamp()});
  bad.delete(doc(mod.db,'submissions',id));
  await denied(bad.commit());
  await R.decide(second,true);
  assert.equal((await mine()).state,'approved');
  const published=await A.summary(await mine());
  assert.equal(published.title,form.title);
  assert.ok(!('payload' in published||'uid' in published));
  await assert.rejects(A.remove(id,false,'pending'),/Status changed/);
  await assert.rejects(R.decide(second,false),/changed/);
  console.log('PASS: private review queue, no direct posts, immutable decisions, withdrawals and stale reviews');
  assert.deepEqual(await A.status(id),{state:'approved',reason:'',granted:true});
  await denied(B.submit(id,sample,form));
  await denied(B.remove(id));
  await denied(getDoc(doc(b.db,'owners',id)));
  await denied(getDoc(doc(visitor.db,'community',id)));
  await denied(getDoc(doc(b.db,'clips',id)));
  await denied(deleteDoc(doc(a.db,'community',id)));
  await denied(deleteDoc(doc(a.db,'owners',id)));
  for(const word of ['练习','摇滚','Guitar','guit','cloud','Glass clean','玻璃清音','']){
    assert.ok((await B.list(word)).items.some(x=>x.id===id));
  }
  const preview=await B.lookup(id);
  assert.equal(preview.tone,'glass');assert.ok(preview.created>0);
  assert.equal(preview.clip,false);
  assert.equal(preview.cover,'');assert.equal(preview.official,false);
  assert.ok(!('payload' in preview)&&!('uid' in preview));
  const result=await B.open(id);
  assert.equal(result.meta.title,form.title);
  assert.ok(!JSON.stringify(result).includes('Private title')&&!result.result.score);
  await A.remove(id,false,'approved',published.version);
  assert.equal(await mine(),undefined);
  assert.equal(await B.lookup(id),null);
  assert.deepEqual(await A.status(id),{state:'private',reason:'',granted:true});
  await denied(getDoc(doc(b.db,'performances',id)));
  await A.consent(id,false);
  const jpeg=Uint8Array.of(255,216,7,255,217),cover=Bytes.fromUint8Array(jpeg);
  const rawPublish=async (extra,legacy=false)=>{
    const batch=writeBatch(a.db);
    const post={...form,terms:[],created:serverTimestamp(),bpm:85,duration:1,count:1,clip:true,...extra};
    batch.set(doc(a.db,'owners',id),legacy?{uid:uidA}:{uid:uidA,state:'pending'});
    batch.set(doc(a.db,legacy?'community':'submissions',id),post);
    batch.set(doc(a.db,'performances',id),{payload:'{}'});
    if(post.clip)batch.set(doc(a.db,'clips',id),{mime:'video/mp4',media:Bytes.fromUint8Array(Uint8Array.of(1))});
    return batch.commit();
  };
  await denied(rawPublish({cover,clip:false}));
  await denied(rawPublish({cover:'https://example.com/cover.jpg'}));
  await denied(rawPublish({cover:Bytes.fromUint8Array(new Uint8Array(49153))}));
  await denied(rawPublish({cover,official:true}));
  await denied(rawPublish({},true));
  await A.submit(id,sample,{...form,clip:{mime:'video/mp4',bytes:Uint8Array.of(7)}});
  await R.decide(await entry(),true);
  assert.equal((await B.lookup(id)).cover,'');
  await A.remove(id);
  await A.submit(id,sample,{...form,clip:{mime:'video/webm',bytes:Uint8Array.of(1,2,3),cover:jpeg}});
  const withClip=await entry();
  await denied(B.clip(id));
  await denied(read(doc(visitor.db,'clips',id)));
  assert.deepEqual((await R.preview(withClip)).reference.bytes,Uint8Array.of(1,2,3));
  await R.decide(withClip,false,'Please trim the intro.');
  const returned=await mine();
  assert.equal(returned.state,'rejected');
  assert.equal(returned.reason,'Please trim the intro.');
  assert.equal((await A.summary(returned)).title,example.title);
  await denied(read(doc(b.db,'owners',id)));
  await denied(read(doc(b.db,'users',uidA,'lessons',id)));
  assert.deepEqual((await B.mine()).items,[]);
  assert.deepEqual(await A.status(id),{state:'rejected',reason:'Please trim the intro.',granted:false});
  assert.equal((await read(privateRef)).exists(),true);
  assert.equal((await read(doc(mod.db,'submissions',id))).exists(),false);
  assert.equal(await B.lookup(id),null);
  await denied(B.clip(id));
  await A.submit(id,sample,{...form,clip:{mime:'video/webm',bytes:Uint8Array.of(1,2,3),cover:jpeg}});
  const revised=await entry();
  assert.equal((await mine()).reason,'');
  console.log('PASS: author-only listings, state filters, stale withdrawals and returned feedback');
  await assert.rejects(R.decide(withClip,true),/changed/);
  await R.decide(revised,true);
  console.log('PASS: rejection removes media, private reason and resubmission require fresh approval');
  const card=await B.lookup(id);
  assert.equal(card.clip,true);assert.equal(card.official,false);
  assert.equal(card.cover,'data:image/jpeg;base64,'+cover.toBase64());
  assert.equal((await B.list('Cloud')).items.find(x=>x.id===id).cover,card.cover);
  await denied(getDoc(doc(visitor.db,'community',id)));
  console.log('PASS: cover limits, authenticated thumbnails, legacy videos and reserved official flag');
  assert.deepEqual((await B.clip(id)).bytes,Uint8Array.of(1,2,3));
  assert.deepEqual(await A.status(id),{state:'approved',reason:'',granted:false});
  await A.consent(id,true);
  assert.ok((await read(audioRef)).exists());
  assert.ok((await read(soloRef)).exists());
  await A.remove(id,true);
  assert.equal((await read(audioRef)).exists(),false);
  assert.equal((await read(soloRef)).exists(),false);
  assert.equal((await read(privateRef)).exists(),false);
  assert.deepEqual(await A.status(id),{state:'private',reason:'',granted:false});
  assert.equal((await read(doc(b.db,'community',id))).exists(),false);
  await denied(getDoc(doc(b.db,'clips',id)));
  console.log('PASS: grants, publication, keyword search, clip access, retraction and atomic removal');
  // Two concurrent saves compete for the last daily slot. A rejected write
  // leaves both the quota ledger and the multi-section lesson unchanged.
  const quotaRef=doc(a.db,'users',uidA,'limits','usage');
  const quotaURL='http://127.0.0.1:8787/v1/projects/'+project+'/databases/(default)/documents/'+quotaRef.path;
  const patchQuota=(field,value)=>admin(quotaURL+'?updateMask.fieldPaths='+field,{fields:{[field]:value}},'PATCH');
  await patchQuota('saves',{integerValue:'29'});
  const single=()=>doc(collection(a.db,'users',uidA,'lessons')).id;
  const save=key=>saveRows(a.db,uidA,key,[{id:key,value:example}]);
  const results=await Promise.allSettled([save(single()),save(single())]);
  assert.equal(results.filter(r=>r.status==='fulfilled').length,1);
  assert.match(results.find(r=>r.status==='rejected').reason.message,/Daily cloud save/);
  assert.equal((await read(quotaRef)).get('saves'),30);
  await denied(updateDoc(quotaRef,{saves:0}));
  await denied(deleteDoc(quotaRef));
  await patchQuota('time',{timestampValue:'2000-01-01T00:00:00Z'});
  const song=single(),rows=[0,1].map(i=>({id:'song1-'+song+'-60000-11-'+i,value:example}));
  await saveRows(a.db,uidA,song,rows);
  await saveRows(a.db,uidA,song,rows);
  assert.equal((await read(quotaRef)).get('saves'),1);
  assert.equal((await read(quotaRef)).get('posts'),0);
  const denseKey=single(),group=Array.from({length:25},(_,i)=>({
    id:'song2-'+denseKey+'-'+Array(25).fill('1000').join('_')+'-'+i,value:example}));
  await saveRows(a.db,uidA,denseKey,group);
  const brokenKey=single(),broken=[0,1].map(i=>({
    id:'song1-'+brokenKey+'-60000-11-'+i,value:{...example,count:i?361:1}}));
  await denied(saveRows(a.db,uidA,brokenKey,broken));
  assert.equal((await read(doc(a.db,'users',uidA,'lessons',broken[0].id))).exists(),false);
  const snapshot=(await read(quotaRef)).data();
  assert.equal(snapshot.saves,2);
  await denied(updateDoc(quotaRef,{kind:'small',root:rows[0].id,action:'release',
    small:snapshot.small.filter(id=>id!==rows[0].id)}));
  const legacyIDs=Array.from({length:64},single);
  await patchQuota('wide',{arrayValue:{values:legacyIDs.map(stringValue=>({stringValue}))}});
  await assert.rejects(storeBacking(a.db,uidA,rows[0].id,encoded(.5)),err=>err.full===true);
  const attempt=single();
  await denied(setDoc(quotaRef,{...snapshot,wide:legacyIDs,kind:'small',action:'add',root:attempt,
    small:[...snapshot.small,attempt],saves:3,time:serverTimestamp()}));
  // Old documents have been deleted outside Studio. The next save can reclaim
  // their reservations after verifying absence, even if cleanup was interrupted.
  await save(attempt);
  assert.equal((await read(quotaRef)).get('wide').length,0);
  assert.equal((await read(quotaRef)).get('saves'),3);
  console.log('PASS: concurrent daily boundary, UTC reset, song atomicity, storage ceiling and reclamation');
  // The second author is a verified, ordinary member. Cross a query boundary.
  const keys=Array.from({length:21},()=>doc(collection(b.db,'users',uidB,'lessons')));
  for(const key of keys)await saveRows(b.db,uidB,key.id,[{id:key.id,value:example}]);
  // Model historical submissions from prior UTC days so pagination still crosses 20.
  const usageURL='http://127.0.0.1:8787/v1/projects/'+project+'/databases/(default)/documents/users/'+uidB+'/limits/usage';
  async function advanceDay(){
    await admin(usageURL+'?updateMask.fieldPaths=time',{fields:{time:{timestampValue:'2000-01-01T00:00:00Z'}}},'PATCH');
  }
  for(const [i,key] of keys.entries()){
    if(i && i%5===0){
      await assert.rejects(B.submit(key.id,sample,form),/Daily submission limit/);
      await advanceDay();
    }
    await B.submit(key.id,sample,form);
  }
  const page1=await B.mine(),page2=await B.mine(page1.more);
  assert.equal(page1.items.length,20);
  assert.equal(page2.items.length,1);
  assert.equal(page2.more,null);
  assert.deepEqual(new Set([...page1.items,...page2.items].map(item=>item.id)),new Set(keys.map(key=>key.id)));
  assert.equal((await B.summary(page2.items[0])).title,form.title);
  assert.deepEqual((await A.mine()).items,[]);
  for(const key of keys)await B.remove(key.id,true);
  console.log('PASS: paginated listings include all 21 submissions for the verified author only');
}finally{
  await admin(role,undefined,'DELETE');await deleteUser(reviewer);
  await deleteUser(a.auth.currentUser);await deleteUser(b.auth.currentUser);
}
