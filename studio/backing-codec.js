import {createEncoder,createDecoder,Application,Signal} from 'libopus-wasm';
import {pcmBuffer} from './wav.js';

// One continuous stereo Opus stream. 20 ms at 96 kbit/s is exactly 240 bytes.
// Split the compressed bytes for storage, never restart the codec at a cut.
const length=960,packetSize=240;
export async function encodeBacking(left,right){
  const samples=left.length;
  if(!samples||samples!==right.length||samples>48000*300.1)throw Error('Invalid audio length');
  const enc=await createEncoder({sampleRate:48000,channels:2,frameSize:length,application:Application.Audio,
    signal:Signal.Music,bitrate:96000,vbr:false,complexity:7});
  try{
    const skip=enc.getLookahead(),frames=Math.ceil((samples+skip)/length);
    const bytes=new Uint8Array(frames*packetSize),pcm=new Float32Array(length*2);
    for(let i=0;i<frames;i++){
      const base=i*length,n=Math.max(0,Math.min(length,samples-base));
      if(n<length)pcm.fill(0);
      for(let j=0;j<n;j++){pcm[2*j]=left[base+j];pcm[2*j+1]=right[base+j]}
      const packet=enc.encodeFloat(pcm);
      if(packet.length!==packetSize)throw Error('Unexpected Opus packet size');
      bytes.set(packet,i*packetSize);
    }
    return {bytes,samples,skip};
  }finally{enc.free()}
}

export async function decodeBacking({bytes,samples,skip}){
  if(!(bytes instanceof Uint8Array)||!Number.isInteger(samples)||samples<1||samples>48000*300.1||
      !Number.isInteger(skip)||skip<0||skip>=length||
      bytes.length!==Math.ceil((samples+skip)/length)*packetSize)throw Error('Invalid audio stream');
  const dec=await createDecoder({sampleRate:48000,channels:2,maxFrameSize:length});
  try{
    const audio=pcmBuffer(48000,samples),output=new Int16Array(audio,44);
    let dest=0;
    for(let i=0;i<bytes.length;i+=packetSize){
      const pcm=dec.decode(bytes.subarray(i,i+packetSize));
      if(pcm.length!==length*2)throw Error('Invalid Opus frame');
      const start=i===0?skip*2:0;
      const slice=pcm.subarray(start,start+output.length-dest);
      output.set(slice,dest);dest+=slice.length;
    }
    if(dest!==output.length)throw Error('Truncated backing');
    return audio;
  }finally{dec.free()}
}
