// Run with the local Firebase emulators, tools/studio.py --browser-only --emulators,
// Playwright and a synthetic MP4 of at least 66 s and over 2 MiB. No model/API call.
const fs=require('node:fs');
const path=require('node:path');
const assert=require('node:assert/strict');
const {execFile}=require('node:child_process');
const run=require('node:util').promisify(execFile);
const {randomUUID}=require('node:crypto');
const {chromium}=require('playwright');
const root='http://127.0.0.1:'+(process.env.DG_TEST_PORT||'8766');
const home=process.env.DG_HOME;
const skill=home?path.join(home,'.agents/skills/dexguitar'):path.resolve('skills/dexguitar');
const work=fs.mkdtempSync(path.resolve('out/handoff-'));
const source=fs.readFileSync(process.argv[2]);
const multi=process.argv.includes('--multi');
const late=process.argv.includes('--late-backing');
const backing=late||process.argv.includes('--backing');
const reload=process.argv.includes('--reload');
const lang=multi?'en':'zh';
const studio=async(...args)=>{
  const {stdout}=await run(process.env.PYTHON||'python3',[path.join(skill,'scripts/studio.py'),...args],
    {cwd:work,env:home?{...process.env,HOME:home}:process.env,timeout:60000});
  return stdout;
};
(async()=>{
  assert.ok((await (await fetch(root+'/config.json')).json()).emulators);
  const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,
    args:['--enable-unsafe-swiftshader','--mute-audio']});
  const page=await browser.newPage({viewport:{width:1250,height:920}});
  let commits=0;
  let steps;
  const assets=[];
  page.on('dialog',dialog=>dialog.type()==='beforeunload'?dialog.accept():dialog.dismiss());
  const errors=[];
  page.setDefaultTimeout(15000);
  page.on('pageerror',err=>errors.push(err.message));
  page.on('request',request=>{
    if(request.url().includes('/player/'))assets.push(new URL(request.url()).pathname);
    if(request.url().includes(':commit')){
      commits++;
      assert.doesNotMatch(request.postData(),/source\.mp4|private-take|--connect|data:video|data:audio|dg-backing/);
    }
  });
  try{
    const gate=Promise.withResolvers();
    let workers=0;
    await page.route('**/separation/backing-worker.js*',async route=>{
      workers++;
      if(late)await gate.promise;
      await route.continue();
    });
    if(process.env.DG_MODEL){
      const {parts}=await import('../studio/separation-model.js');
      const weights=fs.readFileSync(process.env.DG_MODEL);
      await page.route('**/runtime/track-*.bin',route=>{
        const part=parts.find(p=>route.request().url().endsWith('/'+p.path));
        return route.fulfill({body:weights.subarray(part.offset,part.offset+part.length)});
      });
    }
    await page.addInitScript(({language,dropReply})=>{
      if(window===top)localStorage.setItem('dexguitar-language',language);
      if(window===top&&dropReply){
        const fetch=window.fetch;
        window.fetch=async(...args)=>{
          const response=await fetch(...args);
          if(!globalThis.interrupted&&String(args[0]).endsWith('/v2/chunk')){
            globalThis.interrupted=true;
            throw new TypeError('Simulate loss of a chunk acknowledgement');
          }
          return response;
        };
      }
      addEventListener('message',e=>{
        if(e.data?.type==='dg-video')globalThis.reference=[e.data.offset,e.data.file.size];
        if(e.data?.type==='dg-video'||e.data?.type==='dg-backing'){
          globalThis.backing=e.data.backing?.blob?.size;
          globalThis.stemBytes=e.data.backing?.guitar?.size;
        }
      });
    },{language:lang,dropReply:multi});
    await page.goto(root);
    await page.click('#switch');
    await page.fill('#email',randomUUID()+'@example.com');
    await page.fill('#password',randomUUID());
    await page.click('#authSubmit');
    await page.waitForSelector('#movieZone');
    assert.ok(await page.isDisabled('#videoStart'));
    await page.setInputFiles('#movieFile',{name:'private-take.mp4',mimeType:'video/mp4',buffer:source});
    await page.waitForSelector('#sectionStart');
    assert.ok(await page.isEnabled('#videoStart'));
    if(backing&&!late){
      // Choosing the video starts extraction without a second click.
      await page.waitForSelector('#backingControls',{timeout:900000});
      await page.fill('#bandTempo','91');
      await page.fill('#bandOffset','125');
      await page.click('#justBand');
    }
    await page.fill('#sectionStart',multi?'5':'15');
    if(multi){
      await page.selectOption('#sectionMode','units');
      await page.selectOption('#sectionCount','2');
    }else await page.fill('#sectionLength','6');
    await page.click('#videoStart');
    await page.waitForSelector('#agentSource');
    await page.click('#toggleSetup');
    assert.ok(await page.isHidden('#agentSource'));
    await page.click('#toggleSetup');
    const draft=await page.getAttribute('#launch','href');
    assert.ok(draft.startsWith('codex://threads/new?prompt='));
    const prompt=new URL(draft).searchParams.get('prompt');
    assert.doesNotMatch(prompt,/private-take|blob:|data:video/);
    assert.match(prompt,multi?/5–35, 35–65/:/15 秒至第 21 秒/);
    const job=prompt.match(/--connect ([a-f0-9]{32})/)[1];
    const build=await page.evaluate(()=>document.querySelector('meta[name="studio-build"]')?.content);
    async function refresh(selector){
      await page.reload({waitUntil:'commit'});
      await page.waitForSelector(selector);
      assert.equal(await page.evaluate(()=>document.querySelector('meta[name="studio-build"]')?.content),build);
      assert.equal(await page.inputValue('#sectionStart'),multi?'5':'15');
      assert.equal(await page.evaluate(()=>JSON.parse(sessionStorage['dg-studio-resume']).task.job),job);
      if(backing&&!late)assert.equal(await page.inputValue('#bandTempo'),'91');
      assert.equal(commits,0);
    }
    await page.locator('#agent').screenshot({path:work+'/draft.png'});
    await page.evaluate(()=>{
      const label=document.getElementById('jobLabel');
      globalThis.steps=[];
      new MutationObserver(()=>steps.push(label.textContent)).observe(label,{childList:true});
      document.getElementById('launch').addEventListener('click',event=>event.preventDefault());
    });
    await page.click('#launch');
    await page.waitForSelector('#jobProgress');
    const connecting=studio('--connect',job);
    await page.waitForSelector('#jobSteps li:nth-child(2)[aria-current]');
    const received=(await connecting).match(/Video received: (.+)/)[1];
    assert.deepEqual(fs.readFileSync(received),source);
    if(multi)assert.equal(await page.evaluate(()=>globalThis.interrupted),true);
    if(reload){
      steps=await page.evaluate(()=>steps);
      await refresh('#jobSteps li:nth-child(2)[aria-current]');
    }
    assert.equal(commits,0);
    await page.locator('#agent').screenshot({path:work+'/progress.png'});
    const score=JSON.parse(fs.readFileSync(path.join(skill,'assets/demo.json')));
    score.inspection={duration:multi?30:6};
    fs.writeFileSync(work+'/notes.json',JSON.stringify(score));
    const render=async n=>studio('notes.json','--out','p'+n+'.dglesson','--diagnostics','--job',job,'--section',String(n));
    await render(1);
    await page.waitForSelector('#jobSteps li:nth-child(3)[aria-current]');
    if(multi){
      await studio('--job',job,'--stage','transcribing','--section','2');
      await page.waitForFunction(()=>document.querySelector('#jobLabel').textContent.startsWith('2 / 2'));
      await render(2);
    }
    const deliver=multi?['--combine','p1.dglesson','p2.dglesson','--duration-ms','60000','--out','song.dglesson']:['--deliver','p1.dglesson'];
    const result=await studio(...deliver,'--html','lesson.html','--language',lang,'--job',job);
    assert.match(result,/Lesson ready for Studio/);
    await page.waitForSelector('#acceptResult');
    if(reload)await refresh('#acceptResult');
    assert.equal(fs.existsSync(received),false);
    assert.equal(commits,0);
    await page.locator('#agent').screenshot({path:work+'/ready.png'});
    await page.click('#acceptResult');
    await page.waitForSelector('#viewer');
    await page.waitForFunction(()=>/模拟器|emulator/i.test(document.querySelector('#syncState').textContent));
    assert.equal(commits,1);
    if(reload)assert.equal(await page.evaluate(()=>sessionStorage.getItem('dg-studio-resume')),null);
    if(build){
      assert.ok(assets.some(asset=>asset.endsWith('/performance.html')));
      assert.ok(assets.every(asset=>asset.startsWith('/versions/'+build+'/player/')));
    }
    const frame=page.frameLocator('#lesson');
    await frame.locator('#stage canvas').first().waitFor();
    const reference=await frame.locator('body').evaluate(async()=>{
      for(let i=0;i<100&&!globalThis.reference;i++)await new Promise(resolve=>setTimeout(resolve,50));
      return globalThis.reference;
    });
    assert.deepEqual(reference,[multi?5:15,source.length]);
    if(backing){
      if(late){
        assert.equal(await frame.locator('#recording option[value="backing"]').evaluate(o=>o.disabled),true);
        assert.ok(await page.isDisabled('#viewerBacking'));
        assert.ok(await page.isDisabled('#downloadLesson'));
        gate.resolve();
        await frame.locator('#recording option[value="backing"]:enabled').waitFor({state:'attached',timeout:900000});
        assert.equal(await page.evaluate(()=>sessionStorage.getItem('dg-studio-resume')),null);
      }
      assert.equal(workers,1);
      assert.ok(await page.isHidden('#viewerBacking'));
      const bytes=44+44100*4*(multi?60:6);
      assert.equal(await frame.locator('body').evaluate(()=>globalThis.backing),bytes);
      assert.equal(await frame.locator('body').evaluate(()=>globalThis.stemBytes),bytes);
      assert.equal(await frame.locator('#recording').inputValue(),'backing');
      assert.equal(await frame.locator('#synthMode').getAttribute('aria-pressed'),'false');
      assert.equal(await page.isChecked('#embedGuitar'),false);
      await frame.locator('#synthMode').click();
      for(const track of ['guitar','mix','off','backing']){
        await frame.locator('#recording').selectOption(track);
        assert.equal(await frame.locator('#synthMode').getAttribute('aria-pressed'),'true');
      }
      await frame.locator('#synthMode').click();
      assert.equal(await frame.locator('#recording').inputValue(),'backing');
      assert.equal(await page.isChecked('#embedBacking'),true);
      assert.equal(await page.isVisible('#clipExport'),false);
      async function download(file){
        const save=page.waitForEvent('download');
        await page.click('#downloadLesson');
        await (await save).saveAs(file);
        return fs.readFileSync(file,'utf8');
      }
      const html=await download(work+'/with-band.html');
      await page.uncheck('#embedBacking');
      assert.doesNotMatch(await download(work+'/plain.html'),/data:audio\/wav;base64,UklG/);
      await page.check('#embedBacking');
      const track=JSON.parse(html.match(/<script id="dg-backing"[^>]+>([^<]+)</)[1]);
      assert.equal(Buffer.from(track.audio.split(',')[1],'base64').length,bytes);
      if(!late){
        assert.equal(track.offset,.125-(multi?5:15));
        assert.equal(track.bpm,91);
      }
      assert.equal(track.guitar,undefined);
      assert.doesNotMatch(html,/data:video\/mp4;base64,/);
      const offline=await browser.newPage();
      offline.on('pageerror',err=>errors.push(err.message));
      await offline.goto(require('node:url').pathToFileURL(work+'/with-band.html').href);
      await offline.waitForFunction(()=>document.getElementById('recording').value==='backing');
      assert.equal(await offline.locator('#recording option[value="guitar"]').evaluate(o=>o.disabled),true);
      await offline.click('#play');
      await offline.waitForFunction(()=>window.studyTime>.1);
      await offline.close();
      await page.check('#embedGuitar');
      const withStems=await download(work+'/stems.html');
      assert.doesNotMatch(withStems,/data:video\/mp4;base64,/);
      const both=JSON.parse(withStems.match(/<script id="dg-backing"[^>]+>([^<]+)<\/script>/)[1]);
      assert.equal(Buffer.from(both.guitar.split(',')[1],'base64').length,bytes);
      assert.equal(both.audio,track.audio);
      const practice=await browser.newPage();
      practice.on('pageerror',err=>errors.push(err.message));
      await practice.goto(require('node:url').pathToFileURL(work+'/stems.html').href);
      await practice.click('#synthMode');
      await practice.click('#play');
      for(const name of ['mix','guitar','off','backing']){
        await practice.selectOption('#recording',name);
        await practice.waitForFunction(track=>playing&&voice&&synthOn&&recording.value===track&&
          (track==='off'?!sourceAudio:!sourceAudio.paused&&!sourceAudio.muted),name);
        await practice.click('#synthMode');
        await practice.waitForFunction(track=>playing&&!voice&&!synthOn&&recording.value===track,name);
        await practice.click('#synthMode');
      }
      await practice.close();
    }
    steps??=await page.evaluate(()=>steps);
    assert.ok(steps.some(s=>/[1-9]\d?%/.test(s)));
    assert.deepEqual(errors,[]);
    console.log({work,steps,commits,reference});
  }catch(err){
    console.error({work,errors,ui:await page.locator('#authStatus,#movieStatus,#backingStatus,#agentTitle,#jobLabel,#agentState,#notice,#syncState').allTextContents()});
    await page.screenshot({path:work+'/error.png'});
    throw err;
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
