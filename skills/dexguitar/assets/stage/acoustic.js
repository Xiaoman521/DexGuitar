// Steel-string cutaway. The nut, saddle and all six string paths use the
// same millimetre coordinates as the contact simulation.
function buildAcoustic({T,vec,mesh,line,plate,mapPlate,metal,lacquer,tex,rand,cap,ball,box,torus,
                        rounded,string,nut,woodcoat,neckmat,board,nickel,brass,ivory,well}){
  const outline=new T.Shape();
  outline.moveTo(34,22);
  outline.bezierCurveTo(39,107,97,147,152,143);
  outline.bezierCurveTo(190,141,219,111,254,116);
  outline.bezierCurveTo(315,124,337,197,422,193);
  outline.bezierCurveTo(506,189,539,111,539,0);
  outline.bezierCurveTo(539,-111,506,-189,422,-193);
  outline.bezierCurveTo(337,-197,315,-124,254,-116);
  outline.bezierCurveTo(199,-108,182,-153,110,-133);
  outline.bezierCurveTo(90,-127,94,-114,110,-103);
  outline.bezierCurveTo(165,-65,128,-27,79,-26);
  outline.lineTo(34,-22);outline.closePath();
  const spruce=tex(1536,1280,g=>{
    g.fillStyle='#eab776';g.fillRect(0,0,1536,1280);
    for(const sign of [-1,1]){
      for(let i=0;i<600;i++){
        const y=640+sign*i*1.15,w=rand()*2.5;
        g.strokeStyle=rand()>.4?'rgba(97,37,7,'+(.04+.15*rand())+')':'rgba(255,235,176,.32)';
        g.lineWidth=.34+1.26*rand();
        g.beginPath();g.moveTo(0,y);g.bezierCurveTo(410,y+sign*w,790,y+sign*w,1536,y+sign*(w+.27));g.stroke();
      }
    }
    const glaze=g.createRadialGradient(823,604,80,820,630,831);
    glaze.addColorStop(0,'#fff4cc38');glaze.addColorStop(.67,'#ba601624');glaze.addColorStop(1,'#75320a77');
    g.fillStyle=glaze;g.fillRect(0,0,1536,1280);
    g.fillStyle='#91562338';g.fillRect(0,639,1536,2);
  });
  const top=lacquer(0xfff4e4,.38,{metalness:0,clearcoat:.36,map:spruce,bumpMap:spruce,bumpScale:.08});
  const side=lacquer(0x612b19,.32,{metalness:.02}),edge=metal(0xf2deb6,.05,.48);
  const dark=metal(0x1a0c07,.03,.85);
  const panel=(z,h,bevel,face,rim=face)=>mapPlate(plate(outline,z,h,bevel,face,rim),28,545,-201,201);
  panel(-112,5,1.7,woodcoat,edge);
  panel(-107,92,1.1,dark,side);
  // The soundhole has a recessed floor and its own inner rim.
  const holeX=205,hole=new T.Path();
  hole.absarc(holeX,0,48,0,Math.PI*2,true);
  outline.holes.push(hole);
  panel(-15,4.5,.9,top,edge);
  const border=new T.CatmullRomCurve3(outline.getSpacedPoints(188).slice(0,-1).map(p=>vec(p.x,p.y,-10.25)),true);
  mesh(new T.TubeGeometry(border,240,1.27,8,true),edge);
  for(const [r,width,mat] of [[48.5,1.3,board],[51,.55,edge],[53,1,side],[55,1,brass],[57,1,board],[59,.64,side]]){
    mesh(new T.RingGeometry(r-width,r+width,120),mat,holeX,0,-9.44);
  }
  for(let i=0;i<48;i++){
    const angle=i*Math.PI/24;
    const dot=box(holeX+55*Math.cos(angle),55*Math.sin(angle),-9.32,1.6,2.6,.13,ivory);
    dot.rotation.z=angle+Math.PI/4;
  }
  // A thin tortoiseshell pickguard below the treble side of the strings.
  const guard=new T.Shape();
  guard.moveTo(133,-43);
  guard.bezierCurveTo(159,-48,167,-96,243,-102);
  guard.bezierCurveTo(270,-103,307,-79,279,-44);
  guard.quadraticCurveTo(267,-29,259,-34);
  guard.bezierCurveTo(218,-95,155,-43,133,-43);guard.closePath();
  const shell=tex(256,128,g=>{
    g.fillStyle='#3c1710';g.fillRect(0,0,256,128);
    for(let i=0;i<550;i++){
      const x=rand()*256,y=rand()*128,r=rand()*9+1;
      const spot=g.createRadialGradient(x,y,0,x,y,r);
      spot.addColorStop(0,rand()>.52?'#e77a2b9c':'#150609c0');spot.addColorStop(1,'#57110000');
      g.fillStyle=spot;g.fillRect(x-r,y-r,2*r,2*r);
    }
  });
  mapPlate(plate(guard,-9.53,.64,.19,lacquer(0xe7b697,.36,{map:shell})),130,292,-110,-25);
  // Sculpted bridge, bone saddle and ball-end pins.
  const bridge=new T.Shape();
  bridge.moveTo(313,-76);bridge.lineTo(336,-76);
  bridge.bezierCurveTo(338,-36,358,-41,358,0);
  bridge.bezierCurveTo(358,41,338,36,336,76);
  bridge.lineTo(313,76);bridge.quadraticCurveTo(321,0,313,-76);bridge.closePath();
  mapPlate(plate(bridge,-9.48,6.53,1.09,board),308,363,-77,77);
  plate(rounded(324,0,3.4,65,1.5),-2.8,4,.53,ivory);
  for(let s=1;s<=6;s++){
    const y=string(s,324),x=339+Math.abs(y)*.105;
    cap(x,y,-1,3.2,1.9,board);
    ball(x,y,.08,2.9,2.9,1.8,ivory);
    cap(x,y,1.87,.99,.26,well);
    line(vec(324,y,2.1),vec(x-2,y,-1.1),.107+s*.074,s>2?brass:nickel);
  }
  // Mahogany heel and symmetrical three-a-side tuners.
  ball(36,0,-42,19,20,40,neckmat);
  const head=new T.Shape();
  head.moveTo(-326,21);head.quadraticCurveTo(-343,20,-356,34);
  head.lineTo(-471,39);head.quadraticCurveTo(-492,20,-482,0);
  head.quadraticCurveTo(-492,-20,-471,-39);head.lineTo(-356,-34);
  head.quadraticCurveTo(-343,-20,-326,-21);head.closePath();
  mapPlate(plate(head,-23,14.4,1.38,board,neckmat),-490,-324,-40,40);
  for(const sign of [-1,1]){
    for(let i=0;i<3;i++){
      const x=-362-i*36,y=sign*(22+i*1.4),s=sign>0?6-i:i+1;
      cap(x,y,-6.5,6,1.55,brass);
      cap(x,y,-3.4,3.45,8.8,nickel);cap(x,y,1.36,3.98,1.6,brass);
      for(let j=0;j<3;j++)torus(x,y,-4+j*1.14,3.55,.38,nickel);
      line(vec(nut,string(s,nut),2.1),vec(x,y-sign*3.45,-2.38),.105+s*.075,nickel);
      box(x,y,-26,17,14,7,brass);
      line(vec(x,y,-26),vec(x,y+sign*24,-26),1.65,brass);
      ball(x,y+sign*26,-26,8.8,5,3.4,ivory);
    }
  }
  for(const x of [-439,-450,-461])box(x,0,-6.95,5.9,5.9,.67,ivory).rotation.z=Math.PI/4;
  line(vec(539,0,-60),vec(547,0,-60),5.1,brass);
}
