// A cover exists only for an excerpt that the creator explicitly chose to share.
// Never read a private lesson attachment here or download a video to draw the feed.
export const coverLimit=48*1024;
export const sampleTimes=[.09,.22,.38,.54,.69,.83];

export function frameScore(rgba,width,height){
  // Prefer detailed, well-exposed frames. Downweight edges occupied by player chrome.
  const luma=new Float32Array(width*height);
  for(let i=0;i<luma.length;i++){
    const p=i*4;
    luma[i]=rgba[p]*.2126+rgba[p+1]*.7152+rgba[p+2]*.0722;
  }
  let detail=0,weight=0,light=0,contrast=0,clipped=0;
  for(let y=1;y<height-1;y++)for(let x=1;x<width-1;x++){
    const i=y*width+x,v=luma[i],dx=x/width-.5,dy=y/height-.53;
    const w=Math.max(.04,1-2.8*(dx*dx+dy*dy));
    detail+=w*Math.min(90,Math.abs(4*v-luma[i-1]-luma[i+1]-luma[i-width]-luma[i+width]));
    weight+=w;light+=w*v;contrast+=w*v*v;
    if(v<9||v>247)clipped+=w;
  }
  const mean=light/weight,spread=Math.sqrt(Math.max(0,contrast/weight-mean*mean));
  if(!Number.isFinite(mean)||mean<12||mean>243||spread<6||clipped/weight>.86)return -Infinity;
  return (detail/weight+.15*spread)*(1-.8*clipped/weight)*(1-.25*Math.abs(mean-127)/127);
}
export function isCover(bytes){
  return bytes instanceof Uint8Array&&bytes.length>=4&&bytes.length<=coverLimit&&
    bytes[0]===255&&bytes[1]===216&&bytes.at(-2)===255&&bytes.at(-1)===217;
}
export function coverUrl(bytes){
  if(!isCover(bytes))return '';
  let data='';
  for(let i=0;i<bytes.length;i+=8192)data+=String.fromCharCode(...bytes.subarray(i,i+8192));
  return 'data:image/jpeg;base64,'+btoa(data);
}
export async function jpegFrame(canvas){
  const original=await encode(canvas);
  if(original||!(Math.max(canvas.width,canvas.height)>360))return original;
  // High-detail video may exceed the card budget even at lower JPEG quality.
  const small=document.createElement('canvas');
  small.width=Math.max(1,Math.round(canvas.width/2));small.height=Math.max(1,Math.round(canvas.height/2));
  small.getContext('2d',{alpha:false}).drawImage(canvas,0,0,small.width,small.height);
  return encode(small);
}
async function encode(canvas){
  for(const quality of [.84,.72,.59,.45]){
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,'image/jpeg',quality));
    if(!blob||blob.size>coverLimit)continue;
    const bytes=new Uint8Array(await blob.arrayBuffer());
    if(isCover(bytes))return bytes;
  }
  return null;
}
export function snapshot(video,checkFrame=false){
  const canvas=document.createElement('canvas'),w=video.videoWidth,h=video.videoHeight;
  if(!w||!h||video.readyState<2)return null;
  const scale=Math.min(1,720/Math.max(w,h));
  canvas.width=Math.max(1,Math.round(w*scale));canvas.height=Math.max(1,Math.round(h*scale));
  const ctx=canvas.getContext('2d',{alpha:false});
  ctx.imageSmoothingQuality='high';ctx.drawImage(video,0,0,canvas.width,canvas.height);
  if(checkFrame&&!Number.isFinite(frameScore(ctx.getImageData(0,0,canvas.width,canvas.height).data,canvas.width,canvas.height)))return null;
  return canvas;
}
export function coverSampler(seconds){
  const probe=document.createElement('canvas');
  probe.width=probe.height=96;
  const ctx=probe.getContext('2d',{alpha:false,willReadFrequently:true});
  let index=0,score=-Infinity,selected=null;
  return {
    sample(video){
      if(index>=sampleTimes.length||video.readyState<2||video.currentTime>=seconds||
        video.currentTime<seconds*sampleTimes[index])return;
      while(index<sampleTimes.length&&video.currentTime>=seconds*sampleTimes[index])index++;
      try{
        ctx.drawImage(video,0,0,96,96);
        const value=frameScore(ctx.getImageData(0,0,96,96).data,96,96);
        if(value>score){selected=snapshot(video);score=value}
      }catch{/* An unreadable frame must not interrupt recording. */}
    },
    async finish(){return selected?jpegFrame(selected).catch(()=>null):null}
  };
}
