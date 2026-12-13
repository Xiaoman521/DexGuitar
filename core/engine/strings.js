// Modal solution of a plucked, damped string. The initial triangular displacement
// comes from the simulated string deflection. No reference audio enters this worker.
function renderDry({events,length,pickup=1,instrument='electric'}){
  const rate=32000,N=Math.ceil(length*rate),out=new Float32Array(N);
  const acoustic=instrument==='acoustic';
  const pi=Math.PI,tau=2*pi,temper=m=>440*Math.pow(2,(m-69)/12);
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  let seed=154382;
  function noise(){seed=(Math.imul(1664525,seed)+1013904223)>>>0;return (seed/2147483648)-1}
  const harmonics=22;
  const sine=new Float32Array(16384);
  for(let j=0;j<sine.length;j++)sine[j]=Math.sin(j*tau/16384);
  // Linear value of a [time, cents] curve, zero outside it.
  const level=(curve,t)=>{
    if(!curve||t<curve[0][0]||t>curve.at(-1)[0])return 0;
    let i=0;
    while(i<curve.length-2&&curve[i+1][0]<=t)i++;
    const [a,x]=curve[i],[b,y]=curve[i+1]||curve[i];
    return b>a?x+(y-x)*(t-a)/(b-a):y;
  };
  const paths=[];
  for(let s=1;s<=6;s++){
    const part=events.filter(e=>e.s===s);
    let group;
    for(const e of part){
      if(e.glide&&group){
        group.moves.push(e);group.end=e.end;
      }else{
        if(group)group.end=Math.min(group.end,e.start);
        paths.push(group={...e,moves:[]});
      }
    }
  }
  for(const note of paths){
    const {s,start,end,moves}=note;
    const finger=note.pluck&&note.pluck!=='pick',attack=note.pick||finger;
    // A pad excites a wider section than a pick edge. Attenuate upper
    // partials and the short scrape separately from left-hand legato.
    const damping=finger?(note.pluck==='p'?.105:.058):note.pick?0:.20;
    if(note.muted){
      // A released fretting grip damps the oscillation. The pick still makes a short scratch.
      const from=Math.max(0,Math.round(start*rate)),stop=Math.min(N,from+Math.floor(.082*rate));
      let lo=0,mid=0,thump=0;
      const strength=(finger?.72:1)*clamp(.45+.73*note.deflection,.5,1.15);
      for(let j=from;j<stop;j++){
        const age=(j-from)/rate,src=noise();
        lo+=.14*(src-lo);mid+=.63*(src-mid);thump+=.05*(lo-thump);
        const v=(mid-lo)*.59+(lo-thump)*1.52+.19*Math.sin(tau*age*(164+29*s-620*age));
        out[j]+=strength*v*Math.min(1,age/.0011)*Math.exp(-age*(74+3*s));
      }
      continue;
    }
    const lengthMM=648*Math.pow(2,-note.f/12);
    const xPick=clamp(72/lengthMM,.075,.41);
    // The two pole rows sit 145 and 36 mm from the bridge in this model.
    // Integrate transverse velocity over a small effective magnetic aperture.
    const senseAt=(h,L)=>{
      // The acoustic bridge transmits the string's slope to the soundboard.
      // No spatial notches from the magnetic pickups on this path.
      if(acoustic)return 1/(1+(h*648/L/48)**2);
      const q=pi*h/L,span=q*6.3,window=Math.sin(span)/span;
      const neck=Math.sin(q*145),bridge=1.12*Math.sin(q*36);
      const v=pickup===0?neck:pickup===2?bridge:.5*(neck+bridge);
      const comp=pickup===0?.94:pickup===2?1.32:1.11;
      return window*comp*v;
    };
    const f=temper(note.pitch);
    const coeff=attack?clamp(.46+note.deflection*.65,.52,1.12):.53;
    const amp=coeff*(s>4?.86:1)*(finger?.91:note.pick?1:.83);
    const stiff=[0,.000022,.000037,.000058,.000073,.000091,.000115][s];
    const count=Math.min(harmonics,Math.floor(8060/Math.max(f,...moves.map(e=>temper(e.pitch)))));
    const A=[],phase=[],decay=[],step=[],response=[],delta=[];
    for(let h=1;h<=count;h++){
      // Initial Fourier displacement, damped modal velocity at the pickup.
      const exc=Math.sin(h*pi*xPick)/(h*h*Math.sin(pi*xPick));
      response[h]=senseAt(h,lengthMM);delta[h]=0;
      A[h]=amp*exc*Math.pow(h,acoustic?1:.82)*Math.exp(-(acoustic?.034:.065)*h)*Math.exp(-damping*(h-1));
      phase[h]=(note.stroke===1?8192:0)+380*h;
      const loss=acoustic?(note.f?1.91:1.38)+.083*h*h+.21*h+s*.042:1.19+.059*h*h+.106*h+s*.028;
      decay[h]=Math.exp(-loss/rate);
      step[h]=16384/rate*h*Math.sqrt((1+stiff*h*h)/(1+stiff));
    }
    // Accurately timed slides include plateaus. All time points have already
    // been projected to the selected BPM, so vibrato can be slowed for study.
    const shape=[[start,note.pitch+(note.bend?.[0][1]||0)*.01]];
    for(const segment of [note,...moves]){
      for(const [at,fret] of segment.slide||[])shape.push([at,note.pitch-note.f+fret]);
      const base=segment.pitch+(segment.slide?.at(-1)?.[1]??segment.f)-segment.f;
      if(segment.bend){
        // A bend and the vibrato on top of it share one pitch curve. A pre-bend
        // already sounds raised at the attack.
        const times=[...new Set([...segment.bend,...segment.vibrato||[]].map(p=>p[0]))].sort((a,b)=>a-b);
        for(const at of times)shape.push([at,base+(level(segment.bend,at)+level(segment.vibrato,at))*.01]);
      }else for(const [at,cents] of segment.vibrato||[])shape.push([at,base+cents*.01]);
    }
    let k=0,current=note.pitch,prior=start,lp=0;
    const fade=Math.min(.064,(end-start)*.47);
    const begin=Math.max(0,Math.round(start*rate)),finish=Math.min(N,Math.round((end+fade)*rate));
    let freq=f;
    for(let j=begin;j<finish;j++){
      const t=j/rate,age=(j-begin)/rate;
      if(shape.length>1){
        while(k+1<shape.length&&t>=shape[k+1][0])k++;
        const p=shape[k],r=shape[k+1];
        let pitch=p[1];
        if(r&&p[1]!==r[1]){
          const u=clamp((t-p[0])/(r[0]-p[0]),0,1);
          pitch+=(r[1]-p[1])*u*u*(3-2*u);
        }
        freq=temper(pitch);
      }else if(k<moves.length){
        const target=moves[k],width=Math.max(.004,(target.start-prior)*.84);
        const v=clamp(1-(target.start-t)/width,0,1);
        freq=temper(current+(target.pitch-current)*v*v*(3-2*v));
        if(v>=1){current=target.pitch;prior=target.start;k++}
      }
      // Slide under the fixed coils. Interpolate the change in pickup response
      // over 16 samples to avoid recalculating trigonometric terms every sample.
      if((moves.length||shape.length>1)&&((j-begin)&15)===0){
        const distance=lengthMM*f/freq;
        for(let h=1;h<=count;h++)delta[h]=(senseAt(h,distance)-response[h])/16;
      }
      let value=0;
      for(let h=1;h<=count;h++){
        phase[h]+=freq*step[h];
        response[h]+=delta[h];
        value+=sine[(phase[h]|0)&16383]*A[h]*response[h];
        A[h]*=decay[h];
      }
      const edge=Math.min(1,age/.0026)*clamp((end+fade-t)/Math.max(.0001,fade),0,1);
      lp+=.26*(noise()-lp);
      const scrape=age<.085?lp*amp*(finger?.23:note.pick?(acoustic?.72:.43):.12)*Math.exp(-age*(acoustic?111:149)):0;
      out[j]+=edge*(value+scrape);
    }
  }
  // Low-order approximation of the hollow top and the loaded coil/cable.
  // Voiced by ear, without claiming measured resonances of the reference guitar.
  function section(f,q,gain,cut=false){
    const a=tau*f/rate,c=Math.cos(a),u=Math.sin(a)/(2*q),v=1/(1+u);
    const b0=(cut?(1-c)*.5:u)*v,b1=cut?b0*2:0,b2=cut?b0:-b0;
    const a1=-2*c*v,a2=(1-u)*v;
    let z1=0,z2=0;
    for(let j=0;j<N;j++){
      const x=out[j],y=x*b0+z1;
      z1=x*b1-a1*y+z2;z2=x*b2-a2*y;
      out[j]=cut?y:x+gain*y;
    }
  }
  if(acoustic){
    // Voiced air, top and back modes plus a short, diffuse room tail.
    // These are synthesis parameters, not measurements of the filmed guitar.
    section(102,6.8,.74);section(151,5,-.28);section(198,9,.6);
    section(287,7,.35);section(389,9,.2);section(762,5,.11);
    section(6550,.75,1,true);
    let peak=0;
    for(let j=0;j<N;j++){
      const v=out[j]+.073*(out[j-557]||0)+.046*(out[j-941]||0)-.031*(out[j-1447]||0);
      out[j]=v;peak=Math.max(peak,Math.abs(v));
    }
    for(let j=0;j<N;j++)out[j]*=.8/(peak||1)*Math.min(1,(N-j)/600);
    return {rate,out};
  }
  section(128,5.4,.12);section(246,7,-.076);section(392,9,.049);
  section([3190,4320,3650][pickup],[.94,.86,1.08][pickup],1,true);
  // Light amp response and short room reflections.
  const d1=Math.floor(rate*.0271),d2=Math.floor(rate*.0419),d3=Math.floor(rate*.0713);
  let low=0,dc=0,peak=0;
  for(let j=0;j<N;j++){
    low+=.53*(out[j]-low);dc+=.009*(low-dc);
    const v=Math.tanh((low-dc)*.84)+(out[j-d1]||0)*.095+(out[j-d2]||0)*.11+(out[j-d3]||0)*.085;
    out[j]=v;peak=Math.max(peak,Math.abs(v));
  }
  for(let j=0;j<N;j++)out[j]*=.80/(peak||1)*Math.min(1,(N-j)/600);
  return {rate,out};
}
// At the worker boundary, keep the string signal separate from the metronome.
// Fractional chorus taps, two tempo-synced feedback delays and a diffused stereo tank.
function effectRack(input,rate,bpm,fx){
  if(fx.off)return [input.slice(),input.slice()];
  const [drive,tone,chorus,echo,space]=fx.params.map(x=>Math.min(1,Math.max(0,x/100)));
  const n=input.length,L=new Float32Array(n),R=new Float32Array(n),a=input.slice();
  const tau=Math.PI*2;
  function biquad(kind,f,q,db=0){
    const th=tau*f/rate,c=Math.cos(th),k=Math.sin(th)/(2*q),A=Math.pow(10,db/40);
    let x0=1+k,x1=-2*c,x2=1-k,b0,b1,b2;
    if(kind==='high'){b0=(1+c)*.5;b1=-2*b0;b2=b0}
    else if(kind==='low'){b0=(1-c)*.5;b1=2*b0;b2=b0}
    else{x0=1+k/A;x2=1-k/A;b0=1+k*A;b1=-2*c;b2=1-k*A}
    b0/=x0;b1/=x0;b2/=x0;x1/=x0;x2/=x0;
    let z1=0,z2=0;
    for(let i=0;i<n;i++){const x=a[i],y=b0*x+z1;z1=b1*x-x1*y+z2;z2=b2*x-x2*y;a[i]=y}
  }
  biquad('high',70+42*drive,.73);
  biquad('peak',205,.92,-2.1);
  biquad('peak',890,.84,-1.8+4*drive);
  biquad('peak',2980,.73,2.5+tone*5);
  let env=0,prev=0;
  const push=1+drive*2.6+drive*drive*12,bias=.055+drive*.15,ac=Math.tanh(bias);
  const atk=1-Math.exp(-1/(.010*rate)),rel=1-Math.exp(-1/(.14*rate));
  for(let j=0;j<n;j++){
    const x=a[j],amp=Math.abs(x);env+=(amp-env)*(amp>env?atk:rel);
    const level=push/Math.sqrt(1+Math.max(0,env-.11)*3.6);
    const half=(prev+x)*.5;prev=x;
    a[j]=.5*(Math.tanh(half*level+bias)+Math.tanh(x*level+bias))-ac;
  }
  biquad('high',58,.8);
  biquad('peak',126,1.16,1.1);
  biquad('peak',414,.81,-1.35);
  biquad('peak',1660,1,2.2);
  biquad('peak',3200,1.2,-3.8+tone*6.7);
  biquad('low',2490+tone*3380,.77);
  biquad('low',5100+tone*2000,.64);
  // The two sides of the chorus vary independently so the dry centre survives mono.
  function tap(buf,i){
    if(i<0)return 0;
    const j=i|0;return buf[j]+(buf[j+1]-buf[j])*(i-j);
  }
  const t1=Math.round(rate*60/bpm*.375),t2=Math.round(rate*60/bpm*.5);
  const dl=new Float32Array(t1),dr=new Float32Array(t2);
  const taps=[.0313,.0367,.0421,.0449,.0487,.0533,.0587,.0649];
  const pred=new Float32Array(Math.floor(.019*rate)),z=new Float64Array(8),ix=new Int32Array(8);
  const tail=.84+space*3.4;
  const feedback=taps.map(t=>Math.pow(.001,t/tail));
  const lines=taps.map(t=>new Float32Array(Math.round(t*rate)|1));
  const diff=[.0047,.0063,.0101,.0127].map(t=>new Float32Array(Math.round(t*rate)|1));
  let hiL=0,hiR=0,loL=0,loR=0,power=0,peak=0,duck=0;
  for(let i=0;i<n;i++){
    const t=i/rate,m=a[i],c=chorus*.41;
    const l=m*(1-c*.72)+c*tap(a,i-rate*(.016+(.0009+.002*chorus)*Math.sin(t*3.23)));
    const r=m*(1-c*.72)+c*tap(a,i-rate*(.020+(.001+.002*chorus)*Math.sin(t*3.71+1.6)));
    const u=i%t1,v=i%t2;
    loL+=.35*(dl[u]-loL);hiL+=.032*(loL-hiL);
    loR+=.31*(dr[v]-loR);hiR+=.039*(loR-hiR);
    const echoL=loL-hiL,echoR=loR-hiR;
    dl[u]=l+echoR*(.19+.37*echo);dr[v]=r*.85+echoL*(.19+.37*echo);
    duck+=(Math.abs(m)-duck)*.001;
    const mix=echo*.73/(1+duck*1.4);
    // Four input diffusers and an orthogonal 8-line Householder feedback matrix.
    const p=i%pred.length;
    let injected=pred[p];pred[p]=m+(echoL+echoR)*echo*.27;
    for(let k=0;k<4;k++){
      const ring=diff[k],index=i%ring.length,old=ring[index];
      const post=old-.63*injected;ring[index]=injected+.63*post;injected=post;
    }
    let sum=0;
    for(let k=0;k<8;k++){z[k]+=.4*(lines[k][ix[k]]-z[k]);sum+=z[k]}
    for(let k=0;k<8;k++){
      const w=lines[k];
      w[ix[k]]=injected*(k<4?.35:-.35)+feedback[k]*(z[k]-.25*sum);
      if(++ix[k]===w.length)ix[k]=0;
    }
    const wetL=z[0]-z[1]+z[2]-z[3]+z[4]-z[5]+z[6]-z[7];
    const wetR=z[0]+z[1]-z[2]-z[3]-z[4]-z[5]+z[6]+z[7];
    const send=space*.56;
    const bL=l+echoL*mix+wetL*send,bR=r+echoR*mix+wetR*send;
    L[i]=bL;R[i]=bR;
    peak=Math.max(peak,Math.abs(bL),Math.abs(bR));power+=bL*bL+bR*bR;
  }
  const gain=Math.min(.258/Math.max(.0001,Math.sqrt(power/(2*n))),1.03/(peak||1));
  for(let i=0;i<n;i++){
    const edge=Math.min(1,(n-i)/(.047*rate));
    L[i]=Math.tanh(L[i]*gain)*edge;R[i]=Math.tanh(R[i]*gain)*edge;
  }
  return [L,R];
}
let cache;
function renderStrings(spec){
  const {length,bpm,click,fx={params:[19,60,30,30,39]}}=spec;
  const key=JSON.stringify([length,bpm,spec.instrument??'electric',spec.pickup??1,spec.events]);
  if(!cache||key!==cache.key)cache={key,...renderDry(spec)};
  const {out:dry,rate}=cache;
  const [out,right]=effectRack(dry,rate,bpm,fx);
  if(click!=null){
    let idx=0;
    for(let t=click;t<length;t+=60/bpm,idx++){
      for(let j=0;j<rate*.048;j++){
        const i=Math.floor(t*rate)+j;
        const n=.138*Math.sin(2*Math.PI*(idx%4===0?1520:1040)*j/rate)*Math.exp(-j/(rate*.008));
        if(i<out.length){out[i]+=n;right[i]+=n}
      }
    }
  }
  return {rate,out,right};
}
if(typeof module!=='undefined')module.exports=renderStrings;
else self.onmessage=e=>{
  const {rate,out,right}=renderStrings(e.data);
  self.postMessage({id:e.data.id,rate,out,right},[out.buffer,right.buffer]);
};
