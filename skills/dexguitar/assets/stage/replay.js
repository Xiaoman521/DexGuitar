// MuJoCo joint channels in simulation order. A frame has 48 angles, 12 string
// offsets and the positions and orientations of the two independent roots.
const bytes64=s=>Uint8Array.from(atob(s),c=>c.charCodeAt(0));
async function replayTrack(encoded,rig,duration,T){
  const reader=new Blob([bytes64(encoded)]).stream().pipeThrough(new DecompressionStream('deflate')).getReader();
  const data=new Uint8Array(3003*74*2);
  let at=0;
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      if(at+value.length>data.length)throw Error('Oversized joint track');
      data.set(value,at);at+=value.length;
    }
  }finally{await reader.cancel()}
  const n=at/(74*2);
  if(!(n>0&&Number.isInteger(n)&&Math.abs(n/100-duration)<.04))throw Error('Motion duration mismatch');
  const delta=new Int16Array(data.buffer),running=new Int16Array(74),q=new Float64Array(74);
  const vec=a=>new T.Vector3().fromArray(a),quat=a=>new T.Quaternion().fromArray(a);
  const link=()=>({p:new T.Vector3(),r:new T.Quaternion()});
  const bodies=[link()],chain=[];
  for(const [id,[parent,mocap,pos,rot,joints]] of Object.entries(rig.bodies)){
    const node=bodies[id]=link();
    chain.push({node,parent:bodies[parent],mocap,p:vec(pos),r:quat(rot),
      joints:joints.map(([i,v,c])=>[i,vec(v),vec(c)])});
  }
  const shapes=rig.geometry.map(([id,,,p,r])=>[bodies[id],vec(p),quat(r)]);
  const fingers=rig.fingers.map(i=>bodies[i]),pick=bodies[rig.tip[0]],tip=vec(rig.tip[1]);
  const v=new T.Vector3(),r=new T.Quaternion(),anchor=new T.Vector3();
  const track=new Float32Array(n*rig.stride);
  for(let k=0;k<n;k++){
    for(let i=0;i<74;i++){
      running[i]+=delta[i*n+k];
      q[i]=running[i]/(i<48?5000:i<60?100000:i<66?30000:25000);
    }
    for(const {node,parent,mocap,p,r:local,joints} of chain){
      if(mocap>=0){
        node.p.fromArray(q,60+mocap*3).multiplyScalar(1000);
        const j=66+mocap*4;
        node.r.set(q[j+1],q[j+2],q[j+3],q[j]).normalize();
      }else{
        node.p.copy(p).applyQuaternion(parent.r).add(parent.p);
        node.r.copy(parent.r).multiply(local);
        for(const [i,axis,center] of joints){
          anchor.copy(center).applyQuaternion(node.r);
          node.r.multiply(r.setFromAxisAngle(axis,q[i]));
          node.p.add(anchor).sub(v.copy(center).applyQuaternion(node.r));
        }
      }
    }
    let j=k*rig.stride;
    for(const [node,pos,rot] of shapes){
      v.copy(pos).applyQuaternion(node.r).add(node.p).toArray(track,j);
      r.copy(node.r).multiply(rot).toArray(track,j+3);j+=7;
    }
    for(const [i,b] of fingers.entries()){
      v.set(0,0,i===4?27:25).applyQuaternion(b.r).add(b.p).toArray(track,j);j+=3;
    }
    v.copy(tip).applyQuaternion(pick.r).add(pick.p).toArray(track,j);j+=3;
    for(let i=48;i<60;i++)track[j++]=q[i]*1000;
  }
  rig.n=n;return track.buffer;
}
