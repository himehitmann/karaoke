"use strict";
// CHROMIUM=/usr/bin/chromium node tools/voix48.cjs
// HIME_OFFLINE=1 also allows checking the standalone build without a server.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const root=fs.realpathSync(path.join(__dirname,".."));
const origin="http://127.0.0.1:8467";
const entry=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";

async function check(browser,width,height){
  const touch=width<500;
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,
    reducedMotion:"reduce",serviceWorkers:"block",permissions:[]});
  const p=await context.newPage(),errors=[];
  p.setDefaultTimeout(15000);
  p.on("pageerror",error=>errors.push(error.message));
  const click=selector=>touch?p.tap(selector):p.click(selector);
  const pressed=selector=>p.getAttribute(selector,"aria-pressed");
  try{
    await context.route("**/*",route=>{
      const url=new URL(route.request().url());
      if(url.origin!==origin||route.request().method()!=="GET")return route.abort();
      if(process.env.HIME_OFFLINE&&url.pathname!=="/"+entry)return route.abort();
      const file=path.join(root,decodeURIComponent(url.pathname));
      if(!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep)||
         !fs.statSync(file).isFile())return route.abort();
      return route.fulfill({path:file})
    });
    const response=await p.goto(origin+"/"+entry);
    assert.ok(response.ok()&&(await response.body()).equals(fs.readFileSync(path.join(root,entry))));
    await p.evaluate(()=>studioReady);
    await click("#startProject");
    const [chooser]=await Promise.all([p.waitForEvent("filechooser"),click("#emptyPrompt")]);
    await chooser.setFiles(path.join(root,"exemples/chant/alto.wav"));
    await p.waitForFunction(()=>!!selected()&&!importing&&lineup.duration>0);
    const original=await p.evaluate(()=>selected().fileId);
    const state=()=>p.evaluate(()=>[playbackFileId(selected()),lineup.speed,lineup.outputDuration]);
    assert.deepEqual(await state(),[original,1,8]);

    // Buttons must already be reachable before any scrolling or disclosure.
    const accessible=async(...ids)=>{
      for(const id of ids){
        const reachable=await p.evaluate(id=>{
          const button=$(id),r=button.getBoundingClientRect();
          return r.width>0&&r.height>0&&r.x>=0&&r.y>=0&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1&&
            button.contains(document.elementFromPoint(r.x+r.width/2,r.y+r.height/2))
        },id);
        assert.ok(reachable,id+" masqué à "+width+" px")
      }
    };
    const visible=async()=>{
      assert.equal(await p.isVisible("#playbackSpeed"),false);
      assert.match(await p.innerText("#quickDeep"),/Deep/i);
      assert.match(await p.innerText("#speedNight"),/Nightcore/i);
      await accessible("quickDeep","speedNight","speedSlow","speedNormal","speedToggle")
    };
    const openDeep=async()=>{
      await click("#quickDeep");
      await p.locator("#voiceDialog").waitFor();
      assert.equal(await p.locator("dialog[open],#demo,#openVoice,#openNarration").count(),0);
      assert.ok(await p.isVisible("#mediaLibrary #voiceTone"));
      assert.equal(await p.inputValue("#voiceMode"),"studio");
      assert.ok(await p.isVisible("#studioVoiceSettings"));
      assert.equal(await pressed('[data-voice-preset="deep"]'),"true");
      assert.equal(await p.inputValue("#voiceDepth"),"4");
      assert.equal(await p.inputValue("#voiceWarmth"),"40");
      assert.ok(await p.isEnabled("#voiceApply"));
      await accessible("voiceApply")
    };
    await visible();
    await openDeep();
    await click("#voiceReplace");
    assert.equal(await p.inputValue("#voiceMode"),"clone");
    assert.ok(await p.isVisible("#mediaLibrary #refPick"));
    assert.ok(!await p.isVisible("dialog[open]"));
    await click("#voiceTone");
    assert.equal(await p.inputValue("#voiceFocus"),"vocal");
    await click("#voiceListenWet");
    await p.waitForFunction(()=>voiceAudition?.source?.buffer||!voiceAudition);
    assert.ok(await p.evaluate(()=>voiceAudition?.mode==="wet"),await p.textContent("#voiceStatus"));
    // Changing the scope while listening must regenerate the excerpt.
    await p.selectOption("#voiceFocus","full");
    await p.waitForFunction(()=>voiceAudition?.source?.buffer&&voicePreviewCache?.settings.focus==="full");
    assert.deepEqual(await state(),[original,1,8]);
    await click("#voiceApply");
    await p.waitForFunction(()=>!voiceJob);
    const processed=await p.evaluate(()=>selected().voice?.fileId);
    assert.ok(processed&&processed!==original,await p.textContent("#voiceStatus"));
    assert.deepEqual(await state(),[processed,1,8]);
    // Decode the actual WAV from the worker. Metadata alone can mask silent
    // or truncated renders and a no-op copy of the input.
    const sample=await p.evaluate(async()=>{
      const tr=selected();
      const dry=await decodeBlob(files.get(tr.fileId),48000);
      const wet=await decodeBlob(files.get(tr.voice.fileId),48000);
      const a=dry.getChannelData(0),b=wet.getChannelData(0);
      const mix=await mixer(lineup)(0,b.length);
      let level=0,difference=0;
      for(let i=0;i<b.length;i++){level+=b[i]**2;difference+=(b[i]-a[i])**2}
      return {duration:wet.duration,level:level/b.length,difference:difference/b.length,
        exported:b.every((value,i)=>value===mix[i])}
    });
    assert.equal(sample.duration,8);
    assert.ok(sample.level>1e-6&&sample.difference>1e-6);
    assert.ok(sample.exported,"Le mix audio de l’export doit utiliser le WAV Deep");
    if(await p.isVisible("#switchPane"))await click("#switchPane");
    await visible();
    await click("#speedNight");
    assert.equal(await pressed("#speedNight"),"true");
    assert.deepEqual(await state(),[processed,1.25,6.4]);
    await visible();
    await click("#homeButton");
    await p.locator("[data-open-project]").waitFor();
    await p.reload();
    await p.evaluate(()=>studioReady);
    await click("[data-open-project]");
    await p.waitForFunction(()=>!loading&&!!selected()&&$("homeHub").hidden);
    assert.equal(await pressed("#speedNight"),"true");
    assert.deepEqual(await state(),[processed,1.25,6.4]);
    await openDeep();
    assert.equal(await p.inputValue("#voiceFocus"),"full");
    await accessible("voiceReset");
    await click("#voiceReset");
    await p.waitForFunction(()=>!voiceJob);
    assert.deepEqual(await state(),[original,1.25,6.4]);
    if(await p.isVisible("#switchPane"))await click("#switchPane");
    await click("#speedSlow");
    assert.deepEqual(await state(),[original,.85,8/.85]);
    await click("#speedNormal");
    assert.deepEqual(await state(),[original,1,8]);
    await click("#speedToggle");
    assert.ok(await p.isVisible("#playbackSpeed"));
    if(touch)await click("#speedToggle");
    else{
      await p.focus("#playbackSpeed");
      await p.keyboard.press("Escape");
      assert.equal(await p.evaluate(()=>document.activeElement.id),"speedToggle")
    }
    await visible();
    assert.deepEqual(errors,[]);
    console.log(width+" px · Deep 8 s, Nightcore 6,4 s, réouverture et retour à l’original OK")
  }finally{await context.close()}
}

(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    for(const [w,h] of [[1440,900],[390,844],[320,680]])await check(browser,w,h)
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
