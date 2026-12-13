import {readFile,writeFile} from 'node:fs/promises';
export async function stageTemplate(){
  const assets='skills/dexguitar/assets/';
  const dir=assets+'stage/';
  const read=async name=>(await readFile(dir+name,'utf8')).trim();
  const body=await read('index.html');
  const synth=(await readFile('core/engine/strings.js')).toString('base64');
  const pulse=(await readFile('studio/pulse.js','utf8')).replace(/^export function /gm,'function ');
  const code=['"use strict";','const rig='+await read('rig.json')+';',
    'const shadowData="'+await read('shadow.b64')+'",synthData="'+synth+'";',
    'const practiceCopy='+JSON.stringify(JSON.parse(await readFile('core/practice.json','utf8')))+';',
    pulse,await read('tips.js'),await read('replay.js'),await read('session.js'),await read('acoustic.js'),await read('player.js'),await read('report.js')].join('\n');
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
