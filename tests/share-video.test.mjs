import test from 'node:test';
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {shareVideo} from '../studio/share-video.js';

const original={name:'local.mp4',type:'video/mp4'};
const data={mime:'video/mp4',bytes:Uint8Array.of(1,2,3),cover:Uint8Array.of(255,216,8,255,217)};
function setup(){
  const elements=new Map(),requests=[];
  function $(id){
    if(!elements.has(id))elements.set(id,{hidden:false,checked:false,pause(){},load(){},removeAttribute(k){delete this[k]}});
    return elements.get(id);
  }
  const panel=shareVideo({$,text:(id,value)=>$(id).textContent=value,changed:()=>{$('agreeShare').checked=false},
    prepare:(file,duration,signal)=>new Promise((resolve,reject)=>{
      requests.push({file,duration,signal,reject,finish:()=>resolve({...data,blob:new Blob([data.bytes])})});
    })});
  async function complete(i=0){
    requests[i].finish();
    await Promise.resolve();
  }
  function toggle(on){
    const box=$('shareOriginal');box.checked=on;box.onchange();
  }
  return {$,panel,requests,complete,toggle};
}
test('only community video starts checked, independent of rights, training and HTML export',async()=>{
  const html=await readFile(new URL('../studio/index.html',import.meta.url),'utf8');
  const tag=id=>html.match(new RegExp('<input[^>]*id="'+id+'"[^>]*>'))[0];
  assert.match(tag('shareOriginal'),/ checked\b/);
  for(const id of ['agreeShare','agreeResearch','embedMovie','embedBacking'])assert.doesNotMatch(tag(id),/ checked\b/);
  assert.match(tag('agreeShare'),/ required\b/);
});
test('a new lesson automatically prepares its own file and can only publish the preview',async()=>{
  const {$,panel,requests,complete}=setup();
  panel.open('first',6,original);
  assert.equal($('shareOriginal').checked,true);
  assert.equal(requests[0].file,original);assert.equal(requests[0].duration,6);
  assert.equal(panel.attachment('first'),undefined);
  await complete();
  assert.deepEqual(panel.attachment('first'),data);
  assert.equal(panel.attachment('someone-else'),undefined);
  assert.equal($('clipPreview').hidden,false);assert.equal($('coverPreview').hidden,false);
  panel.close();assert.equal(panel.attachment('first'),undefined);
});
test('unchecking cancels in-flight work and stale results cannot restore a clip',async()=>{
  const {$,panel,requests,complete,toggle}=setup();
  panel.open('a',2,original);
  toggle(false);assert.equal(requests[0].signal.aborted,true);
  assert.equal(panel.attachment('a'),null);
  toggle(true);await complete(0);
  assert.equal(panel.attachment('a'),undefined);
  assert.equal($('clipPreview').hidden,true);
  await complete(1);
  assert.deepEqual(panel.attachment('a'),data);
  $('agreeShare').checked=true;
  toggle(false);
  assert.equal($('agreeShare').checked,false);
  assert.equal(panel.attachment('a'),null);
  assert.equal($('clipPreview').src,undefined);assert.equal($('clipPreview').poster,undefined);
  assert.equal($('coverStill').src,undefined);
  assert.equal($('clipDetails').hidden,true);
  assert.equal($('clipExcluded').hidden,false);
});
test('a lesson opt-out persists on reopen but never leaks to another lesson or account',()=>{
  const {$,panel,requests,toggle}=setup();
  panel.open('a',2,original);toggle(false);panel.close();
  panel.open('a',2,original);assert.equal($('shareOriginal').checked,false);
  assert.equal(requests.length,1);assert.equal(panel.attachment('a'),null);
  panel.open('b',1,original);assert.equal($('shareOriginal').checked,true);
  panel.reset();panel.open('a',2,original);
  assert.equal($('shareOriginal').checked,true);
  panel.close();
});
test('missing or failed video requires selecting a file or explicitly unchecking',async()=>{
  const {$,panel,requests,complete,toggle}=setup();
  panel.open('a',1);assert.equal($('clipMissing').hidden,false);
  assert.equal(panel.attachment('a'),undefined);
  assert.equal($('shareOriginal').checked,true);
  $('clipFile').files=[original];$('clipFile').onchange();
  requests[0].reject(Error('Cannot read this clip.'));
  await Promise.resolve();
  assert.equal($('retryClip').hidden,false);
  assert.equal(panel.attachment('a'),undefined);
  $('retryClip').onclick();await complete(1);
  assert.deepEqual(panel.attachment('a'),data);
  toggle(false);assert.equal(panel.attachment('a'),null);
  panel.close();
});
test('replacing or closing during processing discards late video and cover data',async()=>{
  const {$,panel,requests,complete}=setup();
  panel.open('a',3,original);
  $('clipFile').files=[{...original,name:'second.mp4'}];$('clipFile').onchange();
  assert.ok(requests[0].signal.aborted);
  panel.close();await complete(0);await complete(1);
  assert.equal(panel.attachment('a'),undefined);
  assert.equal($('clipPreview').src,undefined);assert.equal($('coverStill').src,undefined);
});
