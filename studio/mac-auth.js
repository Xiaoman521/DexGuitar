// Only a fresh public key goes to the hosted page. The private key never leaves
// the initiating WebView. Each callback is encrypted for this one login attempt.
const curve={name:'ECDH',namedCurve:'P-256'};
const bytes=new TextEncoder();
const encode=data=>btoa(String.fromCharCode(...new Uint8Array(data)))
  .replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
function decode(s){
  if(typeof s!=='string'||!s.length||s.length>16384||!/^[a-zA-Z0-9_-]+$/.test(s))throw Error('Invalid sign-in response.');
  return Uint8Array.from(atob(s.replaceAll('-','+').replaceAll('_','/')),c=>c.charCodeAt(0));
}
async function pair(){
  const keys=await crypto.subtle.generateKey(curve,false,['deriveKey']);
  return {key:keys.privateKey,raw:new Uint8Array(await crypto.subtle.exportKey('raw',keys.publicKey))};
}
async function shared(key,raw,use){
  const peer=await crypto.subtle.importKey('raw',raw,curve,false,[]);
  return crypto.subtle.deriveKey({name:'ECDH',public:peer},key,{name:'AES-GCM',length:256},false,[use]);
}
const algorithm=(provider,iv)=>({name:'AES-GCM',iv,additionalData:bytes.encode('dexguitar-mac-v1:'+provider)});
export async function sealResult(request,result){
  const sender=await pair();
  const key=await shared(sender.key,decode(request.key),'encrypt');
  const iv=crypto.getRandomValues(new Uint8Array(12));
  const data=await crypto.subtle.encrypt(algorithm(request.provider,iv),key,bytes.encode(JSON.stringify(result)));
  return encode([...sender.raw,...iv,...new Uint8Array(data)]);
}
export async function macSignIn(bridge,provider,language){
  const recipient=await pair();
  const response=await bridge.postMessage({provider,language,key:encode(recipient.raw)});
  if(response==='cancelled')throw Object.assign(Error(),{code:'auth/popup-closed-by-user'});
  const data=decode(response);
  const key=await shared(recipient.key,data.slice(0,65),'decrypt');
  const plain=await crypto.subtle.decrypt(algorithm(provider,data.slice(65,77)),key,data.slice(77));
  const result=JSON.parse(new TextDecoder().decode(plain));
  if(result.error)throw Object.assign(Error(),{code:result.error});
  if(typeof result.token!=='string'||!result.token||!['id','access'].includes(result.type)||
    (provider==='github'&&result.type!=='access'))throw Error('Invalid sign-in response.');
  return result;
}
