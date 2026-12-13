import {t,chinese,prepareLanguage,switchLanguage} from './i18n.js';
import {initializeApp} from 'firebase/app';
import {GoogleAuthProvider,GithubAuthProvider,browserPopupRedirectResolver,signInWithPopup,initializeAuth,browserSessionPersistence,onAuthStateChanged,connectAuthEmulator,
  signInWithEmailAndPassword,createUserWithEmailAndPassword,sendPasswordResetEmail,signOut} from 'firebase/auth';
import {getFirestore,connectFirestoreEmulator,collection,doc,getDocs,query,orderBy,limit,startAfter,
  serverTimestamp,setDoc,deleteDoc} from 'firebase/firestore/lite';
import example from '../skills/dexguitar/assets/demo.json';
import {checkedResult,normalize,record} from './data.js';

const $=id=>document.getElementById(id);
const messages=new Map();
const text=(id,value)=>{
  messages.set(id,value);
  $(id).textContent=id==='emailUser'?value:t(value);
};
const hide=(id,value=true)=>$(id).hidden=value;
const click=(id,fn)=>$(id).addEventListener('click',fn);
const pages=['welcome','studio','viewer'];
let auth,db,settings,session,register=false,notes=[],editing=-1,last=null,loading=false;
let active=null,html='',saveId=null,plannerWorker,previewWorker,epoch=0;
const form=$('noteForm');
function page(id) { pages.forEach(k=>hide(k,k!==id)); window.scrollTo(0,0); }
function notice(msg='',warn=false) {
  text('notice',msg);hide('notice',!msg);$('notice').classList.toggle('warning',warn);
}
function authMessage(msg,warn=false){text('authStatus',msg);$('authStatus').classList.toggle('warning',warn)}
function message(err) {
  const known={
    'auth/email-already-in-use':'This email is registered. Sign in or reset the password.',
    'auth/invalid-credential':'Check your email and password.',
    'auth/user-not-found':'Check your email and password.',
    'auth/invalid-login-credentials':'Check your email and password.',
    'auth/wrong-password':'Check your email and password.',
    'auth/too-many-requests':'Too many attempts. Wait a few minutes and retry.',
    'auth/invalid-email':'Enter a valid email.',
    'auth/weak-password':'Choose a stronger password.',
    'auth/operation-not-allowed':'This login method is not enabled on this server.',
    'auth/popup-closed-by-user':'Sign-in popup closed.',
    'auth/popup-blocked':'Allow popups to sign in.',
    'auth/account-exists-with-different-credential':'Use the original sign-in method for this email.',
    'auth/unauthorized-domain':'This domain is not authorized for sign-in.',
    'auth/network-request-failed':'Account service unreachable. Check your connection.',
    'permission-denied':'Your account does not have access to this record.',
    'resource-exhausted':'The storage quota was reached. Export the HTML and retry later.',
    'unavailable':'The cloud service is offline. Please retry.'
  };
  return known[err.code] || (err.code?'Unable to complete this operation. Please try again.':err.message);
}
async function init() {
  const local=location.hostname==='127.0.0.1';
  let result=await fetch('./config.json',{cache:'no-store'});
  if(!result.ok)result=await fetch('/__/firebase/init.json',{cache:'no-store'});
  if(!result.ok)throw new Error('Missing Firebase web configuration. Check the setup guide.');
  settings=await result.json();
  const {apiKey,projectId,appId,authDomain}=settings;
  if(!projectId||!apiKey||!appId || (!local&&(settings.emulators||settings.localEngine)))throw new Error('Invalid project configuration.');
  const app=initializeApp({apiKey,projectId,appId,authDomain});
  auth=initializeAuth(app,{persistence:browserSessionPersistence});
  auth.languageCode=chinese()?'zh-CN':'en';
  db=getFirestore(app);
  if(settings.emulators){
    if(projectId!=='demo-dexguitar')throw new Error('Emulators require an isolated demo project.');
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
    connectFirestoreEmulator(db,'127.0.0.1',8787);
    hide('environment',false);
    document.querySelector('.privacy').textContent='Local test mode. Your account and lessons are stored in the emulators on this computer.';
  }
  text('engine',settings.localEngine?'MuJoCo · Local CPU':'Browser · Fingering preview');
  onAuthStateChanged(auth,user=>{
    epoch++;session=user;loading=false;notice();
    clearPlayer();plannerWorker?.terminate();plannerWorker=null;previewWorker?.terminate();previewWorker=null;
    $('lessons').replaceChildren();$('rows').replaceChildren();$('note').close();
    last=null;notes=[];$('authForm').reset();authMessage('');setRegister(false);
    text('emailUser',user?.email||'');hide('signOut',!user);
    if(!user){page('welcome');return}
    page('studio');loadScore(example);loadLibrary();
  });
}
function setRegister(on){
  register=on;
  text('authHeading',on?'Create account':'Welcome back');
  text('prompt',on?'Already registered?':'New to DexGuitar?');
  text('switch',on?'Sign in':'Create account');text('authSubmit',on?'Create account':'Sign in');
  $('password').value='';$('password').type='password';text('reveal','Show');
  $('password').autocomplete=on?'new-password':'current-password';$('password').minLength=on?10:1;
  hide('rules',!on);hide('resetPass',on);authMessage('');
}
async function social(name){
  const provider=name==='google'?new GoogleAuthProvider():new GithubAuthProvider();
  authMessage('Signing in…');
  $('google').disabled=$('github').disabled=true;
  try{await signInWithPopup(auth,provider,browserPopupRedirectResolver)}
  catch(err){authMessage(message(err),true)}
  finally{$('google').disabled=$('github').disabled=false}
}
click('google',()=>social('google'));click('github',()=>social('github'));
click('switch',()=>setRegister(!register));
click('reveal',()=>{
  const show=$('password').type==='password';
  $('password').type=show?'text':'password';text('reveal',show?'Hide':'Show');
});
click('signOut',async()=>{try{await signOut(auth)}catch(e){notice(message(e),true)}});
$('authForm').onsubmit=async e=>{
  e.preventDefault();authMessage('Signing in…');$('authSubmit').disabled=true;
  try{
    const fn=register?createUserWithEmailAndPassword:signInWithEmailAndPassword;
    await fn(auth,$('email').value.trim(),$('password').value);
  }catch(err){authMessage(message(err),true)}
  finally{$('authSubmit').disabled=false}
};
click('resetPass',async()=>{
  if(!$('email').reportValidity())return;
  try{
    await sendPasswordResetEmail(auth,$('email').value.trim());
    authMessage('If your address is registered, check your inbox for a reset link.');
  }catch(err){authMessage(message(err),true)}
});

function loadScore(raw){
  const score=normalize(raw);
  $('title').value=score.title;$('tone').value=score.tone;$('bpm').value=score.bpm;
  notes=score.notes;drawRows();
}
function el(tag,content,css){
  const n=document.createElement(tag);n.textContent=content;if(css)n.className=css;return n;
}
function drawRows(){
  notes.sort((a,b)=>a.time-b.time);
  text('total',notes.length+' notes');hide('emptyScore',!!notes.length);
  $('rows').replaceChildren();
  notes.forEach((n,i)=>{
    const tr=el('tr',''),tech={pick:'Pick',hammer:'Hammer-on',pull:'Pull-off',mute:'Mute',slide:'Slide'};
    const label=n.string!=null&&n.fret!=null?n.string+' / '+n.fret:'MIDI '+n.midi;
    const action=(n.stroke==='up'?'↑ ':'')+(n.slide_to?(chinese()?'滑音 → ':'Slide → ')+n.slide_to:t(tech[n.technique||'pick']))+(n.vibrato?' ~':'');
    for(const value of [n.time.toFixed(2),n.duration.toFixed(2),label,n.finger??t('Auto'),action])tr.append(el('td',value));
    const btn=el('button',t('Edit'),'text');btn.onclick=()=>editNote(i);btn.setAttribute('aria-label',t('Edit note '+(i+1)));
    const td=el('td','');td.append(btn);tr.append(td);$('rows').append(tr);
  });
  $('generate').disabled=!notes.length;
}
function editNote(i=-1){
  editing=i;form.reset();text('noteError','');
  const prev=notes[notes.length-1];
  const n=notes[i]||{time:prev?+(prev.time+prev.duration).toFixed(3):0,duration:.4};
  for(const [k,v] of Object.entries(n)){
    const input=form.elements.namedItem(k);
    if(k==='vibrato')input.checked=v;
    else if(input)input.value=v;
  }
  text('noteTitle',i<0?'Add a note':'Edit note '+(i+1));hide('removeNote',i<0);$('note').showModal();
}
form.onsubmit=e=>{
  e.preventDefault();
  const n={};
  for(const [k,v] of new FormData(form))if(v!=='')n[k]=k==='vibrato'?true:['stroke','technique'].includes(k)?v:Number(v);
  try{normalize({notes:[n]})}catch(err){text('noteError',err.message);$('noteError').classList.add('warning');return}
  if(editing<0)notes.push(n);else notes[editing]=n;
  drawRows();$('note').close();
};
click('add',()=>editNote());click('cancel',()=>$('note').close());
click('removeNote',()=>{notes.splice(editing,1);drawRows();$('note').close()});
click('demo',()=>{loadScore(example);notice()});
click('clear',()=>{if(!notes.length||confirm(t('Clear the notes in this draft? Saved lessons are unaffected.'))){notes=[];drawRows()}});
click('import',()=>$('upload').click());
$('upload').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||!session)return;
  try{
    if(f.size>65536||!f.name.toLowerCase().endsWith('.json'))throw new Error('Choose a score JSON up to 64 KiB.');
    loadScore(JSON.parse(await f.text()));notice('Score imported. Review the notes before generating.');
  }catch(err){notice(err instanceof SyntaxError?'Unable to read this score JSON.':message(err),true)}
};
const library=()=>collection(db,'users',session.uid,'lessons');
const validSession=id=>!!session && epoch===id;
async function loadLibrary(append=false){
  if(!session||loading)return;
  const id=epoch;loading=true;
  if(!append){last=null;$('lessons').replaceChildren();hide('more')}
  try{
    const args=[orderBy('created','desc'),limit(12)];
    if(append&&last)args.push(startAfter(last));
    const snapshot=await getDocs(query(library(),...args));
    if(!validSession(id))return;
    for(const d of snapshot.docs){
      const {title,count,tone,bpm,created,payload,mode}=d.data();
      const item=el('div','','item'),body=el('button','','open'),track=el('span','','track');
      const meta=created?.toDate().toLocaleDateString(undefined,{month:'short',day:'numeric'})||'';
      track.append(el('b',title),el('span',t(count+' notes')+' · '+bpm+' BPM · '+t({glass:'Glass clean',dry:'Dry',drive:'Blues drive',ambient:'Ambient'}[tone])),el('span',meta+' · '+(mode==='mujoco'?'MuJoCo':t('Browser'))));
      body.append(el('span','▶','play'),track);
      body.onclick=async()=>{
        try{await showLesson(checkedResult(JSON.parse(payload)),d.id,true,id)}
        catch(err){if(validSession(id))notice(message(err),true)}
      };
      const del=el('button',t('Delete'),'trash');del.setAttribute('aria-label','Delete '+title);
      del.onclick=async()=>{
        if(!validSession(id)||!confirm(chinese()?'从曲库中永久删除「'+title+'」？':'Permanently delete “'+title+'” from your library?'))return;
        try{await deleteDoc(d.ref);if(validSession(id)){notice('Lesson removed.');await loadLibrary()}}
        catch(err){if(validSession(id))notice(message(err),true)}
      };
      item.append(body,del);$('lessons').append(item);last=d;
    }
    if(!append&&snapshot.empty)$('lessons').append(el('p',t('Your first saved lesson will appear here. Start with the example or import a score.')));
    hide('more',snapshot.size<12);
  }catch(err){if(validSession(id))notice('Library · '+message(err),true)}
  finally{if(validSession(id))loading=false}
}
click('refresh',()=>{notice();loadLibrary()});click('more',()=>loadLibrary(true));
function runWorker(w,data){
  return new Promise((resolve,reject)=>{
    const timer=setTimeout(()=>{w.terminate();reject(new Error('Timed out. Please reload and retry.'))},90000);
    w.onmessage=({data})=>{clearTimeout(timer);data.error?reject(new Error(data.error)):resolve(data)};
    w.onerror=()=>{clearTimeout(timer);reject(new Error('Unable to load the rendering engine.'))};
    w.postMessage(data);
  });
}
async function perform(score){
  if(settings.localEngine){
    const token=await session.getIdToken();
    const r=await fetch('./api/render',{method:'POST',headers:{'Content-Type':'application/json',Authorization:'Bearer '+token},body:JSON.stringify(score),redirect:'error'});
    const result=await r.json();
    if(!r.ok)throw new Error(result.error||'Rendering failed.');
    return result;
  }
  plannerWorker??=new Worker('./planner-worker.js',{type:'module'});
  return runWorker(plannerWorker,score);
}
function base64(bytes){
  const chunks=[];
  for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  return btoa(chunks.join(''));
}
async function buildPage(result){
  previewWorker?.terminate();
  previewWorker=new Worker('./audio-worker.js');
  const get=async file=>{
    const r=await fetch('./player/'+file);if(!r.ok)throw new Error('Player asset unavailable.');return r.text();
  };
  const [template,three,{audio}]=await Promise.all([get('player.html'),get('three.js'),runWorker(previewWorker,result.sound)]);
  return template.replace('<html lang="en">',chinese()?'<html lang="zh-CN">':'<html lang="en">').replace('__DG_DATA__',base64(new TextEncoder().encode(JSON.stringify(result.lesson))))
    .replace('__DG_WAV__',base64(new Uint8Array(audio))).replace('__DG_REFERENCE__','')
    .replace('/*__THREE__*/',()=>three);
}
function clearPlayer(){
  $('lesson').removeAttribute('srcdoc');active=null;html='';saveId=null;
}
async function saveLesson(data,key,id){
  if(!validSession(id))return;
  hide('retry');text('syncState','Saving…');
  try{
    await setDoc(doc(library(),key),record(data,serverTimestamp()));
    if(!validSession(id)||key!==saveId)return;
    text('syncState',settings.emulators?'Saved to emulator':'Saved to cloud');
  }catch(err){
    if(!validSession(id)||key!==saveId)return;
    text('syncState','Not saved');hide('retry',false);
    notice('Save failed. '+message(err)+' Export your lesson before leaving.',true);
  }
}
async function showLesson(data,key,saved,id){
  if(!validSession(id))return;
  notice('Building the player…');
  const result=await buildPage(data);
  if(!validSession(id))return;
  active=data;html=result;saveId=key;
  $('lesson').srcdoc=html;page('viewer');hide('retry');notice();
  const c=data.lesson.checks;
  if(c)notice('MuJoCo · '+c.fretted+'/'+c.targets+' fretted contacts · '+c.releases+'/'+c.strokes+' pick releases');
  else notice('Browser preview · Planned fingering and synthesized sound. Run locally for MuJoCo contact checks.');
  if(saved)text('syncState',settings.emulators?'Emulated library':'Cloud library');
  else await saveLesson(data,key,id);
}
click('generate',async()=>{
  if(!session)return;
  const id=epoch;
  try{
    const score=normalize({title:$('title').value,bpm:Number($('bpm').value),tone:$('tone').value,notes});
    $('generate').disabled=true;text('generate','Generating…');
    notice(settings.localEngine?'Fitting both hands and simulating string contacts…':'Loading the Python planner and calculating fingerings…');
    const data=checkedResult(await perform(score));
    if(validSession(id))await showLesson(data,doc(library()).id,false,id);
  }catch(err){if(validSession(id))notice(message(err),true)}
  finally{if(validSession(id)){$('generate').disabled=false;text('generate','Generate & save ↗')}}
});
click('retry',()=>saveLesson(active,saveId,epoch));
function back(edit){
  if(!$('retry').hidden&&!confirm(t('This lesson has not synced. Leave without saving?')))return;
  if(edit&&active)loadScore(active.score);
  clearPlayer();notice();page('studio');loadLibrary();
}
click('back',()=>back(false));click('editLesson',()=>back(true));
function download(content,ext,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.download=(active.lesson.title.replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,64)||'DexGuitar')+'.'+ext;
  a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
click('downloadScore',()=>download(JSON.stringify(active.score,null,2),'json','application/json'));
click('downloadLesson',()=>download(html,'html','text/html'));
prepareLanguage();
$('language').onchange=()=>{
  switchLanguage($('language').value);
  for (const [id,value] of messages)text(id,value);
  if(auth)auth.languageCode=chinese()?'zh-CN':'en';
  if(session){
    drawRows();
    if(active){
      const lang=chinese()?'zh-CN':'en';
      html=html.replace(/<html lang="[^"]+">/,'<html lang="'+lang+'">');
      $('lesson').contentWindow.postMessage({type:'dexguitar-language',lang},'*');
    }else loadLibrary();
  }
};
init().catch(err=>notice(message(err),true));
