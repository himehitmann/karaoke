// Run with Playwright against an isolated, locally served studio.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
 const b=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const p=await b.newPage({viewport:{width:1440,height:840},reducedMotion:'reduce'});
  const errors=[];p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(20000);
  await p.goto(process.argv[2]||"http://127.0.0.1:8423/",{waitUntil:"domcontentloaded"});
  await p.evaluate(()=>studioReady);
  if(!new URL(p.url()).searchParams.has("essai"))await p.click("#startProject");
  await p.locator("#homeHub").waitFor({state:"hidden"});
  if(process.env.HIME_DEMO){
    await p.evaluate(()=>importPracticeSounds());
    await p.waitForFunction(()=>project.tracks.length===2);
  }
  const q=p.locator("#settingQuery");
  await q.fill("de");
  const items=await p.locator("#settingResults button").evaluateAll(nodes=>nodes.map(n=>n.firstChild.textContent));
  assert.ok(items.length>=48);
  for(const name of items){
    await q.fill(name);
    assert.ok(!await p.locator("dialog[open]").count());
    const row=p.locator("#settingResults button").filter({hasText:name}).first();
    await row.click();
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
    if(await p.locator("dialog[open]").count())await p.keyboard.press("Escape");
    assert.ok(!await p.isVisible("#settingsFinder"),name);
    const target=await p.evaluate(()=>document.activeElement.id||document.activeElement.tagName);
    assert.notEqual(target,"BODY",name);
    console.log(name,target);
  }
  await p.click('[data-panel="signature"]');
  await p.fill("#signText","Luna");
  for(const id of ["signWindow","signSpan","signEdge","signDrift","signMotion","signStyle","signPos"]){
    for(const val of await p.locator("#"+id+" option").evaluateAll(nodes=>nodes.map(n=>n.value))){
      await p.selectOption("#"+id,val);
      assert.equal(await p.evaluate(id=>String(project.settings[id]),id),val)
    }
  }
  await p.click('[data-panel="looks"]');
  for(const id of ["cutFx","grade"]){
    await p.evaluate(id=>$(id).closest("details").open=true,id);
    for(const val of await p.locator("#"+id+" option").evaluateAll(nodes=>nodes.map(n=>n.value))){
      await p.selectOption("#"+id,val);assert.equal(await p.inputValue("#"+id),val)
    }
  }
  assert.deepEqual(errors,[]);console.log(items.length+" chemins vérifiés")
 }finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
