// Read-only, silent demonstration. All hand rotations come from tools/bake_showcase.py.
const host=document.getElementById('scene');
const controls=document.querySelector('.demoTools'),info=document.querySelector('.demoInfo');
const motion=document.getElementById('motion'),grip=document.getElementById('grip');
const buttons=[...document.querySelectorAll('.voicings button')];
const chinese=()=>document.documentElement.lang.startsWith('zh');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=x=>x*x*(3-2*x);
const wire=f=>648*2**(-f/12)-324;
const width=x=>21+(324-x)*.0146;
const stringY=(s,x)=>(s-3.5)*(6.96+(324-x)*3.44/648);

function loadThree(){
  return new Promise((resolve,reject)=>{
    const lib=document.createElement('script');
    lib.src='./player/three.js'+new URL(import.meta.url).search;
    lib.onload=()=>resolve(window.THREE);
    lib.onerror=reject;
    document.head.appendChild(lib);
  });
}

// A small generated studio environment for the metal, plus fine longitudinal maple grain.
function texture(T,w,h,draw){
  const canvas=document.createElement('canvas');
  canvas.width=w;canvas.height=h;
  draw(canvas.getContext('2d'),w,h);
  const map=new T.CanvasTexture(canvas);
  map.colorSpace=T.SRGBColorSpace;
  return map;
}
function maple(T){
  return texture(T,1536,192,(ctx,w,h)=>{
    let seed=521;
    function random(){seed=seed*16807%2147483647;return seed/2147483647}
    const gradient=ctx.createLinearGradient(0,0,0,h);
    for(const [t,c] of [[0,'#c08b57'],[.09,'#deb37f'],[.4,'#f0cd99'],[.71,'#e3b884'],[1,'#c69260']])gradient.addColorStop(t,c);
    ctx.fillStyle=gradient;ctx.fillRect(0,0,w,h);
    for(let i=0;i<800;i++){
      const y=random()*h,x=random()*w;
      ctx.beginPath();ctx.moveTo(x-670,y);
      ctx.bezierCurveTo(x-120,y+3,x+110,y-5,x+700,y+random()*9);
      ctx.lineWidth=random()**3*1.4+.22;
      ctx.strokeStyle=random()>.54?'rgba(120,58,14,.075)':'rgba(255,248,221,.19)';
      ctx.stroke();
    }
  });
}
function environment(T){
  const tex=texture(T,512,256,(ctx,w,h)=>{
    ctx.fillStyle='#313b40';ctx.fillRect(0,0,w,h);
    for(const [x,y,a,b,color] of [[25,40,62,115,'#d3edff'],[194,22,150,48,'#fffaf2'],[388,55,34,92,'#fcffff'],[450,75,15,74,'#fff4d7'],[115,168,125,21,'#778696']]){
      ctx.fillStyle=color;ctx.fillRect(x,y,a,b);
    }
  });
  tex.mapping=T.EquirectangularReflectionMapping;
  return tex;
}

function build(T,model){
  const V=T.Vector3,scene=new T.Scene(),cam=new T.PerspectiveCamera(32,1,4,1600);
  const renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'low-power'});
  renderer.shadowMap.enabled=true;renderer.shadowMap.autoUpdate=false;
  renderer.shadowMap.type=T.PCFSoftShadowMap;
  renderer.setPixelRatio(Math.min(2,window.devicePixelRatio||1));
  scene.environment=environment(T);
  scene.environmentIntensity=.9;
  const rig=new T.Group();scene.add(rig);
  const hemi=new T.HemisphereLight(0xf8fbff,0xd9ccb7,1.05);scene.add(hemi);
  const lamp=(x,y,z,color,power)=>{
    const light=new T.DirectionalLight(color,power);
    light.position.set(x,y,z);
    rig.add(light,light.target);
    return light;
  };
  const key=lamp(-85,135,230,0xfff5e6,2.55);
  key.castShadow=true;key.shadow.mapSize.set(1024,1024);
  Object.assign(key.shadow.camera,{left:-175,right:175,top:140,bottom:-140,near:15,far:550});
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias=.19;key.shadow.bias=-.00015;key.shadow.radius=2;
  lamp(180,65,85,0xcdeaff,1.18);
  lamp(-35,-130,-145,0xb2e8f8,1.65);
  const mat=(color,metalness,roughness,more={})=>new T.MeshStandardMaterial({color,metalness,roughness,...more});
  const materials={
    black:mat(0x333c45,.4,.36),joint:mat(0xa5adb5,.76,.29),pad:mat(0x1c2227,.12,.58),cuff:mat(0x505961,.5,.45),
    wood:mat(0xffffff,.02,.51,{map:maple(T)}),base:mat(0xbf8750,.04,.52),
    binding:mat(0xf6dda9,.06,.43),dot:mat(0x392f24,.16,.34),steel:mat(0xdfdfe1,.77,.24),
    nickel:mat(0x94928b,.73,.35),bronze:mat(0x968263,.68,.39)
  };
  function mesh(geo,material,parent=scene){
    const object=new T.Mesh(geo,material);
    object.receiveShadow=true;object.castShadow=true;parent.add(object);return object;
  }
  const unitY=new V(0,1,0);
  function rod(from,to,r,m,r2=r){
    const diff=to.clone().sub(from);
    const tube=mesh(new T.CylinderGeometry(r2,r,diff.length(),14),m);
    tube.position.lerpVectors(from,to,.5);tube.quaternion.setFromUnitVectors(unitY,diff.normalize());
    return tube;
  }

  // Tapered neck, fingerboard and rounded back in the fitter's millimetre coordinates.
  const end=wire(22)-6,nut=324;
  function strip(y1,z1,y2,z2,material){
    const pt=(x,y,z)=>[x,width(x)*y,z];
    const geometry=new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute([
      ...pt(end,y1,z1),...pt(nut,y1,z1),...pt(nut,y2,z2),...pt(end,y2,z2)],3));
    geometry.setAttribute('uv',new T.Float32BufferAttribute([0,0,1,0,1,1,0,1],2));
    geometry.setIndex([0,1,2,0,2,3]);geometry.computeVertexNormals();
    mesh(geometry,material);
  }
  strip(-1,0,1,0,materials.wood);
  strip(1,0,1,-1.25,materials.binding);strip(1,-1.25,1,-5,materials.base);
  strip(-1,-5,-1,-1.25,materials.base);strip(-1,-1.25,-1,0,materials.binding);
  for(let i=0;i<24;i++){
    const a=Math.PI*i/24,b=Math.PI*(i+1)/24;
    strip(Math.cos(a),-5-15*Math.sin(a),Math.cos(b),-5-15*Math.sin(b),materials.base);
  }
  for(let f=1;f<=22;f++){
    const x=wire(f),w=width(x)-.5,c=(wire(f-1)+x)/2;
    rod(new V(x,-w,.14),new V(x,w,.14),1.03,materials.steel);
    if([3,5,7,9,12,15,17,19,21].includes(f)){
      for(const y of f===12?[-10,10]:[0]){
        rod(new V(c,y,-.24),new V(c,y,.045),2.55,materials.dot);
        const side=f===12?c+y*.5:c;
        rod(new V(side,width(side)-.5,-3),new V(side,width(side)+.05,-3),.9,materials.dot);
      }
    }
  }
  for(let s=1;s<=6;s++){
    rod(new V(end,stringY(s,end),2.1),new V(nut,stringY(s,nut),2.1),
        [0,.24,.29,.34,.43,.53,.63][s],s>3?materials.bronze:materials.nickel);
  }
  const nutMesh=mesh(new T.BoxGeometry(5,width(nut)*2,5),materials.binding);
  nutMesh.position.set(nut,0,0);

  // Teaching overlays sit on the dorsal side of the links. They never affect the fit.
  const axle=new T.CylinderGeometry(4.45,4.45,18.7,28);
  const spindle=new T.CylinderGeometry(3.2,3.2,19.1,28);
  const fastener=new T.CylinderGeometry(1.8,1.8,19.38,6);
  const metal=mat(0x8e9ba6,.68,.35);
  const black=mat(0x151a1f,.33,.43);
  const shield=new T.Shape();
  shield.moveTo(-4.7,-10);shield.lineTo(4.7,-10);shield.lineTo(5.55,-8);
  shield.lineTo(5.05,8);shield.lineTo(4,10);shield.lineTo(-4,10);
  shield.lineTo(-5.05,8);shield.lineTo(-5.55,-8);shield.closePath();
  const cover=new T.ExtrudeGeometry(shield,{depth:1.25,bevelSegments:3,steps:1,bevelSize:.44,bevelThickness:.45});
  const print=new T.PlaneGeometry(10,20);
  function indexPlate(group,number){
    const housing=new T.Group();group.add(housing);
    housing.position.set(0,7.05,12.5);housing.rotation.x=.04;
    const shell=mesh(cover,metal,housing);
    shell.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new V(-1,0,0),new V(0,0,1),new V(0,1,0)));
    const ink=texture(T,128,256,ctx=>{
      ctx.textAlign='center';ctx.fillStyle='#192127';ctx.font='bold 120px Arial';
      ctx.fillText(number,64,141);
      for(let i=0;i<3;i++)ctx.fillRect(19+i*3,169+17*i,90-i*6,8);
    });
    const label=new T.Mesh(print,new T.MeshBasicMaterial({map:ink,transparent:true,depthWrite:false}));
    label.quaternion.copy(shell.quaternion);label.position.y=1.78;housing.add(label);
    for(const z of [0,25]){
      for(const [geometry,finish] of [[axle,materials.joint],[spindle,black],[fastener,metal]]){
        const hinge=mesh(geometry,finish,group);
        hinge.rotation.z=Math.PI/2;hinge.position.z=z;
        hinge.castShadow=false;
      }
    }
  }
  // Use the actual left E3M5 hierarchy. Repeated finger segments share geometry.
  const geoCache={},bones=[];
  for(const part of model.bones){
    const group=new T.Group();
    if(part.offset)group.position.fromArray(part.offset);
    (bones[part.parent]||scene).add(group);bones.push(group);
    for(const [name,offset] of part.meshes){
      if(!geoCache[name]){
        const [coords,faces]=model.meshes[name];
        const geo=new T.BufferGeometry();
        geo.setAttribute('position',new T.Float32BufferAttribute(coords.map(x=>x/100),3));
        geo.setIndex(faces);geo.computeVertexNormals();geoCache[name]=geo;
      }
      const style=/wrist|knuckle/.test(name)?'joint':name.includes('distal')?'pad':name==='forearm_0'?'cuff':'black';
      const obj=mesh(geoCache[name],materials[style],group);
      if(model.mirror.includes(name))obj.scale.x=-1;
      obj.position.fromArray(offset);
      if(name==='f_middle')indexPlate(group,['ff','mf','rf','lf'].indexOf(part.name.slice(0,2))+1);
    }
  }

  const rings=[];
  for(let i=0;i<4;i++){
    const mark=new T.Group();scene.add(mark);rings.push(mark);
    for(const [r,R,c,z] of [[6.3,8.35,0x26331f,2.77],[6.65,8,0xc1ff75,2.84]]){
      const ring=new T.Mesh(new T.RingGeometry(r,R,48),new T.MeshBasicMaterial({color:c,side:T.DoubleSide}));
      ring.position.z=z;mark.add(ring);
    }
  }
  const chords=model.chords;
  for(const chord of chords){
    const center=chord.dots.reduce((a,v)=>a+v[0],0)/chord.dots.length;
    for(const frame of [chord.down,chord.up]){
      frame.center=center;
      frame.rotations=frame.rotations.map(q=>new T.Quaternion().fromArray(q).normalize());
      frame.palm=new V().fromArray(frame.palm);
    }
  }
  const canvas=renderer.domElement;
  function resize(){
    const {clientWidth:w,clientHeight:h}=host;
    if(!w||!h)return;
    renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
  }
  const focus=new V();
  let shadowPose;
  function draw(a,b,t,chord,contact,yaw,pitch){
    bones[0].position.lerpVectors(a.palm,b.palm,t);
    bones.forEach((bone,i)=>bone.quaternion.slerpQuaternions(a.rotations[i],b.rotations[i],t));
    rings.forEach((marker,i)=>{
      const dot=chord.dots[i];
      marker.visible=!!dot&&contact>.45;
      if(!marker.visible)return;
      marker.position.set(dot[0],dot[1],0);
      marker.scale.setScalar(ease((contact-.45)/.55));
    });
    const center=a.center+(b.center-a.center)*t;
    const distance=Math.max(254,353/cam.aspect)*(host.clientWidth<440?1.06:1);
    focus.set(center,-21,11);
    rig.position.x=Math.round(center);
    if(a!==b||shadowPose!==a){renderer.shadowMap.needsUpdate=true;shadowPose=a===b?a:null}
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      .multiplyScalar(distance).add(focus);
    cam.lookAt(focus);cam.rotateZ(-.155);
    renderer.render(scene,cam);
    if(!canvas.isConnected)host.replaceChildren(canvas);
  }
  return {resize,draw};
}

function playback({resize,draw},chords){
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  let playing=!preference.matches,visible=true,drag=null;
  let current=0,next=0,age=0,travel=0,time=0,request=0,last=0;
  let yawBias=0,pitchBias=0;
  const speed=4.9;
  const orbit=()=>[clamp(-.62*Math.cos(time*.47+1.03)+yawBias,-1.14,1.14),clamp(.494+.205*Math.sin(time*.67-1.25)+pitchBias,-.85,1.36)];
  function labels(){
    const chineseUI=chinese();
    motion.setAttribute('aria-label',chineseUI?(playing?'暂停演示':'播放演示'):(playing?'Pause animation':'Play animation'));
    motion.title=motion.getAttribute('aria-label');
    motion.classList.toggle('stopped',!playing);
    controls.querySelector('.voicings').setAttribute('aria-label',chineseUI?'和弦':'Chords');
    const chord=chords[next];
    host.setAttribute('aria-label',chineseUI?'灵巧手在吉他指板上按 '+chord.name+' 和弦，拖动旋转视角。':
      'Shadow Hand playing '+chord.name+' on a maple neck. Drag to rotate.');
  }
  function showChord(){
    buttons.forEach((button,i)=>button.setAttribute('aria-pressed',String(i===next)));
    grip.replaceChildren();
    for(let s=6;s>=1;s--){
      const fret=chords[next].grip.find(([string])=>string===s)?.[1];
      const element=document.createElement('span');
      if(fret===undefined)element.className='muted';
      element.textContent=fret??'×';
      grip.append(element);
    }
    labels();
  }
  function paint(){
    const a=chords[current],b=chords[next],view=orbit();
    if(current===next)draw(a.down,a.down,0,a,1,...view);
    else if(travel<.25)draw(a.down,a.up,ease(travel*4),a,1-travel*4,...view);
    else if(travel<.75)draw(a.up,b.up,ease((travel-.25)*2),a,0,...view);
    else draw(b.up,b.down,ease((travel-.75)*4),b,(travel-.75)*4,...view);
  }
  function queue(){
    if(!request&&visible&&!document.hidden&&!drag&&(playing||current!==next))
      request=requestAnimationFrame(update);
  }
  function update(now){
    request=0;
    if(!visible||document.hidden||drag)return;
    if(last&&now-last<30){queue();return}
    const dt=last?Math.min((now-last)/1000,.08):0;last=now;
    if(playing){
      age+=dt;time+=dt;
      yawBias*=Math.exp(-dt*.51);pitchBias*=Math.exp(-dt*.51);
      if(age>=speed&&current===next){
        age=0;travel=0;next=(current+1)%chords.length;showChord();
      }
    }
    if(current!==next){
      travel+=dt/1.12;
      if(travel>=1){current=next;travel=0}
    }
    paint();queue();
  }
  function setPlaying(value){
    playing=value;last=0;
    if(!playing){current=next;travel=0;age=0}
    labels();paint();queue();
  }
  buttons.forEach((button,index)=>button.onclick=()=>{
    if(travel>.5)current=next;
    next=index;age=0;travel=0;
    if(preference.matches||!playing)current=next;
    showChord();paint();queue();
  });
  motion.onclick=()=>setPlaying(!playing);
  preference.addEventListener('change',()=>setPlaying(!preference.matches));
  host.onpointerdown=e=>{
    if(!e.isPrimary||e.button!==0)return;
    host.setPointerCapture(e.pointerId);
    drag=[e.clientX,e.clientY,yawBias,pitchBias];
  };
  host.onpointermove=e=>{
    if(!drag||!e.isPrimary)return;
    yawBias=clamp(drag[2]-(e.clientX-drag[0])*.011,-1.04,1.04);
    pitchBias=clamp(drag[3]+(e.clientY-drag[1])*.011,-1.1,.78);
    paint();
  };
  host.onlostpointercapture=()=>{drag=null;age=0;last=0;queue()};
  new MutationObserver(labels).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
  new ResizeObserver(()=>{
    if(host.clientWidth&&host.clientHeight){resize();paint()}
  }).observe(host);
  function visibility(){
    last=0;
    if(!visible||document.hidden){cancelAnimationFrame(request);request=0}
    else {resize();paint();queue()}
  }
  document.addEventListener('visibilitychange',visibility);
  new IntersectionObserver(entries=>{visible=entries[0].isIntersecting;visibility()}).observe(host);
  showChord();resize();paint();
  controls.hidden=info.hidden=false;
  queue();
}

function describeStill(){
  if(!host.hasChildNodes())host.setAttribute('aria-label',chinese()?'左手机械手在枫木指板上按 Cmaj7 和弦':'Shadow Hand playing Cmaj7 on a maple neck');
}
describeStill();
new MutationObserver(describeStill).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
const start=new IntersectionObserver(async entries=>{
  if(!entries[0].isIntersecting)return;
  start.disconnect();
  try{
    const [T,model]=await Promise.all([loadThree(),fetch('./hand.json'+new URL(import.meta.url).search).then(r=>r.json())]);
    playback(build(T,model),model.chords);
  }catch(error){
    console.warn('3D chord preview unavailable',error);
  }
});
start.observe(host);
