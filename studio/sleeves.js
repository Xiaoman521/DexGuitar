// Procedural cover artwork, generated once per visible card. No thumbnail requests,
// media decoding or implied audio waveform. The same lesson keeps the same sleeve.
const {sin,cos,PI}=Math;
const palettes=[
  ['#0b2023','#396d63','#b1f68e','#edffe9'],['#0b1a29','#355d7b','#7db9de','#fff6e2'],
  ['#200f0f','#934c34','#ffb26d','#fff1bf'],['#081d23','#1b6668','#64e8cf','#f1fbde'],
  ['#1a162a','#514e79','#aaa1e2','#fff2d1'],['#1a2018','#657352','#bdcd77','#fff5cf']
];
const art=['driftwood','afterglow','copper-wire','open-skies','half-light','sixteenth-street'];
function surface(canvas,w,h,scale){
  canvas.width=w*scale;canvas.height=h*scale;
  const c=canvas.getContext('2d');
  if(c)c.scale(scale,scale);
  return c;
}
function glow(c,x,y,r,color){
  const g=c.createRadialGradient(x,y,0,x,y,r);
  g.addColorStop(0,color);g.addColorStop(1,color.slice(0,7)+'00');
  c.fillStyle=g;c.fillRect(x-r,y-r,2*r,2*r);
}
function line(c,xs,fn,step=3){
  c.beginPath();
  for(let x=0;x<=xs;x+=step)c.lineTo(x,fn(x));
  c.stroke();
}
export function headerArt(canvas){
  const c=surface(canvas,1260,225,2);if(!c)return;
  glow(c,947,228,480,'#44807575');
  glow(c,660,10,320,'#a7cf684a');
  c.globalCompositeOperation='screen';
  const g=c.createLinearGradient(300,0,1260,0);
  for(const [x,color] of [[0,'#aacbd500'],[.28,'#dffaaf'],[.5,'#ccff77'],[.78,'#6cc7c8'],[1,'#cefac2']])g.addColorStop(x,color);
  c.strokeStyle=g;
  for(let i=0;i<108;i++){
    const a=i/107;
    c.lineWidth=.52+a*.22;c.globalAlpha=.19+.48*a**4;
    line(c,1260,x=>119+(54+53*a)*sin(.0108*x+1.2*a+.6)+
      (30+59*a)*cos(.0059*x-2*a+.35)-32*a,2);
  }
  for(let i=0;i<54;i++){
    c.lineWidth=.55;c.globalAlpha=.13+i/440;
    line(c,1260,x=>124+81*sin(x*.0086+.012*i+3.8)+i*.55-26*cos(x*.014-i*.017));
  }
  // Float engraved meter ticks around the pick.
  c.strokeStyle='#efffd9';
  for(let j=0;j<180;j++){
    const a=j*PI/90,r=163;
    c.lineWidth=j%5 ? .7 : 1;c.globalAlpha=j%5 ? .24 : .5;
    const l=r+(j%5?5:12);
    c.beginPath();c.moveTo(939+r*cos(a),110+r*sin(a));c.lineTo(939+l*cos(a),110+l*sin(a));c.stroke();
  }
}
export function sleeve(id){
  const canvas=document.createElement('canvas');canvas.setAttribute('aria-hidden','true');
  const hash=[...id].reduce((a,s)=>(a*31+s.codePointAt(0))>>>0,0);
  const n=art.indexOf(id),design=n<0?hash%6:n;
  const [dark,mid,light,white]=palettes[n<0?(hash>>>5)%6:n];
  const c=surface(canvas,320,114,2);if(!c)return canvas;
  c.fillStyle=dark;c.fillRect(0,0,320,114);
  glow(c,210,19,185,mid);glow(c,44,116,122,mid+'99');
  c.globalCompositeOperation='screen';
  const offset=n<0?hash%71-35:0;
  c.translate(offset,0);c.strokeStyle=light;c.lineWidth=.55;
  if(design===0||design===3){
    for(let j=0;j<90;j++){
      const i=j/90;
      c.globalAlpha=.25+.55*i**3;
      line(c,375,x=>design===0?
        70+29*sin(x*.026+2*i)+34*cos(x*.017+i*2.7)-42*i:
        51+39*sin(x*.016-1.3+i*4)*cos(i*2)+28*sin(x*.031+i)-i*23,2);
    }
    glow(c,design?245:69,design?43:57,56,light+'59');
  }else if(design===1||design===4){
    const x=design===1?205:102;
    glow(c,x,43,64,light+'96');glow(c,x,43,33,white+'7a');
    c.fillStyle=white;c.beginPath();c.arc(x,42,design===1?14:21,0,2*PI);c.fill();
    c.globalCompositeOperation='source-over';
    for(let j=0;j<34;j++){
      c.beginPath();
      for(let x=0;x<=366;x+=2)c.lineTo(x,58+j*1.9+(design===1?1:-1)*(
        15*sin(.018*x+j*.115)+7*cos(.057*x+j*.043)+1.5*sin(.136*x+j*.095)));
      c.lineTo(366,130);c.lineTo(0,130);c.fillStyle=dark+'ee';c.fill();
      c.strokeStyle=j%4===0?white:light;c.globalAlpha=.9-j*.017;c.stroke();c.globalAlpha=1;
    }
  }else{
    c.translate(design===2?177:148,56);
    for(let i=0;i<94;i++){
      c.lineWidth=(i%12===0?1:.5);
      c.globalAlpha=.16+.53*(.5+.5*sin(i*.092));
      c.strokeStyle=i%12?light:white;
      c.beginPath();
      c.ellipse(0,0,111+i*.34,design===2?29+i*.42:15+i*.34,design===2?-.9+i*.011:-.42+.22*cos(i*.058),0,2*PI);
      c.stroke();
    }
  }
  return canvas;
}
