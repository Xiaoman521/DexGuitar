// Read-only, silent demonstration. All hand rotations come from tools/bake_showcase.py.
const host=document.getElementById('scene');
const controls=document.querySelector('.demoTools'),info=document.querySelector('.demoInfo');
const motion=document.getElementById('motion');
const buttons=[...document.querySelectorAll('.voicings button')];
const chinese=()=>document.documentElement.lang.startsWith('zh');
const clamp=(x,a,b)=>Math.max(a,Math.min(b,x));
const ease=x=>x*x*(3-2*x);
const wire=f=>648*2**(-f/12)-324;
const slot=f=>.6*wire(f)+.4*wire(f-1);
const width=x=>21+(324-x)*.0146;
const stringY=(s,x)=>(s-3.5)*(6.96+(324-x)*3.44/648);

function loadThree(){
  return new Promise((resolve,reject)=>{
    const lib=document.createElement('script');
    lib.src=new URL('./player/three.js'+new URL(import.meta.url).search,import.meta.url).href;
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
  function rod(from,to,r,m,segments=1){
    const diff=to.clone().sub(from);
    const tube=mesh(new T.CylinderGeometry(r,r,diff.length(),14,segments),m);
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
  // Deflect only the vibrating length, from the bridge to the fretted note.
  const strings=[];
  for(let s=1;s<=6;s++){
    const material=(s>3?materials.bronze:materials.nickel).clone();
    const radius=[0,.24,.29,.34,.43,.53,.63][s];
    const string=rod(new V(end,stringY(s,end),2.1),new V(nut,stringY(s,nut),2.1),radius,material,40);
    const points=string.geometry.attributes.position;
    const rest=points.array.slice();
    const length=string.geometry.parameters.height;
    material.emissive.setHex(0xc1ff75);
    material.emissiveIntensity=0;
    strings[s]=(stop,age)=>{
      if(!stop && !material.emissiveIntensity)return;
      const amplitude=stop ? Math.exp(-age*7) : 0;
      material.emissiveIntensity=amplitude*.68;
      const swing=amplitude*1.22*Math.sin(age*Math.PI*(14-s));
      for(let j=0;j<points.count;j++){
        const x=end+(points.getY(j)/length+.5)*(nut-end);
        const wave=x<stop ? Math.sin(Math.PI*(x+324)/(stop+324)) : 0;
        points.setX(j,rest[3*j]+wave*swing);
      }
      points.needsUpdate=true;
    };
  }
  const nutMesh=mesh(new T.BoxGeometry(5,width(nut)*2,5),materials.binding);
  nutMesh.position.set(nut,0,0);

  // Unmarked dorsal plates and hinge pins.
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
  function fingerPlate(group){
    const housing=mesh(cover,metal,group);
    housing.position.set(0,7.05,12.5);
    housing.quaternion.setFromRotationMatrix(new T.Matrix4().makeBasis(new V(-1,0,0),new V(0,0,1),new V(0,1,0)));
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
      if(name==='f_middle')fingerPlate(group);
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
  for(const frame of model.frames){
    for(const pose of frame.via ? [frame,frame.via] : [frame]){
      pose.rotations=pose.rotations.map(q=>new T.Quaternion().fromArray(q).normalize());
      pose.palm=new V().fromArray(pose.palm);
    }
  }
  const canvas=renderer.domElement;
  function resize(){
    const {clientWidth:w,clientHeight:h}=host;
    if(!w||!h)return;
    renderer.setSize(w,h,false);cam.aspect=w/h;cam.updateProjectionMatrix();
  }
  const focus=new V();
  function draw(frame,next,progress,age,yaw,pitch){
    const sliding=frame.base!==next.base;
    const move=sliding ? progress : clamp((progress-.22)/.78,0,1);
    let a=frame,b=next,t=ease(move);
    if(frame.via){
      // Cross a string or hook a pull-off without stopping at the intermediate pose.
      if(move<.5){
        b=frame.via;
        t=2*move;
        t=t*t*(2-t);
      }else{
        a=frame.via;
        t=2*move-1;
        t=t*(1+t-t*t);
      }
    }
    bones[0].position.lerpVectors(a.palm,b.palm,t);
    bones.forEach((bone,i)=>bone.quaternion.slerpQuaternions(a.rotations[i],b.rotations[i],t));

    const sounding=[];
    rings.forEach((marker,i)=>{
      const from=frame.strings[i],to=next.strings[i];
      const held=from && from===to;
      const x0=slot(frame.base+i),x1=slot(next.base+i);
      const x=x0+(x1-x0)*t;
      const active=frame.pluck.includes(i+1);
      if(active)sounding[from]=x;
      // The rings follow contact with the fretboard, not the hovering fingers.
      const landing=move>.5;
      const string=landing ? to : from;
      const pressure=held ? 1 : ease(clamp(Math.abs(move-.5)*3-0.5,0,1));
      marker.visible=!!string && pressure>0;
      if(!marker.visible)return;
      const accent=active && (held || !landing) ? .28*Math.exp(-age*11) : 0;
      marker.position.set(x,stringY(string,x),0);
      marker.scale.setScalar(pressure*(1+accent));
    });
    for(let s=1;s<=6;s++)strings[s](sounding[s],age);

    const center=frame.focus+(next.focus-frame.focus)*progress;
    const distance=Math.max(254,353/cam.aspect);
    focus.set(center,-20,11);
    rig.position.x=center;
    renderer.shadowMap.needsUpdate=true;
    cam.position.set(Math.sin(yaw)*Math.cos(pitch),Math.sin(pitch),Math.cos(yaw)*Math.cos(pitch))
      .multiplyScalar(distance).add(focus);
    cam.lookAt(focus);cam.rotateZ(-.155);
    renderer.render(scene,cam);
    if(!canvas.isConnected)host.replaceChildren(canvas);
  }
  return {resize,draw};
}

// Score time is in eighth notes. Keep performed attacks separate from the
// written columns: the two 5/32 holds need a tie, not a second attack.
function notation(frames,length){
  const columns=[];
  for(const [index,frame] of frames.entries()){
    const next=frames[index+1];
    const duration=(next?.beat ?? length)-frame.beat;
    const notes=frame.pluck.map(finger=>{
      const string=frame.strings[finger-1];
      const fret=frame.base+finger-1;
      const target=next?.pluck.find(k=>next.strings[k-1]===string);
      let technique='';
      if(target){
        if(next.base!==frame.base)technique=next.base>frame.base?'up':'down';
        else if(target>finger && next.strings[finger-1]===string)technique='H';
        else if(target<finger && frame.strings[target-1]===string)technique='P';
      }
      return {string,fret,technique};
    });
    if(duration===1.25){
      columns.push({beat:frame.beat,duration:.5,notes,tie:true});
      columns.push({beat:frame.beat+.5,duration:.75,notes});
    }else{
      columns.push({beat:frame.beat,duration,notes});
    }
  }
  return columns;
}

function createTab(frames,length){
  const canvas=document.getElementById('tabScore');
  const ctx=canvas.getContext('2d');
  const columns=notation(frames,length);
  const lime='#c1ff7b';
  const ink='#f3faf5';
  const top=34,step=13,bottom=top+5*step;
  const start=74;
  let width,spacing,cursor,fade,glow;

  function resize(){
    const height=canvas.clientHeight;
    if(!height || !canvas.clientWidth)return;
    const ratio=2;
    canvas.width=Math.round(canvas.clientWidth*ratio);
    canvas.height=Math.round(height*ratio);
    // A fixed staff height keeps the clef, fret cuts and beams proportional.
    const scale=canvas.height/136;
    width=canvas.width/scale;
    spacing=clamp((width-start)/12,37,46);
    cursor=start+(width-start)*.29;
    ctx.setTransform(scale,0,0,scale,0,0);
    ctx.textAlign='center';
    ctx.textBaseline='middle';
    fade=ctx.createLinearGradient(start,0,width,0);
    fade.addColorStop(0,'transparent');
    fade.addColorStop(.06,'#fff');
    fade.addColorStop(.9,'#fff');
    fade.addColorStop(1,'transparent');
    glow=ctx.createLinearGradient(cursor-18,0,cursor+18,0);
    glow.addColorStop(0,'transparent');
    glow.addColorStop(.5,'#baff7038');
    glow.addColorStop(1,'transparent');
  }

  function staff(){
    ctx.fillStyle='#bcd3c47d';
    for(let y=top;y<=bottom;y+=step)ctx.fillRect(17,y,width-17,1.2);
    ctx.fillRect(17,top,1.7,bottom-top+1);
    ctx.clearRect(23,top+2,47,bottom-top-4);
    ctx.fillStyle=ink;
    ctx.font='900 18px Arial, sans-serif';
    for(const [i,letter] of ['T','A','B'].entries())ctx.fillText(letter,34,top+15+i*18);
    ctx.font='bold 29px "Times New Roman", serif';
    ctx.fillText('4',58,top+18);
    ctx.fillText('4',58,bottom-16);
  }

  function playhead(){
    ctx.fillStyle=glow;
    ctx.fillRect(cursor-18,top-6,36,bottom-top+12);
    ctx.fillStyle=lime;
    ctx.fillRect(cursor-.8,top-6,1.6,bottom-top+12);
    ctx.beginPath();
    ctx.moveTo(cursor-4,top-9);
    ctx.lineTo(cursor+4,top-9);
    ctx.lineTo(cursor,top-4);
    ctx.fill();
  }

  function articulation(kind,x,y,span){
    ctx.lineWidth=1.5;
    ctx.strokeStyle='#d6f6c3';
    ctx.beginPath();
    if(kind==='up'||kind==='down'){
      const rise=kind==='up'?6:-6;
      ctx.moveTo(x+7,y+rise);
      ctx.lineTo(x+span-7,y-rise);
    }else{
      const tie=kind==='tie';
      const base=y-7;
      const peak=tie?base-5:base-8;
      ctx.moveTo(x+2,base);
      ctx.quadraticCurveTo(x+span/2,peak,x+span-2,base);
      if(!tie){
        ctx.save();
        ctx.font='bold 12px Arial, sans-serif';
        ctx.lineWidth=3;
        ctx.strokeStyle='#0c1816c9';
        ctx.strokeText(kind,x+span/2,top-20);
        ctx.fillStyle='#ddffc1';
        ctx.fillText(kind,x+span/2,top-20);
        ctx.restore();
      }
    }
    ctx.stroke();
  }

  // Detached rhythm stems below the sixth string, beamed by quarter-note beat.
  function rhythm(index,x){
    const column=columns[index];
    const span=column.duration*spacing;
    const group=Math.floor(column.beat/2);
    const left=columns[index-1],right=columns[index+1];
    const joinsLeft=left && Math.floor(left.beat/2)===group;
    const joinsRight=right && Math.floor(right.beat/2)===group;
    const y=bottom+23;
    ctx.fillStyle='#d1ded6cf';
    ctx.fillRect(x-.7,y-14,1.4,15);
    if(joinsRight)ctx.fillRect(x,y-1,span,2.6);
    if(!joinsLeft&&!joinsRight){
      ctx.beginPath();
      ctx.moveTo(x,y+1);
      ctx.quadraticCurveTo(x+8,y-1,x+7,y-11);
      ctx.quadraticCurveTo(x+6,y-5,x,y-3);
      ctx.fill();
    }
    if(column.duration<1){
      if(joinsRight && right.duration<1)ctx.fillRect(x,y-6,span,2.5);
      else if(!joinsLeft || left.duration>=1)ctx.fillRect(x,y-6,joinsRight?9:-9,2.5);
    }
    const dots=column.duration===1.75?2:Number(column.duration===.75||column.duration===1.5);
    for(let i=0;i<dots;i++){
      ctx.beginPath();
      ctx.arc(x+5+i*4,y-11,1.35,0,Math.PI*2);
      ctx.fill();
    }
  }

  function draw(beat){
    if(!width)return;
    ctx.clearRect(0,0,width,136);
    staff();
    ctx.save();
    ctx.beginPath();
    ctx.rect(start,0,width-start,136);
    ctx.clip();
    playhead();
    for(const [index,column] of columns.entries()){
      // Wrap each column around the playhead, including the lead-in to bar one.
      const delta=(column.beat-beat+length*1.5)%length-length/2;
      const x=cursor+delta*spacing;
      if(x<start-2*spacing || x>width+spacing)continue;
      if(column.beat%8===0){
        ctx.fillStyle='#d5e7dac4';
        ctx.fillRect(x-spacing*.38,top,1.3,bottom-top+1);
      }
      const active=beat>=column.beat && beat<column.beat+column.duration;
      ctx.globalAlpha=active||delta>0 ? 1 : .55;
      rhythm(index,x);
      for(const {string,fret,technique} of column.notes){
        const y=top+(string-1)*step;
        const kind=column.tie?'tie':technique;
        if(kind)articulation(kind,x,y,column.duration*spacing);
        const cut=fret>=10?22:13;
        ctx.clearRect(x-cut/2,y-6,cut,12);
        if(active){
          ctx.fillStyle=lime;
          ctx.beginPath();
          ctx.roundRect(x-cut/2-2,y-8,cut+4,17,7);
          ctx.fill();
        }
        ctx.fillStyle=active?'#14220b':ink;
        ctx.font='bold 16px Arial, sans-serif';
        ctx.fillText(fret,x,y+1);
      }
      ctx.globalAlpha=1;
    }
    ctx.globalCompositeOperation='destination-in';
    ctx.fillStyle=fade;
    ctx.fillRect(start,0,width-start,136);
    ctx.restore();
  }
  return {resize,draw};
}

function playback(scene,{frames,bpm,length}){
  const score=createTab(frames,length);
  function resize(){
    scene.resize();
    score.resize();
  }
  const preference=matchMedia('(prefers-reduced-motion: reduce)');
  const secondsPerEighth=30/bpm;
  const section=length/buttons.length;
  let playing=!preference.matches,visible=true,drag=null;
  let beat=0,request=0,last=0,currentSection=-1;
  let yawBias=0,pitchBias=0;
  function labels(){
    const zh=chinese();
    currentSection=Math.floor(beat/section);
    document.getElementById('tabScore').setAttribute('aria-label',zh?'同步吉他六线谱，四四拍':'Synchronized guitar tablature in 4/4');
    const techniques=zh?['击勾弦','滑音','琶音']:['Legato','Slides','Arpeggio'];
    motion.setAttribute('aria-label',zh?(playing?'暂停演示':'播放演示'):(playing?'Pause animation':'Play animation'));
    motion.title=motion.getAttribute('aria-label');
    motion.classList.toggle('stopped',!playing);
    controls.querySelector('.voicings').setAttribute('aria-label',zh?'演奏技巧':'Techniques');
    buttons.forEach((button,i)=>{
      button.textContent=techniques[i];
      button.setAttribute('aria-pressed',String(i===currentSection));
    });
    host.setAttribute('aria-label',techniques[currentSection]+(zh?'，拖动旋转视角':' · Drag to rotate'));
  }
  function paint(){
    const index=frames.findLastIndex(frame=>frame.beat<=beat);
    const frame=frames[index],next=frames[(index+1)%frames.length];
    if(currentSection!==Math.floor(beat/section))labels();
    score.draw(beat);
    const elapsed=beat-frame.beat;
    const progress=elapsed/((next.beat || length)-frame.beat);
    const phase=2*Math.PI*beat/length;
    const yaw=clamp(-.18-.44*Math.cos(phase+.48)+yawBias,-1.14,1.14);
    const pitch=clamp(.57-.125*Math.cos(phase)+.055*Math.sin(2*phase-.3)+pitchBias,-.85,1.36);
    scene.draw(frame,next,progress,elapsed*secondsPerEighth,yaw,pitch);
  }
  function queue(){
    if(!request&&visible&&!document.hidden&&!drag&&playing)request=requestAnimationFrame(update);
  }
  function update(now){
    request=0;
    if(!playing||!visible||document.hidden||drag)return;
    if(last && now-last<15){queue();return}
    if(last)beat=(beat+(now-last)/1000/secondsPerEighth)%length;
    last=now;
    paint();queue();
  }
  function setPlaying(value){
    playing=value;last=0;labels();paint();queue();
  }
  buttons.forEach((button,i)=>button.onclick=()=>{
    beat=i*section;last=0;paint();queue();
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
  host.onlostpointercapture=()=>{drag=null;last=0;queue()};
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
  controls.hidden=info.hidden=false;
  resize();paint();
  queue();
}

function describeStill(){
  if(!host.hasChildNodes())host.setAttribute('aria-label',chinese()?'机械手在枫木指板上演示指弹':'Shadow Hand playing fingerstyle on a maple neck');
}
describeStill();
new MutationObserver(describeStill).observe(document.documentElement,{attributes:true,attributeFilter:['lang']});
const start=new IntersectionObserver(async entries=>{
  if(!entries[0].isIntersecting)return;
  start.disconnect();
  try{
    const [T,model]=await Promise.all([loadThree(),fetch(new URL('./hand.json'+new URL(import.meta.url).search,import.meta.url)).then(r=>r.json())]);
    playback(build(T,model),model);
  }catch(error){
    console.warn('3D technique preview unavailable',error);
  }
});
start.observe(host);
