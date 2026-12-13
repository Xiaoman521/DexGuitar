// Transport and form values are seconds. Use the same integer boundaries for
// the preview, the AVFoundation export, and the corresponding PCM frames.
export function lessonRange(duration,start,length){
  if(![duration,start,length].every(Number.isFinite)||duration>300.05||
     start<0||length<.2||length>30)return null;
  const from=Math.round(start*1000);
  const to=Math.min(Math.floor(duration*1000),from+Math.round(length*1000));
  return to-from>=200?{from,to}:null;
}

export function sections(duration,start=0,count=10){
  if(![duration,start].every(Number.isFinite)||start<0||duration>300.05||
     !Number.isInteger(count)||count<1||count>10)return [];
  const first=Math.round(start*1000),last=Math.min(first+count*30000,Math.floor(duration*1000+1e-6),300000);
  if(last-first<200)return [];
  const ranges=[];
  for(let from=first;from<last;){
    let to=Math.min(from+30000,last);
    // Leave a usable final clip even if the recording ends just after a boundary.
    if(last>to&&last-to<200)to-=1000;
    ranges.push({from,to});from=to;
  }
  return ranges;
}

export function spanLabel({from,to}){
  const time=ms=>Math.floor(ms/60000)+':'+String(Math.floor(ms/1000)%60).padStart(2,'0')+
    (ms%1000?'.'+String(ms%1000).padStart(3,'0').replace(/0+$/,''):'');
  return time(from)+' – '+time(to);
}

// Both separation engines output standard 44-byte-header stereo PCM16.
// Keep the whole track in Studio. Give the 3D viewer only its matching slice.
export async function lessonBacking(track,range){
  if(!track||!range)return track;
  const {from,to}=range;
  if(track.guitar&&track.guitar.size!==track.blob.size)throw Error('Cannot align the backing with this section.');
  const [blob,guitar]=await Promise.all([sliceWav(track.blob,from,to),track.guitar&&sliceWav(track.guitar,from,to)]);
  return {...track,blob,guitar,offset:track.offset-from/1000};
}

async function sliceWav(source,from,to){
  const header=await source.slice(0,44).arrayBuffer(),v=new DataView(header);
  if(header.byteLength!==44||v.getUint32(36)!==0x64617461||v.getUint16(20,true)!==1||
     v.getUint16(22,true)!==2||v.getUint16(34,true)!==16||v.getUint32(24,true)!==44100)
    throw Error('Cannot align the backing with this section.');
  const first=44+4*Math.round(from*44.1),last=44+4*Math.round(to*44.1);
  const audio=source.slice(first,last);
  if(!audio.size)throw Error('Cannot align the backing with this section.');
  v.setUint32(4,36+audio.size,true);v.setUint32(40,audio.size,true);
  return new Blob([header,audio],{type:'audio/wav'});
}
