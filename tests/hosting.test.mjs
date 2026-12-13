import {test} from 'node:test';
import assert from 'node:assert/strict';
import {mkdtemp,readFile,writeFile,mkdir,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {prepare,nextRelease,retention} from '../tools/hosting.mjs';

test('retention starts at replacement and does not slide with each build',()=>{
  const a='1'.repeat(24),b='2'.repeat(24),c='3'.repeat(24);
  const original=nextRelease(null,a,1);
  const live=nextRelease(original,b,3*retention);
  assert.ok(retention>=7*86400000);
  assert.deepEqual(live.history,{[a]:4*retention});
  assert.deepEqual(nextRelease(live,b,4*retention-1),live);
  const third=nextRelease(live,c,4*retention);
  assert.deepEqual(third.history,{[b]:5*retention});
  assert.deepEqual(nextRelease(third,b,4*retention+1).history,{[c]:5*retention+1});
  assert.throws(()=>nextRelease({...live,history:{'../bad':1}},a,0));
});

test('new, resumed and pre-migration pages load the right player across deployments',async t=>{
  const root=await mkdtemp(join(tmpdir(),'dg-hosting-'));
  t.after(()=>rm(root,{force:true,recursive:true}));
  const source=join(root,'dist'),output=join(root,'out'),cache=join(root,'cache');
  const initial=join(root,'legacy'),opts={source,output,cache};
  const read=file=>readFile(join(output,file),'utf8');
  const html=await readFile(new URL('../studio/index.html',import.meta.url),'utf8');
  for(const folder of [initial,source]){
    await mkdir(join(folder,'player'),{recursive:true});
    await writeFile(join(folder,'app.js'),'app');
    await writeFile(join(folder,'index.html'),html);
    await writeFile(join(folder,'config.json'),'local');
    await writeFile(join(folder,'player/performance.html'),folder===source?'A':'old');
  }
  const a=await prepare({...opts,initial,now:1});
  const resume='versions/'+a.revision+'/resume.html';
  const first=await read(resume);
  assert.ok(first.includes("import('/versions/"+a.revision+"/app.js')"));
  assert.ok(!first.includes('location.replace('));
  assert.equal(await read('player/performance.html'),'old');
  await assert.rejects(read('config.json'));
  await writeFile(join(source,'player/performance.html'),'B');
  await rm(cache,{force:true,recursive:true});
  const b=await prepare({...opts,previous:a,now:2});
  assert.notEqual(a.revision,b.revision);
  assert.equal(await read(resume),first);
  assert.equal(await read('player/performance.html'),'old');
  assert.equal(await read('versions/'+a.revision+'/player/performance.html'),'A');
  assert.equal(await read('versions/'+b.revision+'/player/performance.html'),'B');
  assert.ok((await read('index.html')).includes("import('/versions/"+b.revision+"/app.js')"));
  assert.deepEqual(JSON.parse(await read('version.json')),b);
  const expired=await prepare({...opts,previous:b,now:retention+3});
  assert.deepEqual(expired.history,{});
  assert.equal(await read('player/performance.html'),'B');
  await assert.rejects(read(resume));
});
