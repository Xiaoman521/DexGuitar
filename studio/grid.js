// A 10 ms high-pass RMS envelope favors percussion over sustained bass.
// Estimate the pulse from the backing alone before trying full-band energy.
export function percussion(left,right){
  const hop=441,out=new Float32Array(Math.floor(left.length/hop));
  let lowL=0,lowR=0;
  for(let i=0;i<out.length;i++){
    let sum=0;
    for(let j=i*hop;j<(i+1)*hop;j++){
      lowL+=.5*(left[j]-lowL);
      lowR+=.5*(right[j]-lowR);
      sum+=(left[j]-lowL)**2+(right[j]-lowR)**2;
    }
    out[i]=Math.sqrt(sum/(2*hop));
  }
  return out;
}

// The returned beat is not necessarily bar one.
export function estimateGrid(envelope){
  const n=envelope.length,peak=Math.max(...envelope);
  if(n<150||peak<1e-5)return null;
  const flux=new Float32Array(n);
  let last=0,largest=0;
  for(let i=0;i<n;i++){
    const level=Math.log1p(100*envelope[i]/peak);
    flux[i]=Math.max(0,level-last);last=level;largest=Math.max(largest,flux[i]);
  }
  const hits=[];
  for(let i=0;i<n;i++){
    if(flux[i]<=.12*largest||flux[i]<flux[i-1]||flux[i]<=flux[i+1])continue;
    if(i-hits.at(-1)<10){
      if(flux[i]>flux[hits.at(-1)])hits[hits.length-1]=i;
    }else hits.push(i);
  }
  if(hits.length<4)return null;
  const smooth=new Float32Array(n+4);
  for(const i of hits)for(let k=-2;k<=2;k++)smooth[i+k+2]+=Math.sqrt(flux[i])*(3-Math.abs(k));
  const corr=new Float64Array(Math.min(n,860));
  for(let lag=0;lag<corr.length;lag++){
    for(const hit of hits)for(let k=0;k<5&&hit+k+lag<smooth.length;k++){
      corr[lag]+=Math.sqrt(flux[hit])*(3-Math.abs(k-2))*smooth[hit+k+lag];
    }
  }
  let period=0,best=.32;
  for(let p=6000/210;p<Math.min(n/3,6000/35);p+=.05){
    let score=0;
    for(let k=1;k<=5;k++){
      const a=Math.floor(k*p),b=k*p-a;
      score+=((corr[a]||0)*(1-b)+(corr[a+1]||0)*b)/(k*corr[0]);
    }
    score*=Math.exp(-.38*Math.log(6000/p/112)**2);
    if(score>best){period=p;best=score}
  }
  if(!period)return null;
  // Refine long takes using long-interval pairs before fitting phase.
  if(n>16*period){
    let strongest=0,candidate=period;
    const window=Math.min(n/2,64*period);
    const pairs=new Float64Array(Math.ceil(window)+5);
    for(let i=0;i<hits.length;i++){
      for(let j=i+1;j<hits.length&&hits[j]-hits[i]<=window;j++){
        const lag=hits[j]-hits[i],w=Math.sqrt(flux[hits[i]]*flux[hits[j]]);
        for(let k=-3;k<=3;k++)pairs[lag+k]+=w*(4-Math.abs(k));
      }
    }
    for(let p=period-1;p<=period+1;p+=.005){
      let score=0;
      for(let i=p;i<=window;i+=p)score+=pairs[Math.round(i)];
      if(score>strongest){candidate=p;strongest=score}
    }
    period=candidate;
  }
  let phase=0;
  for(let pass=0;pass<3;pass++){
    const bins=new Float64Array(Math.round(period));
    for(const i of hits){
      const center=Math.round(i%period);
      for(let k=-3;k<=3;k++)bins[(center+k+bins.length)%bins.length]+=Math.sqrt(flux[i])*(4-Math.abs(k));
    }
    phase=bins.indexOf(Math.max(...bins));
    let count=0,total=0,w=0,x=0,y=0,xx=0,xy=0;
    for(const i of hits){
      total+=flux[i];
      const j=Math.round((i-phase)/period);
      if(Math.abs(i-phase-j*period)>=Math.min(6,period*.16))continue;
      const a=flux[i];
      count++;w+=a;x+=j*a;y+=i*a;xx+=j*j*a;xy+=i*j*a;
    }
    if(count<4||w<.23*total||w*xx<=x*x)return null;
    period=(w*xy-x*y)/(w*xx-x*x);phase=(y-period*x)/w;
  }
  const bpm=+(6000/period).toFixed(2);
  if(!(bpm>=35&&bpm<=210))return null;
  const at=((phase+.5)%period+period)%period;
  return {bpm,offsetMs:period-at<1?0:Math.round(at*10)};
}
