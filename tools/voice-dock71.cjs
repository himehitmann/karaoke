"use strict";
// Playwright. Local fixtures with a simulated synthesizer. No microphone or model download.
const {chromium}=require("playwright"),fs=require("fs"),path=require('path'),assert=require('node:assert/strict');
(async()=>{
 const root=path.resolve(__dirname,".."), home='http://127.0.0.1:8517/';
 const b=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
 try{
  const c=await b.newContext({viewport:{width:1440,height:910},reducedMotion:"reduce",serviceWorkers:"block"}),p=await c.newPage();
  let requests=[],errors=[];
  p.setDefaultTimeout(20000);
  await c.route("**/*",route=>{
   const url=route.request().url();
   if(!url.startsWith(home))return route.abort();
   const name=new URL(url).pathname.slice(1)||'index.html',f=path.resolve(root,name);
   if(name.startsWith("voice-api/")||name.startsWith("tts-"))requests.push(name);
   if(name==="voice-api/info")return route.fulfill({json:{service:'hime-voice-1',native:true,formats:['wav','mp3']}});
   if(name==="tts-worker.js")return route.fulfill({contentType:'application/javascript',body:'onmessage = e => postMessage({pcm:Float32Array.from({length:24000},(_,i)=>.2*Math.sin(i/9))});'});
   assert.ok(f.startsWith(root+path.sep));
   return fs.existsSync(f)?route.fulfill({path:f}):route.fulfill({status:404});
  });
  p.on('pageerror',e=>{errors.push(e.message);console.log(String(e.stack).slice(0,272))});
  await p.goto(home);await p.evaluate(()=>studioReady);await p.click('#startProject');
  assert.equal(await p.locator('#demo,#openVoice,#openNarration,dialog[open]').count(),0);
  const el=id=>p.locator('[data-n="'+id+'"]'),tab=id=>p.locator('[data-tab="'+id+'"]').click();
  async function dimensions(){
    return p.evaluate(()=>{
      const node=$("narrationDialog"),box=node.getBoundingClientRect();
      const bounds=Array.from(node.querySelectorAll("*")).filter(x=>x.offsetWidth>0&&x.getBoundingClientRect().right>box.right+1);
      const gen=node.querySelector('[data-n="speak"]').getBoundingClientRect();
      return {page:innerWidth,width:node.clientWidth,scrollWidth:node.scrollWidth,top:Math.round(box.y),height:Math.round(box.height),action:Math.round(gen.bottom),off:bounds.slice(0,4).map(n=>n.dataset.n||n.tagName)}
    })
  }
  await el("text").waitFor({state:"visible"});
  console.log("initial",JSON.stringify(await dimensions()),requests,await p.evaluate(()=>[typeof project.settings.narration,saveVersion]));
  assert.equal(requests.length,0);assert.ok(await el('text').isVisible());
  await el("text").fill("Voilà le premier essai.");
  await p.waitForFunction(()=>!document.querySelector('[data-n="useNative"]').hidden);
  assert.deepEqual(requests,['voice-api/info']);
  await p.evaluate(()=>{window.refreshNarrationDock();window.focusNarrationDock()});
  assert.ok((await dimensions()).action<910);
  const run=async id=>{await el(id).click();await el("busy").waitFor({state:"hidden"});console.log(id,await el("notice").innerText())};
  await run("speak");await run("insert");
  await tab("profiles");await tab("stems");await run("mix");await tab("say");
  await tab("profiles");
  await p.evaluate(()=>{
    const input=document.querySelector('[data-n="files"]');
    const data=new DataTransfer();
    const pcm=Float32Array.from({length:24000*5},(_,i)=>(i%24000<1400?0:Math.sin(i*.05)*(.2+.06*Math.sin(i/540))));
    data.items.add(new File([sampleWav(pcm,24000)],"profil.wav",{type:"audio/wav"}));
    input.files=data.files;input.dispatchEvent(new Event('change',{bubbles:true}))
  });
  await el("consent").check();await run("save");
  assert.equal(await el("library").locator("audio").count(),1);
  await tab("say");assert.ok(await el("speak").isDisabled());
  assert.equal(await p.locator("#refChoice").inputValue(),await el("profile").inputValue());
  await el("authorized").check();assert.ok(await el("speak").isEnabled());
  await p.evaluate(()=>window.refreshNarrationDock());assert.ok(await el("authorized").isChecked());
  await p.evaluate(()=>{window.leaveNarrationDock();window.refreshNarrationDock();window.focusNarrationDock()});
  assert.ok(!await el("authorized").isChecked());
  await tab("profiles");p.once('dialog',d=>d.accept());await el("library").getByText("Supprimer").click();
  assert.equal(await el("library").locator("audio").count(),0);
  await tab("say");assert.ok(await el("speak").isEnabled());
  await p.evaluate(async()=>{
    await installProject(await readProject(await (await fetch("./exemples/Les-heures-bleues.hime")).blob()));
    window.refreshNarrationDock()
  });
  assert.equal(await el("text").inputValue(),"");
  assert.equal(await el("source").locator("option").count(),3);
  assert.ok(await el("result").isHidden());
  await p.evaluate(()=>window.focusNarrationDock());await el("text").fill("Voilà le premier essai.");
  for(const w of [1440,1120,900,740,390,320]){
   await p.setViewportSize({width:w,height:820});
   await p.evaluate(()=>showVoiceDock());
   for(const name of ["say","profiles","stems"]){
    await tab(name);
    let known=await dimensions();
    assert.ok(known.width>0);assert.equal(known.width,known.scrollWidth,name+" at "+w);
   }
  }
  await p.evaluate(()=>{window.leaveNarrationDock();window.refreshNarrationDock();window.focusNarrationDock()});
  assert.equal(await el("text").inputValue(),"Voilà le premier essai.");
  assert.equal(await p.evaluate(()=>document.activeElement.id),"talkScript");
  assert.deepEqual(errors,[]);
  console.log('OK',requests);
 }finally{await b.close()}
})()
