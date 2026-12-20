import {saveRows,releaseQuota} from './quota.js';
import {videoInput} from './video.js';
import {lessonBacking} from './lesson-range.js';
import {compressBacking,storeBacking,restoreBacking,restoreGuitar,removeBacking,readSavedBacking,readSavedGuitar,alignGuitar} from './cloud-backing.js';
import {backingRow,decodeStudioPacket,joinSong,renderResult,songInfo,songRecords} from './song.js';
import {webBacking,preparedTracks} from './web-backing.js';
import {lessonTempo} from './pulse.js';
import {t,chinese,prepareLanguage,switchLanguage} from './i18n.js';
import {initializeApp} from 'firebase/app';
import {GoogleAuthProvider,GithubAuthProvider,browserPopupRedirectResolver,signInWithPopup,signInWithCredential,initializeAuth,browserSessionPersistence,onAuthStateChanged,connectAuthEmulator,
  signInWithEmailAndPassword,createUserWithEmailAndPassword,sendPasswordResetEmail,signOut} from 'firebase/auth';
import {getFirestore,connectFirestoreEmulator,collection,doc,getDocs,query,orderBy,limit,startAfter,
  serverTimestamp,getDoc,runTransaction} from 'firebase/firestore/lite';
import example from '../skills/dexguitar/assets/demo.json';
import {checkedResult,normalize,record} from './data.js';
import {webConfig} from './config.js';
import {macSignIn} from './mac-auth.js';

import {checkPerformance,maxLessonBytes,keywords,splitTags,suggestedTags,musicSummary,validId} from './exchange.js';
import {visibleTags} from './catalog.js';
import {createPlaza} from './plaza.js';
import {createAccount} from './account.js';
import {community} from './community.js';
import {createModeration} from './moderation.js';
import {agentDialog} from './agent.js';
import {createRecovery} from './recovery.js';
import {watchUpdates,recoveryMessage} from './updates.js';
import {shareVideo} from './share-video.js';

const revision=new URL(import.meta.url).search;
const $=id=>document.getElementById(id);
const messages=new Map();
const text=(id,value)=>{
  messages.set(id,value);
  $(id).textContent=id==='emailUser'?value:t(value);
};
const hide=(id,value=true)=>$(id).hidden=value;
const click=(id,fn)=>$(id).addEventListener('click',fn);
const pages=['welcome','studio','viewer','plaza','account'];
let viewerFromAccount=false;
let macBridge;
let auth,db,settings,session,register=false,notes=[],editing=-1,last=null,loading=false;
let shared=null,publicMeta=null,privateSaved=false,extraTags=[],pageToken=0,renderTicket=0,libraryRows=[],libraryDirty=true;
let active=null,html='',saveId=null,plannerWorker,previewWorker,epoch=0;
const form=$('noteForm');
function page(id){
  if(id!=='account'&&!$('account').hidden)accountPanel.leave();
  if(id!=='plaza')plaza.leave();
  if(id!=='studio')movie.pause();
  pages.forEach(k=>hide(k,k!==id));window.scrollTo(0,0);
  hide('mainNav',id!=='plaza'&&id!=='studio'&&id!=='account');
  for(const [button,view] of [['returnStudio','studio'],['browse','plaza'],['myAccount','account']]){
    if(id===view)$(button).setAttribute('aria-current','page');
    else $(button).removeAttribute('aria-current');
  }
}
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
    'auth/mac-sign-in-failed':'Browser sign-in failed. Please try again.',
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
  settings=await webConfig(location.hostname);
  settings.backingEngine=location.hostname==='127.0.0.1'&&!!settings.backingEngine;
  settings.webBacking=!settings.backingEngine&&!!(window.WebAssembly&&window.OfflineAudioContext&&window.Worker&&window.crypto?.subtle);
  movie.configure(settings);
  const {apiKey,projectId,appId,authDomain}=settings;
  if(location.hostname==='127.0.0.1'&&settings.localEngine&&!settings.emulators&&
      settings.authDomain==='dexguitar-b75da6e13d.firebaseapp.com'){
    macBridge=window.webkit?.messageHandlers?.dexSignIn;
  }
  hide('socialLogin',!settings.socialLogin&&!macBridge);
  hide('localLogin',settings.socialLogin||!!macBridge);
  const app=initializeApp({apiKey,projectId,appId,authDomain});
  auth=initializeAuth(app,{persistence:browserSessionPersistence});
  auth.languageCode=chinese()?'zh-CN':'en';
  db=getFirestore(app);
  if(settings.emulators){
    connectAuthEmulator(auth,'http://127.0.0.1:9099',{disableWarnings:true});
    connectFirestoreEmulator(db,'127.0.0.1',8787);
    hide('environment',false);
    text('privacy','Local test mode. Your account and lessons are stored in the emulators on this computer.');
  }
  text('engine',settings.videoEngine?'Desktop  /  Astra + MuJoCo':'Video to 3D');
  onAuthStateChanged(auth,user=>{
    epoch++;session=user;loading=false;notice();resetFeatures();
    shared=user?community(db,user.uid):null;
    clearPlayer();plannerWorker?.terminate();plannerWorker=null;previewWorker?.terminate();previewWorker=null;
    $('lessons').replaceChildren();$('rows').replaceChildren();$('note').close();
    last=null;notes=[];$('authForm').reset();authMessage('');setRegister(false);
    text('emailUser',user?.email||user?.displayName||'');hide('signOut',!user);
    text('generate','Generate & save ↗');
    if(!user){recovery.discard();page('welcome');return}
    moderation.connect(user.emailVerified);
    page('studio');loadScore(example);
    const id=epoch;
    if(!settings.videoEngine)recovery.restore(user.uid).then(saved=>{
      if(saved&&validSession(id))movie.restore(saved,source=>{
        if(validSession(id))assistant.restore(saved,source);
      });
    });
    if(!followLink())loadLibrary();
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
  if(!settings?.socialLogin&&!macBridge)return;
  authMessage(macBridge?'Complete sign-in in your browser…':'Signing in…');
  $('google').disabled=$('github').disabled=true;
  if(macBridge)$('authSubmit').disabled=$('switch').disabled=$('resetPass').disabled=true;
  try{
    if(macBridge){
      const {type,token}=await macSignIn(macBridge,name,chinese()?'zh':'en');
      const credential=name==='github'?GithubAuthProvider.credential(token):
        type==='id'?GoogleAuthProvider.credential(token):GoogleAuthProvider.credential(null,token);
      await signInWithCredential(auth,credential);
    }else{
      const provider=name==='google'?new GoogleAuthProvider():new GithubAuthProvider();
      if(name==='google')provider.setCustomParameters({prompt:'select_account'});
      await signInWithPopup(auth,provider,browserPopupRedirectResolver);
    }
  }catch(err){
    authMessage(macBridge&&!err.code?'Browser sign-in failed. Please try again.':message(err),true);
  }finally{
    $('google').disabled=$('github').disabled=false;
    if(macBridge)$('authSubmit').disabled=$('switch').disabled=$('resetPass').disabled=false;
  }
}
click('google',()=>social('google'));click('github',()=>social('github'));
click('switch',()=>setRegister(!register));
click('reveal',()=>{
  const show=$('password').type==='password';
  $('password').type=show?'text':'password';text('reveal',show?'Hide':'Show');
});
click('signOut',async()=>{try{unroute();await signOut(auth)}catch(e){notice(message(e),true)}});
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

function loadScore(raw,tags=[]){
  extraTags=keywords(tags);
  const score=normalize(raw);
  $('title').value=score.title;$('tone').value=score.tone;$('bpm').value=score.bpm;
  $('scoreInstrument').value=score.instrument||'electric';
  notes=score.notes;drawRows();
}
function el(tag,content,css){
  const n=document.createElement(tag);n.textContent=content;if(css)n.className=css;return n;
}
// Guitar Pro names bends in whole steps: ¼, ½, full, 1½, 2.
function bendText(semitones){
  const steps=semitones/2,whole=Math.floor(steps+1e-6),part=Math.round((steps-whole)*4);
  return whole===1&&!part?'full':(whole||'')+['','¼','½','¾'][part];
}
function drawRows(){
  notes.sort((a,b)=>a.time-b.time);
  text('total',notes.length+' notes');hide('emptyScore',!!notes.length);
  $('rows').replaceChildren();
  notes.forEach((n,i)=>{
    const tr=el('tr',''),tech={pick:'Pick',hammer:'Hammer-on',pull:'Pull-off',mute:'Mute',slide:'Slide'};
    const label=n.string!=null&&n.fret!=null?n.string+' / '+n.fret:'MIDI '+n.midi;
    const hand=n.thumbPick?t('Thumb pick'):n.rightHand?t(({pick:'Flat pick',hybrid:'Hybrid',fingerstyle:'Fingerstyle'})[n.rightHand]):'';
    const action=[hand,n.pluck&&n.pluck!=='pick'?n.pluck:'',n.motion&&n.motion!=='single'?t(({roll:'Roll',strum:'Strum',pinch:'Pinch'})[n.motion]):'',
      (n.stroke==='up'?'↑ ':'')+(n.slide_to?(chinese()?'滑音 → ':'Slide → ')+n.slide_to:t(tech[n.technique||'pick']))+
      (n.bend?' · '+t('Bend')+' '+bendText(n.bend)+(n.bend_type&&n.bend_type!=='bend'?' ('+t(({release:'Bend and release',prebend:'Pre-bend',prebend_release:'Pre-bend and release'})[n.bend_type])+')':''):'')+
      (n.vibrato?' ~':'')].filter(Boolean).join(' · ');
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
    if(k==='vibrato'||k==='thumbPick')input.checked=v;
    else if(input)input.value=v;
  }
  text('noteTitle',i<0?'Add a note':'Edit note '+(i+1));hide('removeNote',i<0);$('note').showModal();
}
form.onsubmit=e=>{
  e.preventDefault();
  const n={};
  for(const [k,v] of new FormData(form))if(v!=='')n[k]=['vibrato','thumbPick'].includes(k)?true:['stroke','technique','rightHand','motion','pluck','bend_type'].includes(k)?v:Number(v);
  if(n.bend===undefined)delete n.bend_type;
  if(editing>=0&&notes[editing].spread&&n.motion===notes[editing].motion)n.spread=notes[editing].spread;
  if(['hammer','pull','slide'].includes(n.technique))for(const k of ['rightHand','motion','pluck','thumbPick','spread'])delete n[k];
  try{normalize({notes:[n]})}catch(err){text('noteError',err.message);$('noteError').classList.add('warning');return}
  if(editing<0)notes.push(n);else notes[editing]=n;
  drawRows();$('note').close();
};
click('add',()=>editNote());click('cancel',()=>$('note').close());
click('removeNote',()=>{notes.splice(editing,1);drawRows();$('note').close()});
click('demo',()=>{loadScore(example);notice()});
click('clear',()=>{if(!notes.length||confirm(t('Clear the notes in this draft? Saved lessons are unaffected.'))){extraTags=[];notes=[];drawRows()}});
click('import',()=>$('upload').click());
$('upload').onchange=async e=>{
  const f=e.target.files[0];e.target.value='';if(!f||!session)return;
  const id=epoch;
  try{
    if(f.size>maxLessonBytes)throw Error('Invalid lesson or keywords.');
    const value=JSON.parse(await f.text());
    if(!validSession(id))return;
    if(value.format==='dexguitar-sections-v1'||(value.format==='dexguitar-lesson-v1'&&f.size<=400000)){
      if(confirm(t('Import this simulated lesson and save it to your private library?')))await receiveLesson(decodeStudioPacket(value));
      return;
    }
    throw new Error('Open an exported simulation (.dglesson).');
  }catch(err){if(validSession(id))notice(err instanceof SyntaxError?'Unable to read this score JSON.':message(err),true)}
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
    libraryRows=append?libraryRows.concat(snapshot.docs):snapshot.docs;
    last=snapshot.docs.at(-1)||last;libraryDirty=false;
    paintLibrary(id);hide('more',snapshot.size<12);
  }catch(err){if(validSession(id))notice('Library · '+message(err),true)}
  finally{if(validSession(id)){loading=false;if($('selectShare').open)paintChoices()}}
}
function paintLibrary(id){
    $('lessons').replaceChildren();
    const displayed=new Set();
    for(const d of libraryRows){
      const song=songInfo(d.id);
      if(song&&displayed.has(song.key))continue;
      if(song)displayed.add(song.key);
      const {title,count,tone,bpm,created,payload,mode}=d.data();
      const item=el('div','','item'),body=el('button','','open'),track=el('span','','track');
      const meta=created?.toDate().toLocaleDateString(chinese()?'zh-CN':'en',{month:'short',day:'numeric'})||'';
      let label={glass:'Glass clean',dry:'Dry',drive:'Blues drive',ambient:'Ambient'}[tone];
      try{if(JSON.parse(payload)?.lesson?.instrument==='acoustic')label='Acoustic guitar'}catch{}
      const detail=song?(song.units||song.ids.length)+' '+t('sections')+' · '+(song.totalMs/1000).toFixed(1)+' s':t(count+' notes')+' · '+bpm+' BPM';
      track.append(el('b',title),el('span',detail+' · '+t(label)),el('span',meta+' · '+(mode==='mujoco'?'MuJoCo':t('Browser'))));
      body.append(el('span','▶','play'),track);
      body.onclick=async()=>{
        try{
          if(!song)return await showLesson(checkedResult(JSON.parse(payload)),d.id,true,id);
          const shelf=library();
          const parts=await Promise.all(song.ids.map(async key=>{
            if(!key)return null;
            const row=libraryRows.find(r=>r.id===key)||await getDoc(doc(shelf,key));
            if(!row.exists())throw Error('Missing lesson section.');
            return JSON.parse(row.data().payload);
          }));
          if(validSession(id))await showLesson(joinSong(parts,song.totalMs,song.lengths),song.key,true,id);
        }
        catch(err){if(validSession(id))notice(message(err),true)}
      };
      const del=el('button',t('Delete'),'trash');del.setAttribute('aria-label',t('Delete')+' '+title);
      del.onclick=async()=>{
        if(!validSession(id)||!confirm(chinese()?'永久删除「'+title+'」并同时下架作品、撤回研究授权？':'Delete “'+title+'”, unpublish it and withdraw any research permission?'))return;
        try{
          if(song){
            const sharedUid=session.uid,shelf=library();
            await runTransaction(db,async tx=>{
              await removeBacking(tx,db,sharedUid,doc(shelf,song.ids.find(Boolean)));
              for(const key of song.ids)if(key){
                tx.delete(doc(shelf,key));
                tx.delete(doc(db,'users',sharedUid,'grants',key)); // Clean up any legacy records.
              }
            });
            await releaseQuota(db,sharedUid,song.ids.filter(Boolean));
          }else await shared.remove(d.id,true);
          if(validSession(id)){localOriginals.delete(song?.key||d.id);cloudTracks.delete(song?.key||d.id);notice('Lesson removed.');libraryDirty=true;await loadLibrary()}
        }
        catch(err){if(validSession(id))notice(message(err),true)}
      };
      item.append(body,del);$('lessons').append(item);
    }
    if(!libraryRows.length)$('lessons').append(el('p',t('Your first saved lesson will appear here. Choose a guitar video to begin.')));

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
  plannerWorker??=new Worker(new URL('./planner-worker.js'+revision,import.meta.url),{type:'module'});
  return runWorker(plannerWorker,score);
}
function base64(bytes){
  const chunks=[];
  for(let i=0;i<bytes.length;i+=16384)chunks.push(String.fromCharCode(...bytes.subarray(i,i+16384)));
  return btoa(chunks.join(''));
}
async function buildPage(result,showcase){
  previewWorker?.terminate();
  previewWorker=new Worker(new URL('./audio-worker.js'+revision,import.meta.url));
  const get=async file=>{
    const r=await fetch(new URL('./player/'+file+revision,import.meta.url));if(!r.ok)throw new Error('Player asset unavailable.');return r.text();
  };
  if(result.replay){
    const [page,three]=await Promise.all([get('performance.html'),get('three.js')]);
    const {lesson,sound,replay,review}=result;
    return page.replace('<html lang="en">',chinese()?'<html lang="zh-CN">':'<html lang="en">').replace('__DG_PROJECT__',base64(new TextEncoder().encode(JSON.stringify({lesson,sound,replay,review,showcase}))))
      .replace('/*__THREE__*/',()=>three.replaceAll(/<\/script/gi,'<\\/script'));
  }
  const [template,three,{audio}]=await Promise.all([get('player.html'),get('three.js'),runWorker(previewWorker,result.sound)]);
  return template.replace('<html lang="en">',chinese()?'<html lang="zh-CN">':'<html lang="en">').replace('__DG_DATA__',base64(new TextEncoder().encode(JSON.stringify(result.lesson))))
    .replace('__DG_WAV__',base64(new Uint8Array(audio)))
    .replace('/*__THREE__*/',()=>three);
}
const localOriginals=new Map(),localBacking=new WeakMap(),localRanges=new WeakMap();
const videoOffset=file=>(localRanges.get(file)?.from||0)/1000;
const waitingTracks=new WeakMap();
const cloudTracks=new Map();
let viewerFile=null,viewerTask=null,viewerReady=false,viewerTrack=null;
const currentBacking=()=>localBacking.get(viewerFile)||viewerTrack;
function setViewerFile(clip,backing){
  viewerTask?.abort();viewerTask=null;viewerReady=false;viewerTrack=null;
  viewerFile=clip?new File([clip.bytes],clip.mime==='video/mp4'?'clip.mp4':'clip.webm',{type:clip.mime}):
    publicMeta?null:localOriginals.get(saveId);
  if(viewerFile&&backing)localBacking.set(viewerFile,backing);
  backingActions();
}
function backingActions(){
  const current=currentBacking(),waiting=waitingTracks.has(viewerFile)||$('trackSync').dataset.state==='loading';
  const available=active?.replay&&viewerFile&&(settings.webBacking?!current?.guitar:settings.backingEngine&&!current);
  text('viewerBacking',waiting?'Preparing backing…':current?'Extract guitar stem':'Remove guitar & practice');
  hide('viewerBacking',!available);
  $('viewerBacking').disabled=waiting||!!viewerTask;
  hide('bandExport',!!publicMeta||!active?.replay||(!current&&!waiting));
  hide('guitarExport',!!publicMeta||!active?.replay||!current?.guitar);
  $('downloadLesson').disabled=waiting&&$('embedBacking').checked;
}
$('embedBacking').onchange=backingActions;
function sendReference(){
  const file=viewerFile;
  if(!viewerReady)return;
  const backing=currentBacking();
  if(!file){if(backing)sendBacking(backing);return}
  $('lesson').contentWindow.postMessage({type:'dg-video',file,offset:videoOffset(file),backing,selectBand:!!backing?.selected},'*');
}
window.addEventListener('message',e=>{
  if(e.source!==$('lesson').contentWindow||e.data?.type!=='dg-ready'||!saveId)return;
  viewerReady=true;
  sendReference();
});
// The score and the audio can finish in either order. A lesson keeps its own
// selection even after leaving the viewer or opening another section.
async function linkBacking(file,source,range,id){
  if(!source)return;
  const job=Promise.resolve(source).then(track=>lessonBacking(track,range));
  waitingTracks.set(file,job);
  const track=await job.catch(()=>null);
  if(!validSession(id)||waitingTracks.get(file)!==job)return;
  waitingTracks.delete(file);
  if(track)localBacking.set(file,track);
  if(file!==viewerFile||!active?.replay)return;
  backingActions();
  if(!track){
    notice('Backing unavailable. You can keep practicing or retry separation.',true);
    return;
  }
  sendBacking(track);
}
// If the iframe has not started, dg-ready will carry both stems instead.
function sendBacking(backing){
  if(viewerReady)$('lesson').contentWindow.postMessage({type:'dg-backing',standalone:!viewerFile,backing},'*');
}
function clearPlayer(){
  viewerTask?.abort();viewerTask=null;viewerFile=null;viewerReady=false;viewerTrack=null;
  renderTicket++;$('lesson').removeAttribute('srcdoc');active=null;html='';saveId=null;privateSaved=false;publicMeta=null;
}
// Keep saves independent of the currently displayed lesson. Only the
// originating account and lesson may receive a late result or a retry.
const syncBusy=()=>Array.from(cloudTracks.values()).some(job=>job.state==='saving'||job.state==='savingGuitar');
function trackStatus(state){
  const label={
    empty:'Choose a backing WAV or offline lesson HTML. Both included tracks will sync.',
    saving:'Syncing backing…',savingGuitar:'Backing saved. Syncing guitar…',
    synced:'Backing and guitar synced',
    backingOnly:viewerFile?'Backing synced':'Backing synced. Add a guitar WAV, lesson HTML or matching video.',
    loading:'Loading backing…',loadingGuitar:'Loading guitar…',
    failed:'Backing not synced',full:'Backing not synced. Cloud space is full (64 MiB).',
    guitarFailed:'Backing saved. Guitar not synced.',
    guitarFull:'Backing saved. Free up cloud space to sync the guitar.',
    unavailable:'Could not load backing',guitarUnavailable:'Guitar unavailable. Backing ready.',
    invalid:'Choose a backing WAV or lesson HTML of the same duration.',
    invalidGuitar:'Choose a matching guitar WAV, lesson HTML with guitar or video of this section.'
  }[state];
  $('trackSync').dataset.state=state;
  text('trackSync',label||'');hide('trackSync',!label);
  const retry=['failed','full','unavailable','guitarFailed','guitarFull','guitarUnavailable'].includes(state);
  $('trackSync').classList.toggle('warning',retry||state==='invalid'||state==='invalidGuitar');
  hide('trackRetry',!retry);
  hide('addBacking',state!=='empty'&&state!=='invalid');
  hide('addGuitar',!!viewerFile||(state!=='backingOnly'&&state!=='invalidGuitar'));
}
async function syncPrivate(key,data,id,{imported=null,retry=false}={}){
  if(!validSession(id))return;
  const prior=cloudTracks.get(key),file=localOriginals.get(key);
  const display=state=>{
    if(validSession(id)&&key===saveId&&!publicMeta){trackStatus(state);backingActions()}
  };
  const source=imported||localBacking.get(file)||waitingTracks.get(file);
  if(prior&&!retry&&!(prior.state==='backingOnly'&&source?.guitar)){display(prior.state);return}
  const done=()=>{if(recovery.lesson===key)recovery.discard()};
  if(!source||!data.replay){
    if(data.replay&&!file)display('empty');
    done();return;
  }
  const job={state:'saving',imported,backingSaved:!!prior?.backingSaved},uid=session.uid;
  const current=()=>validSession(id)&&cloudTracks.get(key)===job;
  cloudTracks.set(key,job);display(job.state);
  try{
    const track=await Promise.resolve(source).catch(()=>null);
    if(!current())return;
    if(!track){cloudTracks.delete(key);display('');done();return}
    // One stem at a time limits peak memory for long lessons. A retry after
    // the first commit skips that stem, including when upgrading old lessons.
    const anchor=backingRow(key,data);
    for(const stem of ['backing','guitar']){
      if(stem==='backing'&&job.backingSaved)continue;
      if(stem==='guitar'){
        if(!track.guitar)break;
        job.state='savingGuitar';display(job.state);
      }
      const encoded=await compressBacking(track,data.lesson.duration,data.lesson.bpm,stem);
      if(!current())return;
      await storeBacking(db,uid,anchor,encoded,stem);
      if(!current())return;
      libraryDirty=true;job.backingSaved=true;
    }
    job.state=track.guitar?'synced':'backingOnly';job.imported=null;
    done();
  }catch(err){
    if(!current())return;
    job.state=job.backingSaved?(err.full?'guitarFull':'guitarFailed'):(err.full?'full':'failed');
  }
  display(job.state);
}
async function loadPrivate(){
  const ticket=renderTicket,key=saveId,duration=active.lesson.duration;
  const current=()=>ticket===renderTicket&&key===saveId&&privateSaved&&!publicMeta;
  const job=cloudTracks.get(key);
  if(job?.imported){
    viewerTrack=job.imported;trackStatus(job.state);backingActions();sendBacking(viewerTrack);return;
  }
  const attach=(track,state)=>{
    viewerTrack=track;
    if(viewerFile)localBacking.set(viewerFile,track);
    trackStatus(state);backingActions();sendBacking(track);
  };
  let track=currentBacking();
  trackStatus(track?'loadingGuitar':'loading');backingActions();
  try{
    const anchor=backingRow(key,active),row=doc(library(),anchor);
    const cached=libraryRows.find(d=>d.id===anchor);
    const entry=cached?.get('guitar')?cached:await getDoc(row);
    if(!current())return;
    const manifest=entry.get('backing'),guitar=entry.get('guitar');
    if(!manifest){
      trackStatus(viewerFile?'':'empty');
      if(recovery.lesson===key)recovery.discard();
      return;
    }
    track??=await restoreBacking(row,manifest,duration);
    if(!current())return;
    if(guitar){
      attach(track,'loadingGuitar');
      const solo=await restoreGuitar(row,manifest,guitar,duration);
      if(!current())return;
      track={...track,guitar:solo};
    }
    const state=track.guitar?'synced':'backingOnly';
    cloudTracks.set(key,{state,backingSaved:true});
    attach(track,state);
    if(recovery.lesson===key)recovery.discard();
  }catch{
    if(current())trackStatus(track?'guitarUnavailable':'unavailable');
  }finally{if(current())backingActions()}
}
click('trackRetry',()=>{
  if(!privateSaved||publicMeta)return;
  if(['unavailable','guitarUnavailable'].includes($('trackSync').dataset.state))loadPrivate();
  else syncPrivate(saveId,active,epoch,{imported:cloudTracks.get(saveId)?.imported,retry:true});
});
click('addBacking',()=>$('privateBacking').click());
click('addGuitar',()=>$('privateGuitar').click());
$('privateBacking').onchange=$('privateGuitar').onchange=async e=>{
  const file=e.target.files[0],ticket=renderTicket,guitarOnly=e.target.id==='privateGuitar';
  e.target.value='';
  const existing=currentBacking();
  if(!file||!privateSaved||publicMeta||viewerFile||viewerTask||!!existing!==guitarOnly||existing?.guitar)return;
  const task=viewerTask=new AbortController();
  trackStatus(guitarOnly?'loadingGuitar':'loading');backingActions();
  try{
    const {duration,bpm}=active.lesson;
    let track;
    if(!guitarOnly)track=await readSavedBacking(file,duration,bpm);
    else{
      let guitar;
      if(/\.(mp4|mov|m4v|webm)$/i.test(file.name)){
        if(!settings.webBacking||file.size>250*1048576)throw Error();
        const stems=await webBacking(file,task.signal,(label,p)=>{
          if(ticket===renderTicket)text('trackSync',t(label)+' '+p+'%');
        });
        guitar=await alignGuitar(existing.blob,stems.guitar,duration);
      }else guitar=await readSavedGuitar(file,existing.blob,duration);
      track={...existing,guitar};
    }
    if(ticket!==renderTicket)return;
    viewerTrack=track;sendBacking(track);
    syncPrivate(saveId,active,epoch,{imported:track});
  }catch{
    if(ticket===renderTicket)trackStatus(guitarOnly?'invalidGuitar':'invalid');
  }finally{if(viewerTask===task){viewerTask=null;backingActions()}}
};

async function saveLesson(data,key,id){
  if(!validSession(id))return;
  hide('retry');text('syncState','Saving…');
  try{
    const rows=data.song?songRecords(key,data,serverTimestamp()):[{id:key,value:record(data,serverTimestamp())}];
    await saveRows(db,session.uid,key,rows);
    if(validSession(id)){
      libraryDirty=true;
      syncPrivate(key,data,id);
    }
    if(!validSession(id)||key!==saveId)return;
    privateSaved=true;showActions();
    text('syncState',settings.emulators?'Saved to emulator':'Saved to cloud');
  }catch(err){
    if(!validSession(id)||key!==saveId)return;
    text('syncState','Not saved');hide('retry',false);
    notice('Save failed. '+message(err)+' Export your lesson before leaving.',true);
  }
}
async function showLesson(data,key,saved,id,meta=null,track=null,clip=null){
  if(!validSession(id))return;
  notice('Building the player…');
  const ticket=++renderTicket;
  // Only curated examples open with a paired reference automatically.
  // For member posts, fetching the video remains a separate gesture.
  const [result,reference,stems]=await Promise.all([
    buildPage(data,meta?.showcase),
    meta?.official&&meta.clip?(clip??shared.clip(key).catch(()=>null)):null,
    track?preparedTracks(track,data.lesson.duration):null
  ]);
  if(!validSession(id)||ticket!==renderTicket)return;
  viewerFromAccount=!$('account').hidden;
  publicMeta=meta;privateSaved=saved&&!meta;
  active=data;html=result;saveId=key;
  $('embedMovie').checked=$('embedGuitar').checked=false;
  $('embedBacking').checked=true;
  showActions();
  const backing=stems&&reference?{
    ...stems,selected:true,bpm:data.lesson.bpm,offset:track.offsetMs/1000,level:.6,
    ...(clip?{recording:'mix',manual:true,click:false}:{click:true})
  }:null;
  trackStatus('');
  setViewerFile(reference,backing);
  const source=reference&&!data.replay?'data:'+reference.mime+';base64,'+base64(reference.bytes):'';
  $('lesson').srcdoc=html.replace('__DG_REFERENCE__',source);
  if(reference)hide('watchClip');
  page('viewer');hide('retry');notice();
  if(!meta&&data.review?.instrumentSource==='fallback')notice('Guitar unclear. Using electric guitar. You can choose a guitar type before generating again.');
  if(!meta&&data.review?.instrumentSource==='estimated')notice(data.lesson.instrument==='acoustic'?
    'Estimated acoustic guitar. You can choose the guitar type manually.':'Estimated electric guitar. You can choose the guitar type manually.');
  if(backing)notice('Select a recording track and toggle Synth independently.');
  if(!meta&&localBacking.get(viewerFile))notice('Backing loaded. Your HTML download includes it unless you uncheck Include backing.');
  if(data.song?.gaps.length)notice(t('No reliable notes in sections')+' '+data.song.gaps.join(', ')+'. '+t('The original timing is preserved.'));
  if(!data.lesson.checks)notice('Browser preview · Planned fingering and synthesized sound. Run locally for MuJoCo contact checks.');
  if(meta){
    text('syncState','Community');
    if(reference&&!backing)autoViewerBacking();
    return;
  }
  if(saved){
    text('syncState',settings.emulators?'Emulated library':'Cloud library');
    if(viewerFile&&(currentBacking()||waitingTracks.has(viewerFile)))syncPrivate(key,data,id);
    else if(data.replay)loadPrivate();
  }
  else await saveLesson(data,key,id);
}
click('generate',async()=>{
  if(!session)return;
  const id=epoch;
  try{
    const score=normalize({title:$('title').value,bpm:Number($('bpm').value),tone:$('tone').value,
      instrument:$('scoreInstrument').value,notes});
    $('generate').disabled=true;text('generate','Generating…');
    notice(settings.localEngine?'Fitting both hands and simulating string contacts…':'Loading the Python planner and calculating fingerings…');
    const data=renderResult(await perform(score),!settings.localEngine);data.keywords=extraTags;
    if(data.song)for(const part of data.song.parts)part.keywords=extraTags;
    if(validSession(id))await showLesson(data,doc(library()).id,false,id);
  }catch(err){if(validSession(id))notice(message(err),true)}
  finally{if(validSession(id)){$('generate').disabled=false;text('generate','Generate & save ↗')}}
});
click('retry',()=>saveLesson(active,saveId,epoch));
function back(edit){
  if(!$('retry').hidden&&!confirm(t('This lesson has not synced. Leave without saving?')))return;
  if(viewerFromAccount&&!edit){openAccount(true);return}
  if(publicMeta){unroute();clearPlayer();openPlaza(true);return}
  if(edit&&active)loadScore(active.score,active.keywords);
  clearPlayer();notice();page('studio');if(libraryDirty)loadLibrary();
}
click('back',()=>back(false));click('editLesson',()=>back(true));
function download(content,ext,type){
  const url=URL.createObjectURL(new Blob([content],{type})),a=document.createElement('a');
  a.download=(active.lesson.title.replace(/[^a-zA-Z0-9_-]+/g,'_').slice(0,64)||'DexGuitar')+'.'+ext;
  a.href=url;a.click();setTimeout(()=>URL.revokeObjectURL(url),5000);
}
click('downloadScore',()=>download(JSON.stringify(active.score,null,2),'json','application/json'));
function mediaURL(blob,type){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader();
    reader.onload=()=>resolve(reader.result);reader.onerror=()=>reject(reader.error);
    reader.readAsDataURL(new Blob([blob],{type}));
  });
}
click('downloadLesson',async()=>{
  if(!active||publicMeta)return;
  const ref=localOriginals.get(saveId),ticket=renderTicket;
  const track=currentBacking(),includeBand=$('embedBacking').checked,includeGuitar=$('embedGuitar').checked;
  $('downloadLesson').disabled=true;
  try{
    const source=ref&&!localRanges.has(ref)&&$('embedMovie').checked?
      await mediaURL(ref,/^video\/(mp4|webm|quicktime|x-m4v)$/.test(ref.type)?ref.type:'video/mp4'):'';
    let page=html.replace('__DG_REFERENCE__',source);
    if(track?.blob&&active.replay&&(includeBand||includeGuitar&&track.guitar)){
      const {bpm,manual,offset,level,click}=track;
      // The guitar stem contains the original performance. Only embed it
      // with its own opt-in, independently of video and backing consent.
      const data=JSON.stringify({bpm,manual,offset,level,click,
        audio:includeBand?await mediaURL(track.blob,'audio/wav'):undefined,
        guitar:includeGuitar&&track.guitar?await mediaURL(track.guitar,'audio/wav'):undefined});
      const marker='<script id="dg-backing" type="application/octet-stream">';
      if(!page.includes(marker))throw Error();
      page=page.replace(marker,()=>marker+data);
    }
    if(ticket===renderTicket)download(page,'html','text/html');
  }catch{if(ticket===renderTicket)notice('Unable to export the selected media.',true)}
  finally{$('downloadLesson').disabled=false}
});
// Selected video jobs use the paired local Skill. Only confirmed lessons are saved.
let working=false,dialogRev=0;
const media=shareVideo({$,text,changed(){
  $('agreeShare').checked=false;updatePublish();
}});
const build=document.querySelector('meta[name="studio-build"]')?.content||'';
const recovery=createRecovery({build,notify:state=>{
  for(const id of ['recoveryState','jobRecovery']){
    text(id,recoveryMessage[state]||'');
    $(id).classList.toggle('warning',['missing','partial','unavailable','expired'].includes(state));
  }
}});
const assistant=agentDialog({
  recovery,
  acceptLesson:(data,range,source)=>receiveLesson(data,source||movie.file(range),range),
  acceptTags:tags=>{
    if(!$('publish').open||!privateSaved)return;
    $('tags').value=tags.join(', ');$('agreeShare').checked=false;updatePublish();
    text('tagHelp','Astra suggestions · Review before publishing.');
  }
});
for(const btn of document.querySelectorAll('[data-dismiss]'))btn.onclick=()=>btn.closest('dialog').close();
async function receiveLesson(result,file,range){
  if(!session)return;
  const id=epoch;
  try{
    const data=result?.song?joinSong(result.song.parts,result.song.totalMs,result.song.lengths):checkedResult(result);
    const backing=movie.backing(file);
    if(file&&range){
      // Several courses may refer to different spans of the same local file.
      file=new File([file],file.name,{type:file.type});
      localRanges.set(file,range);
    }
    const previous=file&&recovery.lesson;
    const key=previous||doc(library()).id;
    if(file){
      recovery.rememberLesson(key);
      localOriginals.set(key,file);
      linkBacking(file,backing,range,id);
    }
    // A prior tab may have closed after the atomic write but before its reply.
    let saved=false;
    if(previous){
      const recordId=data.song?songRecords(key,data,serverTimestamp())[0].id:key;
      saved=(await getDoc(doc(library(),recordId))).exists();
    }
    await showLesson(data,key,saved,id);
  }catch(err){if(validSession(id))notice(message(err),true)}
}
function resetFeatures(){
  pageToken++;dialogRev++;hide('retry');
  assistant.cancel();movie.reset();localOriginals.clear();cloudTracks.clear();
  for(const dlg of ['rights','publish'])$(dlg).close();
  working=false;$('publishForm').reset();media.reset();
  moderation.reset();plaza.reset(session?.uid);$('selectShare').close();$('shareChoices').replaceChildren();
  $('permalink').value='';$('rightsTitle').textContent='';$('byline').textContent='';
  libraryRows=[];libraryDirty=true;extraTags=[];
}
function renderByline(){
  const tags=publicMeta?visibleTags(publicMeta.tags,chinese()):[];
  $('byline').textContent=publicMeta?[publicMeta.alias,...tags.map(tag=>'#'+tag)].join('  ·  '):'';
}
function showActions(){
  const pub=!!publicMeta;
  for(const control of ['editLesson','downloadScore','downloadLesson'])hide(control,pub);
  for(const control of ['share','research'])hide(control,!privateSaved||!!active?.song);
  hide('clipExport',pub||!localOriginals.has(saveId)||localRanges.has(localOriginals.get(saveId)));
  hide('editLesson');hide('downloadScore');
  hide('copyPublic',!pub);hide('byline',!pub);
  hide('watchClip',!publicMeta?.clip);
  renderByline();
  text('back',viewerFromAccount?'← My account':pub?'← Community':'← Studio');
}
async function separate(file,signal,progress){
  if(session&&settings.webBacking)return webBacking(file,signal,progress);
  if(!session||!settings.backingEngine||location.hostname!=='127.0.0.1')throw Error('Open DexGuitar Desktop.');
  const token=await session.getIdToken();
  const r=await fetch('./api/backing',{method:'POST',redirect:'error',signal,body:file,
    headers:{Authorization:'Bearer '+token,'X-DexGuitar-Submit':'backing','X-Media-Format':file.name.split('.').pop().toLowerCase()}});
  if(!r.ok)throw Error((await r.json().catch(()=>null))?.error||'Could not separate the guitar. Try another recording.');
  const meta=JSON.parse(r.headers.get('X-DexGuitar-Beats'));
  return {...meta,blob:await r.blob()};
}
function autoViewerBacking(){
  if(viewerFile&&active?.replay&&settings.webBacking&&!localBacking.has(viewerFile))extractInViewer();
}
click('viewerBacking',extractInViewer);
async function extractInViewer(){
  if(!viewerFile||viewerTask||waitingTracks.has(viewerFile))return;
  const task=viewerTask=new AbortController();
  const file=viewerFile;
  $('viewerBacking').disabled=true;
  notice(settings.webBacking?'Preparing the separation model in your browser…':'Separating guitar on this Mac… Keep Studio open.');
  try{
    const {blob,guitar,grid,warning}=await separate(file,task.signal,(label,p)=>{
      if(!task.signal.aborted)notice(t(label)+' '+p+'%');
    });
    if(task.signal.aborted)return;
    const backing=await lessonBacking({blob,guitar,bpm:lessonTempo(grid?.bpm,active.lesson.bpm),offset:(grid?.offsetMs||0)/1000,
      level:.6,click:true},localRanges.get(file));
    if(task.signal.aborted)return;
    const replace=!!localBacking.get(file);
    backing.recording=replace&&guitar?'guitar':'backing';
    backing.selected=backing.recording==='backing';
    localBacking.set(file,backing);
    if(privateSaved&&!publicMeta)syncPrivate(saveId,active,epoch);
    if(replace)sendReference();
    else sendBacking(backing);
    notice(warning==='quiet'?'Very little accompaniment detected. A solo guitar may leave only the click.':
      warning==='weak'?'Little guitar detected. Compare with the original mix.':guitar?'Backing and guitar are ready. Select a track and toggle Synth independently.':'Backing ready. Press play to practice.');
  }catch(e){
    if(!task.signal.aborted)notice(e instanceof TypeError?'Could not separate the guitar. Try another recording.':e.message,true);
  }finally{
    if(viewerTask===task){viewerTask=null;backingActions()}
  }
}
function rangeHeaders(range){
  return range?{'X-Start-Ms':String(range.from),'X-End-Ms':String(range.to)}:{};
}
const movie=videoInput({
  recovery,
  skill:(instrument,range,source)=>assistant.open('',false,instrument,range,source),separate,
  async identify(file,signal,range){
    if(!session||!settings.videoEngine||location.hostname!=='127.0.0.1')return 'unknown';
    const token=await session.getIdToken();
    const r=await fetch('./api/instrument',{method:'POST',redirect:'error',body:file,signal,
      headers:{Authorization:'Bearer '+token,'X-DexGuitar-Submit':'instrument',...rangeHeaders(range),
        'X-Video-Format':file.name.split('.').pop().toLowerCase()}});
    return r.ok?(await r.json()).instrument:'unknown';
  },
  async submit(file,instrument,ranges,backing,job,progress){
    if(!session||!settings.videoEngine||location.hostname!=='127.0.0.1')throw Error('Open DexGuitar Desktop.');
    const id=epoch,multi=ranges.length>1;
    async function access(){
      if(!validSession(id))throw Error('Your session expired.');
      const token=await session.getIdToken();
      if(!validSession(id))throw Error('Your session expired.');
      return 'Bearer '+token;
    }
    async function excerpt(range,action){
      const clip=await fetch('./api/'+action,{method:'POST',redirect:'error',body:file,
        headers:{Authorization:await access(),'X-DexGuitar-Submit':action,...rangeHeaders(range),
          'X-Video-Format':file.name.split('.').pop().toLowerCase()}});
      const failed='Cannot prepare this section. Try another range or an H.264 MP4.';
      if(!clip.ok)throw Error((await clip.json().catch(()=>null))?.error||failed);
      const bytes=await clip.blob();
      if(bytes.type!=='video/mp4'||!bytes.size||bytes.size>250*1048576)throw Error(failed);
      return new File([bytes],'section-'+range.from+'-'+range.to+'.mp4',{type:'video/mp4'});
    }
    let clip=file;
    const span=ranges.length?{from:ranges[0].from,to:ranges.at(-1).to}:null;
    const total=Math.max(1,ranges.length);
    for(let i=job.parts.length;i<total;i++){
      if(job.stop)throw Error('Stopped before the next section.');
      progress(i,!!ranges[i]);
      // Only the original audio of this section can reach a model request.
      clip=ranges[i]?await excerpt(ranges[i],'excerpt'):file;
      const authorization=await access();
      if(job.stop)throw Error('Stopped before the next section.');
      progress(i,false);
      const profile=job.parts.find(Boolean)?.lesson.instrument||instrument;
      const r=await fetch('./api/astra',{method:'POST',redirect:'error',body:clip,
        headers:{Authorization:authorization,'X-DexGuitar-Submit':'astra-6.3','X-Guitar-Type':profile,
          ...(multi?{'X-Lesson-Section':'1'}:{}),'X-Video-Format':clip.name.split('.').pop().toLowerCase()}});
      const result=await r.json();
      if(!r.ok)throw Error(result.error||'Rendering failed.');
      if(!validSession(id))return;
      const data=multi&&result.empty===true?null:renderResult(result);
      if(multi&&data&&Math.abs(data.lesson.duration-(ranges[i].to-ranges[i].from)/1000)>.08)
        throw Error('Invalid lesson section.');
      job.parts.push(data);
    }
    if(!job.parts.some(Boolean)){
      job.parts.length=0;
      throw Error('No reliable guitar notes in the selected sections.');
    }
    if(multi){
      progress(total,true);
      // This local reference is never passed to /api/astra.
      clip=job.wholeSource?file:await excerpt(span,'reference');
    }
    if(!validSession(id))return;
    const data=multi?joinSong(job.parts,span.to-span.from):job.parts[0];
    const key=doc(library()).id;
    localOriginals.set(key,clip);
    linkBacking(clip,backing,span,id);
    await showLesson(data,key,false,id);
  }
});
click('skillHelp',()=>assistant.open('',true));
click('generateTags',()=>{if(privateSaved&&active)assistant.open(musicSummary(active.lesson))});

// Personal consent and community visibility are distinct, reversible decisions.
function linkFor(id){
  const base=settings.projectId==='dexguitar-b75da6e13d'?'https://dexguitar-b75da6e13d.web.app/':location.origin+location.pathname;
  return base+(validId(id)?'#learn/':'#study/')+id;
}
async function copyLink(){
  if(!saveId)return;
  const link=linkFor(saveId);
  try{
    await navigator.clipboard.writeText(link);
    if($('publish').open)text('publishState','Link copied.');else notice('Link copied.');
  }catch{
    if($('publish').open)$('permalink').select();else prompt(t('Lesson link'),link);
  }
}
click('copyLink',copyLink);click('copyPublic',copyLink);
function setGrant(on){
  text('rightsState',on?'Allowed for this lesson · Research v1':'No permission granted.');
  hide('rightsBody',false);hide('grantChoice',on);hide('grant',on);hide('revoke',!on);
  $('agreeResearch').disabled=false;$('agreeResearch').checked=false;$('grant').disabled=true;$('revoke').disabled=false;
}
function setSubmission({state,reason=''}){
  const approved=state==='approved',pending=state==='pending';
  const messages={
    private:'Private · Your submission will be reviewed before it appears in the community.',
    pending:'Pending review · Hidden from the community.',
    approved:'Published · Visible to signed-in members.',
    rejected:'Returned for changes · Update your submission and send it for review again.'
  };
  text('publishState',messages[state]);
  hide('publishForm',approved||pending);hide('posted',!approved);hide('pendingPost',!pending);
  $('returnNote').textContent=reason;hide('returnNote',!reason);
  $('permalink').value=approved?linkFor(saveId):'';
  $('retract').disabled=$('withdraw').disabled=false;
  if(approved||pending)media.close();
  else{
    $('publishForm').reset();
    media.open(saveId,active.lesson.duration,localOriginals.get(saveId));
    $('publicName').value=active.lesson.title;
    const tags=active.keywords||[];
    $('tags').value=(tags.length?tags:suggestedTags(active.lesson)).join(', ');
    text('tagHelp',tags.length?'Imported suggestions · Edit up to 10 comma-separated keywords.':'From your score · Edit up to 10 comma-separated keywords.');
  }
}
function statusError(id,error){
  text(id,error.code?message(error):error.message||'Unable to complete this operation. Please try again.');
}
async function manage(kind){
  if(!privateSaved||!active||publicMeta)return;
  const rev=++dialogRev,permission=kind==='rights',status=permission?'rightsState':'publishState';
  if(permission){$('rightsTitle').textContent=active.lesson.title;hide('rightsBody')}
  else{hide('publishForm');hide('posted');hide('pendingPost');hide('returnNote');$('returnNote').textContent='';$('permalink').value=''}
  text(status,'Loading…');$(kind).showModal();
  try{
    const s=await shared.status(saveId);
    if(rev!==dialogRev||!$(kind).open)return;
    if(permission)setGrant(s.granted);else setSubmission(s);
  }catch(e){
    if(rev===dialogRev){if(!permission)media.close();statusError(status,e)}
  }
}
click('research',()=>manage('rights'));
click('share',()=>{
  media.primeLesson(saveId,localOriginals.get(saveId));
  manage('publish');
});
$('agreeResearch').onchange=()=>{$('grant').disabled=!$('agreeResearch').checked};
async function grant(on){
  if(!privateSaved||!$('rights').open||(on&&!$('agreeResearch').checked))return;
  const rev=dialogRev;
  $('grant').disabled=$('revoke').disabled=$('agreeResearch').disabled=true;
  try{
    await shared.consent(saveId,on);
    if(rev===dialogRev)setGrant(on);
  }catch(e){
    if(rev===dialogRev){statusError('rightsState',e);$('grant').disabled=$('revoke').disabled=$('agreeResearch').disabled=false}
  }
}
click('grant',()=>grant(true));click('revoke',()=>grant(false));
function updatePublish(){
  const pending=media.attachment(saveId)===undefined;
  $('publish').querySelector('[data-dismiss]').disabled=working;
  for(const field of $('publishForm').elements)field.disabled=working;
  for(const id of ['pickStill','restoreStill'])$(id).disabled=working||media.choosing;
  $('agreeShare').disabled=working||pending;
  $('publishAction').disabled=working||pending||!$('agreeShare').checked;
}
$('publish').oncancel=e=>{if(working)e.preventDefault()};
$('publish').onclose=()=>{if(!$('publish').open)media.close()};
$('publishForm').oninput=e=>{
  if(e.target!==$('agreeShare'))$('agreeShare').checked=false;
  updatePublish();
};
$('publishForm').onsubmit=async e=>{
  e.preventDefault();
  const clip=media.attachment(saveId);
  if(!privateSaved||publicMeta||!$('publish').open||working||!$('agreeShare').checked||clip===undefined)return;
  const rev=dialogRev;
  try{
    working=true;updatePublish();text('publishState','Submitting for review…');
    await shared.submit(saveId,active,{title:$('publicName').value,alias:$('alias').value,tags:splitTags($('tags').value),clip});
    if(rev===dialogRev){
      if(viewerFromAccount)accountPanel.submitted();
      setSubmission({state:'pending'});$('publish').scrollTop=0;
    }
  }catch(err){
    if(rev===dialogRev){
      if(!err.code)text('publishState','Check the title, alias and keywords. No email addresses or links.');
      else statusError('publishState',err);
      $('publish').scrollTop=0;
    }
  }finally{if(rev===dialogRev){working=false;updatePublish()}}
};
async function takeDown(pending){
  const prompt=pending?'Withdraw this submission and remove its review copy? Your private lesson stays.':
    'Remove this lesson and clip from the community? Your private lesson stays.';
  if(!privateSaved||working||!confirm(t(prompt)))return;
  const rev=dialogRev,button=$(pending?'withdraw':'retract');
  working=true;button.disabled=true;updatePublish();
  try{
    await shared.remove(saveId,false,pending?'pending':'approved');
    if(rev===dialogRev){
      plaza.removed(saveId);
      setSubmission({state:'private'});
      text('publishState',pending?'Withdrawn. Your private lesson is unchanged.':'Unpublished. Your private lesson is unchanged.');
    }
  }catch(e){if(rev===dialogRev)statusError('publishState',e)}
  finally{if(rev===dialogRev){working=false;button.disabled=false;updatePublish()}}
}
click('retract',()=>takeDown(false));
click('withdraw',()=>takeDown(true));

// No lesson body or original clip is fetched while browsing.
const studies=__DEX_STUDIES__;
const plaza=createPlaza({studies,getFeed:()=>shared,open:readPost,explain:e=>t(message(e))});
const accountPanel=createAccount({
  feed:()=>shared,explain:message,linkFor,openPublic:readPost,removed:id=>plaza.removed(id),
  async openPrivate(id,revise){
    const account=epoch,rev=++pageToken;
    renderTicket++;notice('Loading…');
    if(revise)media.primeLesson(id,localOriginals.get(id));
    try{
      const row=await getDoc(doc(library(),id));
      if(!validSession(account)||rev!==pageToken)return;
      if(!row.exists())throw Error('This lesson is unavailable or has been unpublished.');
      await showLesson(checkedResult(JSON.parse(row.get('payload'))),id,true,account);
      if(revise&&validSession(account)&&rev===pageToken&&saveId===id&&privateSaved)manage('publish');
    }catch(err){
      if(rev===pageToken&&validSession(account))notice(message(err),true);
    }finally{if(revise&&rev===pageToken&&!$('publish').open)media.close()}
  }
});
const moderation=createModeration({
  feed:()=>shared,explain:e=>t(message(e)),pause:()=>plaza.stop(),refresh:()=>plaza.enter(),
  render:async({result,reference})=>{
    const source=reference?'data:'+reference.mime+';base64,'+base64(reference.bytes):'';
    return (await buildPage(result)).replace('__DG_REFERENCE__',source);
  }
});
function unroute(){
  if(/^#(account$|community$|learn\/|study\/)/.test(location.hash))history.replaceState(null,'',location.pathname+location.search);
}
function openAccount(resume=false){
  pageToken++;clearPlayer();page('account');notice();
  history.replaceState(null,'','#account');accountPanel.enter(session,resume);
}
function openPlaza(resume=false,saved=false){
  pageToken++;renderTicket++;
  page('plaza');notice();history.replaceState(null,'','#community');plaza.enter(resume,saved);
}
async function readPost(item){
  const rev=++pageToken,account=epoch;
  renderTicket++;notice('Loading…');
  try{
    let meta,result,backing,reference;
    if(item.study){
      if(!studies.includes(item))throw Error('Unknown study');
      const response=await fetch(new URL('./studies/'+item.id+'.json'+revision,import.meta.url));
      if(!response.ok)throw Error('Study unavailable');
      meta=item;result=checkPerformance(await response.json());
    }else ({meta,result,backing,reference}=await shared.open(item.id,percent=>{
      if(rev!==pageToken||!validSession(account))throw Error('Navigation changed.');
      notice(t('Loading…')+' '+percent+'%');
    }));
    if(rev!==pageToken||!validSession(account))return;
    await showLesson(result,meta.id,true,account,meta,backing,reference);
    if(rev===pageToken&&validSession(account)&&publicMeta===meta){
      plaza.played(meta);
      history.replaceState(null,'',(meta.study?'#study/':'#learn/')+meta.id);
    }
  }catch{
    if(rev===pageToken){
      if(!$('account').hidden)openAccount(true);else openPlaza(true);
      notice('This lesson is unavailable or has been unpublished.',true);
    }
  }
}
function followLink(){
  if(!session||!$('retry').hidden||document.querySelector('dialog[open]'))return false;
  if(location.hash==='#account'){openAccount();return true}
  if(location.hash==='#community'||location.hash==='#review'){
    const review=location.hash==='#review';
    pageToken++;clearPlayer();openPlaza();
    if(review)moderation.show();
    return true;
  }
  const id=location.hash.slice(7);
  const item=location.hash.startsWith('#study/')?studies.find(i=>i.id===id):
    location.hash.startsWith('#learn/')&&validId(id)?{id}:null;
  if(!item)return false;
  clearPlayer();page('plaza');readPost(item);return true;
}
window.addEventListener('hashchange',followLink);
click('browse',()=>{if($('plaza').hidden&&session)openPlaza()});
click('myAccount',()=>{if($('account').hidden&&session)openAccount()});
click('accountLibrary',()=>{
  toStudio();$('privateLibrary').scrollIntoView({block:'start'});$('privateLibrary').focus({preventScroll:true});
});
click('accountBookmarks',()=>openPlaza(false,true));
function toStudio(){
  pageToken++;renderTicket++;unroute();page('studio');notice();if(libraryDirty)loadLibrary();
}
click('returnStudio',()=>{if($('studio').hidden&&session)toStudio()});

// The chooser uses the signed-in library and opens the existing review and consent dialog.
function paintChoices(){
  const list=$('shareChoices'),account=epoch;
  list.replaceChildren();
  for(const doc of libraryRows){
    if(songInfo(doc.id))continue;
    const {title,bpm,payload}=doc.data(),button=el('button','','shareChoice');
    button.append(el('span',title),el('span',bpm+' BPM →'));
    button.onclick=async()=>{
      if(!validSession(account))return;
      media.primeLesson(doc.id,localOriginals.get(doc.id));
      $('selectShare').close();if($('account').hidden)toStudio();
      try{
        await showLesson(checkedResult(JSON.parse(payload)),doc.id,true,account);
        if(validSession(account)&&saveId===doc.id&&privateSaved)manage('publish');
        else if(!$('publish').open)media.close();
      }catch(err){if(!$('publish').open)media.close();if(validSession(account))notice(message(err),true)}
    };
    list.append(button);
  }
  if(loading)list.append(el('p',t('Loading…')));
  else if(!list.childElementCount)list.append(el('p',t(libraryRows.length?'Share a single section of up to 30 seconds.':'Your first saved lesson will appear here. Choose a guitar video to begin.')));
  hide('olderChoices',loading||$('more').hidden);
}
function chooseSubmission(){
  plaza.stop();
  if(libraryDirty)loadLibrary();
  paintChoices();$('selectShare').showModal();
}
click('contribute',chooseSubmission);
click('newSubmission',chooseSubmission);
click('olderChoices',()=>{loadLibrary(true);paintChoices()});
click('makeNew',()=>{$('selectShare').close();toStudio();$('chooseMovie').focus()});
click('watchClip',async()=>{
  if(!publicMeta?.clip)return;
  const id=saveId,ticket=renderTicket;
  $('watchClip').disabled=true;
  try{
    const clip=await shared.clip(id);
    if(ticket!==renderTicket)return;
    setViewerFile(clip);
    const source=active.replay?'':'data:'+clip.mime+';base64,'+base64(clip.bytes);
    $('lesson').srcdoc=html.replace('__DG_REFERENCE__',source);
    hide('watchClip');notice('Video loaded. Press play in the player.');
    autoViewerBacking();
  }catch{if(ticket===renderTicket)notice('Video unavailable. You can still practice with TAB.',true)}
  finally{$('watchClip').disabled=false}
});

prepareLanguage();
watchUpdates({build,$,text,busy:()=>movie.processing()||assistant.busy()||working||accountPanel.busy()||
  syncBusy()||recovery.saving||recovery.inProgress||!!viewerTask||!$('retry').hidden||
  !!document.querySelector('dialog[open]')||!!session&&$('generate').disabled,
  local:()=>recovery.active||!!active||localOriginals.size>0});
window.addEventListener('beforeunload',event=>{
  if(syncBusy()||recovery.saving||recovery.inProgress||movie.processing()||viewerTask||!$('retry').hidden){
    event.preventDefault();event.returnValue=true;
  }
});
$('language').onchange=()=>{
  switchLanguage($('language').value);
  for (const [id,value] of messages)text(id,value);
  movie.status();
  if(auth)auth.languageCode=chinese()?'zh-CN':'en';
  if(session){
    drawRows();
    if(active){
      renderByline();
      const lang=chinese()?'zh-CN':'en';
      html=html.replace(/<html lang="[^"]+">/,'<html lang="'+lang+'">');
      $('lesson').contentWindow.postMessage({type:'dexguitar-language',lang},'*');
    }else if(!$('plaza').hidden)plaza.draw();else if(!$('account').hidden)accountPanel.draw();
    if(!active)paintLibrary(epoch);
  }
};
init().catch(err=>notice(message(err),true));
