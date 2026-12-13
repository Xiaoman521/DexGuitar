import FFT from 'fft.js';

const fftSize=2048,half=fftSize/2,hop=441;
export const frames=1101,width=4*(half+1),chunk=hop*(frames-1);
const hann=Float32Array.from({length:fftSize},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/fftSize));

// Spectral frames use [left real, left imaginary, right real, right imaginary]
// at each frequency. Reuse scratch space for the entire recording.
export function spectrum(){
  const fft=new FFT(fftSize),frame=new Float32Array(fftSize);
  const bins=new Float32Array(2*fftSize),time=new Float32Array(2*fftSize);
  const mix=new Float32Array(frames*width),norm=new Float32Array(chunk);
  for(let center=0;center<=chunk;center+=hop){
    for(let i=0;i<fftSize;i++){
      const j=center-half+i;
      if(j>=0&&j<chunk)norm[j]+=hann[i]*hann[i];
    }
  }
  function encode(channels,start){
    for(let side=0;side<2;side++){
      const samples=channels[side];
      for(let t=0;t<frames;t++){
        const first=t*hop-half;
        for(let i=0;i<fftSize;i++){
          // Only the centered FFT reflects at its edges. A short input
          // is padded with silence to the model window, never repeated.
          const j=Math.abs(first+i);
          const p=start+(j<chunk?j:2*chunk-2-j);
          frame[i]=(p<samples.length?samples[p]:0)*hann[i];
        }
        fft.realTransform(bins,frame);
        let index=t*width+2*side;
        for(let k=0;k<=fftSize;k+=2,index+=4){
          mix[index]=bins[k];mix[index+1]=bins[k+1];
        }
      }
    }
    return mix;
  }
  function reconstruct(mask,side,stem){
    if(mask.length!==mix.length)throw Error('Invalid separation output');
    stem.fill(0);
    bins[0]=bins[1]=0;
    for(let t=0;t<frames;t++){
      let j=t*width+4+2*side;
      for(let k=2;k<=fftSize;k+=2,j+=4){
        bins[k]=mix[j]*mask[j]-mix[j+1]*mask[j+1];
        bins[k+1]=mix[j+1]*mask[j]+mix[j]*mask[j+1];
      }
      fft.completeSpectrum(bins);
      fft.inverseTransform(time,bins);
      const first=t*hop-half;
      for(let i=Math.max(0,-first);i<Math.min(fftSize,chunk-first);i++){
        stem[first+i]+=time[2*i]*hann[i];
      }
    }
    for(let i=0;i<chunk;i++)stem[i]/=norm[i];
    return stem;
  }
  return {encode,reconstruct};
}

// Use whole windows of the original music. Anchor the final window at the
// end so the model has real context even for the last fraction of a second.
export function windowStarts(length){
  const last=Math.max(0,length-chunk),starts=[];
  for(let i=0;i<last;i+=chunk/2)starts.push(i);
  starts.push(last);
  return starts;
}

export function blend(stem,sums,weights,start,length){
  const n=Math.min(chunk,length-start),fade=chunk/10;
  for(let i=0;i<n;i++){
    const w=start&&i<fade?i/(fade-1):
      start+n<length&&i>=n-fade?(n-1-i)/(fade-1):1;
    sums[start+i]+=stem[i]*w;
    if(weights)weights[start+i]+=w;
  }
}
