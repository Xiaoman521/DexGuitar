import {stageTemplate} from './performance.mjs';
import {createHash} from 'node:crypto';
import {build} from 'esbuild';
import {packHand} from './pack_hand.mjs';
import {mkdir, copyFile, rm, readFile, writeFile} from 'node:fs/promises';
import {fileURLToPath} from 'node:url';
process.chdir(fileURLToPath(new URL('../',import.meta.url)));
await rm('dist',{recursive:true,force:true});
await mkdir('dist/python',{recursive:true});
const runtime='runtime/'+JSON.parse(await readFile('node_modules/pyodide/package.json','utf8')).version+'/';
await mkdir('dist/'+runtime,{recursive:true});
await mkdir('dist/player',{recursive:true});
await packHand();
await stageTemplate();
for (const name of ['index.html','return.html','style.css','mark.svg','chord.webp','showcase.js','manifest.webmanifest'])
  await copyFile('studio/'+name,'dist/'+name);
await writeFile('dist/style.css',(await readFile('dist/style.css','utf8'))+'\n'+await readFile('studio/video.css','utf8'));
for (const name of ['pyodide.mjs','pyodide.asm.mjs','pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json'])
  await copyFile('node_modules/pyodide/'+name,'dist/'+runtime+name);
const worker=(await readFile('studio/planner-worker.js','utf8')).replaceAll('__PYODIDE__/',runtime);
await writeFile('dist/planner-worker.js',worker);
for (const name of ['planner.py','lesson.py']) await copyFile('core/'+name,'dist/python/'+name);
for(const name of ['three.js','player.html']) await copyFile('skills/dexguitar/assets/'+name,'dist/player/'+name);
for(const name of ['LICENSE','THIRD_PARTY.md']) await copyFile(name,'dist/'+name);
await build({entryPoints:['studio/app.js'],bundle:true,minify:true,target:'es2022',format:'esm',
    legalComments:'linked',outfile:'dist/app.js'});
await build({entryPoints:['studio/audio-worker.js'],bundle:true,minify:true,target:'es2022',
    legalComments:'inline',outfile:'dist/audio-worker.js'});
// The HTML and its workers must load the same generation of player and score code.
const hash=createHash('sha256');
for(const file of ['style.css','app.js','showcase.js','audio-worker.js','planner-worker.js',
                   'python/planner.py','python/lesson.py','player/player.html','player/performance.html','player/three.js','hand.json'])
  hash.update(await readFile('dist/'+file));
const revision=hash.digest('hex').slice(0,16);
const html=await readFile('dist/index.html','utf8');
await writeFile('dist/index.html',html.replace(/\.\/(app\.js|showcase\.js|style\.css)"/g,'./$1?v='+revision+'"'));
const config=process.env.DEXGUITAR_WEB_CONFIG;
if(config){
  const {apiKey,authDomain,projectId,appId}=JSON.parse(await readFile(config,'utf8'));
  if(!apiKey||!projectId||!appId||!authDomain||projectId.startsWith('demo-')) throw new Error('Expected public Firebase web application configuration.');
  await writeFile('dist/config.json',JSON.stringify({apiKey,authDomain,projectId,appId}));
}
console.log('Studio built in dist/');
