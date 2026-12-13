import {build} from 'esbuild';
import {packHand} from './pack_hand.mjs';
import {mkdir, copyFile, rm, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
await rm('dist',{recursive:true,force:true});
await mkdir('dist/python',{recursive:true});
await mkdir('dist/player',{recursive:true});
await packHand();
for (const name of ['index.html','style.css','mark.svg','chord.webp','showcase.js','planner-worker.js','manifest.webmanifest'])
  await copyFile('studio/'+name,'dist/'+name);
for (const name of ['pyodide.mjs','pyodide.asm.mjs','pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json'])
  await copyFile('node_modules/pyodide/'+name,'dist/python/'+name);
for (const name of ['planner.py','lesson.py']) await copyFile('core/'+name,'dist/python/'+name);
for(const name of ['three.js','player.html']) await copyFile('skills/dexguitar/assets/'+name,'dist/player/'+name);
for(const name of ['LICENSE','THIRD_PARTY.md']) await copyFile(name,'dist/'+name);
await build({entryPoints:['studio/app.js'],bundle:true,minify:true,target:'es2022',format:'esm',
    legalComments:'linked',outfile:'dist/app.js'});
await build({entryPoints:['studio/audio-worker.js'],bundle:true,minify:true,target:'es2022',
    legalComments:'inline',outfile:'dist/audio-worker.js'});
const config=process.env.DEXGUITAR_WEB_CONFIG;
if(config){
  const {apiKey,authDomain,projectId,appId}=JSON.parse(await readFile(config,'utf8'));
  if(!apiKey||!projectId||!appId||!authDomain||projectId.startsWith('demo-')) throw new Error('Expected public Firebase web application configuration.');
  await writeFile('dist/config.json',JSON.stringify({apiKey,authDomain,projectId,appId}));
}
console.log('Studio built in dist/');
