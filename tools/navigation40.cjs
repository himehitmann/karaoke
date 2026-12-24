// Run with Playwright against a local build served by python -m http.server.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:900}});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    await p.goto(process.argv[2]||"http://127.0.0.1:8000/",{waitUntil:"domcontentloaded"});
    await p.waitForFunction(()=>typeof studioReady!=="undefined");
    await p.evaluate(()=>studioReady);
    if(!new URL(p.url()).searchParams.has("essai"))await p.click("#startProject");
    await p.locator("#homeHub").waitFor({state:"hidden"});
    await p.click("#hideLibrary");
    assert.ok(!await p.isVisible("#mediaLibrary"));
    await p.click("#showLibrary");
    await p.click("#nextLayout");
    await p.waitForFunction(()=>document.querySelector('.layout-samples button[aria-pressed=true]')?.title===$("layout").selectedOptions[0].textContent);
    const tile=p.locator('.layout-samples button[aria-pressed=false]').first();
    const chosen=await tile.getAttribute("title");
    await tile.click();
    assert.equal(await p.locator("#layout option:checked").textContent(),chosen);
    await p.click("#compositionList summary");
    await p.waitForFunction(()=>galleryKey!=="");
    await p.click('[data-layout="cd-night"]');
    assert.equal(await p.inputValue("#layout"),"cd-night");
    assert.ok(!await p.isVisible("#layoutGallery"));
    await p.evaluate(()=>{$("projectTitle").textContent="E".repeat(160)});
    for(const [width,height] of [[1440,900],[1024,768],[390,844],[320,680]]){
      await p.setViewportSize({width,height});
      await p.keyboard.press("Control+k");
      await p.fill("#settingQuery","couleur des paroles");
      await p.keyboard.press("Enter");
      await p.waitForFunction(()=>document.activeElement.id==="fxInk");
      assert.ok(await p.isVisible("#fxInk"));
      await p.click("#titleOptions");
      await p.waitForFunction(()=>$("showTemplateTitle").closest("label").classList.contains("found-setting"));
      await p.click("#speedToggle");
      assert.ok(await p.isVisible("#playbackSpeed"));
      await p.click("#speedToggle");
      assert.ok(await p.evaluate(()=>[document.documentElement,$("inspectorScroll"),document.querySelector(".transport")].every(e=>e.scrollWidth<=e.clientWidth+1)),String(width))
    }
    await p.click("#settingQuery");
    await p.fill("#settingQuery","zzzzzz");
    assert.equal(await p.locator("#settingResults button").count(),0);
    await p.keyboard.press("Escape");
    assert.ok(!await p.isVisible("#settingsFinder"));
    assert.deepEqual(errors,[]);
    console.log("Navigation OK");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
