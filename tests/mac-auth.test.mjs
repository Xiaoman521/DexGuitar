import {test} from 'node:test';
import assert from 'node:assert/strict';
import {macSignIn,sealResult} from '../studio/mac-auth.js';

test('Mac Google and GitHub callbacks work only for the initiating session and provider',async()=>{
  for(const provider of ['google','github']){
    const reply={type:provider==='google'?'id':'access',token:'fixture-not-a-real-token'};
    let sealed;
    const bridge={async postMessage(req){
      assert.equal(req.provider,provider);
      assert.equal(req.language,'zh');
      assert.match(req.key,/^B[\w-]{86}$/);
      sealed=await sealResult(req,reply);
      assert.match(sealed,/^[A-Za-z0-9_-]+$/);
      assert(!sealed.includes(reply.token));
      return sealed;
    }};
    assert.deepEqual(await macSignIn(bridge,provider,'zh'),reply);
    await assert.rejects(macSignIn({postMessage:()=>sealed},provider,'zh'));
    await assert.rejects(macSignIn({postMessage:req=>sealResult({...req,provider:'other'},reply)},provider,'zh'));
  }
});

test('Mac sign-in handles cancellation, provider errors and malformed responses',async()=>{
  const attempt=postMessage=>macSignIn({postMessage},'github','en');
  await assert.rejects(attempt(()=>'cancelled'),{code:'auth/popup-closed-by-user'});
  await assert.rejects(attempt(req=>sealResult(req,{error:'auth/account-exists-with-different-credential'})),
    {code:'auth/account-exists-with-different-credential'});
  await assert.rejects(attempt(req=>sealResult(req,{type:'id',token:'wrong type'})));
  await assert.rejects(attempt(()=>'<bad>'));
});
