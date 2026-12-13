import {chinese,t} from './i18n.js';
import {headerArt,sleeve} from './sleeves.js';

const $=id=>document.getElementById(id);
const states={pending:'Pending',approved:'Published',rejected:'Returned'};
const size=8;
function el(tag,cls='',content=''){
  const node=document.createElement(tag);
  node.className=cls;node.textContent=content;
  return node;
}
function button(text,fn,cls='ghost'){
  const b=el('button',cls,t(text));
  b.type='button';b.onclick=fn;
  return b;
}

export function createAccount({feed,explain,openPrivate,openPublic,linkFor,removed}){
  const list=$('submissionList'),dialog=$('removeSubmission'),feedback=$('submissionNotice');
  const filters=[...$('submissionFilters').children];
  let rows=[],filter='all',page=0,revision=0,loading=false,working=false,selected;
  let painted=false,failed='',message='',warning=false;
  function notify(value,warn=false){
    message=value;warning=warn;
    feedback.classList.toggle('warning',warn);
    feedback.textContent=t(value);
  }
  async function copy(id){
    const rev=revision,link=linkFor(id);
    try{
      await navigator.clipboard.writeText(link);
      if(rev===revision)notify('Link copied.');
    }catch{if(rev===revision)prompt(t('Lesson link'),link)}
  }
  function confirm(entry){
    const pending=entry.state==='pending';
    selected=entry;
    $('removeName').textContent=entry.detail.title;
    $('removeTitle').textContent=t(pending?'Withdraw submission?':'Unpublish lesson?');
    $('removeHelp').textContent=t(pending?
      'This removes the review copy and any attached clip. Your private lesson and research permissions stay unchanged.':
      'This removes the post and any attached clip from Community. The shared link will stop working. Your private lesson and research permissions stay unchanged.');
    $('confirmRemoval').textContent=t(pending?'Withdraw submission':'Unpublish');
    dialog.showModal();
  }
  function lock(value){
    working=value;
    $('keepSubmission').disabled=$('confirmRemoval').disabled=value;
  }
  $('keepSubmission').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(working)e.preventDefault()};
  dialog.onclose=()=>{if(!dialog.open){selected=null;$('removeName').textContent=''}};
  $('confirmRemoval').onclick=async()=>{
    if(working||!selected||!dialog.open)return;
    const rev=revision,{id,state,detail}=selected,api=feed();
    lock(true);
    try{
      await api.remove(id,false,state,detail.version);
      if(rev!==revision||api!==feed())return;
      removed(id);
      rows=rows.filter(row=>row.id!==id);
      notify(state==='pending'?'Withdrawn. Your private lesson is unchanged.':'Unpublished. Your private lesson is unchanged.');
    }catch(err){
      if(rev!==revision||api!==feed())return;
      if(err.message?.startsWith('Status changed')||err.code==='permission-denied'){
        dialog.close();lock(false);
        await load('This submission changed. The list has been refreshed.');
        return;
      }
      notify(explain(err),true);
    }finally{
      if(rev===revision){lock(false);dialog.close();showPage()}
    }
  };
  function card(entry){
    const {id,state,reason,detail}=entry;
    const row=el('article','mySubmission');
    row.dataset.state=state;
    const badge=el('span','postStatus',t(states[state]));
    if(!detail){
      row.append(badge,el('p','',t('Could not load this submission. Refresh to try again.')));
      return row;
    }
    const approved=state==='approved',returned=state==='rejected';
    const open=()=>approved?openPublic({id}):openPrivate(id,false);
    const art=el('div','postArt');
    if(detail.cover){
      const img=el('img');img.alt='';
      img.onerror=()=>img.replaceWith(sleeve(id));
      img.src=detail.cover;art.append(img);
    }else art.append(sleeve(id));
    art.append(el('span','postLength',Number(detail.duration).toFixed(1)+' s'));
    const body=el('div','postBody'),title=el('h2');
    const name=el('button','postName',detail.title);
    name.type='button';name.dir='auto';name.onclick=open;name.title=detail.title;
    title.append(name,badge);
    const meta=el('p','postMeta');
    const date=detail.created?new Date(detail.created).toLocaleDateString(chinese()?'zh-CN':'en',
      {year:'numeric',month:'short',day:'numeric'}):'';
    meta.textContent=[detail.alias,detail.bpm+' BPM',detail.clip?t('With video'):'',date].filter(Boolean).join(' · ');
    body.append(title,meta);
    if(reason&&returned){
      const note=el('p','reviewComment');
      note.append(el('b','',t('Review feedback')),el('bdi','',reason));body.append(note);
    }
    const actions=el('div','postActions');
    actions.append(button(approved?'View post':'Open lesson',open));
    if(approved)actions.append(button('Copy link',()=>copy(id),'text'));
    if(returned)actions.append(button('Revise and resubmit',()=>openPrivate(id,true),'text'));
    else actions.append(button(approved?'Unpublish':'Withdraw submission',()=>confirm(entry),'removePost'));
    row.append(art,body,actions);
    return row;
  }
  const filtered=()=>filter==='all'?rows:rows.filter(row=>row.state===filter);
  function draw(){
    for(const b of filters){
      const key=b.dataset.state;
      b.setAttribute('aria-pressed',String(key===filter));
      b.disabled=loading||!!failed;
      b.querySelector('span').textContent=loading||failed?'':String(key==='all'?rows.length:rows.filter(i=>i.state===key).length);
    }
    $('refreshSubmissions').disabled=loading;
    list.setAttribute('aria-busy',String(loading));
    list.replaceChildren();
    const items=filtered(),pages=Math.ceil(items.length/size);
    $('noSubmissions').hidden=loading||!!failed||!!items.length;
    $('minePages').hidden=loading||!!failed||pages<2;
    if(failed||loading){
      feedback.classList.toggle('warning',!!failed);
      feedback.textContent=t(failed||'Loading…');return;
    }
    notify(message,warning);
    if(!items.length){
      $('emptyMineTitle').textContent=t(rows.length?'No submissions in this category':'No submissions yet');
      $('emptyMineText').textContent=t(rows.length?'Choose another status or refresh to check for updates.':
        'Choose a lesson from your private library to submit it for review.');
      return;
    }
    $('minePrev').disabled=!page;$('mineNext').disabled=page>=pages-1;
    $('minePosition').textContent=(page+1)+' / '+pages;
    list.replaceChildren(...items.slice(page*size,(page+1)*size).map(card));
  }
  async function showPage(){
    const rev=++revision,api=feed(),items=filtered();
    page=Math.max(0,Math.min(page,Math.ceil(items.length/size)-1));
    const needed=items.slice(page*size,(page+1)*size).filter(item=>!item.detail);
    if(needed.length){
      loading=true;draw();
      await Promise.all(needed.map(async item=>{
        try{item.detail=await api.summary(item)}catch{/* Leave other submissions accessible. */}
      }));
      if(rev!==revision)return;
    }
    loading=false;draw();
  }
  async function load(info=''){
    const rev=++revision,api=feed();
    if(!api)return;
    rows=[];failed='';notify(info,!!info);loading=true;draw();
    try{
      let cursor=null;
      do{
        const data=await api.mine(cursor);
        if(rev!==revision)return;
        rows.push(...data.items);cursor=data.more;
      }while(cursor);
      rows.sort((a,b)=>Number(b.state==='pending')-Number(a.state==='pending')||b.reviewed-a.reviewed);
      await showPage();
    }catch(err){if(rev===revision){loading=false;failed=explain(err);draw()}}
  }
  for(const b of filters)b.onclick=()=>{
    filter=b.dataset.state;page=0;notify('');showPage();
  };
  $('mineNext').onclick=()=>{page++;notify('');showPage()};
  $('minePrev').onclick=()=>{page--;notify('');showPage()};
  $('refreshSubmissions').onclick=()=>load();
  return {
    enter(user,resume){
      if(!resume){filter='all';page=0}
      if(!painted){headerArt($('profileArt'));painted=true}
      const name=user.displayName||user.email?.split('@')[0]||t('Member');
      $('initial').textContent=Array.from(name)[0].toUpperCase();
      $('profileName').textContent=name;
      $('profileEmail').textContent=user.email||'';
      load();
    },
    leave(){
      revision++;loading=false;rows=[];selected=null;lock(false);
      dialog.close();list.replaceChildren();notify('');
      for(const b of filters)b.querySelector('span').textContent='';
      for(const id of ['profileName','profileEmail','initial','removeName','minePosition'])$(id).textContent='';
    },
    submitted(){filter='pending';page=0},
    draw,busy:()=>working
  };
}
