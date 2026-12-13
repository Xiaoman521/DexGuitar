import {t,chinese} from './i18n.js';

const $=id=>document.getElementById(id);

// Role membership is checked again by Firestore on every private read and decision.
export function createModeration({feed,render,pause,refresh,explain}){
  const dialog=$('moderation'),list=$('reviewList'),player=$('reviewPlayer'),approve=$('reviewApprove');
  const back=$('reviewBack'),more=$('reviewMore'),reload=$('reviewRefresh'),reject=$('reviewReject');
  let access=false,ticket=0,current=null,cursor=null,saving=false;
  function status(value,error=false){
    $('reviewStatus').classList.toggle('warning',error);
    $('reviewStatus').textContent=t(value);
  }
  function clear(){
    ticket++;current=null;cursor=null;saving=false;
    player.hidden=true;player.removeAttribute('srcdoc');
    $('reviewReason').value='';$('reviewTitle').textContent='';$('reviewMeta').textContent='';
    $('reviewDetail').hidden=back.hidden=more.hidden=true;
    reload.hidden=list.hidden=false;list.replaceChildren();
    reload.disabled=more.disabled=back.disabled=$('reviewClose').disabled=false;
    approve.disabled=reject.disabled=true;status('');
  }
  function reset(){
    access=false;$('reviewInbox').hidden=true;
    dialog.close();clear();
  }
  function connect(verified){
    const session=feed();
    access=verified&&session.canReview().then(ok=>{
      if(session!==feed())return false;
      $('reviewInbox').hidden=!ok;return ok;
    }).catch(()=>false);
  }
  async function show(){
    const session=feed();
    if(!await access||session!==feed()||dialog.open||$('plaza').hidden)return;
    pause();dialog.showModal();load();
  }
  function describe(entry){
    const date=new Date(entry.submitted.toMillis()).toLocaleString(chinese()?'zh-CN':'en',{dateStyle:'medium',timeStyle:'short'});
    return [entry.alias,entry.invalid?t('Unavailable'):entry.bpm+' BPM',
      !entry.invalid&&t(entry.clip?'With video':'Lesson only'),date].filter(Boolean).join(' · ');
  }
  function row(entry){
    const button=document.createElement('button'),body=document.createElement('span');
    button.className='queueRow';
    if(entry.cover){
      const cover=document.createElement('img');cover.src=entry.cover;cover.alt='';button.append(cover);
    }
    const title=document.createElement('strong'),meta=document.createElement('small'),view=document.createElement('span');
    title.textContent=entry.title;meta.textContent=describe(entry);view.textContent=t('Review lesson')+' →';
    body.append(title,meta);button.append(body,view);button.onclick=()=>preview(entry);
    return button;
  }
  async function load(append=false,feedback=''){
    if(!append){clear();dialog.scrollTop=0}
    const token=++ticket;
    reload.disabled=more.disabled=true;status('Loading…');
    try{
      const {items,more:next}=await feed().queue(cursor);
      if(token!==ticket)return;
      cursor=next;list.append(...items.map(row));more.hidden=!cursor;
      status([feedback,list.childElementCount?'Only you can review these submissions. Oldest first.':'No submissions waiting for review.'].filter(Boolean).map(t).join(' '));
    }catch(err){if(token===ticket)status(explain(err),true)}
    finally{if(token===ticket)reload.disabled=more.disabled=false}
  }
  async function preview(entry){
    const token=++ticket;
    current=entry;cursor=null;list.replaceChildren();list.hidden=more.hidden=reload.hidden=true;
    $('reviewDetail').hidden=back.hidden=false;dialog.scrollTop=0;
    $('reviewTitle').textContent=entry.title;
    $('reviewMeta').textContent=[describe(entry),...entry.tags].join(' · ');
    approve.disabled=reject.disabled=true;status('Loading…');
    try{
      if(entry.invalid)throw Error('Invalid community lesson.');
      const data=await feed().preview(entry);
      if(token!==ticket)return;
      const page=await render(data);
      if(token!==ticket)return;
      player.srcdoc=page;player.hidden=false;
      status('Check the lesson and any included video before publishing.');
      approve.disabled=false;
    }catch{
      if(token===ticket)status('Preview unavailable. Refresh the queue or return this submission for changes.',true);
    }finally{if(token===ticket)reject.disabled=false}
  }
  async function decide(publish){
    if(!current||saving||(publish?approve:reject).disabled)return;
    const prompt=publish?'Publish this reviewed version to all signed-in members?':
      'Return this submission and delete its review copy? The private lesson stays.';
    if(!confirm(t(prompt)))return;
    const token=ticket;
    saving=back.disabled=approve.disabled=reject.disabled=$('reviewClose').disabled=true;
    status('Saving…');
    try{
      await feed().decide(current,publish,$('reviewReason').value);
      if(token!==ticket)return;
      if(publish)refresh();
      load(false,publish?'Approved and published.':'Returned to the author.');
    }catch(err){
      if(token!==ticket)return;
      saving=back.disabled=$('reviewClose').disabled=false;
      status(explain(err),true);
    }
  }
  $('reviewInbox').onclick=show;
  $('reviewClose').onclick=()=>dialog.close();
  dialog.oncancel=e=>{if(saving)e.preventDefault()};
  dialog.onclose=()=>{if(!dialog.open)clear()};
  more.onclick=()=>load(true);
  reload.onclick=back.onclick=()=>load();
  approve.onclick=()=>decide(true);reject.onclick=()=>decide(false);
  return {connect,reset,show};
}
