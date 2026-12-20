// A long showcase has one listing. Only a signed-in reader opening the
// lesson needs the motion, MP4 and aligned audio blocks.
import {decodeStudioPacket} from './song.js';
import {maxLessonBytes} from './exchange.js';

export const blockSize=912000;
const limits={packet:maxLessonBytes,backing:6500000,guitar:6500000,video:36*1024*1024};
function check(ok){if(!ok)throw Error('Invalid official recording.')}
async function digest(data){
  const hash=await crypto.subtle.digest('SHA-256',data);
  return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('');
}

export async function readOfficial(meta,manifest,read,progress){
  check(meta.official===true&&meta.clip===true&&manifest?.version===1);
  check(Number.isFinite(meta.duration)&&meta.duration>30&&meta.duration<=300);
  const {offsetMs}=manifest;
  check(Number.isInteger(offsetMs)&&Math.abs(offsetMs)<=2000);
  const queue=[],buffers={};
  let total=0,done=0;
  for(const [name,max] of Object.entries(limits)){
    const spec=manifest[name];
    check(Number.isSafeInteger(spec?.size)&&spec.size>0&&spec.size<=max&&/^[a-f0-9]{64}$/.test(spec.sha256));
    total+=spec.size;
    buffers[name]=new Uint8Array(spec.size);
    for(let from=0;from<spec.size;from+=blockSize)queue.push({name,from});
  }
  async function worker(){
    while(queue.length){
      const {name,from}=queue.shift();
      const chunk=await read(name+'-'+from/blockSize);
      const target=buffers[name];
      check(chunk instanceof Uint8Array&&chunk.length===Math.min(blockSize,target.length-from));
      target.set(chunk,from);
      done+=chunk.length;
      progress?.(Math.floor(100*done/total));
    }
  }
  try{await Promise.all(Array.from({length:5},worker))}
  catch(error){queue.length=0;throw error}
  for(const [name,bytes] of Object.entries(buffers))check(await digest(bytes)===manifest[name].sha256);
  const result=decodeStudioPacket(JSON.parse(new TextDecoder('utf-8',{fatal:true}).decode(buffers.packet)));
  check(result.song?.totalMs===Math.round(meta.duration*1000)&&result.lesson.title===meta.title&&
    result.lesson.events.length===meta.count&&result.lesson.bpm===meta.bpm);
  return {meta,result,reference:{mime:'video/mp4',bytes:buffers.video},
    backing:{bytes:buffers.backing,guitar:buffers.guitar,offsetMs}};
}
