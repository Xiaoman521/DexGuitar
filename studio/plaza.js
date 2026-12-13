import {chinese,t} from './i18n.js';
import {matches,presetName,selectLessons,topTags,visibleTags,savedIds} from './catalog.js';
import {headerArt,sleeve} from './sleeves.js';
import {metronome} from './meter.js';

const $=id=>document.getElementById(id);
const label=(en,zh)=>chinese()?zh:en;
function el(tag,cls='',text=''){
  const n=document.createElement(tag);n.className=cls;n.textContent=text;return n;
}
const icons={
  grid:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',
  list:'M4 5h1m4 0h12M4 12h1m4 0h12M4 19h1m4 0h12',
  search:'M18 10.5a7.5 7.5 0 1 1-15 0 7.5 7.5 0 0 1 15 0ZM16 16l5 5',
  plus:'M5 12h14M12 5v14', minus:'M5 12h14',
  sort:'M3 6h11M3 12h8M3 18h5M18 5v15m-3-3 3 3 3-3',
  video:'M4 6h10q2 0 2 2v8q0 2-2 2H4q-2 0-2-2V8q0-2 2-2ZM16 10l6-3v10l-6-3',
  beat:'M6 14 9 3h5l1 5m2 5 2.5 8H4.5L6 14Zm5 3 9-13M15 9l3 2M8 17h8',
  play:'M7 4.5v15l12-7.5Z',stop:'M6 6h12v12H6Z',
  hash:'M10 3 6 21M18 3l-4 18M4 8h17M3 16h17',
  history:'M3 4v5h5M3 9a9 9 0 1 1 0 6M12 7v5l3 2',
  time:'M21 12a9 9 0 1 1-18 0 9 9 0 0 1 18 0ZM12 7v5l3 2',
  save:'M6 3h12a1 1 0 0 1 1 1v17l-7-4.8L5 21V4a1 1 0 0 1 1-1z',
};
function icon(name){
  const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
  svg.setAttribute('viewBox','0 0 24 24');svg.setAttribute('aria-hidden','true');
  svg.setAttribute('class','dgIcon '+name);
  const path=document.createElementNS(svg.namespaceURI,'path');
  path.setAttribute('d',icons[name]);svg.append(path);return svg;
}
function pressed(button,on){button.setAttribute('aria-pressed',String(on))}
function title(button,text){button.title=text;button.setAttribute('aria-label',text)}
function action(cls,handler,text=''){
  const b=el('button',cls,text);b.type='button';b.onclick=handler;return b;
}
const savedKey=uid=>'dexguitar-saved:'+uid;
function pref(key){try{return localStorage.getItem(key)}catch{return null}}
function save(key,value){
  try{
    localStorage.setItem(key,value);
    globalThis.webkit?.messageHandlers?.dexPreferences?.postMessage({key,value});
    return true;
  }catch{return false}
}

export function createPlaza({studies,getFeed,open,explain}){
  for(const n of $('plaza').querySelectorAll('[data-icon]'))n.append(icon(n.dataset.icon));
  const meter=metronome($,label,icon);
  let rows=[],lastPlayed=[],favorites=new Set(),key,term='',cursor=null,onlySaved=false,video=false;
  let revision=0,loading=false,failed='',ready=false,painted=false,savedQueue=[],position=0;
  const store=new Map(studies.map(i=>[i.id,i]));
  const query=$('query'),sort=$('orderBy'),tempo=$('tempoFilter'),tone=$('toneFilter'),feed=$('publicList');
  const classes=$('plaza').classList;
  function setMode(mode){
    classes.toggle('asList',mode==='list');
    pressed($('listView'),mode==='list');pressed($('gridView'),mode!=='list');
  }
  setMode(pref('dexguitar-layout'));
  for(const mode of ['grid','list'])$(mode+'View').onclick=()=>{setMode(mode);save('dexguitar-layout',mode)};
  function updateMark(b,item){
    const yes=favorites.has(item.id);
    title(b,(yes?label('Remove from saved','取消收藏'):label('Save on this device','收藏到本机'))+' · '+item.title);
    pressed(b,yes);
  }
  function toggle(b,item){
    if(favorites.has(item.id))favorites.delete(item.id);else favorites.add(item.id);
    const persisted=save(key,JSON.stringify([...favorites]));
    if(onlySaved)draw();else updateMark(b,item);
    if(!persisted)$('resultInfo').textContent=label('Changes apply to this session only.','本次更改只在当前登录期间生效。');
  }
  function tag(word){
    const b=action('keyword',()=>search(term===word?'':word),word);
    pressed(b,term===word);b.title=word;return b;
  }
  function openItem(item){
    position=window.scrollY;meter.stop();open(item);
  }
  function card(item){
    const {id,alias,bpm,clip,duration,study}=item;
    const article=el('article','publicCard frost');
    const launch=()=>openItem(item),cover=action('sleeve',launch);
    title(cover,label('Practice ','练习 ')+item.title);
    if(item.cover){
      const img=el('img','performanceStill');img.alt='';img.decoding='async';img.loading='lazy';
      img.onerror=()=>{article.classList.remove('withStill');img.replaceWith(sleeve(id))};
      article.classList.add('withStill');img.src=item.cover;cover.append(img);
    }else cover.append(sleeve(id));
    const format=el('span','format',clip?label('With video','含原片'):'3D · TAB');
    if(clip)format.prepend(icon('video'));
    cover.append(format);
    const bookmark=action('bookmark',()=>toggle(bookmark,item));
    bookmark.append(icon('save'));updateMark(bookmark,item);
    const art=el('div','art');art.append(cover,bookmark);
    const info=el('div','info'),byline=el('div','artist');
    const name=action('lessonName',launch,item.title);name.title=item.title;name.dir='auto';
    const official=study||item.official;
    const avatar=el('span','avatar',official?'':Array.from(alias)[0].toLocaleUpperCase());
    if(official){avatar.classList.add('official');avatar.setAttribute('aria-hidden','true')}
    const artist=el('span','author',alias);artist.dir='auto';artist.title=alias;
    byline.append(avatar,artist);
    if(official)byline.append(el('span','origin',label('Official','官方示范')));
    else if(item.created){
      const time=el('time','',new Date(item.created).toLocaleDateString(chinese()?'zh-CN':'en',{month:'short',day:'numeric'}));
      time.dateTime=new Date(item.created).toISOString();byline.append(time);
    }
    const tags=el('div','tags');
    const words=visibleTags(item.tags,chinese()).filter(word=>!official||!['官方示例','Official demo'].includes(word));
    for(const word of words.slice(0,2))tags.append(tag(word));
    if(words.length>2){
      const more=action('tagMore',()=>tags.replaceChildren(...words.map(tag)),'+'+(words.length-2));
      title(more,words.slice(2).join(' · '));tags.append(more);
    }
    const preset=item.instrument==='acoustic'?label('Acoustic guitar','木吉他'):presetName(item.tone,chinese());
    if(preset)cover.append(el('span','soundName',preset));
    info.append(name,byline,tags);
    const foot=el('div','lessonFoot');
    const setTempo=action('setBpm',()=>{
      meter.tempo(bpm);
      if(matchMedia('(max-width: 940px)').matches)$('pulse').scrollIntoView({block:'center'});
      $('meterBpm').focus({preventScroll:true});
    },bpm+' BPM');
    setTempo.prepend(icon('beat'));
    title(setTempo,label('Set metronome to ','将节拍器设为 ')+bpm+' BPM');
    const length=el('span','length',duration.toFixed(1)+label(' s',' 秒'));
    length.prepend(icon('time'));length.title=t(item.count+' notes');
    const play=action('practice',launch,label('Practice','练习'));play.prepend(icon('play'));
    title(play,label('Practice ','练习 ')+item.title);
    foot.append(setTempo,length,play);article.append(art,info,foot);
    return article;
  }
  const small=matchMedia('(max-width: 520px)');
  function searchHint(){
    const full=t('Search lessons, creators and keywords');
    query.title=full;query.placeholder=small.matches?label('Search lessons','搜索作品'):full;
  }
  small.addEventListener('change',searchHint);
  function localize(){
    searchHint();
    title($('gridView'),label('Grid view','网格视图'));title($('listView'),label('List view','列表视图'));
    title($('bookmarks'),label('Saved on this device','本机收藏'));
    title(sort,label('Sort loaded lessons','对已加载的作品排序'));
    meter.paint();
  }
  function draw(){
    localize();
    const candidates=onlySaved?rows.filter(i=>favorites.has(i.id)&&matches(i,term)):
      [...rows,...studies.filter(i=>matches(i,term))];
    const result=selectLessons(candidates,{tempo:tempo.value,tone:tone.value,clip:video,order:sort.value});
    const filters=!!(term||tempo.value||tone.value||video);
    pressed($('withClip'),video);pressed($('bookmarks'),onlySaved);pressed($('allLessons'),!onlySaved);
    $('resetFilter').hidden=!filters;feed.setAttribute('aria-busy',String(loading));
    feed.replaceChildren(...result.map(card));
    const status=$('resultInfo');status.replaceChildren();
    if(failed)status.append(failed,action('text',()=>search(term,!!cursor),label('Retry','重试')));
    else if(loading)status.append(t('Loading…'));
    else if(cursor)status.append(label('Showing matches in loaded lessons. Load more to expand results.','当前筛选和排序适用于已加载的作品，可继续加载。'));
    else if(onlySaved)status.append(label('Saved on this device','收藏保存在当前设备'));
    const empty=$('noLessons');empty.hidden=!!result.length||loading||!!failed;
    if(!empty.hidden){
      const none=onlySaved&&!favorites.size;
      empty.querySelector('p').textContent=none?label('Save a lesson to practice it later.','点作品封面上的收藏图标，留到下次练。'):
        onlySaved&&!filters?label('No saved lessons are available.','暂无可用的收藏作品。'):label('No matching lessons.','暂时没有符合条件的作品。');
      const btn=empty.querySelector('button');
      btn.textContent=filters?label('Clear filters','清除筛选'):label('Explore lessons','浏览作品');
      btn.onclick=()=>{if(!filters)onlySaved=false;clear()};
    }
    $('morePosts').hidden=loading||!cursor||!!failed;
    const tags=topTags([...rows.filter(i=>!i.study),...studies],chinese());
    $('tagBar').replaceChildren(...tags.map(({tag:word})=>tag(word)));
    $('lastPlayed').hidden=!lastPlayed.length;
    $('historyList').replaceChildren(...lastPlayed.map(item=>{
      const b=action('recentItem',()=>openItem(item));b.append(icon('play'),el('span','',item.title),el('span','',item.bpm+' BPM'));return b;
    }));
  }
  async function search(value,append=false){
    const api=getFeed();if(!api)return;
    const rev=++revision;
    if(!append){
      term=value.trim();query.value=term;rows=[];cursor=null;
      if(onlySaved)savedQueue=[...favorites].reverse();
    }
    loading=true;failed='';ready=true;draw();
    try{
      if(onlySaved){
        const group=savedQueue.slice(0,12);
        const items=await Promise.all(group.map(id=>store.get(id)||api.lookup(id)));
        if(rev!==revision)return;
        savedQueue.splice(0,group.length);cursor=savedQueue.length>0;
        rows.push(...items.filter(Boolean));
      }else{
        const data=await api.list(term,cursor);
        if(rev!==revision)return;
        cursor=data.more;
        const known=new Set(rows.map(i=>i.id));
        rows.push(...data.items.filter(i=>!known.has(i.id)));
      }
    }catch(err){if(rev===revision)failed=explain(err)}
    finally{if(rev===revision){loading=false;draw()}}
  }
  function clear(){tempo.value=tone.value='';sort.value='recent';video=false;search('')}
  for(const control of [tempo,tone,sort])control.onchange=draw;
  $('withClip').onclick=()=>{video=!video;draw()};
  $('findForm').onsubmit=e=>{e.preventDefault();search(query.value)};
  query.oninput=()=>{if(!query.value&&term)search('')};
  $('morePosts').onclick=()=>search(term,true);
  $('resetFilter').onclick=clear;
  $('bookmarks').onclick=()=>{if(!onlySaved){onlySaved=true;clear()}};
  $('allLessons').onclick=()=>{if(onlySaved){onlySaved=false;clear()}};
  return {
    enter(resume=false,saved=false){
      if(!painted){headerArt($('waveArt'));painted=true}
      if(saved){onlySaved=true;clear();return}
      if(resume&&ready){draw();window.scrollTo(0,position)}
      else search(term);
    },
    leave(){meter.stop();if(loading){revision++;loading=false;ready=false}},
    reset(uid){
      revision++;ready=false;loading=false;rows=[];lastPlayed=[];position=0;savedQueue=[];
      feed.replaceChildren();$('historyList').replaceChildren();$('tagBar').replaceChildren();$('resultInfo').replaceChildren();
      key=uid?savedKey(uid):'';favorites=savedIds(key&&pref(key),studies);
      video=onlySaved=false;term=query.value=tempo.value=tone.value='';sort.value='recent';failed='';cursor=null;
      meter.stop();meter.tempo(85);
    },
    played(item){lastPlayed=[item,...lastPlayed.filter(i=>i.id!==item.id)].slice(0,4)},
    removed(id){
      rows=rows.filter(i=>i.id!==id);
      lastPlayed=lastPlayed.filter(i=>i.id!==id);
      ready=false;
    },
    draw,stop:meter.stop
  };
}
