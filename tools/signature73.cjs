"use strict";
// CHROMIUM=/usr/bin/chromium node tools/signature73.cjs
// Test desktop fit and mobile reachability in an isolated profile, without sending a video.
const {chromium}=require("playwright"),assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const root=path.resolve(__dirname,".."),local="https://hime.test/";
(async()=>{
  const url=process.env.HIME_URL||local;
  const proxy=url!==local&&process.env.HTTPS_PROXY?{server:process.env.HTTPS_PROXY}:undefined;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,proxy});
  try{
    const p=await browser.newPage({viewport:{width:1280,height:720},serviceWorkers:"block"}),errors=[];
    p.setDefaultTimeout(25000);
    p.on("pageerror",e=>errors.push(e.message));
    if(url===local)await p.route("**/*",route=>{
      const u=new URL(route.request().url()),f=path.resolve(root,"."+u.pathname+(u.pathname==="/"?"index.html":""));
      if(u.origin!==new URL(local).origin||!f.startsWith(root+path.sep)||!fs.existsSync(f))return route.abort();
      return route.fulfill({path:f})
    });
    await p.goto(url);await p.evaluate(()=>studioReady);
    await p.click("#startProject");await p.waitForSelector("#homeHub",{state:"hidden"});
    await p.setInputFiles("#emptyImport",path.join(root,"exemples/Styles-Hime.mp4"));
    await p.waitForFunction(()=>project.tracks.length===1&&!loading&&!importing);
    await p.click('[data-panel="signature"]');
    await p.fill("#signText","Hime");
    await p.selectOption("#signStyle","negativeSoft");
    await p.selectOption("#signMotion","softReveal");
    await p.locator("#signSize").press("Home");
    assert.equal(await p.evaluate(()=>project.settings.signSize),5);
    await p.click("#signCard");
    await p.waitForFunction(()=>lineup.card&&!HimeFinal.pending());
    assert.equal(await p.evaluate(()=>lineup.outputDuration===selected().duration),true);
    for(const [width,height] of [[1280,720],[1366,768],[1600,900],[390,844],[320,740]]){
      await p.setViewportSize({width,height});
      await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
      const fit=await p.evaluate(()=>{
        const panel=$("signDetails").getBoundingClientRect(),lib=$("mediaLibrary");
        return {overflow:document.documentElement.scrollWidth-innerWidth,
          left:lib.scrollHeight-lib.clientHeight,bottom:panel.bottom,controls:$("signDetails").scrollWidth-$("signDetails").clientWidth}
      });
      console.log(width,height,fit);
      assert.ok(fit.overflow<=1&&fit.controls<=1);
      if(width>=1280)assert.ok(fit.left<=1&&fit.bottom<=height);
      for(const id of ["quickTrim","quickCrop","signSize","signAlpha","signMotion","signCard","cardAppendRow"])assert.ok(await p.isVisible("#"+id),id)
    }
    await p.setViewportSize({width:1366,height:768});
    await p.click("#talkVoiceTab");await p.fill("#talkScript","Essai");
    await p.click("#trackVoiceTab");assert.ok(await p.isVisible("#voiceTone"));
    await p.click("#talkVoiceTab");assert.equal(await p.inputValue("#talkScript"),"Essai");
    await p.click("#homeButton");await p.locator("#projectHistory .project-open").first().click();
    await p.waitForFunction(()=>!$("workspace").inert&&$("homeHub").hidden&&!HimeFinal.pending());
    await p.click('[data-panel="signature"]');
    assert.deepEqual(await p.evaluate(()=>["signText","signStyle","signSize","signMotion","signWindow"].map(id=>$(id).value)),
      ["Hime","negativeSoft","5","softReveal","card"]);
    await p.click("#openExport");
    for(const id of ["planYT","planTik","planRed","planIG","planName","planText"])assert.ok(await p.isVisible("#"+id),id);
    assert.deepEqual(errors,[]);
    console.log("OK · signature, voix, reprise et préparation de la publication")
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
