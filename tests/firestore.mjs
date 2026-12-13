// Targets the two local emulators only. Never runs against a live project.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp} from 'firebase/app';
import {initializeAuth, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser} from 'firebase/auth';
import {getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, deleteDoc,
  getDocs, collection, query, limit, serverTimestamp, writeBatch, Bytes} from 'firebase/firestore/lite';

function setup(){
  const app=initializeApp({projectId:'demo-dexguitar',appId:'1:123:web:test',apiKey:'demo-key'},randomUUID());
  const auth=initializeAuth(app);
  connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
  const db=getFirestore(app);
  connectFirestoreEmulator(db,'127.0.0.1',8787);
  return {auth,db};
}
const a=setup(),b=setup(),visitor=setup();
const denied=p=>assert.rejects(p,err=>err.code==='permission-denied');
const signup=async c=>(await createUserWithEmailAndPassword(c.auth,randomUUID()+'@example.com',randomUUID())).user;
const owner=await signup(a),guest=await signup(b);
const prefix='users/'+owner.uid+'/lessons',path=prefix+'/'+randomUUID();
const ref=doc(a.db,path);
const example={title:'Smoke test',schema:1,created:serverTimestamp(),mode:'browser',count:1,
  bpm:85,tone:'glass',duration:.5,payload:'{}'};
try{
  await setDoc(ref,example);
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
}finally{
  await deleteDoc(ref);
  await deleteUser(owner);
  await deleteUser(guest);
}

// A second simulation exercises the exact Studio publication / revocation methods.
const {community}=await import('../studio/community.js');
const {getDoc:read}=await import('firebase/firestore/lite');
const uidA=(await signup(a)).uid,uidB=(await signup(b)).uid;
const A=community(a.db,uidA),B=community(b.db,uidB);
const id=doc(collection(a.db,'community')).id;
const privateRef=doc(a.db,'users',uidA,'lessons',id);
const sample={
  mode:'browser',score:{title:'personal'},keywords:['民谣'],
  lesson:{title:'Private title',duration:1,tone:'glass',bpm:85,checks:null,events:[
    {time:0,onset:0,end:.7,fret:3,string:1,midi:67,finger:1,technique:'pick',stroke:'down',vibrato:false}]},
  sound:{length:1,bpm:85,pickup:1,events:[{pitch:67,s:1,f:3,start:0,end:.7,deflection:0,slide:null,vibrato:null,muted:false,pick:true,stroke:-1,glide:false}],fx:{off:false,params:[8,72,75,19,66]}}};
const form={title:'岸边练习',alias:'Cloud',tags:['摇滚乐','Guitar']};
try{
  await denied(A.consent(id,true));
  await setDoc(privateRef,{...example,created:serverTimestamp()});
  assert.deepEqual(await A.status(id),{published:false,granted:false});
  await A.consent(id,true);
  await denied(read(doc(b.db,'users',uidA,'grants',id)));
  assert.equal((await read(doc(b.db,'community',id))).exists(),false);
  await denied(deleteDoc(privateRef));
  await A.publish(id,sample,form);
  assert.deepEqual(await A.status(id),{published:true,granted:true});
  await denied(B.publish(id,sample,form));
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
  await A.remove(id);
  assert.equal(await B.lookup(id),null);
  assert.deepEqual(await A.status(id),{published:false,granted:true});
  await denied(getDoc(doc(b.db,'performances',id)));
  await A.consent(id,false);
  const jpeg=Uint8Array.of(255,216,7,255,217),cover=Bytes.fromUint8Array(jpeg);
  const rawPublish=async extra=>{
    const batch=writeBatch(a.db);
    const post={...form,terms:[],created:serverTimestamp(),bpm:85,duration:1,count:1,clip:true,...extra};
    batch.set(doc(a.db,'owners',id),{uid:uidA});
    batch.set(doc(a.db,'community',id),post);
    batch.set(doc(a.db,'performances',id),{payload:'{}'});
    if(post.clip)batch.set(doc(a.db,'clips',id),{mime:'video/mp4',media:Bytes.fromUint8Array(Uint8Array.of(1))});
    return batch.commit();
  };
  await denied(rawPublish({cover,clip:false}));
  await denied(rawPublish({cover:'https://example.com/cover.jpg'}));
  await denied(rawPublish({cover:Bytes.fromUint8Array(new Uint8Array(49153))}));
  await denied(rawPublish({cover,official:true}));
  // Legacy clips without covers remain valid.
  await rawPublish({});
  assert.equal((await B.lookup(id)).cover,'');
  await A.remove(id);
  await A.publish(id,sample,{...form,clip:{mime:'video/webm',bytes:Uint8Array.of(1,2,3),cover:jpeg}});
  const card=await B.lookup(id);
  assert.equal(card.clip,true);assert.equal(card.official,false);
  assert.equal(card.cover,'data:image/jpeg;base64,'+cover.toBase64());
  assert.equal((await B.list('Cloud')).items.find(x=>x.id===id).cover,card.cover);
  await denied(getDoc(doc(visitor.db,'community',id)));
  console.log('PASS: cover limits, authenticated thumbnails, legacy videos and reserved official flag');
  assert.deepEqual((await B.clip(id)).bytes,Uint8Array.of(1,2,3));
  assert.deepEqual(await A.status(id),{published:true,granted:false});
  await A.consent(id,true);
  await A.remove(id,true);
  assert.equal((await read(privateRef)).exists(),false);
  assert.deepEqual(await A.status(id),{published:false,granted:false});
  assert.equal((await read(doc(b.db,'community',id))).exists(),false);
  await denied(getDoc(doc(b.db,'clips',id)));
  console.log('PASS: grants, publication, keyword search, clip access, retraction and atomic removal');
}finally{
  await deleteUser(a.auth.currentUser);await deleteUser(b.auth.currentUser);
}
