import {readFile,writeFile} from 'node:fs/promises';
import {build} from 'esbuild';
export async function stageTemplate(){
  const assets='skills/dexguitar/assets/';
  const dir=assets+'stage/';
  const read=async name=>(await readFile(dir+name,'utf8')).trim();
  const body=await read('index.html');
  const synth=(await readFile('core/engine/strings.js')).toString('base64');
  const pulse=(await readFile('studio/pulse.js','utf8')).replace(/^export function /gm,'function ');
  // Offline files and Studio must use identical validation and section timing.
  const decoder=(await build({stdin:{contents:"export {decodeStudioPacket} from './studio/song.js';",
    resolveDir:process.cwd()},bundle:true,write:false,format:'iife',globalName:'dgSections',
    minify:true,target:'es2022'})).outputFiles[0].text;
  const code=['"use strict";','const rig='+await read('rig.json')+';',
    'const shadowData="'+await read('shadow.b64')+'",synthData="'+synth+'";',
    'const practiceCopy='+JSON.stringify(JSON.parse(await readFile('core/practice.json','utf8')))+';',
    pulse,decoder,await read('tips.js'),await read('replay.js'),await read('session.js'),await read('acoustic.js'),await read('notation.js'),await read('player.js'),await read('report.js')].join('\n');
  // Parse the combined player as part of the build. Never evaluate lesson input.
  new Function(code);
  const script=s=>'<script>'+s.replaceAll(/<\/script/gi,'<\\/script')+'</script>';
  const license=(await readFile('core/engine/shadow_hand/LICENSE')).toString('base64');
  const icon=(await readFile('studio/mark.svg')).toString('base64');
  const page=body.replace('../../../../studio/mark.svg','data:image/svg+xml;base64,'+icon)
    .replace('<link rel="stylesheet" href="./studio.css">','<style>'+await read('studio.css')+'</style>')
    .replace('target="_blank" href="./Shadow-Hand-LICENSE.txt"','download="Shadow-Hand-LICENSE.txt" href="data:text/plain;base64,'+license+'"')
    .replace('<script src="./three.js"></script>',()=>script('/*__THREE__*/'))
    .replace('<script src="./player.js"></script>',()=>script(code));
  await writeFile('dist/player/performance.html',page);
}
