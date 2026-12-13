// Run with the local Auth and Firestore emulators and the browser-only Studio.
const assert=require('node:assert/strict');
const fs=require('node:fs');
const {randomUUID}=require('node:crypto');
const {chromium}=require('playwright');
const root='http://127.0.0.1:'+(process.env.DG_TEST_PORT||8766);
const project='demo-dexguitar';
const authHost='http://127.0.0.1:9099';
const admin=async(url,body,method='POST')=>{
  const res=await fetch(url,{method,headers:{Authorization:'Bearer owner','Content-Type':'application/json'},body:JSON.stringify(body)});
  assert.ok(res.ok,await res.text());
};
(async()=>{
  const config=await (await fetch(root+'/config.json')).json();
  assert.ok(config.emulators&&config.projectId===project);
  const {initializeApp}=await import('firebase/app');
  const {initializeAuth,connectAuthEmulator,createUserWithEmailAndPassword,deleteUser}=await import('firebase/auth');
  const {getFirestore,connectFirestoreEmulator,doc,collection,getDoc,setDoc,serverTimestamp}=await import('firebase/firestore/lite');
  const {community}=await import('../studio/community.js');
  const {record}=await import('../studio/data.js');
  async function signup(name){
    const app=initializeApp(config,randomUUID()),auth=initializeAuth(app),db=getFirestore(app);
    connectAuthEmulator(auth,authHost,{disableWarnings:true});
    connectFirestoreEmulator(db,'127.0.0.1',8787);
    const password=randomUUID(),email=name+'-'+randomUUID().slice(0,6)+'@example.com';
    const {user}=await createUserWithEmailAndPassword(auth,email,password);
    return {user,password,email,db,api:community(db,user.uid)};
  }
  const author=await signup('studio'),mod=await signup('reviewer');
  const role='http://127.0.0.1:8787/v1/projects/'+project+'/databases/(default)/documents/reviewers/'+mod.user.uid;
  await admin(authHost+'/identitytoolkit.googleapis.com/v1/projects/'+project+'/accounts:update',
    {localId:mod.user.uid,emailVerified:true});
  await mod.user.reload();await mod.user.getIdToken(true);
  await admin(role,{fields:{enabled:{booleanValue:true}}},'PATCH');
  const created=[];
  async function submit(name,title,state){
    const lesson=JSON.parse(fs.readFileSync('studio/studies/'+name+'.json'));
    lesson.score={title:lesson.lesson.title,tone:lesson.lesson.tone,bpm:lesson.lesson.bpm,instrument:lesson.lesson.instrument,
      notes:lesson.lesson.events.map(e=>({time:e.time,duration:e.end-e.onset,string:e.string,fret:e.fret}))};
    const ref=doc(collection(author.db,'users',author.user.uid,'lessons'));
    await setDoc(ref,record(lesson,serverTimestamp()));created.push(ref);
    await author.api.submit(ref.id,lesson,{title,alias:'River',tags:['Guitar']});
    if(state!=='pending'){
      let entry,cursor;
      do{
        const next=await mod.api.queue(cursor);
        entry=next.items.find(r=>r.id===ref.id);cursor=next.more;
      }while(!entry&&cursor);
      await mod.api.decide(entry,state==='approved','请把标题中的曲名和演奏段落写清楚。');
    }
    return ref;
  }
  const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,args:['--enable-unsafe-swiftshader','--mute-audio']});
  const page=await browser.newPage({viewport:{width:1280,height:860}});
  const work=fs.mkdtempSync('out/account-');
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(12000);
  const ready=()=>page.waitForSelector('#submissionList[aria-busy=false] .postName');
  const row=state=>page.locator('.mySubmission[data-state="'+state+'"]').first();
  const filter=state=>page.click('#submissionFilters [data-state="'+state+'"]');
  try{
    const pending=await submit('driftwood','Driftwood · 指弹前奏','pending');
    const live=await submit('afterglow','Afterglow · Intro','approved');
    const returned=await submit('open-skies','Open Skies','rejected');
    await author.api.consent(pending.id,true);
    await page.goto(root);
    await page.selectOption('#language','zh');
    await page.fill('#email',author.email);await page.fill('#password',author.password);
    await page.click('#authSubmit');await page.click('#myAccount');await ready();
    assert.deepEqual(await page.locator('#submissionFilters span').allTextContents(),['3','1','1','1']);
    assert.match(await row('rejected').innerText(),/演奏段落/);
    await page.reload();await ready();
    assert.equal(new URL(page.url()).hash,'#account');
    for(const lang of ['en','zh']){
      await page.selectOption('#language',lang);
      for(const width of [320,390,430,741,950,1280]){
        await page.setViewportSize({width,height:860});
        await page.evaluate(()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(()=>done()))));
        await page.screenshot({path:work+'/'+lang+width+'.png'});
        assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),lang+' '+width+' overflow');
        assert.ok(await page.evaluate(()=>{
          const [heading,refresh,submit]=['mineTitle','refreshSubmissions','newSubmission'].map(id=>document.getElementById(id).getBoundingClientRect());
          return heading.right<=refresh.left&&refresh.right<=submit.left;
        }),lang+' '+width+' overlapping actions');
      }
    }
    await filter('pending');
    await row('pending').locator('.removePost').click();await page.click('#keepSubmission');
    assert.equal((await author.api.status(pending.id)).state,'pending');
    await row('pending').locator('.removePost').click();await page.click('#confirmRemoval');
    await page.waitForSelector('#noSubmissions');
    assert.deepEqual(await author.api.status(pending.id),{state:'private',reason:'',granted:true});
    assert.ok((await getDoc(pending)).exists());
    await filter('approved');
    await page.context().grantPermissions(['clipboard-read','clipboard-write'],{origin:root});
    await row('approved').locator('.postActions .text').click();
    await page.waitForFunction(()=>document.getElementById('submissionNotice').textContent.includes('复制'));
    assert.equal(await page.evaluate(()=>navigator.clipboard.readText()),root+'/#learn/'+live.id);
    await row('approved').locator('.postName').click();await page.waitForSelector('#viewer');
    assert.match(await page.textContent('#back'),/个人中心/);
    await page.click('#back');await ready();
    assert.equal(await page.getAttribute('[data-state=approved][aria-pressed]','aria-pressed'),'true');
    await row('approved').locator('.removePost').click();await page.click('#confirmRemoval');
    await page.waitForSelector('#noSubmissions');
    assert.equal(await author.api.lookup(live.id),null);
    assert.ok((await getDoc(live)).exists());
    await filter('rejected');
    await row('rejected').locator('.postActions .text').click();await page.waitForSelector('#publishForm');
    await page.fill('#publicName','Open Skies · Verse');await page.fill('#alias','River');
    await page.uncheck('#shareOriginal');await page.check('#agreeShare');await page.click('#publishAction');
    await page.waitForSelector('#pendingPost');
    assert.equal((await author.api.status(returned.id)).state,'pending');
    await page.click('#publish [data-dismiss]');await page.click('#back');await ready();
    assert.equal(await page.getAttribute('[data-state=pending][aria-pressed]','aria-pressed'),'true');
    assert.match(await row('pending').textContent(),/Verse/);
    await page.click('#accountBookmarks');await page.waitForSelector('#bookmarks[aria-pressed=true]');
    await page.click('#myAccount');await ready();
    await page.click('#accountLibrary');await page.waitForSelector('#lessons .item');
    await page.click('#myAccount');await ready();
    await page.click('#newSubmission');await page.waitForSelector('#shareChoices .shareChoice');
    await page.click('#selectShare [data-dismiss]');
    // Review wins the race while the author is reading the confirmation.
    await row('pending').locator('.removePost').click();
    const updated=(await mod.api.queue()).items.find(entry=>entry.id===returned.id);
    await mod.api.decide(updated,true);
    await page.click('#confirmRemoval');
    await page.waitForSelector('.mySubmission[data-state=approved]');
    assert.match(await page.textContent('#submissionNotice'),/已变更/);
    assert.equal((await author.api.status(returned.id)).state,'approved');
    await row('approved').locator('.removePost').click();await page.click('#confirmRemoval');
    await page.waitForSelector('#noSubmissions');
    assert.match(await page.textContent('#emptyMineTitle'),/还没有投稿/);
    await page.screenshot({path:work+'/empty.png'});
    await page.click('#signOut');await page.waitForSelector('#welcome');
    assert.equal(await page.textContent('#profileEmail'),'');
    assert.equal(await page.locator('.mySubmission').count(),0);
    assert.deepEqual(errors,[]);
    console.log('PASS: account, filters, withdrawal, unpublishing, resubmission, shortcuts and sign-out',work);
  }catch(err){
    await page.screenshot({path:work+'/error.png',fullPage:true});
    console.error(work,errors,await page.locator('#notice,#authStatus,#submissionNotice,#publishState').allTextContents());
    throw err;
  }finally{
    await browser.close();
    for(const ref of created)await author.api.remove(ref.id,true);
    await admin(role,undefined,'DELETE');
    await deleteUser(author.user);await deleteUser(mod.user);
  }
})().catch(err=>{console.error(err);process.exitCode=1});
