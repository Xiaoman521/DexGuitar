// One transaction covers the account ledger and every document in a save or submission.
import {doc,getDoc,getCount,collection,documentId,where,query,limit,runTransaction,serverTimestamp} from 'firebase/firestore/lite';

const capacity=64*1024*1024;
const units={small:128*1024,large:512*1024,wide:1024*1024,post:2560*1024};
const empty={small:[],large:[],wide:[],post:[],saves:0,posts:0};
const ledger=(db,uid)=>doc(db,'users',uid,'limits','usage');
const used=q=>Object.entries(units).reduce((sum,[k,bytes])=>sum+q[k].length*bytes,0);

export async function checkAudioCapacity(tx,db,uid,bytes){
  const q=(await tx.get(ledger(db,uid))).data()??empty;
  if(used(q)+bytes>capacity)throw Object.assign(Error('Cloud space is full (64 MiB).'),{full:true});
}

async function release(db,uid,kind,id){
  const ref=ledger(db,uid);
  await runTransaction(db,async tx=>{
    const q=(await tx.get(ref)).data();
    if(!q||!q[kind].includes(id))return;
    if(kind==='post'){
      const state=await tx.get(doc(db,'owners',id));
      if(state.exists()&&state.get('state')!=='rejected')return;
    }
    tx.update(ref,{[kind]:q[kind].filter(key=>key!==id),kind,root:id,action:'release'});
  });
}

export async function releaseQuota(db,uid,ids,post=false){
  const q=(await getDoc(ledger(db,uid))).data();
  if(!q)return;
  for(const kind of post?['post']:['small','large','wide']){
    for(const id of ids)if(q[kind].includes(id))await release(db,uid,kind,id);
  }
}

// Aggregations return a count, so recovering an interrupted deletion never
// downloads lesson payloads. Narrow the search only when a group has gaps.
async function reclaimMissing(db,uid,kind,ids){
  const library=collection(db,'users',uid,'lessons');
  const live=(await getCount(query(library,where(documentId(),'in',ids),limit(20)))).data().count;
  if(live===ids.length)return;
  if(live===0){
    for(const id of ids)await release(db,uid,kind,id);
    return;
  }
  const mid=Math.floor(ids.length/2);
  await reclaimMissing(db,uid,kind,ids.slice(0,mid));
  await reclaimMissing(db,uid,kind,ids.slice(mid));
}

export async function meteredWrite(db,uid,root,kind,ids,write){
  const ref=ledger(db,uid);
  let observed;
  const attempt=()=>runTransaction(db,async tx=>{
    const q=(await tx.get(ref)).data()??empty;
    observed=JSON.stringify(q);
    const pools=kind==='post'?['post']:['small','large','wide'];
    if(ids.some(id=>pools.some(pool=>q[pool].includes(id)))){
      throw Object.assign(Error('This item is already saved or submitted.'),{duplicate:true});
    }
    const today=q.time?.toDate().toISOString().slice(0,10)===new Date().toISOString().slice(0,10);
    const saves=(today?q.saves:0)+(kind==='post'?0:1);
    const posts=(today?q.posts:0)+(kind==='post'?1:0);
    if(saves>30)throw Error('Daily cloud save limit reached (30).');
    if(posts>5)throw Error('Daily submission limit reached (5).');
    const audioBytes=(await tx.get(doc(db,'users',uid,'limits','audio'))).get('bytes')??0;
    if(used(q)+audioBytes+ids.length*units[kind]>capacity)throw Object.assign(
      Error('Cloud space is full (64 MiB).'),{full:true});

    tx.set(ref,{small:q.small,large:q.large,wide:q.wide,post:q.post,[kind]:[...q[kind],...ids],
      saves,posts,time:serverTimestamp(),root,kind,action:'add'});
    write(tx);
  });
  // A rejected submission or an interrupted cleanup can leave a reservation.
  // Reclaim only records the database confirms have actually gone away.
  if(kind==='post')await releaseQuota(db,uid,ids,true);
  try{await attempt()}catch(err){
    if(err.code==='permission-denied'&&JSON.stringify((await getDoc(ref)).data()??empty)!==observed){
      return attempt();
    }
    if(!err.full)throw err;
    const q=(await getDoc(ref)).data();
    if(!q)throw err;
    for(const k of ['small','large','wide']){
      for(let i=0;i<q[k].length;i+=20)await reclaimMissing(db,uid,k,q[k].slice(i,i+20));
    }
    // At most 25 small ownership records can fit, even when the library is empty.
    for(const id of q.post)await release(db,uid,'post',id);
    await attempt();
  }
}

export async function saveRows(db,uid,root,rows){
  const encoder=new TextEncoder();
  const largest=Math.max(...rows.map(row=>encoder.encode(row.value.payload).length));
  const kind=largest<=126976?'small':largest<=520192?'large':'wide';
  const group=rows[0].id.startsWith('song')&&rows[0].id.includes('-')
    ?rows[0].id.slice(0,rows[0].id.lastIndexOf('-')+1):root;
  const ids=rows.map(r=>r.id);
  const save=()=>meteredWrite(db,uid,group,kind,ids,tx=>{
    for(const row of rows)tx.set(doc(db,'users',uid,'lessons',row.id),row.value);
  });
  try{await save()}catch(err){
    if(!err.duplicate)throw err;
    // A response can be lost after commit. Confirm immutable content before
    // acknowledging a retry, without charging again or overwriting an edit.
    const existing=await Promise.all(ids.map(id=>getDoc(doc(db,'users',uid,'lessons',id))));
    if(existing.every((snap,i)=>snap.exists()&&Object.entries(rows[i].value).every(
      ([key,value])=>key==='created'||snap.get(key)===value)))return;
    if(existing.some(snap=>snap.exists()))throw err;
    await releaseQuota(db,uid,ids);
    await save();
  }
}
