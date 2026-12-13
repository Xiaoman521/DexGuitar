export function wav(rate,left,right) {
  if(left.length!==right.length||left.length>300.1*rate) throw new Error('Invalid channel length');
  const b=pcmBuffer(rate,left.length),v=new DataView(b);
  for(const [side,arr] of [left,right].entries()) for(let i=0;i<arr.length;i++){
    if(!Number.isFinite(arr[i])) throw new Error('Non-finite audio');
    v.setInt16(44+4*i+2*side,Math.round(Math.max(-1,Math.min(1,arr[i]))*32766),true);
  }
  return b;
}

export function pcmBuffer(rate,samples){
  const b=new ArrayBuffer(44+samples*4),v=new DataView(b);
  const str=(offset,s)=>[...s].forEach((c,i)=>v.setUint8(offset+i,c.charCodeAt(0)));
  str(0,'RIFF');v.setUint32(4,b.byteLength-8,true);str(8,'WAVEfmt ');
  for(const [offset,n] of [[16,16],[24,rate],[28,rate*4],[40,b.byteLength-44]])v.setUint32(offset,n,true);
  for(const [offset,n] of [[20,1],[22,2],[32,4],[34,16]])v.setUint16(offset,n,true);
  str(36,'data');
  return b;
}
