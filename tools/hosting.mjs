// Publish an immutable asset tree for each Studio build. Keep the live release
// and start its retention clock only when a different build replaces it.
import {createHash} from 'node:crypto';
import {readFile,writeFile,mkdir,readdir,copyFile,rm,rename,mkdtemp} from 'node:fs/promises';
import {dirname,join,resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

export const retention=8*86400000; // seven complete days plus a deployment margin
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
const validID=id=>typeof id==='string'&&/^[a-f0-9]{24}$/.test(id);
const allowed=name=>/^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/.test(name);
async function put(path,data){
  await mkdir(dirname(path),{recursive:true});
  await writeFile(path,data);
}
async function copy(src,dest){
  await mkdir(dirname(dest),{recursive:true});
  await copyFile(src,dest);
}
async function tree(dir){
  const files={};
  for(const entry of (await readdir(dir,{recursive:true,withFileTypes:true})).sort((a,b)=>
    (a.parentPath+'/'+a.name).localeCompare(b.parentPath+'/'+b.name,'en'))){
    if(entry.isSymbolicLink())throw Error('Unexpected link in build');
    if(!entry.isFile())continue;
    const name=join(entry.parentPath,entry.name).slice(dir.length+1).replaceAll('\\','/');
    if(!allowed(name)||name==='config.json')continue;
    files[name]=digest(await readFile(join(dir,name)));
  }
  if(!files['index.html']||!files['app.js']||!files['player/performance.html'])throw Error('Incomplete Studio build');
  return files;
}
export function nextRelease(previous,revision,now){
  if(!validID(revision))throw Error('Invalid build ID');
  const history={};
  if(previous){
    if(previous.schema!==1||!validID(previous.revision)||!previous.history)throw Error('Invalid live version catalog');
    for(const [id,until] of Object.entries(previous.history)){
      if(!validID(id)||!Number.isSafeInteger(until))throw Error('Invalid retained build');
      if(until>now&&id!==revision)history[id]=until;
    }
    if(previous.revision!==revision)history[previous.revision]=now+retention;
  }
  const legacy=previous?.legacy;
  return {schema:1,revision,history,...(legacy&&history[legacy]?{legacy}:{})};
}

// The initial document only chooses a saved version on a fresh navigation.
// A running page never changes its build or reloads itself.
export function shell(html,revision,resume=false){
  const base='/versions/'+revision+'/';
  const bootstrap=resume?
    "history.replaceState(history.state,'','/'+location.search+location.hash);":
    `let pin;
    try{pin=JSON.parse(sessionStorage.getItem('dg-studio-resume'))}catch{}
    if(pin?.until>Date.now()&&/^[0-9a-f]{24}$/.test(pin.build)&&pin.build!=='${revision}'){
      location.replace('/versions/'+pin.build+'/resume.html'+location.search+location.hash);
    }else`;
  return html.replace('<head>','<head>\n<base href="/"><meta name="studio-build" content="'+revision+'">')
    .replace(/(src|href)="\.\/(style\.css|mark\.svg|pick\.svg|favicon\.ico)/g,'$1="'+base+'$2')
    .replace(/<script type="module" src="\.\/app\.js[^"]*"><\/script>\s*<script type="module" src="\.\/showcase\.js[^"]*"><\/script>/,
      `<script type="module">
    ${bootstrap}{
      import('${base}app.js');
      import('${base}showcase.js');
    }
</script>`);
}

async function fetchBytes(url,optional=false){
  let last;
  for(let i=0;i<3;i++)try{
    const res=await fetch(url,{cache:'no-store',redirect:'error',signal:AbortSignal.timeout(45000)});
    if(optional&&res.status===404)return null;
    if(!res.ok)throw Error('Hosting returned '+res.status);
    return Buffer.from(await res.arrayBuffer());
  }catch(error){last=error}
  throw last;
}
export async function prepare({source,output,cache,origin,initial,previous,now=Date.now()}){
  source=resolve(source);
  const files=await tree(source);
  const revision=digest(JSON.stringify(files)).slice(0,24);
  if(previous===undefined&&origin){
    const raw=await fetchBytes(origin+'/version.json?check='+now,true);
    previous=raw&&JSON.parse(raw);
  }
  // Bootstrap the last unversioned clients at the original lazy-load URLs.
  let oldFiles;
  if(!previous&&initial){
    initial=resolve(initial);
    oldFiles=await tree(initial);
    const id=digest(JSON.stringify(oldFiles)).slice(0,24);
    previous={schema:1,revision:id,history:{},legacy:id};
  }
  const catalog=nextRelease(previous,revision,now);
  const parent=dirname(output);
  await mkdir(parent,{recursive:true});
  const stage=await mkdtemp(join(parent,'web-'));
  try{
    for(const id of [revision,...Object.keys(catalog.history)]){
      const folder=join(stage,'versions',id);
      const prefix=origin+'/versions/'+id+'/';
      let manifest;
      if(id===revision)manifest=files;
      else if(id===catalog.legacy&&oldFiles)manifest=oldFiles;
      else{
        const local=await readFile(join(cache,id+'.json')).catch(()=>null)||
          await readFile(join(output,'versions',id,'files.json')).catch(()=>null);
        manifest=JSON.parse(local||await fetchBytes(prefix+'files.json'));
      }
      if(digest(JSON.stringify(manifest)).slice(0,24)!==id)throw Error('Build fingerprint mismatch');
      for(const [name,sha] of Object.entries(manifest)){
        if(!allowed(name)||!/^[a-f0-9]{64}$/.test(sha))throw Error('Invalid asset manifest');
        const dest=join(folder,name);
        if(files[name]===sha)await copy(join(source,name),dest);
        else{
          const stored=join(cache,'files',sha);
          let bytes=await readFile(stored).catch(()=>null);
          if(!bytes||digest(bytes)!==sha)bytes=await readFile(join(output,'versions',id,name)).catch(()=>null);
          if(!bytes||digest(bytes)!==sha){
            bytes=oldFiles&&id===catalog.legacy?await readFile(join(initial,name)):await fetchBytes(prefix+name);
            if(digest(bytes)!==sha)throw Error('Changed asset '+name+' in '+id);
            await put(stored,bytes);
          }
          await put(dest,bytes);
        }
        // Existing unversioned pages may still request these after deployment.
        if(id===revision||(id===catalog.legacy&&/^(player\/|runtime\/|python\/|studies\/|separation\/|hand\.json$|(?:audio|planner)-worker\.js$)/.test(name)))
          await copy(dest,join(stage,name));
      }
      const html=await readFile(join(folder,'index.html'),'utf8');
      await put(join(folder,'resume.html'),shell(html,id,true));
      if(id===revision){
        const home=shell(html,id);
        if(!home.includes("import('/versions/"+id+"/app.js')"))throw Error('Missing Studio entry point');
        await put(join(stage,'index.html'),home);
      }
      await put(join(folder,'files.json'),JSON.stringify(manifest));
      await put(join(cache,id+'.json'),JSON.stringify(manifest));
    }
    await put(join(stage,'version.json'),JSON.stringify(catalog));
    await rm(output,{recursive:true,force:true});
    await rename(stage,output);
    return catalog;
  }catch(error){await rm(stage,{recursive:true,force:true});throw error}
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  const project=process.env.GCLOUD_PROJECT;
  if(!project||!/^[a-z0-9-]+$/.test(project))throw Error('Run the Firebase Hosting predeploy hook with a project ID.');
  const catalog=await prepare({source:'dist',output:'out/hosting',cache:'.state/hosting',
    origin:'https://'+project+'.web.app',initial:process.env.DG_LEGACY_DIR});
  console.log('Studio build',catalog.revision,'retaining',Object.keys(catalog.history).length,'older builds');
}
