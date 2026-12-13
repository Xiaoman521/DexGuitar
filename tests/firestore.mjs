// Targets the two local emulators only. Never runs against a live project.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {initializeApp} from 'firebase/app';
import {initializeAuth, connectAuthEmulator, createUserWithEmailAndPassword, deleteUser} from 'firebase/auth';
import {getFirestore, connectFirestoreEmulator, doc, setDoc, getDoc, deleteDoc,
  getDocs, collection, query, limit, serverTimestamp} from 'firebase/firestore/lite';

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
