"use strict";
// CHROMIUM=/usr/bin/chromium node tools/emplacements47.cjs
const {chromium}=require('playwright'),fs=require('node:fs'),assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 const p=await browser.newPage({viewport:{width:1440,height:940},reducedMotion:'reduce',serviceWorkers:'block'});
 const errors=[];p.setDefaultTimeout(7500);
 p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)});
 try{
  await p.route('**/*',route=>{
    const url=new URL(route.request().url()),file=path.join(root,url.pathname==='/'?'index.html':url.pathname);
    if(url.origin!=='http://127.0.0.1:8519'||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file});
  });
  await p.goto('http://127.0.0.1:8519/');
  await p.evaluate(()=>studioReady);
  await p.click("#startProject");
  await p.evaluate(()=>importPracticeSounds());
  await p.waitForFunction(()=>project.tracks.length===2);
  const layout=async id=>{
    await p.selectOption("#layout",id,{force:true});
    await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(()=>r()))));
  };
  await layout("rose-desktop");
  const definitions=[
    ["photo",[245,15,20]],["detail",[25,240,40]],["next",[5,10,250]],["disc",[255,250,0]]
  ];
  const selector=key=>'[data-art-slot="rose-desktop:'+key+'"]';
  const image=async(name,rgb)=>{
    const bytes=await p.evaluate(rgb=>{
      const c=document.createElement("canvas"),g=c.getContext("2d");
      c.width=c.height=64;g.fillStyle='rgb('+rgb+')';g.fillRect(0,0,64,64);
      return c.toDataURL().split(",")[1]
    },rgb);
    return {name:name+".png",mimeType:"image/png",buffer:Buffer.from(bytes,"base64")}
  };
  const upload=async(key,rgb,i)=>{
    const file=await image(key,rgb);
    const promise=p.waitForEvent("filechooser");
    await p.click(selector(key));
    if(i>0)await p.click("#slotUpload");
    await (await promise).setFiles(file);
    await p.waitForFunction(n=>project.images.length===n&&!importing,i+1)
  };
  for(const [i,[key,rgb]] of definitions.entries())await upload(key,rgb,i);
  const links=()=>p.evaluate(()=>({...selected().templateImages}));
  const ids=await links();
  assert.equal(new Set(Object.values(ids)).size,4);
  // The list scrolls once there are several images. Rows must keep both
  // buttons inside their bounds, even when the viewport is short.
  for(const height of [720,940]){
    await p.setViewportSize({width:1440,height});
    const buttons=p.locator("#images .image-roles button");
    assert.equal(await buttons.count(),8);
    for(const button of await buttons.all())await button.click({trial:true,timeout:2400});
    assert.ok(await buttons.evaluateAll(items=>items.every(b=>
      b.getBoundingClientRect().bottom<=b.closest(".media-row").getBoundingClientRect().bottom
    )))
  }
  const colors=()=>p.evaluate(async()=>{
    await prepareAssets(lineup);
    const canvas=document.createElement('canvas');
    canvas.width=1920;canvas.height=1080;
    renderFrame(canvas,.35,lineup,project.settings);
    const g=canvas.getContext('2d'),layer=$("artSlots").getBoundingClientRect();
    const samples={};
    for(const slot of document.querySelectorAll(".art-slot")){
      const r=slot.getBoundingClientRect(),key=slot.dataset.artSlot.split(":")[1];
      const u=(r.left+r.width*(key==="disc"?.72:.5)-layer.left)/layer.width;
      const v=(r.top+r.height*.5-layer.top)/layer.height;
      samples[key]=Array.from(g.getImageData(u*canvas.width,v*canvas.height,1,1).data).slice(0,3)
    }
    return samples
  });
  const first=await colors();
  console.log(first);
  for(const [key,rgb] of definitions){
    assert.ok(first[key].every((v,i)=>Math.abs(v-rgb[i])<42),key+" "+first[key])
  }
  // Existing images from either category can be picked without a new import.
  const reuse=async (target,id)=>{
    await p.locator(target).click();
    await p.click('[data-slot-image="'+id+'"]')
  };
  await reuse(selector("photo"),ids["rose-desktop:next"]);
  assert.equal((await links())["rose-desktop:photo"],ids["rose-desktop:next"]);
  await p.click(selector("photo"));
  await p.click("#slotClear");
  assert.ok(!("rose-desktop:photo" in await links()));
  await reuse(selector("photo"),ids["rose-desktop:photo"]);
  assert.deepEqual(await links(),ids);
  await p.locator('#images [data-id="'+ids["rose-desktop:detail"]+'"]').dragTo(p.locator(selector("photo")));
  assert.equal((await links())["rose-desktop:photo"],ids["rose-desktop:detail"]);
  await reuse(selector("photo"),ids["rose-desktop:photo"]);
  await p.click("#play");
  await p.waitForFunction(()=>playing&&$("artSlots").hidden);
  await p.click("#play");
  await p.waitForSelector(selector("photo"));
  // A local save and a portable backup both preserve all links and files.
  await p.click("#homeButton");
  await p.click("[data-open-project]");
  await p.waitForSelector(selector("next"));
  assert.deepEqual(await links(),ids);
  const count=await p.evaluate(async()=>{
    const payload=await readProject(projectBlob());
    const count=payload.p.images.filter(i=>payload.blobs.has(i.id)).length;
    await installProject(payload);return count
  });
  assert.equal(count,4);
  await p.waitForSelector(selector("disc"));
  assert.deepEqual(await links(),ids);
  assert.deepEqual(await colors(),first);
  await layout("lyric-notebook");
  assert.equal(await p.locator(".art-slot").count(),2);
  await reuse('[data-art-slot="lyric-notebook:detail"]',ids["rose-desktop:detail"]);
  await reuse('[data-art-slot="lyric-notebook:photo"]',ids["rose-desktop:photo"]);
  await layout("diptych");
  assert.equal(await p.locator(".art-slot").count(),2);
  await reuse('[data-art-slot="back"]',ids["rose-desktop:disc"]);
  assert.equal(await p.evaluate(()=>selected().backId),ids["rose-desktop:disc"]);
  await layout("sky-deck");
  assert.equal(await p.locator(".art-slot").count(),5);
  await p.locator('[data-art-slot="cover"]').nth(1).click();
  await p.click('[data-slot-image="'+ids["rose-desktop:next"]+'"]');
  assert.equal(await p.evaluate(()=>project.tracks[1].coverId),ids["rose-desktop:next"]);
  await reuse('[data-art-slot="sky-deck:discB"]',ids["rose-desktop:detail"]);
  await layout("vinyl");
  // The sleeve covers the left half of this disc.
  const vinyl=p.locator('[data-art-slot="vinyl:disc"]');
  const box=await vinyl.boundingBox();
  await vinyl.click({position:{x:box.width*.84,y:box.height*.52}});
  await p.click('[data-slot-image="'+ids["rose-desktop:photo"]+'"]');
  assert.equal((await links())["vinyl:disc"],ids["rose-desktop:photo"]);
  await layout("rose-desktop");
  await p.setViewportSize({width:390,height:844});
  await p.selectOption("#format","tall");
  await p.waitForFunction(()=>$("artSlots").offsetWidth<$("artSlots").offsetHeight);
  for(const [key] of definitions){
    await p.click(selector(key));
    assert.equal(await p.locator("#slotGallery [aria-pressed=true]").getAttribute("data-slot-image"),ids["rose-desktop:"+key]);
    assert.ok(await p.evaluate(()=>$("slotDialog").getBoundingClientRect().right<=innerWidth));
    await p.click("#slotClose")
  }
  await p.evaluate(id=>removeItem("image",id),ids["rose-desktop:detail"]);
  await p.click("#projectConfirm");
  const remaining=await links();
  assert.ok(!Object.values(remaining).includes(ids["rose-desktop:detail"]));
  assert.equal(remaining["rose-desktop:photo"],ids["rose-desktop:photo"]);
  assert.equal(await p.evaluate(()=>project.images.length),3);
  await p.setViewportSize({width:1440,height:940});
  if(!await p.isVisible("#mediaLibrary"))await p.click("#showLibrary");
  const assign=async(role,id)=>{
    const b=p.locator('#images [data-id="'+id+'"] [data-role="'+role+'"]');
    if(await p.evaluate(role=>selected()[role+"Id"],role)!==id)await b.click();
    assert.equal(await b.getAttribute("aria-pressed"),"true");
    return b
  };
  const cover=ids["rose-desktop:disc"],back=ids["rose-desktop:photo"];
  await assign("cover",cover);
  const background=await assign("back",back);
  assert.deepEqual(await p.evaluate(()=>[selected().coverId,selected().backId]),[cover,back]);
  await background.click();
  assert.deepEqual(await p.evaluate(()=>[selected().coverId,selected().backId]),[cover,null]);
  assert.deepEqual(await links(),remaining);
  console.log("OK · 4 images indépendantes, 5 modèles, export 1080p, historique, sauvegarde .hime, suppression et mobile");
  assert.deepEqual(errors,[]);
 }finally{
  await browser.close()
 }
})().catch(err=>{console.error(err);process.exitCode=1});
