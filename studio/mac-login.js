import {initializeApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,GoogleAuthProvider,GithubAuthProvider,
  browserPopupRedirectResolver,getRedirectResult,signInWithRedirect} from 'firebase/auth';
import {sealResult} from './mac-auth.js';

const domain='dexguitar-b75da6e13d.firebaseapp.com';
const pending='dexguitar-mac-redirect-v1';
const message=document.getElementById('message');
const fail=()=>{message.textContent=document.documentElement.lang==='zh-CN'?
  '请关闭此页，回到 DexGuitar 重新登录。':'Close this page and try signing in again from DexGuitar.'};

async function login(){
  if(location.origin!=='https://'+domain||window.top!==window.self)return fail();
  const start=!!location.hash;
  let request;
  if(start){
    const params=new URLSearchParams(location.hash.slice(1));
    history.replaceState(null,'',location.pathname);
    request={provider:params.get('provider'),key:params.get('key'),language:params.get('language'),time:Date.now()};
  }else{
    request=JSON.parse(sessionStorage.getItem(pending));
  }
  sessionStorage.removeItem(pending);
  if(!request||!['google','github'].includes(request.provider)||typeof request.key!=='string'||!/^B[\w-]{86}$/.test(request.key)||
    !Number.isFinite(request.time)||Date.now()-request.time>600000)return fail();
  const zh=request.language==='zh',google=request.provider==='google';
  document.documentElement.lang=zh?'zh-CN':'en';
  const name=google?'Google':'GitHub';
  message.textContent=zh?'正在通过 '+name+' 登录…':'Signing in with '+name+'…';
  let result;
  try{
    const config=await (await fetch('/__/firebase/init.json',{cache:'no-store'})).json();
    if(config.authDomain!==domain)throw Error();
    const auth=initializeAuth(initializeApp(config),{persistence:inMemoryPersistence,popupRedirectResolver:browserPopupRedirectResolver});
    auth.languageCode=zh?'zh-CN':'en';
    if(start){
      sessionStorage.setItem(pending,JSON.stringify(request));
      const provider=google?new GoogleAuthProvider():new GithubAuthProvider();
      if(google)provider.setCustomParameters({prompt:'select_account'});
      await signInWithRedirect(auth,provider);
      return;
    }
    const signedIn=await getRedirectResult(auth);
    if(!signedIn||signedIn.providerId!==(google?'google.com':'github.com'))throw Error();
    const credential=(google?GoogleAuthProvider:GithubAuthProvider).credentialFromResult(signedIn);
    if(google&&credential?.idToken)result={type:'id',token:credential.idToken};
    else if(credential?.accessToken)result={type:'access',token:credential.accessToken};
    else throw Error();
  }catch(err){
    sessionStorage.removeItem(pending);
    result={error:err.code?.startsWith('auth/')?err.code:'auth/mac-sign-in-failed'};
  }
  message.textContent=zh?'正在返回 DexGuitar…':'Returning to DexGuitar…';
  const sealed=await sealResult(request,result);
  location.replace('dexguitar-auth://complete/'+sealed);
  setTimeout(fail,4000);
}
login().catch(fail);
