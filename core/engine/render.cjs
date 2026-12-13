'use strict';
const fs=require('node:fs'),path=require('node:path'),render=require('./strings.js');
const root=process.env.DG_WORK;
const read=p=>JSON.parse(fs.readFileSync(path.join(root,p),'utf8'));
const data=read('score.json'), rig=read('impact.json');
const presets={glass:[8,72,75,19,66],drive:[58,52,7,19,22],ambient:[12,62,59,61,72],dry:[0,0,0,0,0]};
const events=data.events.map((e,i)=>{
 const hit=rig.attacks[i],c=hit?.contact;
 return {s:e.string,f:e.fret,pitch:e.midi,start:Math.max(0,c?.[2]??hit?.at??e.time),
   end:e.end,slide:e.slide,vibrato:e.vibrato,bend:e.bend,muted:e.muted,pick:!!hit&&(!e.pluck||e.pluck==='pick'),pluck:e.pluck,
   deflection:c?.[3]||0,stroke:hit?.stroke||0,glide:!hit&&e.technique==='slide'};
});
const {out,right,rate}=render({bpm:data.bpm,length:data.sourceClip.durationSeconds,events,pickup:1,instrument:data.instrument,
 fx:{off:data.tone==='dry',params:presets[data.tone]}});
const wav=Buffer.alloc(44+out.length*4);
wav.write('RIFF');wav.writeUInt32LE(wav.length-8,4);wav.write('WAVEfmt ',8);
wav.writeUInt32LE(16,16);wav.writeUInt16LE(1,20);wav.writeUInt16LE(2,22);
wav.writeUInt32LE(rate,24);wav.writeUInt32LE(rate*4,28);wav.writeUInt16LE(4,32);
wav.writeUInt16LE(16,34);wav.write('data',36);wav.writeUInt32LE(out.length*4,40);
for(let i=0;i<out.length;i++){
 for(const [channel,val] of [[0,out[i]],[1,right[i]]]){
  if(!Number.isFinite(val))throw Error('Nonfinite sample');
  wav.writeInt16LE(Math.round(Math.max(-1,Math.min(1,val))*32766),44+4*i+2*channel);
 }
}
fs.writeFileSync(path.join(root,'audio.wav'),wav);
