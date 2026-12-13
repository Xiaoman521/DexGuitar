import {studyInfo} from '../studio/catalog.js';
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
await mkdir('dist/download',{recursive:true});
await mkdir('dist/separation',{recursive:true});
const separatorFiles=['demucs_onnx_simd.js','demucs_onnx_simd.wasm','LICENSE'];
for(const file of separatorFiles)await copyFile('node_modules/demucs-wasm/'+file,'dist/separation/'+file);
await build({entryPoints:['studio/backing-worker.js'],bundle:true,minify:true,target:'es2022',
    format:'iife',outfile:'dist/separation/backing-worker.js'});
const {version}=JSON.parse(await readFile('package.json','utf8'));
const downloads=await readFile('studio/download.html','utf8');
await writeFile('dist/download/index.html',downloads.replaceAll('__VERSION__',version.replace(/\.0$/,'')));
await copyFile('studio/download.css','dist/download/download.css');
await copyFile('docs/dexguitar.png','dist/download/dexguitar.png');
await packHand();
await stageTemplate();
for (const name of ['index.html','return.html','mac-login.html','favicon.ico','pick.svg','mark.svg','harmonics.svg','chord.webp','showcase.js','manifest.webmanifest'])
  await copyFile('studio/'+name,'dist/'+name);
const css=await Promise.all(['style','video','plaza'].map(file=>readFile('studio/'+file+'.css','utf8')));
await writeFile('dist/style.css',css.join('\n'));
const studies=[];
await mkdir('dist/studies',{recursive:true});
const studyHash=createHash('sha256');
for(const slug of ['driftwood','afterglow','copper-wire','open-skies','half-light','sixteenth-street']){
  const file='studies/'+slug+'.json';
  const raw=await readFile('studio/'+file,'utf8');
  studies.push(studyInfo(slug,JSON.parse(raw)));
  studyHash.update(raw);
  await writeFile('dist/'+file,raw);
}
for (const name of ['pyodide.mjs','pyodide.asm.mjs','pyodide.asm.wasm','python_stdlib.zip','pyodide-lock.json'])
  await copyFile('node_modules/pyodide/'+name,'dist/'+runtime+name);
const worker=(await readFile('studio/planner-worker.js','utf8')).replaceAll('__PYODIDE__/',runtime);
await writeFile('dist/planner-worker.js',worker);
for (const name of ['planner.py','lesson.py']) await copyFile('core/'+name,'dist/python/'+name);
for(const name of ['three.js','player.html']) await copyFile('skills/dexguitar/assets/'+name,'dist/player/'+name);
for(const name of ['LICENSE','THIRD_PARTY.md']) await copyFile(name,'dist/'+name);
await build({entryPoints:['studio/mac-login.js'],bundle:true,minify:true,target:'es2022',format:'esm',
    legalComments:'inline',outfile:'dist/mac-login.js'});
await build({entryPoints:['studio/app.js'],bundle:true,minify:true,target:'es2022',format:'esm',
    define:{__DEX_STUDIES__:JSON.stringify(studies)},legalComments:'linked',outfile:'dist/app.js'});
await build({entryPoints:['studio/audio-worker.js'],bundle:true,minify:true,target:'es2022',
    legalComments:'inline',outfile:'dist/audio-worker.js'});
// The HTML and its workers must load the same generation of player and score code.
const hash=createHash('sha256');
hash.update(studyHash.digest());
for(const file of [...separatorFiles,'backing-worker.js'])hash.update(await readFile('dist/separation/'+file));
for(const file of ['mark.svg','pick.svg','harmonics.svg','style.css','app.js','showcase.js','audio-worker.js','planner-worker.js',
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
