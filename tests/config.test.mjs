import {test} from 'node:test';
import assert from 'node:assert/strict';
import {webConfig} from '../studio/config.js';

const base={projectId:'demo-dexguitar',appId:'test',apiKey:'demo-key',authDomain:'localhost'};
const load=options=>async()=>Response.json({...base,...options});

test('Google and GitHub sign-in on Hosting need only the reserved config',async()=>{
  for(const host of ['studio.web.app','studio.firebaseapp.com']){
    const calls=[];
    const cfg=await webConfig(host,async path=>{calls.push(path);return Response.json(base)});
    assert.deepEqual(calls,['/__/firebase/init.json']);
    assert.equal(cfg.socialLogin,true);
  }
});
test('local CPU uses email by default and test emulators expose mock providers',async()=>{
  for(const key of ['localEngine','localOAuth','emulators']){
    const cfg=await webConfig('127.0.0.1',load({[key]:true}));
    assert.equal(cfg.socialLogin,key!=='localEngine');
  }
});
test('public instances reject local overrides and emulation cannot touch a real project',async()=>{
  for(const flag of ['localEngine','emulators'])
    await assert.rejects(webConfig('sample.web.app',load({[flag]:true})),/Invalid project/);
  await assert.rejects(webConfig('127.0.0.1',load({emulators:true,projectId:'production'})),/isolated/);
});
test('custom domains can load a static config or fall back to Hosting',async()=>{
  let calls=[];
  const cfg=await webConfig('studio.example.org',async path=>{
    calls.push(path);
    return path.includes('config.json')?new Response(null,{status:404}):Response.json(base);
  });
  assert.equal(cfg.socialLogin,true);
  assert.deepEqual(calls,['./config.json','/__/firebase/init.json']);
});
