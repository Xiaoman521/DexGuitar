// Run like preview.cjs, with Playwright and an offline dual-hand HTML lesson.
const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
const assert=require('node:assert/strict');

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,
    args:['--enable-unsafe-swiftshader','--mute-audio']});
  try{
    const page=await browser.newPage({viewport:{width:1440,height:900},offline:true});
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    await page.goto(pathToFileURL(path.resolve(process.argv[2]||'out/Driftwood.html')).href);
    await page.waitForFunction(()=>document.querySelector('#stage canvas')&&document.querySelector('#rigLoading').hidden);
    const auto=page.locator('#autoCam');
    const selected=()=>page.locator('#views button.on').getAttribute('data-view');
    assert.equal(await auto.getAttribute('aria-pressed'),'false');
    assert.equal(await selected(),'0');
    // Inspect the actual projection and world matrices used to render the lesson,
    // including seeks out of order, slide endpoints and changes of position.
    await page.evaluate(()=>{
      const proto=THREE.PerspectiveCamera.prototype;
      const update=proto.updateMatrixWorld;
      proto.updateMatrixWorld=function(...args){
        const result=update.apply(this,args);
        window.cameraPose=JSON.stringify([this.projectionMatrix.elements,this.matrixWorld.elements]);
        return result;
      };
    });
    const positions=()=>page.evaluate(()=>{
      const poses=new Set();
      const step=Math.max(1,Math.ceil(events.length/25));
      for(const t of [0,...events.filter((_,i)=>i%step===0).map(e=>e.t),duration,duration*.6,.1,0]){
        seek(t);poses.add(window.cameraPose);
      }
      return [...poses];
    });
    for(const width of [1440,390]){
      await page.setViewportSize({width,height:900});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      for(const view of [0,1,2,3,4]){
        await page.locator('#views button').nth(view).evaluate(el=>el.click());
        const poses=await positions();
        assert.ok(poses[0]);
        assert.equal(poses.length,1,'Camera moved during playback in view '+view+' at width '+width);
      }
    }
    await auto.evaluate(b=>b.click());
    assert.equal(await auto.getAttribute('aria-pressed'),'true');
    assert.ok((await positions()).length>1);
    await page.locator('#stage canvas').evaluate(el=>el.dispatchEvent(new WheelEvent('wheel',{deltaY:-70})));
    assert.equal(await auto.getAttribute('aria-pressed'),'false');
    assert.equal((await positions()).length,1);
    await page.locator('#reset').evaluate(el=>el.click());
    assert.equal(await selected(),'0');
    assert.deepEqual(errors,[]);
    console.log('Stable lesson views, seeks, auto cuts, zoom and reset passed');
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
