"use strict";
// CHROMIUM=/usr/bin/chromium node tools/portrait-aim59.cjs
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const {load}=require("./photos50.cjs");

async function exercise(browser,width){
  const mobile=width<600,errors=[];
  const p=await browser.newPage({viewport:{width,height:860},hasTouch:mobile,isMobile:mobile,
    serviceWorkers:"block",reducedMotion:"reduce"});
  p.setDefaultTimeout(15000);
  p.on("pageerror",e=>errors.push(e.message));
  const click=selector=>mobile?p.tap(selector):p.click(selector);
  const open=async()=>{
    await click('[data-slot="0"]');
    await p.waitForFunction(()=>$("photoSource").naturalWidth>0);
    await p.locator("#photoAim").scrollIntoViewIfNeeded()
  };
  const marker=()=>p.evaluate(()=>{
    const area=$("photoAim"),pic=$("photoSource").getBoundingClientRect();
    const target=getComputedStyle(area,"::after"),frame=area.lastElementChild.getBoundingClientRect();
    const box=area.getBoundingClientRect();
    return {visible:target.content!=="none"&&target.pointerEvents==="none",mode:area.dataset.aim,
      x:(box.left+parseFloat(target.left)-pic.left)/pic.width,y:(box.top+parseFloat(target.top)-pic.top)/pic.height,
      full:frame.width===pic.width&&frame.height===pic.height}
  });
  async function check(x,y,mode="manual"){
    const m=await marker();
    assert.ok(m.visible&&m.mode===mode&&Math.abs(m.x-x)<.012&&Math.abs(m.y-y)<.012,JSON.stringify(m));
    return m
  }
  try{
    await load(p);
    await p.evaluate(()=>{
      project.settings.format="square";
      const tr=selected(),slots=tr.photoEdit.slots.slice(1);
      HimePhotos.portrait(tr,{slots,cuts:[0,1.3,6],intro:.47,outro:1.9});
      seekTo(0,false)
    });
    await open();
    assert.ok(await p.evaluate(()=>position>.47&&position<1.3),"Visée après le noir initial");
    assert.ok((await check(.5,.38,"auto")).full);
    const box=await p.locator("#photoSource").boundingBox();
    const x=box.x+.72*box.width,y=box.y+.29*box.height;
    if(mobile)await p.touchscreen.tap(x,y);
    else{
      await p.mouse.move(box.x+15,box.y+13);
      await p.mouse.down();
      await p.mouse.move(x,y,{steps:5});
      await check(.72,.29);
      await p.mouse.up()
    }
    assert.ok((await check(.72,.29)).full,"La visée se déplace même quand le cadre remplit l’image");
    await p.locator("#photoAim").press("Shift+ArrowLeft");
    await check(.62,.29);
    await click("#photoClose");await open();await check(.62,.29);
    await p.locator("#photoLight").press("End");
    assert.equal(await p.locator("#photoLightOut").innerText(),"+100 %");
    assert.equal(await p.evaluate(()=>selected().photoEdit.focus[selected().photoEdit.slots[0]].light),100);
    await click("#photoReset");await check(.5,.38,"auto");
    assert.equal(await p.inputValue("#photoLight"),"0");
    await click('[data-photo-mode="slow"]');
    await open();
    assert.equal((await marker()).visible,false);
    assert.equal(await p.isVisible("#photoLightRow"),false);
    assert.deepEqual(errors,[]);
    console.log("Visée du portrait validée à",width,"px")
  }finally{await p.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
  try{for(const width of [1440,390,320])await exercise(browser,width)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
