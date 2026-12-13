const acoustic=lesson.instrument==='acoustic';
const tuning = [0,64,59,55,50,45,40];
const digits = ['Open','Index','Middle','Ring','Pinky','Thumb'];
const symbols = ['○','1','2','3','4','T'];
const names = ['C','D♭','D','E♭','E','F','G♭','G','A♭','A','B♭','B'];
function pitchName(pitch) {return names[pitch%12]+(Math.floor(pitch/12)-1)}
const onsets = [...new Set(events.map(e=>e.t))].filter((t,i,a)=>!i||t-a[i-1]>.018);
function currentEvent(t){
  const segStart=segments.findLast(s=>s.start<=t+.0005)?.start||origin;
  let result=events.find(e=>e.t>=segStart)||events[0];
  for(const e of events){
    if(e.t<segStart)continue;
    if(e.t>t+.008)break;
    result=e;
  }
  return result;
}
// An anchor is [fret, string, lift in millimetres, flatness].
function samplePose(time){
  let next=keyframes.findIndex(k=>k.time>time);
  if(next<0) return keyframes.at(-1).anchors;
  if(next===0) return keyframes[0].anchors;
  const a=keyframes[next-1], b=keyframes[next];
  const u=(time-a.time)/(b.time-a.time);
  const t=u*u*(3-2*u);
  return a.anchors.map((point,i)=>[0,1,2,3].map(k=>(point[k]||0)*(1-t)+(b.anchors[i][k]||0)*t));
}


let simWave=null;
const beatSlope=i=>2/(anchors[i+1]-anchors[i]);
const beatIndex=x=>clamp(anchors.findLastIndex(t=>t<=x),0,anchors.length-2);
function beats(x){
  const i=beatIndex(x);return i*2+(x-anchors[i])*beatSlope(i)+anchors[0]*beatSlope(0);
}
function seconds(b){
  const act=b-anchors[0]*beatSlope(0),i=clamp(Math.floor(act/2),0,anchors.length-2);
  return anchors[i]+(act-i*2)/beatSlope(i);
}
const attacks=Object.entries(rig.attacks).map(([i,a])=>({...a,i:+i,f:events[i].f,s:events[i].s,at:a.contact?.[2]??a.at}));
const attacksByString=Array.from({length:6},(_,i)=>attacks.filter(h=>h.s===i+1));
const lastPick=x=>attacks.findLast(a=>a.at<=x+.003);
const handZh=document.documentElement.lang.startsWith('zh');
const handModes=handZh?{fingerstyle:'指弹',hybrid:'混合拨弦',pick:'拨片'}:
  {fingerstyle:'Fingerstyle',hybrid:'Hybrid',pick:'Pick'};
const handMotion=handZh?{strum:'扫弦',pinch:'捏弦',roll:'滚奏'}:{strum:'Strum',pinch:'Pinch',roll:'Roll'};
const toolName=e=>e.pluck==='pick'||!e.pluck?(e.thumbPick?(handZh?'拇指拨片':'Thumb pick'):handModes.pick):e.pluck;
const byOnset=new Map(groups.map(g=>[g[0].t,g]));
// Use the same grip change boundary as the physical model, including seeks.
const grips=lesson.events.filter(e=>e.stroke);
function gripAt(t){
  let lo=0,hi=grips.length-1;
  while(lo<hi){
    const mid=(lo+hi)>>1;
    if(t>(grips[mid].time+grips[mid+1].time)/2)lo=mid+1;
    else hi=mid;
  }
  return grips[lo]||{};
}
function rightLabel(e){
  const mode=handModes[e.rightHand];
  if(!mode)return '';
  const fingers=e.motion==='pinch'?byOnset.get(e.t).map(toolName).join('+'):toolName(e);
  const action=handMotion[e.motion];
  const arrow=e.motion==='strum'||e.pluck==='pick'&&e.motion==='single'?(e.stroke==='up'?' ↑':' ↓'):'';
  return [mode,action,fingers===mode?'':fingers].filter(Boolean).join(' · ')+arrow;
}
function audioPlan(bpm,click=false){
  const stamp=x=>beats(x)*60/bpm;
  return {bpm,instrument:lesson.instrument,length:stamp(duration),click:click?stamp(anchors[0]):null,events:events.map((e,i)=>{
    const p=rig.attacks[i];
    return {s:e.s,f:e.f,pitch:e.pitch,start:stamp(p?.contact?.[2]??p?.at??e.t-origin),end:stamp(e.end-origin),
          slide:e.slide?.map(([t,f])=>[stamp(t),f]),vibrato:e.vibrato?.map(([t,c])=>[stamp(t),c]),
          muted:!!e.muted,pick:!!p&&(!e.pluck||e.pluck==='pick'),pluck:e.pluck,deflection:p?.contact?.[3]||0,stroke:p?.stroke||0,glide:!p&&/Slide in|Slide up|Slide down/.test(e.tech)};
  })};
}

// Fractions of a fret on slides, cents on vibrato. The synth uses this same interpolation.
function valueAt(curve,t){
  let i=0;
  while(i<curve.length-1&&curve[i+1][0]<=t)i++;
  if(i===curve.length-1)return curve[i][1];
  const [a,x]=curve[i],[b,y]=curve[i+1],k=clamp((t-a)/(b-a),0,1);
  return x+(y-x)*k*k*(3-2*k);
}
const gestures=events.filter(e=>e.slide||e.vibrato);
function motionAt(t){
  for(const ev of gestures){
    if(ev.vibrato&&t>=ev.vibrato[0][0]&&t<=ev.vibrato.at(-1)[0])return {ev,vib:true,f:ev.f,c:valueAt(ev.vibrato,t)};
    if(ev.slide&&t>=ev.slide[0][0]&&t<=ev.slide.at(-1)[0])return {ev,vib:false,f:valueAt(ev.slide,t),c:0};
  }
  return null;
}

function makeStage(mount, overlay) {
  const T=THREE, vec=(...p)=>new T.Vector3(...p);
  const renderer=new T.WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:false});
  const canvas=renderer.domElement;
  canvas.dataset.instrument=acoustic?'acoustic':'electric';
  canvas.setAttribute('aria-label','Drag to orbit, scroll to zoom, double-click to reset.');
  mount.prepend(canvas);
  renderer.setPixelRatio(Math.min(devicePixelRatio||1,2));
  const camera=new T.PerspectiveCamera(24,1,.5,1600), scene=new T.Scene();
  const wire=f=>324-648*Math.pow(.5,f/12), slot=f=>.60*wire(f)+.40*wire(f-1);
  const string=(s,x=0)=>(s-3.5)*(6.96+(x+324)*(10.4-6.96)/648);
  const mesh=(geometry,material,x=0,y=0,z=0)=>{
    const o=new T.Mesh(geometry,material); o.position.set(x,y,z);
    scene.add(o); return o;
  };
  const phong=(color,s=20,sp=0x282828,props={})=>new T.MeshPhongMaterial({color,shininess:s,specular:sp,...props});
  const box=(x,y,z,w,h,d,m)=>mesh(new T.BoxGeometry(w,h,d),m,x,y,z);
  const ball=(x,y,z,w,h,d,m)=>{
    const a=mesh(new T.SphereGeometry(1,28,16),m,x,y,z);a.scale.set(w,h,d);return a;
  };
  const line=(a,b,r,m)=>{
    const diff=b.clone().sub(a);
    const o=mesh(new T.CylinderGeometry(r,r,diff.length(),14),m);
    o.quaternion.setFromUnitVectors(vec(0,1,0),diff.normalize());
    o.position.copy(a).lerp(b,.5);
    return o;
  };
  const light=(where,intensity,color)=>{
    let l=new T.DirectionalLight(color,intensity); l.position.set(...where); scene.add(l);
  };
  scene.add(new T.HemisphereLight(0xfff4e9,0x796f72,1.02));
  light([-130,250,180],1.85,0xfff4df);
  light([185,-15,60],.76,0xc4ddff);
  light([120,180,-130],1.25,0xffead4);
  light([0,-100,140],.32,0xffe7e5);
  function tex(w,h,fn) {
    const c=document.createElement('canvas');c.width=w;c.height=h;fn(c.getContext('2d'));
    const t=new T.CanvasTexture(c);t.colorSpace=T.SRGBColorSpace;t.anisotropy=Math.min(8,renderer.capabilities.getMaxAnisotropy());return t;
  }
  // Grain, pores and a subtle polished edge. Seeded so the material stays put.
  let seed=9;const rand=()=>((seed=seed*16807%2147483647)-1)/2147483646;
  // A compact photographic studio is used only for reflections. The set
  // remains fixed as the camera orbits around the physical scene.
  renderer.toneMapping=T.ACESFilmicToneMapping;
  renderer.toneMappingExposure=.99;
  const pm=new T.PMREMGenerator(renderer);
  const studio=new T.Scene();
  studio.background=new T.Color(0x41454b);
  const panel=(x,y,z,w,h,brightness,color)=>{
    const m=new T.MeshBasicMaterial({color,side:T.DoubleSide});
    m.color.multiplyScalar(brightness);
    const card=new T.Mesh(new T.PlaneGeometry(w,h),m);
    card.position.set(x,y,z);card.lookAt(0,0,0);studio.add(card);
  };
  panel(2,7,4,11,4,5.1,0xfff6e5);
  panel(-7,2,2,3.1,8,4.3,0xd8efff);
  panel(6,-1,3,2.6,10,4,0xd2f2fc);
  panel(-1,-5,-5,11,1.9,2.3,0xffe1b4);
  panel(0,5,-8,15,2.4,6,0xfff2d6);
  panel(1,1,8,1.6,9,.43,0xe1f6fd);
  panel(-2.75,-2.7,8,3.3,6.2,2.4,0xe4f1ff);
  panel(3.75,-1.7,7,3.8,1.8,2.9,0xfff1e3);
  panel(1.5,-3.85,7,10,1.2,2.1,0xeee7db);
  scene.environment=pm.fromScene(studio,.026,.1,60).texture;
  scene.environmentIntensity=.73;
  pm.dispose();studio.children.forEach(o=>{o.geometry.dispose();o.material.dispose()});
  const metal=(color,metalness,roughness,props={})=>new T.MeshStandardMaterial({color,metalness,roughness,...props});
  const lacquer=(color,roughness=.3,props={})=>new T.MeshPhysicalMaterial({color,roughness,metalness:.12,clearcoat:.72,clearcoatRoughness:.20,...props});
  const chrome=metal(0xe5e5df,.92,.21),brass=metal(0xe9bb76,.90,.225),darkSteel=metal(0x474951,.8,.3);
  const well=metal(0x10141a,.48,.37),nickel=metal(0xbfc6c5,.88,.275);
  const binding=metal(0xffe4b0,.29,.33),ivory=lacquer(0xe8e2ce,.34),black=lacquer(0x111518,.35);
  function cap(x,y,z,r,h,mat,n=26,rTop=r){
    const g=mesh(new T.CylinderGeometry(rTop,r,h,n),mat,x,y,z);
    g.rotation.x=Math.PI/2;return g;
  }
  function torus(x,y,z,r,h,mat){
    return mesh(new T.TorusGeometry(r,h,7,40),mat,x,y,z);
  }
  const screwGeo=new T.CylinderGeometry(1.83,1.9,.62,18);
  function screw(x,y,z,r=1,m=brass){
    const mount=mesh(screwGeo,m,x,y,z);mount.rotation.x=Math.PI/2;mount.scale.setScalar(r);
    const angle=rand()*Math.PI;
    for(let j=0;j<2;j++)box(x,y,z+.335*r,2.32*r,.43*r,.05*r,well).rotation.z=angle+j*Math.PI/2;
  }
  // Momose MJS-Hollow Premium/FT #17302 study. Millimetres, bridge at +324.
  // Half-width and string centres agree with the tapered MuJoCo contact model.
  const nut=-324,end=wire(22)+5;
  const half=x=>Math.min(28,21+(x+324)*.0146);
  function plate(shape,z,depth,edge,mat,side=mat,n=3){
    const geo=new T.ExtrudeGeometry(shape,{depth,bevelThickness:edge,bevelSize:edge,bevelSegments:n,curveSegments:12,bevelEnabled:!!edge});
    return mesh(geo,[mat,side],0,0,z);
  }
  function rounded(x,y,w,h,r){
    const m=new T.Shape(),u=x-w/2,v=y-h/2,a=u+w,b=v+h;
    m.moveTo(u+r,v);m.lineTo(a-r,v);m.quadraticCurveTo(a,v,a,v+r);
    m.lineTo(a,b-r);m.quadraticCurveTo(a,b,a-r,b);
    m.lineTo(u+r,b);m.quadraticCurveTo(u,b,u,b-r);
    m.lineTo(u,v+r);m.quadraticCurveTo(u,v,u+r,v);m.closePath();return m;
  }
  function mapPlate(o,x0,x1,y0,y1){
    const pos=o.geometry.attributes.position,uv=o.geometry.attributes.uv;
    for(let i=0;i<pos.count;i++)uv.setXY(i,(pos.getX(i)-x0)/(x1-x0),(pos.getY(i)-y0)/(y1-y0));
    return o;
  }
  const steel=metal(0xa6aaad,.86,.27);
  const chassis=metal(0x191b1f,.28,.33);
  const phenolic=lacquer(0x191b1e,.31,{clearcoat:.38,metalness:.07,clearcoatRoughness:.21});
  const cover=metal(0x2d2d30,.11,.34);
  const wood=tex(1024,192,g=>{
    g.fillStyle='#834422';g.fillRect(0,0,1024,192);
    for(let i=0;i<780;i++){
      const y=rand()*200-4;
      g.beginPath();g.moveTo(0,y);g.bezierCurveTo(212,y+8,603,y-6,1024,y+rand()*4);
      g.strokeStyle=rand()>.5?'#3115062c':'#e99b4425';g.lineWidth=rand()*1.35+.21;g.stroke();
    }
  });
  const woodcoat=lacquer(0xf8dbb1,.36,{map:wood,metalness:.03,clearcoat:.35});
  const neckmat=metal(0x985735,.025,.36);
  const grain=tex(2048,288,g=>{
    g.fillStyle='#43251c';g.fillRect(0,0,2048,288);
    for(let j=0;j<1750;j++){
      const x=rand()*2300-520,y=rand()*300,b=rand()*980;
      g.beginPath();g.moveTo(x,y);g.bezierCurveTo(x+b*.28,y+Math.sin(y*.082)*3,x+b*.82,y+rand()*2,x+b,y+2);
      g.strokeStyle=rand()<.47?'rgba(193,105,68,'+rand()*.19+')':'rgba(11,5,4,'+rand()*.44+')';
      g.lineWidth=.33+rand()*1.46;g.stroke();
    }
    for(let j=0;j<18600;j++){
      g.fillStyle=rand()>.19?'#140a064b':'#db9a6d59';
      g.fillRect(rand()*2048,rand()*288,.75+rand()*9,.42+rand()*.94);
    }
  });
  const board=metal(0xeee5e2,.04,.49,{map:grain,bumpMap:grain,bumpScale:.1});
  const neckPlan=new T.Shape();
  neckPlan.moveTo(nut,-half(nut));neckPlan.lineTo(end,-half(end));neckPlan.lineTo(end,half(end));neckPlan.lineTo(nut,half(nut));neckPlan.closePath();
  mapPlate(plate(neckPlan,-5.93,5.55,.33,board,board),nut,end,-28,28);
  const shellBack=new T.CylinderGeometry(1,1,end-nut,34,1,false,Math.PI/2,Math.PI);
  shellBack.rotateZ(-Math.PI*.5);shellBack.translate((end+nut)/2,0,0);
  const sp=shellBack.attributes.position;
  for(let i=0;i<sp.count;i++){
    const x=sp.getX(i),w=half(x);
    sp.setXYZ(i,x,sp.getY(i)*w,-5.7+sp.getZ(i)*(15.3+(x-nut)*.0045));
  }
  shellBack.computeVertexNormals();mesh(shellBack,neckmat);
  box(nut,0,-1.27,4.15,42,5.56,ivory);
  const nacre=metal(0xebe7d7,.23,.35);
  for(let f=1;f<=22;f++){
    const x=wire(f),cx=(x+wire(f-1))*.5,w=half(x)-.5;
    box(x+.05,0,.013,2.55,2*w,.066,well);
    line(vec(x,-w,.21),vec(x,w,.21),1.02,chrome);
    for(let k of [-1,1])ball(x,w*k,.21,1.02,.57,.88,nickel);
    if([3,5,7,9,12,15,17,19,21].includes(f)){
      for(const y of f===12?[-9.9,9.9]:[0]){
        cap(cx,y,.036,3.22,.12,nacre,35);
        const sx=cx+y*.6;
        cap(sx,half(sx)+.11,-2.86,1.02,.62,nacre,14).rotation.x=0;
      }
    }
  }
  const switchStick=new T.Group();
  if(acoustic){
    buildAcoustic({T,vec,mesh,line,plate,mapPlate,metal,lacquer,tex,rand,cap,ball,box,torus,
      rounded,string,nut,woodcoat,neckmat,board,nickel,brass,ivory,well});
  }else buildElectric();
  function buildElectric(){
  // Offset waist. The sound port cuts through the top into a dark recessed chamber.
  const body=new T.Shape();
  body.moveTo(126,25.6);
  body.bezierCurveTo(130,56,111,62,76,78);
  body.bezierCurveTo(27,98,37,134,81,135);
  body.bezierCurveTo(142,137,191,100,258,120);
  body.bezierCurveTo(314,137,392,188,457,142);
  body.bezierCurveTo(506,107,506,28,505,-15);
  body.bezierCurveTo(503,-106,483,-164,411,-166);
  body.bezierCurveTo(342,-168,316,-122,251,-120);
  body.bezierCurveTo(213,-119,146,-157,121,-111);
  body.bezierCurveTo(105,-80,132,-64,143,-54);
  body.bezierCurveTo(152,-45,155,-34,151,-25.5);
  body.closePath();
  const port=new T.Path();
  port.moveTo(250,70);
  port.bezierCurveTo(248,55,267,53,270,61);
  port.bezierCurveTo(272,66,266,69,262,67);
  port.bezierCurveTo(271,72,292,77,322,77);
  port.lineTo(343,78);port.lineTo(354,85);
  port.bezierCurveTo(376,96,401,101,410,101);
  port.bezierCurveTo(401,90,417,88,421,97);
  port.bezierCurveTo(427,107,418,115,408,112);
  port.bezierCurveTo(376,104,373,103,340,101);
  port.lineTo(320,100);port.lineTo(308,94);
  port.bezierCurveTo(273,82,253,80,250,70);port.closePath();
  const grainFinish=tex(1536,1152,g=>{
    const p=g.createImageData(1536,1152),smooth=x=>x*x*(3-2*x);
    const clamp1=x=>x<0?0:x>1?1:x;
    const S=Math.sin;
    for(let j=0;j<1152;j++){
      const y=Math.abs(j-576)*.32;
      for(let i=0;i<1536;i++){
        const x=i*.32+28,X=x-375,Y=y+.74*S(.091*x)+.19*S(.47*x+.08*y);
        const poly=1.2*S(.022*x+.017*y)+2.3*S(.014*x-.047*y)+.61*S(.048*x+.070*y);
        const u=x+1.47*poly+.33*S(.11*y+.101*x)+.09*S(.62*y)+.45*S(.038*y+.22*x);
        const flame=.51*S(u*.63+S(u*.124)*1.9)+.27*S(u*1.278+.3*poly)+.14*S(u*2.37+.45*S(Y*.43))+.08*S(u*4.9+S(Y*.21));
        const streaks=.09*S(3.48*Y+.34*flame)+.056*S(1.53*Y+S(.015*x))+.055*S(8.46*Y+flame);
        const cloud=.06*S(.036*x+.067*Y)*S(.057*x)+.05*S(.081*x-1.2*S(.057*Y));
        const glow=smooth(clamp1(1.04-Math.hypot(X/254,Y/181)))+.04*S(.016*x+.044*y);
        const b=clamp1(.12+.79*glow+cloud+.155*flame+streaks*.66+(rand()-.5)*.072);
        const deep=smooth(clamp1((.48-b)*1.35));
        const gold=smooth(clamp1((b-.52)/.54));
        const k=4*(j*1536+i);
        p.data[k]=78+110*b+33*gold-23*deep;p.data[k+1]=133+72*b+9*gold-18*deep;
        p.data[k+2]=159+53*b-11*gold-13*deep;p.data[k+3]=255;
      }
    }
    g.putImageData(p,0,0);
  });
  const finish=lacquer(0xf4f8ff,.302,{map:grainFinish,metalness:.026,clearcoat:.78,clearcoatRoughness:.16});
  const cavity=metal(0x110d08,.03,.86);
  const backMat=metal(0x59402a,.02,.45);
  const rim=metal(0x714833,.05,.37);
  // Leave a wooden floor behind the port, and a bookmatched lacquered cap.
  mapPlate(plate(body,-48,27,5,woodcoat,rim,5),28,520,-184,184);
  const chamber=new T.Shape(port.getPoints(18));chamber.closePath();
  const darkHole=mesh(new T.ShapeGeometry(chamber),cavity,0,0,-15.92);
  body.holes.push(port);
  const top=mapPlate(plate(body,-18,7,1.23,finish,rim,4),28,520,-184,184);
  // Roll the outside edge of the top onto the deeper wooden back.
  const tp=top.geometry.attributes.position;
  for(let i=0;i<tp.count;i++){
    const x=tp.getX(i),y=tp.getY(i),z=tp.getZ(i);
    if(y>42&&y<119&&x>241&&x<436)continue;
    const bevel=Math.max(0,Math.min(1,(-z-11)/1.24));
    const extra=3.74*bevel;
    const angle=Math.atan2(y,(x-293)*.69);
    tp.setXYZ(i,x+extra*Math.cos(angle),y+extra*Math.sin(angle),z);
  }
  top.geometry.computeVertexNormals();
  // Black pickguard, recessed switches, two wide coil covers and a floating bridge.
  const guard=new T.Shape();
  guard.moveTo(143,29);
  guard.bezierCurveTo(128,76,81,78,79,101);
  guard.bezierCurveTo(76,126,189,83,231,66);
  guard.bezierCurveTo(264,53,289,61,311,56);
  guard.bezierCurveTo(329,52,327,37,327,26);
  guard.lineTo(327,-34);
  guard.bezierCurveTo(328,-75,412,-100,420,-133);
  guard.bezierCurveTo(424,-157,388,-151,354,-139);
  guard.bezierCurveTo(266,-95,244,-113,187,-117);
  guard.bezierCurveTo(135,-121,118,-95,152,-67);
  guard.bezierCurveTo(171,-51,170,-27,158,-26);
  guard.lineTo(154,-26);guard.lineTo(154,26);
  guard.closePath();
  plate(guard,-9.29,1.64,.55,phenolic,chassis);
  for(const [x,y] of [[92,101],[135,62],[168,88],[213,66],[263,51],[312,49],[344,-65],[388,-103],[405,-139],[327,-116],[231,-101],[142,-95],[183,-53]])screw(x,y,-6.9,1.08);
  for(const x of [192,228]){
    box(x,76-(x-192)*.34,-6.83,18,6,1,well).rotation.z=-.32;
    const y=76-(x-192)*.34;
    const drum=cap(x,y,-6.8,7.5,4.3,chassis,32);drum.rotation.x=Math.PI;drum.rotation.z=-.32;
    for(let k=0;k<11;k++){
      const a=(k-5)*.228;
      box(x+Math.sin(a)*7,y-Math.sin(a)*2.3,-6.65+Math.cos(a)*7.36,.48,4.15,.44,darkSteel).rotation.z=-.32;
    }
  }
  box(123,92,-6.42,16,6,1.6,well).rotation.z=-.33;
  box(119,93.45,-3.45,5.8,4.1,6.8,chassis).rotation.z=-.32;
  for(const [x,y] of [[110,96],[137,87.4]])screw(x,y,-6.9,.76,chrome);
  // Pickup positions are also used as spatial samples in the string synthesizer.
  for(const x of [179,288]){
    const housing=rounded(x,0,34.2,85,4.25);
    const trim=rounded(x,0,36.2,87,4.55);
    plate(trim,-7.02,.4,.32,well);
    plate(housing,-6.84,5.1,.72,cover);
    for(const i of [-1,1])for(const a of [-1,1]){
      cap(x+a*17.6,i*25.8,-4.02,3.82,4.8,cover);
      screw(x+a*17.74,i*25.8,-1.46,.82,darkSteel);
    }
    for(let s=1;s<=6;s++){
      const y=string(s,x);
      cap(x,y,-.97,2.67,.26,well);
      cap(x,y,-.78,2.29,.68,steel,24,2.18);
    }
  }
  const chromeGold=metal(0xf0cc88,.9,.18);
  // A three-position toggle, pot shafts with knurled side walls and a recessed socket.
  const swx=163,swy=-94;
  cap(swx,swy,-5.98,8,2.32,brass,24);cap(swx,swy,-4.35,6.23,2.03,chromeGold,6);
  cap(swx,swy,-2.87,3.72,1.23,chassis);
  switchStick.position.set(swx,swy,-2.43);
  const stem=line(vec(0,0,.05),vec(0,0,11),1.7,chromeGold);
  switchStick.add(stem);
  switchStick.add(cap(0,0,12.5,3.5,9.5,black,24,3.08));
  switchStick.add(ball(0,0,17.16,3.075,3.075,2.4,black));
  for(const [x,y] of [[267,-89],[330,-99]]){
    cap(x,y,-6.6,9.75,.82,chassis);
    cap(x,y,1.4,9.4,14.9,brass,48);
    torus(x,y,8.47,8.54,.88,chromeGold);
    cap(x,y,8.74,8.64,1.13,chromeGold,48,8.25);
    const knurl=new T.CylinderGeometry(9.55,9.55,10.4,100,1,true);
    const pk=knurl.attributes.position;
    for(let i=0;i<pk.count;i++)if(i%101%2)pk.setXYZ(i,pk.getX(i)*.955,pk.getY(i),pk.getZ(i)*.955);
    knurl.computeVertexNormals();mesh(knurl,brass,x,y,1.5).rotation.x=Math.PI/2;
    box(x-4.45,y,9.36,5.99,.6,.22,darkSteel);
  }
  cap(387,-129,-6.54,8.55,1.2,brass,32);cap(387,-129,-5.32,7.12,1.6,chromeGold,6);
  cap(387,-129,-4.36,4.8,1.1,brass);cap(387,-129,-3.72,3.63,.37,well);
  torus(387,-129,-3.62,3.99,.46,chromeGold);
  // Cylindrical Mustang saddles, six adjustment screws and tailpiece.
  plate(rounded(324,0,15,88,7.35),-6.9,2.6,.59,brass);
  for(const y of [-36.9,36.9]){
    cap(324,y,-3.63,4,1.6,chromeGold);cap(324,y,-2.73,1.68,.15,chassis,6);
  }
  for(let s=1;s<=6;s++){
    const y=string(s,324),x=324;
    line(vec(x-8.1,y,-2.59),vec(x+10.25,y,-2.59),1.08,nickel);
    for(const t of [-1,1]){
      line(vec(x,y+t*.61,-2.28),vec(x,y+t*4.94,-2.28),4.27,chromeGold);
    }
    line(vec(x,y-.63,-2.28),vec(x,y+.63,-2.28),3.82,brass);
    line(vec(x+7.71,y,-2.36),vec(x+9.3,y,-2.36),2.55,brass);
    line(vec(x+9.5,y-1.38,-2.36),vec(x+9.5,y+1.38,-2.36),.39,well);
  }
  const tail=new T.Shape();
  tail.moveTo(461,38);tail.lineTo(461,-38);
  tail.quadraticCurveTo(461,-47,450,-47);
  tail.bezierCurveTo(411,-47,374,-41,374,0);
  tail.bezierCurveTo(374,41,411,47,450,47);
  tail.quadraticCurveTo(461,47,461,38);tail.closePath();
  plate(tail,-9.39,1.37,.65,brass);
  for(const [x,y] of [[452,-39],[452,39],[423,41],[423,-41],[389,19],[389,-19],[429,0],[429,24],[429,-24]])screw(x,y,-7.19,1.3,chromeGold);
  plate(rounded(444,0,12,69,4),-7.45,.86,.34,chassis);
  line(vec(445,-33,-4.75),vec(445,33,-4.75),4.24,chromeGold);
  cap(408,-22,-5.82,5.16,4.82,chromeGold);
  cap(408,-22,-3.25,3.15,.17,well);
  cap(400,0,-6.71,6.04,1.6,brass);
  cap(400,0,-5.72,2.38,.95,well,6);
  box(413,24.4,-6.8,15.6,3.6,.66,well);
  cap(411,24.4,-5.2,3.15,3.2,chromeGold);
  for(let s=1;s<=6;s++){
    const y=string(s,324);
    cap(441,y,-1.81,1.31,.72,darkSteel);
    line(vec(324,y,2.10),vec(442,y,-1.3),.104+s*.073,s>3?nickel:chrome);
    ball(442,y,-1.13,1.08,1.16,.9,brass);
  }
  // Back neck plate, screws and strap buttons.
  plate(rounded(152,0,64,50,5),-54.56,1.6,.62,brass);
  for(const x of [129,175])for(const y of [-18,18]){
    cap(x,y,-55.26,4,.75,chromeGold);
    box(x,y,-55.76,4.6,.84,.28,well);
  }
  for(const [x,y,dir] of [[49,114,-1],[510,0,1]]){
    line(vec(x-7*dir,y,-31),vec(x+3*dir,y,-31),3.83,brass);
    line(vec(x+2*dir,y,-31),vec(x+5*dir,y,-31),6.29,chromeGold);
  }
  // One-sided tuners with individual posts and string winds. The plain headstock carries no factory decal.
  const head=new T.Shape();
  head.moveTo(-326,20.96);
  head.bezierCurveTo(-340,20.96,-344,29.8,-358,30.15);
  head.lineTo(-488,49.34);
  head.bezierCurveTo(-526,55,-538,27,-521,6);
  head.bezierCurveTo(-508,-6,-488,2,-476,3);
  head.bezierCurveTo(-437,7,-412,-13,-380,-19.65);
  head.bezierCurveTo(-354,-25,-342,-20.4,-326,-21);
  head.closePath();
  mapPlate(plate(head,-20,12.2,1.6,woodcoat,neckmat),-536,-325,-26,59);
  for(let i=0;i<6;i++){
    const x=-361-i*25.4,y=20.45+i*3.62;
    const n=6-i;
    cap(x,y,-5.7,5.94,1.56,brass);torus(x,y,-4.97,4.88,.74,chromeGold);
    cap(x,y,-1.3,3.25,8.7,chromeGold);
    cap(x,y,2.91,3.67,1.41,brass);
    box(x,y,3.72,5,.84,.18,well).rotation.z=.132*(i+2);
    cap(x,y,-24.21,7.4,6.34,chromeGold);
    box(x,y,-25,15.74,12.12,5.43,brass);
    line(vec(x,y,-24.3),vec(x,y+20.3,-24.3),1.96,chromeGold);
    ball(x,y+22.36,-24.3,9.05,5.68,3.04,chromeGold);
    line(vec(nut,string(n,nut),2.1),vec(x,y-3.12,-2.55),.57-i*.077,nickel);
    for(let j=0;j<3;j++)torus(x,y,-2.7+j*(1.04-i*.12),3.4,.51-i*.058,nickel);
  }
  cap(-385,-6.2,-3.44,2.4,5.42,brass);
  box(-385,-6.16,.08,4.17,12.11,1.4,brass).rotation.z=.14;
  screw(-385,-6.15,.99,.92);
  }

  // The instrument coordinates are reflected once. Both hand meshes and poses
  // are already in the MuJoCo scene's right-handed world, with +X at the nut.
  const guitar=new T.Group();
  for(const child of scene.children.slice()){
    if(child.isMesh){guitar.add(child);child.receiveShadow=true;}
  }
  guitar.add(switchStick);scene.add(guitar);guitar.scale.x=-1;
  const key=scene.children.find(l=>l.isDirectionalLight);
  key.castShadow=true;
  key.position.set(-242,325,360);key.target.position.set(-132,0,0);scene.add(key.target);
  Object.assign(key.shadow.camera,{left:-435,right:435,top:280,bottom:-280,near:5,far:860});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.mapSize.set(1536,1536);key.shadow.bias=-.00038;key.shadow.normalBias=.48;
  renderer.shadowMap.enabled=true;renderer.shadowMap.type=T.PCFSoftShadowMap;
  const widths=[0,.19,.23,.28,.39,.49,.6];
  const wiresLive=[];
  // Show transverse displacement from the plucking section, plus the decaying normal modes.
  for(let s=1;s<=6;s++){
    const geo=new T.CylinderGeometry(widths[s],widths[s],648,9,80);
    geo.rotateZ(-Math.PI*.5);
    const centers=geo.attributes.position;
    for(let k=0;k<centers.count;k++)centers.setXYZ(k,centers.getX(k),centers.getY(k)+string(s,-centers.getX(k)),centers.getZ(k)+2.1);
    const item=mesh(geo,phong(acoustic&&s>=3?0xe6bb73:s>3?0xc6b99d:0xe1e1e0,88,0xbababb));
    const attr=geo.getAttribute('position');
    wiresLive.push({item,attr,base:attr.array.slice()});
  }
  const hands=[], mats=[];
  const tone=(m)=>{m.side=T.DoubleSide;mats.push(m);return m};
  // Preserve the E3M5 visual meshes and material assignments in the source MJCF.
  const handBlack=tone(metal(0x2a2a2a,.08,.403));
  const handGrey=tone(metal(0xcecece,.03,.52));
  const handMetal=tone(metal(0xe5e5e5,.63,.34));
  const pickMat=tone(metal(0xf1a350,.06,.42));
  // Average area-weighted normals only on the same smooth side of a crease.
  function finishNormals(geo){
    const pos=geo.attributes.position,ix=geo.index.array;
    const adjacency=Array.from({length:pos.count},()=>[]);
    const flat=[],v=vec(),b=vec(),c=vec();
    for(let j=0;j<ix.length;j+=3){
      v.fromBufferAttribute(pos,ix[j]);b.fromBufferAttribute(pos,ix[j+1]);c.fromBufferAttribute(pos,ix[j+2]);
      const face=vec().crossVectors(b.sub(v),c.sub(v)).normalize();
      flat.push(face);
      for(let a=0;a<3;a++)adjacency[ix[j+a]].push(face);
    }
    const n=new Float32Array(ix.length*3);
    for(let j=0;j<ix.length;j++){
      const f=flat[Math.floor(j/3)];v.set(0,0,0);
      for(const q of adjacency[ix[j]])if(f.dot(q)>.61)v.add(q);
      v.normalize().toArray(n,j*3);
    }
    const expanded=geo.toNonIndexed();
    expanded.setAttribute('normal',new T.BufferAttribute(n,3));return expanded;
  }
  const point=vec(),quat=new T.Quaternion(),aim=vec();
  let track,mode=0,labels=true,tNow=origin,view=0,drag=false;
  const numbers=[],pins=[];
  const htmlpin=(cls,txt)=>{
    const e=document.createElement('span');e.className=cls;e.textContent=txt;
    overlay.append(e);e.hidden=true;return e;
  };
  for(let f=1;f<=22;f++)numbers.push({el:htmlpin('fret',f),pt:vec(-(wire(f)+wire(f-1))/2,32,0),f});
  for(let i=0;i<5;i++){
    const ring=mesh(new T.RingGeometry(5.6,6.25,44),new T.MeshBasicMaterial({color:0xc2fc70,side:T.DoubleSide}));
    ring.visible=false;
    pins.push({el:htmlpin('finger',symbols[i+1]),pt:vec(),ring});
  }
  const pickPin=htmlpin('finger plectrum','Pick');
  const pickPt=vec();
  // Undo the visual mesh offset to recover the distal frame. Keep the
  // tip distances in sync with the contact patches in right_hand.py.
  const pads={},thumbPick=new T.Group();
  const band=new T.Mesh(new T.TorusGeometry(10.4,1.25,10,32),pickMat);
  band.position.z=21;
  const blade=new T.Mesh(new T.ConeGeometry(7,18,16),pickMat);
  blade.geometry.rotateX(Math.PI/2);blade.scale.y=.34;blade.position.z=30;
  thumbPick.add(band,blade);scene.add(thumbPick);thumbPick.visible=false;
  let flatPick;
  const rightMarkers=Array.from({length:5},()=>{
    const ring=mesh(new T.RingGeometry(4.3,5.4,32),new T.MeshBasicMaterial({color:0xffb258,side:T.DoubleSide}));
    ring.visible=false;return ring;
  });
  function padPoint(tool,target){
    const pad=pads[tool==='thumb'?'p':tool];
    const rotation=quat.copy(pad.obj.quaternion).multiply(pad.inverse);
    target.set(0,0,tool==='thumb'?39:tool==='p'?34:31).sub(pad.offset)
      .applyQuaternion(rotation).add(pad.obj.position);
  }
  const bar=mesh(new T.PlaneGeometry(9,1),new T.MeshBasicMaterial({color:0xbdff82,transparent:true,opacity:.42,depthWrite:false}));
  bar.visible=false;
  const marks=rig.geometry.length*7;
  function install(data,animation){
    const geos=rig.meshes.map(([n,o,count,faces])=>{
      const g=new T.BufferGeometry();
      g.setAttribute('position',new T.BufferAttribute(new Float32Array(data,o,count*3),3));
      g.setIndex(new T.BufferAttribute(new Uint16Array(data,o+12*count,faces),1));
      return finishNormals(g);
    });
    let finger=0;
    for(const [body,idx,name,offset,rot] of rig.geometry){

      const mat=name==='plectrum'?pickMat:name.endsWith('forearm_0')?handGrey:
        name.endsWith('wrist')||name.endsWith('f_knuckle')?handMetal:handBlack;
      const obj=mesh(geos[idx],mat);
      obj.castShadow=obj.receiveShadow=true;
      if(name==='plectrum')flatPick=obj;
      if(name==='rh_f_distal_pst'||name==='rh_th_distal_pst'){
        const key=name==='rh_th_distal_pst'?'p':'imac'[finger++];
        pads[key]={obj,inverse:new T.Quaternion().fromArray(rot).invert(),offset:vec(...offset)};
      }
      hands.push(obj);
    }
    track=new Float32Array(animation);
    if(track.length!==rig.stride*rig.n)throw Error('Unexpected MuJoCo motion data');
    $('rigLoading').hidden=true;
    displayMode();draw(tNow);
  }
  replayTrack(session.replay,rig,duration,T).then(track=>install(bytes64(shadowData).buffer,track)).catch(err=>{
    console.error(err);$('rigLoading').textContent='Invalid hand trajectory.';
  });
  let width=1,height=1,yaw=.15,pitch=.23,zoom=1;
  function pin(el,pt,margin=12){
    const q=point.copy(pt).project(camera);
    const x=.5*width*(q.x+1),y=.5*height*(1-q.y);
    const show=x>margin&&x<width-margin&&y>margin&&y<height-margin&&q.z<1;
    el.hidden=!show;
    if(show)el.style.transform='translate('+x.toFixed(1)+'px,'+y.toFixed(1)+'px) translate(-50%,-50%)';
  }
  // A finger can lift, stretch or jump to an open string between attacks.
  // Frame the entire played range once so none of those gestures moves the guitar.
  const frets=lesson.events.flatMap(e=>[e.fret,e.slide_to]).filter(f=>f>0);
  const nutSide=-slot(frets.length?Math.min(...frets):1);
  const bridgeSide=-slot(frets.length?Math.max(...frets):4);
  const fretCenter=(nutSide+bridgeSide)/2;
  const fretWidth=Math.max(235,nutSide-bridgeSide+145);
  // In the angled view the length of the neck also spans screen height.
  const angleHeight=158+.55*(nutSide-bridgeSide);
  const pickingEdge=-387,frettingEdge=nutSide+80;
  const bothCenter=(pickingEdge+frettingEdge)/2;
  const bothWidth=Math.max(540,frettingEdge-pickingEdge);
  function refresh(){
    switchStick.rotation.y=(pickupMode-1)*.43;
    if(!width||!height)return;
    const e=currentEvent(tNow);
    const all=view===4,both=view===0;
    const area=all?Math.max(acoustic?440:379,(acoustic?1170:1120)*height/width):both?Math.max(246,bothWidth*height/width):
               view===2?Math.max(151,260*height/width):Math.max(view===3?angleHeight:158,fretWidth*height/width);
    const dist=area/(2*Math.tan(camera.fov*Math.PI/360))/zoom;
    if(all)aim.set(acoustic?-24:1,acoustic?0:-8,acoustic?-41:-5);
    else if(both)aim.set(bothCenter,-4,3);
    else if(view===2)aim.set(-253,0,13);
    else aim.set(fretCenter,-6,1);
    camera.far=Math.max(1650,dist+1000);camera.updateProjectionMatrix();
    camera.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch));
    camera.position.multiplyScalar(dist).add(aim);
    camera.lookAt(aim);camera.updateMatrixWorld();
    renderer.render(scene,camera);
    for(const x of numbers){
      x.el.classList.toggle('hot',x.f===e.f);
      if(all||(both&&width<500&&x.f!==e.f&&(![5,9,12,15,19].includes(x.f)||Math.abs(x.f-e.f)<=1))||view===2||Math.abs(Math.cos(yaw))<.5||Math.abs(pitch)>1.10||((both||width<490)&&x.f!==e.f&&![3,5,7,9,12,15,17,19,21].includes(x.f)))x.el.hidden=true;
      else pin(x.el,x.pt);
    }
    if(!track)return;
    pins.forEach(({pt,el,down,ring},i)=>{
      if(all||!labels||view===2||(!down&&(mode===2||i===4||both))||Math.cos(yaw)<-.15){el.hidden=true;return}
      el.className='finger'+(down?' down':'')+(e.d===i+1&&down?' playing':'');
      pin(el,mode===2?ring.position:pt,13);
    });
    if(all||!labels||view===1||view===3)pickPin.hidden=true;
    else pin(pickPin,pickPt,20);
  }
  function resize(){
    width=mount.clientWidth;height=mount.clientHeight;
    if(!width||!height)return;
    camera.aspect=width/height;camera.updateProjectionMatrix();
    renderer.setSize(width,height,false);refresh();
  }
  new ResizeObserver(resize).observe(mount);
  const presets=[[.15,.23],[-.23,.21],[.47,.62],[.78,.64],[.02,.13]];
  function preset(i){
    view=i;[yaw,pitch]=presets[i];zoom=1;
    mount.dispatchEvent(new CustomEvent('view',{detail:i}));
  }
  function setView(i=0){
    direct(false);preset(i);refresh();
  }
  // Optional automatic cuts use fixed cameras. The source clock makes seeking,
  // looping and changing playback rate independent of the previous frame.
  const sequence=[0,1,0,2,0,3,0,2,4];
  const shotCount=Math.max(2,Math.floor(duration/8));
  let directed=false,lastShot=-1;
  function shot(t){
    const i=clamp(Math.floor(t*shotCount/duration),0,shotCount-1);
    if(lastShot===i)return;
    lastShot=i;
    preset(sequence[i%sequence.length]);
  }
  function direct(enabled){
    directed=enabled;lastShot=-1;
    const button=document.getElementById('autoCam');
    if(button){button.setAttribute('aria-pressed',String(enabled));button.classList.toggle('chosen',enabled)}
    if(enabled)draw(tNow);
  }
  const pts=new Map();
  const span=()=>{const [a,b]=pts.values();return a&&b?Math.hypot(a.x-b.x,a.y-b.y):0;};
  canvas.addEventListener('pointerdown',e=>{
    if(e.button!==0)return;
    canvas.setPointerCapture(e.pointerId);
    pts.set(e.pointerId,{x:e.clientX,y:e.clientY});
  });
  function manual(){
    if(directed)direct(false);
    mount.dispatchEvent(new CustomEvent('view',{detail:-1}));
  }
  canvas.addEventListener('pointermove',e=>{
    const p=pts.get(e.pointerId);if(!p)return;
    const d=span(),dx=e.clientX-p.x,dy=e.clientY-p.y;p.x=e.clientX;p.y=e.clientY;
    if(!dx&&!dy)return;
    manual();
    if(pts.size===1){yaw-=dx*.008;pitch=clamp(pitch+dy*.008,-1.51,1.51)}
    else if(d>4)zoom=clamp(zoom*span()/d,.42,3.25);
    refresh();
  });
  for(const s of ['pointerup','pointercancel','lostpointercapture'])canvas.addEventListener(s,e=>pts.delete(e.pointerId));
  canvas.addEventListener('wheel',e=>{
    e.preventDefault();manual();
    zoom=clamp(zoom*Math.exp(-e.deltaY*(e.deltaMode?.035:.00165)),.42,3.25);refresh()
  },{passive:false});
  canvas.addEventListener('dblclick',()=>setView(0));
  function displayMode(){
    for(let h of hands){
      h.visible=mode!==2||(h.material===pickMat&&labels);
      h.castShadow=mode===0;
    }
    for(let m of mats){
      if(m===pickMat)continue;
      m.transparent=mode===1;m.opacity=mode===1?.17:1;m.depthWrite=mode!==1;m.needsUpdate=true;
    }
  }
  function draw(t){
    tNow=t;if(directed)shot(t-origin);
    if(!track){refresh();return}
    const sec=Math.max(0,t-origin),frame=clamp(sec*rig.fps,0,rig.n-1);
    const a=Math.floor(frame),u=frame-a,I=a*rig.stride,J=Math.min(a+1,rig.n-1)*rig.stride;
    const at=o=>track[I+o]*(1-u)+track[J+o]*u;
    for(let i=0;i<hands.length;i++){
      const x=hands[i],o=7*i;
      x.position.set(at(o),at(o+1),at(o+2));
      x.quaternion.fromArray(track,I+o+3).slerp(quat.fromArray(track,J+o+3),u);
    }
    const pose=samplePose(t),e=currentEvent(t),gesture=motionAt(t);
    pins.forEach((obj,i)=>{
      const k=marks+i*3;
      obj.pt.set(at(k),at(k+1),at(k+2)+7);
      let [f,s,l]=pose[i];obj.down=l<.94;
      if(gesture&&gesture.ev.d===i+1){
        f=gesture.f;s=gesture.ev.s+(gesture.vib?.158*gesture.c/20:0);
      }
      obj.ring.position.set(-slot(f),string(s,slot(f)),3.05);
      obj.ring.visible=obj.down&&labels;
    });
    const barreFinger=pose.findIndex(p=>p[3]>.73);const flat=barreFinger>=0;
    bar.visible=flat&&labels;
    if(flat){
      const anchor=pose[barreFinger],a=string(anchor[1],slot(anchor[0])),b=string(barreFinger===1||anchor[1]<4?1:2,slot(anchor[0]));
      bar.position.set(-slot(anchor[0]),(a+b)/2,3.01);bar.scale.y=a-b+4;
    }
    const pk=marks+15;
    const grip=gripAt(sec);
    const held=grip.rightHand!=='fingerstyle';
    flatPick.visible=held&&!grip.thumbPick&&(mode!==2||labels);
    thumbPick.visible=!!grip.thumbPick&&(mode!==2||labels);
    if(thumbPick.visible){
      const p=pads.p;
      thumbPick.quaternion.copy(p.obj.quaternion).multiply(p.inverse);
      thumbPick.position.copy(p.offset).negate().applyQuaternion(thumbPick.quaternion).add(p.obj.position);
    }
    canvas.dataset.rightHand=grip.rightHand||'pick';
    const recent=lastPick(sec+.013);
    const active=recent&&sec-recent.at<.19?events[recent.i]:null;
    const playing=active&&active.rightHand===grip.rightHand&&!!active.thumbPick===!!grip.thumbPick;
    const target=playing?active:byOnset.get(grip.onset)?.find(x=>x.s===grip.string);
    const partners=target?.motion==='pinch'?byOnset.get(target.t):[target];
    rightMarkers.forEach((ring,i)=>{
      const part=partners[i];
      ring.visible=false;
      if(!part)return;
      if(part.pluck&&part.pluck!=='pick')padPoint(part.pluck,ring.position);
      else if(part.thumbPick)padPoint('thumb',ring.position);
      else ring.position.set(at(pk),at(pk+1),at(pk+2));
      ring.visible=labels&&ring.position.z<6;
    });
    pickPt.copy(rightMarkers[0].position);
    pickPt.x+=19;pickPt.y-=13;pickPt.z+=3;
    pickPin.textContent=target?.rightHand?partners.map(toolName).join('+'):
      playing?(recent.stroke>0?'Up':'Down'):'Pick';
    pickPin.className='finger plectrum'+(playing?' accent':'');
    for(let i=0;i<6;i++){
      const st=wiresLive[i],offset=pk+3+i*2;
      const hit=attacksByString[i].findLast(v=>v.at<=sec);
      const age=hit?sec-hit.at:9;
      const amp=age<1.8?Math.min(1.5,.68+(hit.contact?.[3]||0))*.88*Math.exp(-(events[hit.i].muted?44:3.5)*age):0;
      st.item.material.emissive.setRGB(amp*.51,amp*.33,amp*.09);
      const moving=gesture&&gesture.ev.s===i+1;
      const activeFret=events.findLast(ev=>ev.s===i+1&&ev.t<=t&&t<=ev.end&&!ev.muted);
      const x1=moving?-wire(gesture.f):activeFret?-wire(activeFret.f):hit?-wire(hit.f):324,y=at(offset),z=at(offset+1);
      const deflect=moving&&gesture.vib?.158*gesture.c/20*(6.96+(324-x1)*3.44/648):0;
      const A=st.attr.array,base=st.base;
      for(let j=0;j<A.length;j+=3){
        const x=base[j],r=clamp((x+324)/(x1+324),0,1);
        const w=Math.max(0,Math.min((x+324)/72,(x1-x)/(x1+252)));
        const bend=x<=x1?r:clamp((324-x)/(324-x1),0,1);
        A[j+1]=base[j+1]+deflect*bend+y*w+amp*Math.sin(Math.PI*r)*Math.sin(age*74);
        A[j+2]=base[j+2]+z*w+amp*.62*Math.sin(Math.PI*r)*Math.cos(age*74);
      }
      st.attr.needsUpdate=true;
    }
    refresh();
  }
  resize();
  return {draw,setView,refresh,direct,setLabels(v){labels=v;displayMode();draw(tNow)},setHand(v){mode=v;displayMode();draw(tNow)}};
}


const $=id=>document.getElementById(id);
const clamp=(n,lo,hi)=>Math.min(hi,Math.max(lo,n));
const icons={
  cube:'M12 2 3 7v10l9 5 9-5V7L12 2ZM3 7l9 5 9-5m-9 5v10M7.5 4.5l9 5',
  film:'M4 4h16q2 0 2 2v12q0 2-2 2H4q-2 0-2-2V6q0-2 2-2Zm6 5 5 3-5 3V9Z',
  play:'M6 4.7q0-2 2-1l12 7.2q1.7 1.1 0 2.2L8 20.3q-2 1-2-1Z',
  pause:'M6 4h3v16H6zM15 4h3v16h-3z',
  prev:'M5 5v14M19 5 8 12l11 7V5Z',
  next:'M19 5v14M5 5l11 7-11 7V5Z',
  back:'M5 5v14M17 6l-6 6 6 6',
  forward:'M19 5v14M7 6l6 6-6 6',
  loop:'M16 2l3 3-3 3m2-3H7a5 5 0 0 0-5 5v2m6 10-3-3 3-3m-2 3h11a5 5 0 0 0 5-5v-2',
  sound:'M3 9h4l5-5v16l-5-5H3V9Zm13-1a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14',
  mute:'M3 9h4l5-5v16l-5-5H3V9Zm13 0 6 6m-6 0 6-6',
  hand:'M5 14V6.5a1.55 1.55 0 0 1 3.1 0V12 4a1.6 1.6 0 0 1 3.2 0v7-8a1.6 1.6 0 0 1 3.2 0v9-6.6a1.6 1.6 0 0 1 3.2 0V14l1.4-2.8c1.3-2.2 3.8-1 3 1l-2.8 6.2c-1.5 3-3 3.5-6.8 3.5-3 0-5-.9-6.7-3L2 14c-1-1.5.7-3.2 2-1.4Z',
  reset:'M3 10a9 9 0 1 1 2 8M3 4v6h6',
  expand:'M9 4H4v5M15 4h5v5M4 15v5h5m11-5v5h-5',
  contract:'M4 9h5V4m6 0v5h5M4 15h5v5m6 0v-5h5',
  dots:'M12 22a10 10 0 1 1 .01 0ZM7 10V8l2-1v10m-2 0h4m2-8c.8-3 5-2.2 4.5.5-.2 1.6-2 3.4-4.5 7.5h5',
  info:'M12 22a10 10 0 1 1 .01 0ZM12 11v5M12 7v.2',
  close:'M5 5l14 14M19 5 5 19',
  lesson:'M9 17c0-3-4-4-4-9a7 7 0 1 1 14 0c0 5-4 6-4 9H9Zm1 4h4',
  orbit:'M3 14c-4-8 21-9 19-1-.8 3-12 5-16 2m3-2-3 2 1 3M12 10a2 2 0 1 1-.1 0',
  down:'M5 8.5l7 7 7-7',
  tab:'M2 5h20M2 10h20M2 15h20M2 20h20M6 3v4m10 6v4m-5-9v4',
  target:'M12 19a7 7 0 1 1 .01 0ZM12 2v5m0 10v5M2 12h5m10 0h5m-10 0h.1',
  download:'M12 3v12M7 10l5 5 5-5M4 16v5h16v-5'
};
function icon(name){
  return '<svg viewBox="0 0 24 24" aria-hidden="true" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round" fill="'+(['prev','next','play','pause'].includes(name)?'currentColor':'none')+'"><path d="'+icons[name]+'"/></svg>';
}
document.querySelectorAll('[data-icon]').forEach(e=>e.innerHTML=icon(e.dataset.icon));
const video=$('video'), wave=$('wave'), rail=$('rail');
const clock=t=>String(Math.floor(Math.max(0,t)/60)).padStart(2,'0')+':'+(Math.max(0,t)%60).toFixed(2).padStart(5,'0');
let seg=0,loop=-1,time=origin, selected=null;
function activeSegment(t){return Math.max(0,segments.findLastIndex(e=>e.start<=t+.0005))}
function pitchLine(e){
  if(e.muted)return 'String '+e.s+' · Mute · Release pressure';
  return pitchName(e.pitch)+' · String '+e.s+' · '+(e.f?'Fret '+e.f+' · '+digits[e.d]:'Open')+(e.rightHand?' · '+toolName(e):e.tech?' · '+e.tech:'')+(e.uncertain?' (estimated)':'');
}
for(const [i,name] of ['e','B','G','D','A','E'].entries()){
  const y=(i+.5)/6*100;
  $('strings').insertAdjacentHTML('beforeend','<span style="top:'+y+'%" title="String '+(i+1)+'">'+name+'</span>');
  rail.insertAdjacentHTML('beforeend','<div class="line" style="top:'+y+'%"></div>');
}
const joins=document.createElementNS('http://www.w3.org/2000/svg','svg');
rail.append(joins);
const notes=events.map(e=>{
  const el=document.createElement('button');
  el.className='note'+(e.uncertain?' guess':'');
  el.style.top=(e.s-.5)/6*100+'%';
  el.title=clock(e.t)+' '+pitchLine(e);
  el.setAttribute('aria-label',el.title);el.textContent=e.muted?'×':e.f;
  el.onclick=ev=>{ev.stopPropagation();pause();seek(e.t+.012);selected=e;paint(time)};
  el.onfocus=()=>{$('score').scrollLeft=0};
  rail.append(el);return el;
});
const bars=segments.map((s,i)=>{
  const btn=document.createElement('button');
  const chord=document.createElement('b'),label=document.createElement('small');
  chord.textContent=s.chord;label.textContent=s.title;btn.append(chord,label);
  btn.title=s.guide;
  btn.onclick=()=>{if(loop>=0)loop=i;seek(s.start+.001);};
  $('phrases').append(btn);
  const bar=document.createElement('div');
  bar.className='bar';rail.append(bar);
  return {bar,btn};
});
let px=180,offset=0,scoreWidth=0;
const sx=t=>18+(t-origin)*px;
function layoutScore(){
  const width=$('score').clientWidth,h=$('score').clientHeight;
  px=Math.max(356,(width-36)/duration);
  scoreWidth=duration*px+36;
  rail.style.width=scoreWidth+'px';
  joins.setAttribute('width',scoreWidth);joins.setAttribute('height',h);
  let lines='';
  bars.forEach(({bar},i)=>{bar.style.left=sx(segments[i].start)+'px'});
  events.forEach((e,i)=>{
    let x=sx(e.t);
    notes[i].style.left=x+'px';
    let p=events.slice(0,i).reverse().find(v=>v.s===e.s);
    const y=(e.s-.5)/6*h;
    if(e.vibrato){
      let path='';
      const start=Math.max(e.vibrato[0][0],e.t+13/px),stop=e.vibrato.at(-1)[0];
      for(let n=0;n<=68;n++){
        const t=start+(stop-start)*n/68;
        path+=(n?'L':'M')+sx(t).toFixed(1)+' '+(y-.23*valueAt(e.vibrato,t)).toFixed(1)+' ';
      }
      lines+='<path d="'+path+'" fill="none" stroke="#bddf84" stroke-width="1.8"><title>Vibrato</title></path>';
    }
    if(!p)return;
    if(/Slide in|Slide up|Slide down/.test(e.tech)&&p.f!==e.f){
      const direction=e.f>p.f?1:-1;
      // Leave the held portion level. A descending slide follows the last vibrato cycle.
      const start=Math.max(sx(p.t)+12,sx(e.slide?.[0][0]??p.t));
      const end=x-12;
      if(!p.vibrato&&start>sx(p.t)+15)lines+='<path d="M'+(sx(p.t)+12)+' '+y+' H'+start+'" fill="none" stroke="#b3c980" stroke-width="1.3"/>';
      lines+='<path d="M'+start+' '+(y+5*direction)+' L'+end+' '+(y-5*direction)+'" fill="none" stroke="#c8ea90" stroke-linecap="round" stroke-width="2"><title>'+p.f+' → '+e.f+' · '+(direction>0?'Slide up':'Slide down')+'</title></path>';
    }else if(/Hammer-on|Pull-off/.test(e.tech)){
      lines+='<path d="M'+(sx(p.t)+7)+' '+(y-5)+' Q'+(sx(p.t)+x)/2+' '+(y-16)+' '+(x-7)+' '+(y-5)+'" fill="none" stroke="#a9afa6"/>';
    }
  });
  joins.innerHTML=lines;
  scoreAt(time);
}
function scoreAt(t){
  const marker=segments[seg];
  $('phraseChip').textContent=String(seg+1).padStart(2,'0')+'   '+marker.title+'  /  '+marker.chord;
  const x=sx(t),w=$('score').clientWidth;
  offset=clamp(x-w*.34,0,Math.max(0,scoreWidth-w));
  rail.style.transform='translate3d('+(-offset)+'px,0,0)';
  $('cursor').style.left=(x-offset)+'px';
  const gesture=motionAt(t),ev=selected||gesture?.ev||currentEvent(t);
  events.forEach((e,i)=>{
    const lit=gesture&&!gesture.vib&&!selected ? (e.s===ev.s&&e.t<=t&&t<e.end) : Math.abs(e.t-ev.t)<.005 && t<e.end+.04;
    const name='note'+(e.uncertain?' guess':'')+(lit?' lit':t>=e.t&&t<e.end?' sustain':'');
    if(notes[i].className!==name)notes[i].className=name;
  });
  bars.forEach(({btn},i)=>btn.classList.toggle('on',i===seg));
  const chord=selected?[selected]:events.filter(e=>Math.abs(ev.t-e.t)<.004);
  const note=ev.muted?'Mute':gesture&&!gesture.vib&&!selected?'To '+pitchName(ev.pitch):chord.map(e=>pitchName(e.pitch)).join(' · ');
  const detail=gesture&&!gesture.vib&&!selected?'S'+ev.s+' · '+digits[ev.d]:ev.muted?'Release pressure · '+chord.map(e=>'S'+e.s).join(' → '):chord.length>1?chord.map(e=>'S'+e.s+' F'+e.f).join('  ·  '):'S'+ev.s+'  F'+ev.f+' · '+digits[ev.d];
  const dwell=ev.slide&&!gesture&&t>=ev.t&&t<ev.end&&ev.end-t>.001&&gestures.some(next=>next.s===ev.s&&next.slide&&next.t===ev.end&&next.slide[0][0]-ev.t>.09);
  const moveText=dwell?'Hold here':gesture?(gesture.vib?'Vibrato '+(gesture.c>0?'+':'')+Math.round(gesture.c)+' cents':(ev.slide?.[0][1]||gesture.ev.slide[0][1])+' → '+gesture.ev.f+' · '+(gesture.ev.f<gesture.ev.slide[0][1]?'Slide down':'Slide up')):'';
  const html='<b>'+note+'</b><span>'+detail+'</span>'+(ev.tech&&chord.length===1?'<span class="muted">'+(moveText||ev.tech)+'</span>':'')+(chord.some(e=>e.uncertain)?'<span class="tag">Est.</span>':'');
  if($('readout').innerHTML!==html){$('readout').innerHTML=html;$('readout').title=chord.map(pitchLine).join('\n')}
  if($('guide').textContent!==segments[seg].guide)$('guide').textContent=segments[seg].guide;
}
$('score').onclick=e=>{
  const x=e.clientX-$('score').getBoundingClientRect().left+offset;
  seek(origin+(x-18)/px);
};
new ResizeObserver(layoutScore).observe($('score'));
function paintWave(t){
  const c=wave.getContext('2d'),w=wave.clientWidth,h=wave.clientHeight,d=Math.min(2,devicePixelRatio);
  if(wave.width!==Math.round(w*d)||wave.height!==Math.round(h*d)){wave.width=Math.round(w*d);wave.height=Math.round(h*d)}
  c.setTransform(d,0,0,d,0,0);c.clearRect(0,0,w,h);
  const pos=s=>w*(s-origin)/duration;
  const range=segments[loop>=0?loop:seg],lo=pos(range.start),hi=pos(range.end);
  c.fillStyle=loop<0?'#c4ff7810':'#c4ff7824';
  c.fillRect(lo,0,hi-lo,h);
  c.fillStyle='#89919385';
  for(let s of segments.slice(1))c.fillRect(Math.round(pos(s.start)),2,.8,h-4);
  const trace=sourceAudio||!simWave?analysis.wave:simWave; const n=Math.max(1,Math.floor(w/3.2));
  for(let j=0;j<n;j++){
    const a=Math.floor(j*trace.length/n), b=Math.ceil((j+1)*trace.length/n);
    const v=Math.max(...trace.slice(a,b)),x=(j+.5)*w/n;
    const size=Math.max(2,v**.68*(h-6));
    c.fillStyle=x<pos(t)?'#c2f773':x>=lo&&x<hi?'#afb9b6':'#677073';
    c.fillRect(x-1,(h-size)*.5,2,size);
  }
  c.fillStyle='#d7ff9c';c.fillRect(clamp(pos(t),0,w-2),0,2,h);
}
new ResizeObserver(()=>paintWave(time)).observe(wave);
// Type 0, 500 PPQ with the selected tempo. Each string gets its own channel.
function makeMidi(){
  const asText=s=>Array.from(s,c=>c.charCodeAt(0));
  const vlq=num=>{const a=[num&127];while(num>>=7)a.unshift(128|(num&127));return a};
  const list=[];
  const us=Math.round(60000000/bpm),track=[0,255,81,3,us>>16,(us>>8)&255,us&255];
  // Set bend range to ±12 semitones independently on each of the six strings.
  for(let ch=0;ch<6;ch++){
    track.push(0,192+ch,acoustic?25:27);
    for(const [n,v] of [[101,0],[100,0],[6,12],[38,0],[101,127],[100,127]])track.push(0,176+ch,n,v);
  }
  const tick=t=>Math.max(0,Math.round(beats(t-origin)*500));
  for(let s=1;s<=6;s++){
    const groups=[];
    for(const e of events.filter(e=>e.s===s&&!e.muted)){
      if(e.slide&&groups.length)groups.at(-1).push(e);
      else groups.push([e]);
    }
    for(const group of groups){
      const first=group[0],end=group.at(-1).end,root=first.pitch;
      list.push([tick(first.release??first.t),143+s,root,/Hammer-on|Pull-off/.test(first.tech)?64:85]);
      const bend=(t,semi)=>{
        const q=clamp(Math.round(8192+8192*semi/12),0,16383);
        list.push([tick(t),223+s,q&127,q>>7]);
      };
      let changed=false;
      for(const e of group){
        for(const curve of [e.slide,e.vibrato])if(curve){
          changed=true;
          const start=curve[0][0],stop=curve.at(-1)[0],n=Math.ceil((stop-start)*180);
          for(let i=0;i<=n;i++){
            const t=start+(stop-start)*i/n,v=valueAt(curve,t);
            bend(t,curve===e.slide?v-first.f:e.pitch-root+v/100);
          }
        }
      }
      list.push([tick(end),127+s,root,0]);
      if(changed)bend(end,0);
    }
  }
  const rank=b=>b[1]<144?0:b[1]>=224?1:2;
  list.sort((a,b)=>a[0]-b[0]||rank(a)-rank(b));
  let past=0;
  for(let [t,...m] of list){track.push(...vlq(t-past),...m);past=t}
  track.push(...vlq(Math.round(beats(duration)*500)-past),255,47,0);
  return new Uint8Array([...asText('MThd'),0,0,0,6,0,0,0,1,1,244,...asText('MTrk'),0,0,track.length>>8,track.length&255,...track]);
}
$('save').onclick=()=>{
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([makeMidi()],{type:'audio/midi'}));a.download='DexGuitar.mid';
  document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(a.href),30000);
};

let pickupMode=1;
try{
  const v=location.hash==='#showcase'?'1':localStorage.getItem('dexGuitar.mjs.pickup');
  if(v!==null&&['0','1','2'].includes(v))pickupMode=Number(v);
}catch{}
let stage=null,bodyMode=0,detail=false,showTarget=false;
try{stage=makeStage($('stage'),$('pins'))}
catch(err){console.error(err);$('fallback').hidden=false}
function indicate(id,b){
  $(id).classList.toggle('chosen',b);$(id).setAttribute('aria-pressed',b);
}
function press(group,i){
  $(group).querySelectorAll('button').forEach((b,j)=>{b.classList.toggle('on',i===j);b.setAttribute('aria-pressed',i===j)});
}
$('stage').addEventListener('view',e=>{
  press('views',e.detail);
  if(e.detail===-1)$('orbitHint').style.opacity=0;
});
$('views').querySelectorAll('button').forEach(btn=>btn.onclick=()=>stage?.setView(+btn.dataset.view));
$('reset').onclick=()=>stage?.setView();
$('hand').onclick=()=>{
  bodyMode=(bodyMode+1)%3;
  $('hand').querySelector('span').textContent=['Solid','Ghost','Tips'][bodyMode];
  indicate('hand',bodyMode!==0);stage?.setHand(bodyMode);
};
$('labels').onclick=()=>{
  const value=!$('labels').classList.contains('chosen');
  indicate('labels',value);stage?.setLabels(value);
};
$('expand').onclick=()=>{
  const full=$('duo').classList.toggle('expanded');
  $('expand').querySelector('i').innerHTML=icon(full?'contract':'expand');
  $('expand').title=full?'Show both panels':'Expand the 3D view';
  $('expand').setAttribute('aria-label',$('expand').title);
};
function frameVideo(){
  const parent=$('screen'),w=parent.clientWidth,h=parent.clientHeight;
  if(!w||!h)return;
  const vw=video.videoWidth||720,vh=video.videoHeight||1280;
  const k=detail?Math.max(w/vw,h/vh)*1.55:Math.min(w/vw,h/vh);
  const marker=videoPoint(time);
  const width=vw*k,height=vh*k;
  const x=detail?clamp(w*.5-marker.x*width,w-width,0):(w-width)*.5;
  const y=detail?clamp(h*.5-marker.y*height,h-height,0):(h-height)*.5;
  Object.assign($('frame').style,{width:width+'px',height:height+'px',left:($('screen').classList.contains('flipped')?w-x-width:x)+'px',top:y+'px'});
}
new ResizeObserver(frameVideo).observe($('screen'));
$('crops').querySelectorAll('button').forEach(btn=>btn.onclick=()=>{
  detail=!!+btn.dataset.crop;press('crops',detail?0:1);frameVideo();
});
$('target').onclick=()=>{showTarget=!showTarget;indicate('target',showTarget);placeTarget(time)};
let customMarker=null;
function videoPoint(t){
  if(customMarker)return customMarker;
  const markers=review.markers||[];
  if(!markers.length)return {x:.5,y:.5};
  let j=markers.findIndex(p=>p.time>=t);
  if(j<=0)return markers[j===0?0:markers.length-1];
  const a=markers[j-1],b=markers[j],u=clamp((t-a.time)/Math.max(.001,b.time-a.time),0,1);
  return {x:a.x+(b.x-a.x)*u,y:a.y+(b.y-a.y)*u};
}
$('frame').onclick=e=>{
  if(!showTarget)return;
  const b=$('frame').getBoundingClientRect(),x=(e.clientX-b.x)/b.width;
  customMarker={x:$('screen').classList.contains('flipped')?1-x:x,y:(e.clientY-b.y)/b.height};
  placeTarget(time);
};
function placeTarget(t){
  const ring=$('focusRing'),pt=videoPoint(t);
  if(detail)frameVideo();
  ring.hidden=!showTarget||(!customMarker&&!review.markers?.length);
  ring.style.left=pt.x*100+'%';ring.style.top=pt.y*100+'%';
}
// The recording is the master clock when audible. With no recording the
// Web Audio clock still runs, even for silent TAB practice.
let bpm=sourceTempo,playing=false,sourceAudio=null,synthOn=true,muted=false,metronome=false;
const band=new Audio(),solo=new Audio(),combined=new Audio(),bandPulse=mediaPulse();
const recording=$('recording'),trackNames=handZh?
  {off:'录音关',mix:'原声合奏',backing:'伴奏',guitar:'吉他独轨'}:
  {off:'Track off',mix:'Full mix',backing:'Backing',guitar:'Guitar only'};
for(const opt of recording.options)opt.textContent=trackNames[opt.value];
recording.title=handZh?'原声合奏包含伴奏和原演奏吉他，可另开合成音':'Full mix includes backing and the recorded guitar. Synth can play alongside any track.';
recording.setAttribute('aria-label',handZh?'录音轨道':'Recording track');
$('audioMode').setAttribute('aria-label',handZh?'练习混音':'Practice mix');
$('synthLabel').textContent=handZh?'合成音':'Synth';
$('synthMode').title=handZh?'开关合成吉他':'Toggle synthesized guitar';
let grid=null,sourceOffset=0,synthTouched=false;
const useGrid=()=>!!(sourceAudio&&grid);
const recordedOffset=()=>sourceAudio===video?sourceOffset:0;
const clickOn=()=>useGrid()?grid.click:metronome;
function refreshClick(){
  bandPulse.reset();
  indicate('metronome',clickOn());
}
let ctx,channel,buffer,voice,soundStart=0,anim=0,job=0,rendered=0,pending=false;
let previousNote=null,readyVideo=false;
const worker=new Worker(URL.createObjectURL(new Blob([bytes64(synthData)],{type:'text/javascript'})));
const toSong=t=>beats(t-origin)*60/bpm;
const fromSong=s=>origin+seconds(s*bpm/60);
function updateClock(t){
  $('now').textContent=clock(toSong(t));
  $('total').textContent='/ '+clock(toSong(origin+duration));
  const beat=useGrid()?(t-origin-grid.offset)*grid.bpm/60:beats(t-origin)-beats(anchors[0]);
  $('beat').querySelectorAll('i').forEach((el,i)=>el.classList.toggle('lit',((Math.floor(beat)%4)+4)%4===i));
  const ev=currentEvent(t),sec=t-origin;
  const pk=lastPick(sec+.013),evIndex=events.indexOf(ev),atk=rig.attacks[evIndex];
  const gesture=motionAt(t);
  const stroke=atk?(atk.stroke>0?'Up':'Down'):ev.tech.includes('Slide')?'Slide':'Legato';
  const current=pk&&Math.abs(sec-pk.at)<.110?pk:atk;
  const right=current?.i!==undefined?events[current.i]:ev;
  const label=rightLabel(right);
  const estimated=review.coverage?.some(w=>w.start<=right.t&&right.t<w.end&&
    [...w.estimated,...w.unresolved].some(k=>['rightHand','motion','pluck'].includes(k)));
  document.querySelector('.pickIcon').style.visibility=right.pluck&&right.pluck!=='pick'?'hidden':'';
  $('pluck').textContent=label?(estimated?'≈ ':'')+label+(right.motion==='pinch'?'':' · S'+right.s):(current?(current.stroke>0?'Up':'Down')+' · S'+(current.s||ev.s):stroke);
  if(gesture){$('pluck').textContent=gesture.vib?'Vibrato':'Slide';$('deflect').textContent='—';return}
  const def=current?.contact?.[3];
  $('deflect').textContent=def!=null?def.toFixed(2)+' mm':'—';
}
function mixLevels(){
  const gain=sourceAudio&&synthOn ? .5 : 1;
  for(const media of [video,band,solo,combined]){
    media.muted=media!==sourceAudio||muted;
    media.volume=gain;
  }
  if(channel)channel.gain.setTargetAtTime(muted||!synthOn?0:gain,ctx.currentTime,.008);
  if(muted)bandPulse.reset();
}
function openContext(){
  if(!ctx){
    ctx=new (window.AudioContext||window.webkitAudioContext)();
    channel=ctx.createGain();channel.connect(ctx.destination);channel.gain.value=muted||!synthOn?0:sourceAudio ? .5 : 1;
  }
  if(ctx.state==='suspended'||ctx.state==='interrupted')ctx.resume().catch(()=>{});
}
let rackGain=null;
function kill(fade=false){
  if(!voice)return;
  const old=voice;voice=null;
  const oldGain=rackGain;
  rackGain=null;
  if(fade&&oldGain){
    const t=ctx.currentTime;
    oldGain.gain.cancelScheduledValues(t);
    oldGain.gain.setValueAtTime(oldGain.gain.value,t+.013);
    oldGain.gain.linearRampToValueAtTime(0,t+.049);
    old.onended=()=>{old.disconnect();oldGain.disconnect()};
    try{old.stop(t+.052)}catch{}
  }else{try{old.stop()}catch{}old.disconnect();oldGain?.disconnect()}
}
// Map the media cursor to the tempo-specific synth render. Re-anchor on
// a seek, loop boundary or stall instead of letting a second clock drift.
let voiceEpoch=0,voiceRate=1;
function audioStart(fade=false){
  if(!ctx||!buffer||!playing||!synthOn)return;
  if(sourceAudio&&(sourceAudio.paused||sourceAudio.seeking||sourceAudio.readyState<3))return;
  kill(fade);
  voice=ctx.createBufferSource();
  if(!buffer.decoded){
    buffer.decoded=ctx.createBuffer(2,buffer.out.length,buffer.rate);
    buffer.decoded.copyToChannel(buffer.out,0);buffer.decoded.copyToChannel(buffer.right,1);
  }
  voice.buffer=buffer.decoded;
  rackGain=ctx.createGain();voice.connect(rackGain);rackGain.connect(channel);
  const when=ctx.currentTime+.008;
  if(fade){rackGain.gain.setValueAtTime(0,when);rackGain.gain.linearRampToValueAtTime(1,when+.04)}
  voiceRate=sourceAudio?sourceAudio.playbackRate*60*beatSlope(beatIndex(time-origin))/bpm:1;
  voice.playbackRate.value=voiceRate;
  let cursor=sourceAudio?toSong(origin+sourceAudio.currentTime-recordedOffset())+.008*voiceRate:when-soundStart;
  if(loop>=0&&!sourceAudio){
    voice.loop=true;
    voice.loopStart=toSong(segments[loop].start);
    voice.loopEnd=toSong(segments[loop].end);
    if(cursor>=voice.loopEnd)cursor=voice.loopStart+(cursor-voice.loopStart)%(voice.loopEnd-voice.loopStart);
  }
  const offset=clamp(cursor,0,Math.max(0,voice.buffer.duration-.001));
  voiceEpoch=when-offset/voiceRate;
  voice.start(when,offset);
}
function followRecording(t){
  if(!synthOn||!ctx||!buffer)return;
  if(sourceAudio.seeking||sourceAudio.paused||sourceAudio.readyState<3){kill();return}
  const error=toSong(t)-(ctx.currentTime-voiceEpoch)*voiceRate;
  if(!voice||Math.abs(error)>.055)audioStart(!!voice);
}
let renderBusy=false,queued=null;
function postRender(spec){renderBusy=true;worker.postMessage(spec)}
function requestRender(){
  clearTimeout(updateFx);
  $('renderState').textContent='Rendering…';
  $('wav').disabled=true;
  $('saveTone').disabled=true;
  const next={...audioPlan(bpm,false),id:++job,pickup:pickupMode,fx:{off:bypass,params:knobs.slice()}};
  if(renderBusy)queued=next;else postRender(next);
}
worker.onmessage=e=>{
  renderBusy=false;
  if(queued){const next=queued;queued=null;postRender(next);return}
  if(e.data.id!==job)return;
  $('saveTone').disabled=false;
  buffer=e.data;rendered=job;
  $('renderState').textContent='';$('wav').disabled=false;
  const a=buffer.out,n=420,w=[];
  for(let i=0;i<n;i++){
    const l=Math.floor(toSong(origin+duration*i/n)*buffer.rate),r=Math.min(a.length,Math.floor(toSong(origin+duration*(i+1)/n)*buffer.rate));
    let p=0;for(let j=l;j<r;j+=4)p+=a[j]*a[j];
    w.push(Math.sqrt(p*4/Math.max(1,r-l)));
  }
  const max=Math.max(...w)||1;
  simWave=w.map(y=>y/max);paintWave(time);
  if(pending){pending=false;startPlayback()}else if(playing&&synthOn)audioStart(true)
};
worker.onerror=()=>{
  $('renderState').textContent=handZh?'合成音不可用，可选录音轨道。':'Synth unavailable. Choose a recording.';
  const resume=pending;pending=false;synthOn=false;
  $('synthMode').disabled=true;updateMix();
  if(resume&&sourceAudio)startPlayback();
};
function exportAudio(){
  if(!buffer)return;
  const data=buffer.out,buf=new ArrayBuffer(44+data.length*4),v=new DataView(buf);
  const put=(o,s)=>{for(let i=0;i<s.length;i++)v.setUint8(o+i,s.charCodeAt(i))};
  const a=(o,n)=>v.setUint32(o,n,true),b=(o,n)=>v.setUint16(o,n,true);
  put(0,'RIFF');a(4,buf.byteLength-8);put(8,'WAVEfmt ');a(16,16);b(20,1);b(22,2);
  a(24,buffer.rate);a(28,4*buffer.rate);b(32,4);b(34,16);put(36,'data');a(40,data.length*4);
  for(let i=0;i<data.length;i++){
    v.setInt16(44+4*i,Math.round(clamp(data[i],-1,1)*32766),true);
    v.setInt16(46+4*i,Math.round(clamp(buffer.right[i],-1,1)*32766),true);
  }
  const el=document.createElement('a');el.href=URL.createObjectURL(new Blob([buf],{type:'audio/wav'}));
  el.download='DexGuitar-'+(acoustic?'acoustic-':['neck-','both-','bridge-'][pickupMode])+(bypass?'dry':presets[selectedTone].name)+'-'+bpm+'bpm.wav';el.click();setTimeout(()=>URL.revokeObjectURL(el.href),15000);
}
$('wav').onclick=()=>{
  if(sourceAudio!==band&&sourceAudio!==solo)return exportAudio();
  const link=document.createElement('a');
  link.download=sourceAudio===solo?'DexGuitar-guitar.wav':'DexGuitar-backing.wav';link.href=sourceAudio.src;link.click();
};
function paint(t){
  window.studyTime=time=clamp(t,origin,origin+duration);
  seg=activeSegment(time);
  $('position').value=time-origin;
  $('sourceTime').textContent=clock(time);
  updateClock(time);
  placeTarget(time);paintWave(time);scoreAt(time);
  stage?.draw(time);
}
function seek(t){
  selected=null;
  bandPulse.reset();
  const dest=clamp(t-origin,0,duration);
  if(loop>=0)loop=activeSegment(origin+dest);
  if(video.readyState>=1)video.currentTime=sourceOffset+dest;
  if(sourceAudio&&sourceAudio!==video)sourceAudio.currentTime=dest;
  paint(dest+origin);
  if(playing){
    kill();
    if(!sourceAudio)soundStart=ctx.currentTime-toSong(time);
    audioStart();
  }
}
function syncRate(t){
  const rate=clamp(bpm/(60*beatSlope(beatIndex(t-origin))),.25,3);
  if(Math.abs(rate-video.playbackRate)>.0001)video.playbackRate=rate;
  if(sourceAudio&&sourceAudio!==video&&Math.abs(rate-sourceAudio.playbackRate)>.0001)sourceAudio.playbackRate=rate;
}
function pause(){
  pending=false;playing=false;clearInterval(anim);kill();video.pause();
  sourceAudio?.pause();bandPulse.reset();
  $('play').querySelector('i').innerHTML=icon('play');
}
function tick(){
  if(!playing)return;
  let t;
  if(sourceAudio){
    const offset=recordedOffset();
    t=origin+sourceAudio.currentTime-offset;
    if(loop>=0&&t>=segments[loop].end-.003){
      seek(segments[loop].start);return;
    }
    followRecording(t);
  }else{
    let now=ctx.currentTime-soundStart;
    if(loop>=0){
      const start=toSong(segments[loop].start),end=toSong(segments[loop].end);
      if(now>=end){
        const next=start+(now-start)%(end-start);
        soundStart=ctx.currentTime-next;now=next;bandPulse.reset();
      }
    }
    t=fromSong(Math.max(0,now));
  }
  if(sourceAudio!==video&&readyVideo&&!video.seeking&&Math.abs(video.currentTime-(sourceOffset+t-origin))>.07){
    video.currentTime=sourceOffset+clamp(t-origin,0,duration);
    if(video.paused&&t<origin+duration-.05)video.play().catch(()=>{});
  }
  if(t>=origin+duration-.0006&&loop===-1){pause();paint(origin+duration);return}
  syncRate(t);
  // One real-time click for the entire mix. The rendered instrument contains no click.
  if(clickOn()&&!muted){
    const timeline=sourceAudio||{currentTime:t-origin,playbackRate:bpm/sourceTempo,paused:false,seeking:false,readyState:4};
    const offset=recordedOffset();
    bandPulse.sync(ctx,timeline,useGrid()?grid.bpm:sourceTempo,offset+(useGrid()?grid.offset:anchors[0]),
      useGrid()?grid.level:1,offset+(loop>=0?segments[loop].end-origin:duration));
  }
  paint(t);
}
function startPlayback(){
  if(playing)return;
  if(time>=origin+duration-.009)seek(loop<0?origin:segments[loop].start);
  selected=null;
  openContext();
  if((synthOn&&(rendered!==job||!buffer))||(sourceAudio===video&&!readyVideo)){pending=true;return}
  pending=false;playing=true;mixLevels();syncRate(time);
  if(sourceAudio&&sourceAudio!==video){
    const current=sourceAudio;
    current.currentTime=time-origin;
    current.play().catch(e=>{if(e.name!=='AbortError'&&sourceAudio===current)mediaFailed({target:current})});
  }
  if(readyVideo){
    if(Math.abs(video.currentTime-(sourceOffset+time-origin))>.018)video.currentTime=sourceOffset+time-origin;
    video.play().catch(e=>{if(e.name!=='AbortError'&&sourceAudio===video)mediaFailed({target:video})});
  }
  if(!sourceAudio)soundStart=ctx.currentTime-toSong(time);
  audioStart();
  $('play').querySelector('i').innerHTML=icon('pause');
  clearInterval(anim);anim=setInterval(tick,1000/40);
}
function play(){if(playing||pending)pause();else startPlayback()}
for(const media of [video,band,solo,combined]){
  media.preservesPitch=true;
  media.onended=()=>{
    if(!playing||sourceAudio!==media)return;
    if(loop>=0){seek(segments[loop].start);media.play().catch(()=>pause())}
    else{pause();paint(origin+duration)}
  };
  media.onwaiting=media.onseeking=()=>{
    if(playing&&sourceAudio===media){kill();bandPulse.reset()}
  };
  media.onplaying=()=>{if(playing&&sourceAudio===media&&!voice)audioStart()};
  media.onerror=mediaFailed;
}
video.onloadedmetadata=()=>{
  readyVideo=true;$('videoError').hidden=true;frameVideo();mixLevels();
  video.currentTime=sourceOffset+Math.max(0,time-origin);syncRate(time);
  $('clipStatus').hidden=true;
  if(pending)startPlayback();
  else if(playing)video.play().catch(()=>{});
};
function mediaFailed({target}){
  if(!target.src)return;
  if(target===video){readyVideo=false;$('clipStatus').hidden=true;$('videoError').hidden=false}
  else $('renderState').textContent=handZh?'录音轨道不可用。':'Recording unavailable.';
  if(sourceAudio===target){pause();sourceAudio=null;updateMix()}
}
function loadPerformance(){
  const initial=$('dg-media').textContent.trim();
  $('clipStatus').hidden=true;
  function release(media){
    media.pause();
    if(media.src.startsWith('blob:'))URL.revokeObjectURL(media.src);
    media.removeAttribute('src');media.load();
  }
  function setTrack(media,value){
    if(value instanceof Blob&&value.type==='audio/wav')media.src=URL.createObjectURL(value);
    else if(typeof value==='string'&&value.startsWith('data:audio/wav;base64,'))media.src=value;
  }
  // The original movie is optional. Offline HTML embeds data URLs and
  // private lessons send WAV blobs. Both stems have the same gain and clock.
  async function restoreMix(backing,guitar){
    if(video.src||!band.src||!solo.src||combined.src)return;
    const first=band.src,second=solo.src;
    const read=async value=>value instanceof Blob?new Uint8Array(await value.arrayBuffer()):bytes64(value.split(',')[1]);
    const [a,b]=await Promise.all([read(backing),read(guitar)]);
    if(video.src||band.src!==first||solo.src!==second||combined.src||
       a.byteLength!==b.byteLength||a.byteLength<=44||a.byteLength%4!==0)return;
    const sum=new DataView(a.buffer,a.byteOffset,a.byteLength),other=new DataView(b.buffer,b.byteOffset,b.byteLength);
    if(sum.getUint32(24,true)!==other.getUint32(24,true))return;
    for(let i=44;i<a.byteLength;i+=2){
      sum.setInt16(i,clamp(sum.getInt16(i,true)+other.getInt16(i,true),-32768,32767),true);
    }
    setTrack(combined,new Blob([a],{type:'audio/wav'}));
    updateMix();
  }
  function setBacking(backing){
    const {blob,audio,guitar,bpm,manual,offset,click,level}=backing;
    // A delayed or retried guitar download must not restart a playing backing.
    if(!band.src){
      grid={bpm:manual?bpm:lessonTempo(bpm,sourceTempo),offset:offset||0,click:!!click,level:level??.6};
      setTrack(band,blob||audio);
    }
    if(!solo.src)setTrack(solo,guitar);
    restoreMix(blob||audio,guitar).catch(()=>{}); // Individual stems remain usable.
    updateMix();
  }
  function setSource(file,backing,offset=0){
    if(!file)return;
    const resume=playing||pending;
    pause();readyVideo=false;sourceAudio=null;
    sourceOffset=Number.isFinite(offset)&&offset>=0&&offset<=300?offset:0;
    for(const track of [band,solo,combined])if(track.src)release(track);
    grid=null;
    if(video.src.startsWith('blob:'))URL.revokeObjectURL(video.src);
    video.src=typeof file==='string'?file:URL.createObjectURL(file);
    video.load();$('videoError').hidden=true;
    $('loadOriginal').classList.add('loaded');
    if(backing?.blob instanceof Blob)setBacking(backing);
    updateMix();
    if(resume)startPlayback();
  }
  function selectRecording(track){
    if(!track?.src)return;
    if(!synthTouched)synthOn=false;
    chooseSource(track);
  }
  let paired=false,recordingTouched=false;
  recording.addEventListener('change',()=>{recordingTouched=true});
  $('sourceFile').onchange=e=>{
    if(e.target.files[0]){paired=false;setSource(e.target.files[0])}
  };
  if(initial)setSource(initial);
  const embedded=$('dg-backing')?.textContent;
  if(embedded){
    setBacking(JSON.parse(embedded));
    selectRecording(band.src?band:solo);
  }
  window.addEventListener('message',e=>{
    if(parent===window||e.source!==parent)return;
    if(e.data?.type==='dg-backing'){
      // A private cloud backing can also arrive without a movie. Never
      // attach it to a different recording chosen manually in this iframe.
      const backing=e.data.backing;
      const standalone=e.data.standalone===true&&!video.src;
      if((!paired&&!standalone)||!(backing?.blob instanceof Blob))return;
      const addingGuitar=!!band.src;
      if(addingGuitar&&(solo.src||!(backing.guitar instanceof Blob)))return;
      setBacking(backing);
      if(!addingGuitar&&!recordingTouched)selectRecording(band);
      return;
    }
    if(e.data?.type!=='dg-video'||!(e.data.file instanceof Blob))return;
    const {file,backing,offset,selectBand}=e.data;
    paired=true;recordingTouched=false;
    setSource(file,backing,offset);
    if(backing?.recording==='guitar')selectRecording(solo);
    else if(backing?.recording==='mix')selectRecording(video);
    else if(selectBand)selectRecording(band);
  });
  if(parent!==window)parent.postMessage({type:'dg-ready'},'*');
}
// Preserve playback speed across sources even if the detected groove
// differs from the lesson tempo (e.g. a double-time transcription).
function showTempo(){
  const backing=useGrid();
  $('bpm').step=backing?'.01':'.5';
  $('bpm').value=backing?+(grid.bpm*clamp(bpm/sourceTempo,.25,3)).toFixed(2):bpm;
}
function changeTempo(n,force=false){
  n=clamp(n||sourceTempo,17.5,240);
  n=useGrid()?+n.toFixed(3):Math.round(n*2)/2;
  if(bpm===n&&!force){showTempo();return}
  const resume=playing||pending;pause();bpm=n;showTempo();syncRate(time);requestRender();paint(time);
  if(resume)startPlayback();
}
function setDisplayedTempo(n){
  if(!useGrid())return changeTempo(n);
  changeTempo(clamp((n||grid.bpm)/grid.bpm,.25,3)*sourceTempo);
}
function updateMix(){
  const tracks={off:null,mix:video.src?video:combined,backing:band,guitar:solo};
  for(const option of recording.options){
    const media=tracks[option.value];
    option.disabled=!!media&&!media.src;
    option.classList.toggle('on',media===sourceAudio);
    if(media===sourceAudio)recording.value=option.value;
  }
  recording.disabled=![...recording.options].some(o=>o.value!=='off'&&!o.disabled);
  indicate('synthMode',synthOn);
  $('wav').title=(sourceAudio===band||sourceAudio===solo)?
    (handZh?'按原速保存所选录音轨，不含节拍和合成音':'Save the recording stem at original speed without click or synth'):
    (handZh?'导出当前速度下的合成音':'Export the synthesized performance at this tempo');
  mixLevels();refreshClick();showTempo();showFx();paintWave(time);
}
function chooseSource(v){
  if(v&&!v.src)return;
  const resume=playing||pending;pause();sourceAudio=v;updateMix();
  if(resume)startPlayback();
}
function toggleSynth(on){
  synthTouched=true;synthOn=on;
  if(!on)kill(true);
  updateMix();
  if(playing&&on&&rendered===job)audioStart(true);
  if(pending&&!on){pending=false;startPlayback()}
}
recording.onchange=()=>chooseSource({off:null,mix:video.src?video:combined,backing:band,guitar:solo}[recording.value]);
$('synthMode').onclick=()=>toggleSynth(!synthOn);
$('metronome').onclick=()=>{
  if(useGrid())grid.click=!grid.click;else metronome=!metronome;
  if(clickOn())openContext();
  refreshClick();
};
$('bpm').onchange=e=>setDisplayedTempo(+e.target.value);
$('bpm').onkeydown=e=>{if(e.key==='Enter')e.target.blur()};
$('slower').onclick=()=>setDisplayedTempo(+$('bpm').value-1);
$('faster').onclick=()=>setDisplayedTempo(+$('bpm').value+1);
$('tempoBase').onclick=()=>changeTempo(sourceTempo);
$('halftime').onclick=()=>changeTempo(sourceTempo/2);
$('play').onclick=play;$('frame').onclick=play;
$('repeat').onclick=()=>{
  loop=loop===-1?seg:-1;bandPulse.reset();indicate('repeat',loop!==-1);paintWave(time);
  if(playing&&!sourceAudio)audioStart();
};
$('sound').onclick=()=>{muted=!muted;mixLevels();$('sound').querySelector('i').innerHTML=icon(muted?'mute':'sound')};
let resume=false;
$('position').onpointerdown=()=>{resume=playing;pause()};
$('position').oninput=e=>seek(origin+Number(e.target.value));
$('position').onchange=$('position').onpointerup=()=>{if(resume&&!playing)play();resume=false};
$('position').onpointercancel=()=>{resume=false};
function hop(i){
  pause();
  let to=i>0?onsets.find(t=>t>time+.019):onsets.findLast(t=>t<time-.028);
  if(to===undefined)to=i>0?origin+duration:origin;
  seek(to===origin?origin:to+.012);
}
function step(n){pause();seek(time+n/30)}
$('prev').onclick=()=>hop(-1);$('next').onclick=()=>hop(1);
$('back').onclick=()=>step(-1);$('forward').onclick=()=>step(1);
$('info').onclick=()=>{pause();$('about').showModal()};
$('close').onclick=()=>$('about').close();
$('about').onclick=e=>{if(e.target===$('about'))$('about').close()};
$('flip').onclick=()=>{
  const v=$('screen').classList.toggle('flipped');indicate('flip',v);frameVideo();
};
const presets=[
 {name:'Glass Clean',values:[8,72,75,19,66],info:'A clear attack with wide stereo chorus and a long reverb tail.'},
 {name:'Blues Drive',values:[58,52,7,19,22],info:'A midrange lift brings out slides and legato.'},
 {name:'Ambient',values:[12,62,59,61,72],info:'Wide chorus and tempo delay let each note linger.'}
];
let selectedTone=({drive:1,ambient:2})[lesson.tone]||0, bypass=sound.fx.off, knobs=sound.fx.params.slice();
let updateFx=null;
const pickupChoice=$('pickup');
if(acoustic){
  const cn=document.documentElement.lang.startsWith('zh');
  document.querySelector('.simBrand strong').textContent=cn?'木吉他':'Acoustic';
  document.querySelector('.simBrand span').textContent=cn?'· 钢弦':'· Steel string';
  pickupChoice.hidden=true;
  $('guitarInfo').textContent=cn?'钢弦木吉他，采用缺角共鸣箱、648 毫米弦长和 42 毫米上弦枕。指板接触模型与电吉他共用。':
    'This cutaway steel-string acoustic has a 648 mm scale and a 42 mm nut. Both instruments share the same fretboard contact model.';
  $('guitarSound').textContent=cn?'合成音色模拟琴桥传递的弦振动和共鸣箱响应。可开启效果器，或切换到原声对照练习。':
    'The synthesis models string motion at the saddle and body resonance. Use FX to shape the sound or compare it with the original recording.';
}
function selectPickup(){
  pickupMode=Number(pickupChoice.value);
  stage?.refresh();
  try{localStorage.setItem('dexGuitar.mjs.pickup',String(pickupMode))}catch{}
  commitFx();
}
pickupChoice.value=String(pickupMode);
pickupChoice.onchange=selectPickup;
function setRack(open){
  $('fxRack').hidden=!open;$('scorePanel').hidden=false;document.body.classList.toggle('rackOpen',open);
  $('fxButton').setAttribute('aria-expanded',open);
  requestAnimationFrame(layoutScore);
}
$('fxButton').onclick=()=>setRack($('fxRack').hidden);
$('fxClose').onclick=()=>setRack(false);
function showFx(){
  const preset=presets[selectedTone];
  const edited=knobs.some((n,i)=>n!==preset.values[i]);
  $('patchName').textContent=bypass?'Dry':preset.name+(edited?' •':'');
  $('fxButton').classList.toggle('dry',bypass);
  $('fxPower').textContent=bypass?'Enable FX':'Bypass';
  $('fxPower').setAttribute('aria-pressed',String(bypass));
  $('fxRack').classList.toggle('dry',bypass);
  $('fxHint').textContent=!synthOn?(handZh?'打开合成音试听效果。':'Turn on Synth to hear the effects.'):bypass?'Dry guitar signal. Effects are bypassed.':preset.info;
  $('fxState').textContent=!synthOn?trackNames[recording.value]:bypass?'BYPASS':'STEREO';
  $('fxListen').hidden=synthOn||$('synthMode').disabled;
  $('fxListen').textContent=handZh?'开启合成音':'Enable synth';
  press('patches',selectedTone);
  document.querySelectorAll('.fxKnob').forEach((box,i)=>{
    box.style.setProperty('--turn',(knobs[i]*2.7)+'deg');
    const control=box.querySelector('input');
    control.value=knobs[i];control.setAttribute('aria-valuetext',knobs[i]+'%');
    box.querySelector('output').textContent=knobs[i];
  });
}
function commitFx(slide=false){
  showFx();
  try{localStorage.setItem('dexGuitar.session',JSON.stringify({preset:selectedTone,params:knobs,off:bypass}))}catch{}
  clearTimeout(updateFx);
  if(slide){
    $('wav').disabled=true;$('saveTone').disabled=true;
    updateFx=setTimeout(requestRender,105);
  }else requestRender();
}
$('fxPower').onclick=()=>{bypass=!bypass;commitFx()};
$('fxListen').onclick=()=>toggleSynth(true);
$('fxReset').onclick=()=>{knobs=presets[selectedTone].values.slice();bypass=false;commitFx()};
$('saveTone').onclick=()=>exportAudio();
presets.forEach((p,i)=>{
  const b=document.createElement('button');
  b.textContent=p.name;b.onclick=()=>{selectedTone=i;knobs=p.values.slice();bypass=false;commitFx()};
  $('patches').append(b);
});
['Drive','Tone','Chorus','Delay','Reverb'].forEach((name,i)=>{
  const box=document.createElement('div');box.className='fxKnob';
  box.innerHTML='<div class="fxName">'+name+'</div><div class="dial"><span></span></div><output></output><input aria-label="'+name+'" type="range" min="0" max="100" step="1">';
  const inp=box.querySelector('input'),dial=box.querySelector('.dial');
  const tweak=(n,wait=true)=>{knobs[i]=clamp(Math.round(n),0,100);bypass=false;commitFx(wait)};
  inp.oninput=()=>tweak(+inp.value);
  let sy=0,sx=0,base=0;
  dial.onpointerdown=e=>{dial.setPointerCapture(e.pointerId);sy=e.clientY;sx=e.clientX;base=knobs[i]};
  dial.onpointermove=e=>{if(dial.hasPointerCapture(e.pointerId))tweak(base+(sy-e.clientY+e.clientX-sx)*.83)};
  dial.ondblclick=()=>tweak(presets[selectedTone].values[i],false);
  dial.title='Drag up or down. Double-click to reset.';
  $('pedals').append(box);
});
showFx();
window.addEventListener('keydown',e=>{if(e.key==='Escape'&&!$('reviewDialog').open&&!$('fxRack').hidden&&!$('about').open)setRack(false)});
updateMix();video.preservesPitch=true;requestRender();loadPerformance();
window.addEventListener('keydown',e=>{
  if($('about').open||$('reviewDialog').open||e.ctrlKey||e.metaKey||e.altKey||e.target.tagName==='SELECT'||e.target.id==='bpm'||e.target.closest?.('.fxKnob'))return;
  switch(e.code){
    case 'Space':if(!e.repeat)play();break;
    case 'ArrowLeft':case 'ArrowRight':
      const n=e.code==='ArrowRight'?1:-1;e.shiftKey?hop(n):step(n);break;
    case 'KeyL':$('repeat').click();break;
    case 'KeyM':$('sound').click();break;
    case 'Escape':if($('duo').classList.contains('expanded'))$('expand').click();break;
    default:return;
  }
  e.preventDefault();
});
frameVideo();layoutScore();paint(origin);
$('autoCam').onclick=()=>stage?.direct($('autoCam').getAttribute('aria-pressed')!=='true');
$('phraseChip').onclick=()=>document.body.classList.toggle('showPhrases');
setRack(true);
