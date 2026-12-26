"use strict";
// node tools/photos51.cjs · HIME_RENDER=1 also encodes with the saved crop.
const assert=require("node:assert/strict");
const path=require("node:path");
const {chromium}=require("playwright");
const {load,verifyExport}=require("./photos50.cjs");

async function test(browser,width){
  const mobile=width<600;
  const p=await browser.newPage({viewport:{width,height:mobile?844:935},reducedMotion:"reduce",
    serviceWorkers:"block",isMobile:mobile,hasTouch:mobile});
  const errors=[];
  p.setDefaultTimeout(18000);
  p.on("pageerror",err=>{errors.push(err.message);console.error(err.message)});
  const click=selector=>mobile?p.tap(selector):p.click(selector);
  const edit=()=>p.evaluate(()=>selected().photoEdit);
  const slot=i=>'[data-slot="'+i+'"]';
  const plan=()=>p.evaluate(()=>{
    const tr=selected(),data=HimePhotos.plan(tr,project.settings);
    const c=himeFindCut(data.cuts,position-lineup.parts.find(p=>p.track===tr).start);
    return {n:data.cuts.length,i:c.index,current:data.positions[c.slot],active:+$("photoSlots").querySelector("[aria-current=true]")?.dataset.slot,
      speed:lineup.speed,format:project.settings.format}
  });
  const capture=async name=>{
    if(process.env.HIME_CAPTURE)await p.screenshot({path:path.join(process.env.HIME_CAPTURE,width+"-"+name+".jpg")})
  };
  const fits=async()=>assert.ok(await p.evaluate(()=>["photoBoard","photoSetup","photoSlots","photoInspector","photoPace","photoSequence"].every(id=>{
    const node=$(id);return node.hidden||node.scrollWidth<=node.clientWidth+2
  })),width+"px");
  const frame=(at=.6)=>p.evaluate(at=>{
    const cv=document.createElement("canvas");cv.width=225;cv.height=400;
    renderFrame(cv,at,lineup,project.settings);
    return cv.toDataURL()
  },at);
  try{
    await load(p);
    console.log("Montage",width);
    const ids=(await edit()).slots;
    const auto=await plan();
    await click('[data-pace="0.67"]');
    const slow=await plan();
    await click('[data-pace="1.5"]');
    const fast=await plan();
    console.log("Plans",slow.n,auto.n,fast.n);
    assert.ok(slow.n<fast.n&&slow.n<=auto.n&&auto.n<=fast.n);
    assert.equal(slow.speed,fast.speed);assert.equal(auto.format,fast.format);
    await click("#photoUndo");assert.equal((await edit()).cadence,.67);
    await click("#photoRedo");assert.equal((await edit()).cadence,1.5);
    const cutTime=await p.evaluate(()=>HimePhotos.plan(selected(),project.settings).cuts[1].t+.04);
    await p.selectOption("#photoTransition","dry");
    const abrupt=await frame(cutTime);
    await p.selectOption("#photoTransition","soft");
    assert.ok(abrupt!==await frame(cutTime),"Fondu visible à la coupe");
    await click("#photoNext");assert.equal((await plan()).i,1);
    await click("#photoPrev");assert.equal((await plan()).i,0);
    await click("#photoShots button:nth-child(4)");
    let shot=await plan();assert.equal(shot.i,3);assert.equal(shot.current,shot.active);
    await click("#photoReturns button:nth-child(2)");
    assert.ok(Math.abs((await p.evaluate(()=>position))-7)<.01);
    shot=await plan();assert.equal(shot.active,0);assert.equal(shot.current,0);
    await click("#photoReturns button:first-child");
    await fits();
    await capture("plans");
    const initial=await frame();
    await click(slot(0));
    await p.waitForFunction(()=>$("photoSource").naturalWidth>0);
    await fits();await capture("crop");
    const area=p.locator("#photoAim");
    await area.scrollIntoViewIfNeeded();
    const box=await area.boundingBox();
    if(mobile)await p.touchscreen.tap(box.x+.65*box.width,box.y+.3*box.height);
    else{
      await p.mouse.move(box.x+.5*box.width,box.y+.6*box.height);
      await p.mouse.down();
      await p.mouse.move(box.x+.65*box.width,box.y+.3*box.height,{steps:10});
      await p.mouse.up()
    }
    const saved=(await edit()).focus[ids[0]];
    assert.ok(Math.abs(saved.x-.65)<.02&&Math.abs(saved.y-.3)<.02);
    assert.ok(await frame()!==initial,"Le cadrage modifie les pixels");
    await click("#photoUndo");assert.equal(await frame()===initial,true,"Un geste = une annulation");
    await click("#photoRedo");
    await click(slot(0));
    await p.locator("#photoZoom").press("PageUp");
    const focused=(await edit()).focus[ids[0]];
    assert.ok(focused.zoom>1);
    await click("#photoReset");assert.equal(await frame()===initial,true);
    await click("#photoUndo");assert.deepEqual((await edit()).focus[ids[0]],focused);
    await click(slot(1));
    await click("#photoChoices button:nth-child(2)");
    assert.deepEqual((await edit()).slots,[ids[0],ids[2],ids[2],ids[3]]);
    await click("#photoUndo");assert.deepEqual((await edit()).slots,ids);
    await click(".photo-cell:first-child .photo-remove");
    await p.evaluate(()=>seekTo(.6));
    assert.equal((await plan()).active,1);
    await click("#photoUndo");
    if(!mobile){
      await p.locator(slot(0)).press("Alt+ArrowRight");
      assert.deepEqual((await edit()).slots,[ids[1],ids[0],ids[2],ids[3]]);
      await click(".photo-cell:nth-child(3) .photo-remove");
      await click("#photoFill");
      assert.deepEqual((await edit()).slots,[ids[1],ids[0],ids[2],ids[3]]);
      await p.locator(slot(1)).press("Alt+ArrowLeft");
      await click(".photo-cell:nth-child(2) .photo-remove");
      const [chooser]=await Promise.all([p.waitForEvent("filechooser"),p.click("#photoAdd")]);
      await chooser.setFiles(["pochette.webp","onde.webp"].map(name=>path.resolve(__dirname,"../exemples",name)));
      await p.waitForFunction(()=>!importing&&selected().photoEdit.slots.length===5);
      assert.deepEqual((await edit()).slots.slice(2,4),ids.slice(2));
      await click("#photoUndo");await click("#photoUndo");
    }
    assert.deepEqual((await edit()).slots,ids);
    const before=await frame();
    await p.evaluate(async()=>{
      await installProject(await readProject(projectBlob()));
      await prepareAssets(lineup);await rhythmFor(selected()).ready;updateSettings()
    });
    await click('[data-panel="clips"]:visible');
    assert.deepEqual((await edit()).focus[ids[0]],focused);assert.equal((await edit()).cadence,1.5);
    assert.equal((await edit()).transition,"soft");
    assert.ok(await frame()===before,"Le cadrage reste identique après import");
    assert.ok(await p.isDisabled("#photoUndo"));
    if(process.env.HIME_RENDER&&!mobile)await verifyExport(p,"echo");
    const after=await p.evaluate(()=>{
      const tr=selected(),old=HimePhotos.plan(tr,project.settings);
      for(const row of tr.cues)row.text+=" "+row.t;
      refreshLyrics();
      return [old.source,HimePhotos.plan(tr,project.settings).source]
    });
    assert.equal(after[0],"lyrics");assert.notEqual(after[1],"lyrics");
    if(!mobile&&process.env.HIME_CLIP){
      const album=await edit();
      await p.setInputFiles("#clipFiles",process.env.HIME_CLIP);
      await p.waitForFunction(()=>!himePending&&selected().clips?.length===1,null,{timeout:90000});
      assert.equal((await edit()).enabled,false);
      assert.equal((await p.evaluate(()=>himeHasEdit(selected()))),true);
      await click("#undoCuts");
      assert.deepEqual(await edit(),album);
      assert.equal(await p.evaluate(()=>himeHasEdit(selected())),false);
      assert.equal(await p.evaluate(()=>selected().clips.length),1);
      await click("#useClips + .switch");
      assert.equal((await edit()).enabled,false);
      await click("#photoOn + .switch");
      assert.equal((await edit()).enabled,true);
      assert.equal(await p.textContent("#activeLabel"),"Montage photo");
      await click("#useClips + .switch");assert.equal((await edit()).enabled,false);
      await click("#undoCuts");assert.deepEqual(await edit(),album);
      console.log("Vidéo et retour aux photos OK")
    }
    assert.deepEqual(errors,[]);
    console.log("OK",width)
  }finally{await p.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
  try{for(const width of process.env.HIME_WIDTH?[+process.env.HIME_WIDTH]:[1440,390,320])await test(browser,width)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
