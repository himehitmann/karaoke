"use strict";
// CHROMIUM=/usr/bin/chromium node tools/lyrics-rights.cjs
// Test local editing only. Requests to external origins are blocked.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,".."));
const origin="http://127.0.0.1:8467";
const file=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";
async function load(p){
  await p.context().route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||route.request().method()!=="GET")return route.abort();
    if(process.env.HIME_OFFLINE&&url.pathname!=="/"+file)return route.abort();
    const local=path.join(root,decodeURIComponent(url.pathname));
    if(!fs.existsSync(local)||!fs.realpathSync(local).startsWith(root+path.sep)||
       !fs.statSync(local).isFile())return route.abort();
    return route.fulfill({path:local})
  });
  const result=await p.goto(origin+"/"+file+"?essai=etoiles");
  assert.ok(result.ok()&&(await result.body()).equals(fs.readFileSync(path.join(root,file))));
  await p.evaluate(()=>studioReady);
  await p.waitForFunction(()=>selected()?.himeStarter==="sky"&&!importing&&!loading);
  await p.evaluate(async()=>{
    await prepareAssets(lineup);await document.fonts.ready;
    seekTo(.875,false)
  })
}

async function check(browser,width){
  const ctx=await browser.newContext({viewport:{width,height:900},reducedMotion:"reduce",serviceWorkers:"block"});
  const p=await ctx.newPage(),errors=[];
  p.setDefaultTimeout(7500);
  p.on("pageerror",err=>errors.push(err.message));
  const click=selector=>p.locator(selector).click();
  async function find(name){
    await p.fill("#settingQuery",name);
    await p.locator("#settingResults button").filter({hasText:name}).first().click()
  }
  try{
    await load(p);
    if(!await p.isVisible('[data-panel="lyrics"]'))await click("#switchPane");
    await click('[data-panel="lyrics"]');
    await find("Fin des paroles");
    for(const style of ["none","fade","close","rise"]){
      await p.selectOption("#lyricOutro",style);
      assert.equal(await p.evaluate(()=>project.settings.lyricOutro),style)
    }
    await click("#openMotions");
    await click('#motionList [data-motion="negative"]');
    await click("#motionClose");
    if(!await p.isChecked("#fxNegativeAuto"))await click("#fxInverseRow .switch");
    await find("Teinte du négatif");
    await p.locator("#fxNegativeTint").evaluate(el=>{
      el.value="#fc1a6a";
      el.dispatchEvent(new Event("input",{bubbles:true}))
    });
    assert.equal(await p.inputValue("#fxNegativeAmount"),"40");
    await p.focus("#fxNegativeAmount");
    await p.keyboard.press("ArrowRight");
    assert.equal(await p.inputValue("#fxNegativeAmount"),"41");
    await click("#openExport");await click("#exportRights");
    assert.ok(await p.isVisible("#rightsStatus"));
    assert.equal(await p.inputValue("#rightsStatus"),"check");
    const credit="Auteur · musique\nhttps://exemple.fr/licence";
    await p.selectOption("#rightsStatus","license");
    await p.fill("#rightsCredit",credit);
    assert.ok((await p.inputValue("#creditsText")).includes(credit));
    assert.ok(await p.evaluate(()=>{const box=$("credits");return box.scrollWidth<=box.clientWidth+1}));
    await click("#closeCredits");await click("#exportCredits");
    assert.ok(!await p.isVisible("#rightsStatus"));
    await click("#musicRights summary");
    assert.equal(await p.inputValue("#rightsCredit"),credit);
    assert.equal(await p.inputValue("#rightsStatus"),"license");
    await p.fill("#creditsText","Mon texte");
    await p.fill("#rightsCredit","Autre crédit");
    assert.equal(await p.inputValue("#creditsText"),"Mon texte");
    await click("#refreshCredits");
    assert.ok((await p.inputValue("#creditsText")).includes("Autre crédit"));
    const saved=await p.evaluate(async()=>{
      const {p}=await readProject(projectBlob());
      const t=p.tracks.find(tr=>tr.id===p.selected),s=p.settings;
      return [t.musicRights,t.musicCredit,s.lyricOutro,s.fxNegativeTint,s.fxNegativeAmount]
    });
    assert.deepEqual(saved,["license","Autre crédit","rise","#fc1a6a",41]);
    await click("#closeCredits");await click("#closeExport");
    await find("Droits YouTube");
    assert.ok(await p.isVisible("#rightsStatus"));
    await click("#closeCredits");
    assert.deepEqual(errors,[]);
    console.log("OK · "+width+" px · paroles, négatif, crédits, export et réouverture .hime")
  }catch(error){
    console.error(errors);
    if(process.env.HIME_SHOT)await p.screenshot({path:process.env.HIME_SHOT});
    throw error
  }finally{await ctx.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{for(const width of [1440,390])await check(browser,width)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
