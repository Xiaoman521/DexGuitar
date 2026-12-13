const {chromium}=require('playwright');
const {pathToFileURL}=require('node:url');
const path=require('node:path');
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.BROWSER_BIN||undefined,
    args:['--enable-unsafe-swiftshader','--use-angle=swiftshader']});
  try {
    const page=await browser.newPage({viewport:{width:1370,height:980}});
    await page.goto(pathToFileURL(path.resolve(process.argv[2]||'out/Driftwood.html')).href);
    await page.waitForSelector('#space canvas',{timeout:10000});
    await page.waitForTimeout(350);
    await page.screenshot({path:'docs/preview.png',fullPage:true});
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
