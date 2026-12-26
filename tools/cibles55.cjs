"use strict";
// CHROMIUM=/usr/bin/chromium node tools/cibles55.cjs
const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const root=path.resolve(__dirname,".."),origin="http://127.0.0.1:8556";
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 const p=await browser.newPage({viewport:{width:1460,height:920},reducedMotion:"reduce",serviceWorkers:"block"}),errors=[];
 p.setDefaultTimeout(15000);
 p.on("pageerror",e=>{errors.push(e.message);console.error(String(e))});
 await p.route("**/*",route=>{
   const url=new URL(route.request().url()),file=path.join(root,url.pathname==="/"?"index.html":url.pathname);
   if(url.origin!==origin||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep)||!fs.statSync(file).isFile())return route.abort();
   return route.fulfill({path:file})
 });
 try{
   await p.goto(origin+"/?essai=1");await p.evaluate(()=>studioReady);
   const target=role=>p.locator('[data-preview-target="'+role+'"]').first();
   const set=async(settings={},time=1)=>p.evaluate(({settings,time})=>{
     Object.assign(project.settings,settings);seekTo(time);updateUI();drawPreview(time)
   },{settings,time});
   const focus=()=>p.evaluate(()=>document.activeElement.id);
   // Keep the repeated text and the timestamps stable independent of speech recognition.
   await p.evaluate(()=>{
     cancelSync();
     const t=selected();
     t.cueMode="manual";t.wordCues=[];
     t.lyrics="[00:00.01]Encore\n[00:03.00]Une autre phrase\n[00:06.00]Encore";
     t.cues=parseLyrics(t.lyrics,t.duration).cues
   });
   await set({layout:"full",lyricMotion:"scroll"});
   await target("title").hover();
   assert.match(await target("title").evaluate(el=>getComputedStyle(el,"::after").content),/Titre/);
   await target("title").click();assert.equal(await focus(),"trackTitle");
   await p.keyboard.insertText("Test du titre");assert.equal(await p.evaluate(()=>selected().title),"Test du titre");
   await target("artist").click();assert.equal(await focus(),"trackArtist");
   await p.keyboard.insertText("Test du nom");assert.equal(await p.evaluate(()=>selected().artist),"Test du nom");
   await target("artist").click({modifiers:["Shift"]});assert.equal(await focus(),"artistFace");
   await set({lyricMotion:"still"},7);
   await target("lyrics").click({modifiers:["Shift"]});assert.ok(await p.isVisible("#motionPicker"));
   await target("lyrics").click();assert.equal(await focus(),"lyricsText");
   assert.deepEqual(await p.evaluate(()=>{
     const node=$("lyricsText");
     return [node.value.slice(node.selectionStart,node.selectionEnd),node.selectionEnd===node.value.length]
   }),["Encore",true]);
   await target("lyrics").evaluate(el=>{
     const dt=new DataTransfer();
     dt.items.add(new File(["[00:00.01]Autres paroles"],"choix.lrc"));
     el.dispatchEvent(new DragEvent("drop",{bubbles:true,cancelable:true,dataTransfer:dt}))
   });
   await p.waitForFunction(()=>!$("himeOfferBox").hidden);
   assert.equal(await focus(),"himeOfferList");
   await p.click("#himeDismissOffer");
   assert.equal(await p.evaluate(()=>selected().cues[0].text),"Encore");
   const corner={x:5,y:5};
   await target("back").click({position:corner,modifiers:["Shift"]});assert.equal(await focus(),"templateBackOpacity");
   await target("back").click({position:corner});assert.ok(await p.isVisible("#slotDialog"));
   const chooser=p.waitForEvent("filechooser");
   await p.click("#slotUpload");await (await chooser).setFiles(path.join(root,"exemples/pochette.webp"));
   await p.waitForFunction(()=>selected().backId&&!importing);
   await target("back").click({position:corner});await p.click("#slotClear");
   assert.equal(await p.evaluate(()=>selected().backId),null);
   const thumb=i=>p.locator("#images .thumb").nth(i);
   const asset=i=>p.evaluate(i=>project.images[i].id,i);
   const roles=()=>p.evaluate(()=>[selected().backId,selected().coverId]);
   const original=await asset(0);
   assert.ok(await p.isVisible("#imageDragHint"));
   await thumb(0).dragTo(target("lyrics"));
   assert.deepEqual(await roles(),[original,null]);
   // External single-file drop onto text resolves to the layer below it.
   await target("title").evaluate(async el=>{
     const dt=new DataTransfer(),box=el.getBoundingClientRect();
     const file=await (await fetch("./exemples/onde.webp")).blob();
     dt.items.add(new File([file],"fond.webp",{type:"image/webp"}));
     for(const name of ["dragover","drop"])el.dispatchEvent(new DragEvent(name,{
       bubbles:true,cancelable:true,dataTransfer:dt,clientX:box.left+box.width/2,clientY:box.top+box.height/2
     }))
   });
   await p.waitForFunction(()=>project.images.length===2&&!importing);
   const second=await asset(1);
   assert.deepEqual(await roles(),[second,null]);
   await set({layout:"vinyl"});
   await thumb(0).dragTo(p.locator('[data-art-slot="cover"]').first());
   assert.deepEqual(await roles(),[second,original]);
   await set({layout:"rose-desktop",templateBackOpacity:100});
   await thumb(0).dragTo(target("back"),{targetPosition:corner});
   assert.deepEqual(await roles(),[original,original]);
   assert.ok(await p.evaluate(()=>project.settings.templateBackOpacity<100));
   await thumb(1).dragTo(target("back"),{targetPosition:corner});
   assert.deepEqual(await roles(),[second,original]);
   assert.ok(await p.evaluate(()=>project.images.length===2&&!$("slotDialog").open&&!$("artSlots").dataset.imageDrop));
   // An independent GIF/video is retained with its original trim.
   await p.evaluate(async()=>{
     const pack=await practicePack(),clip=pack.p.tracks[0].clips[0];
     files.set(clip.id,pack.blobs.get(clip.id));
     selected().motionBg={...clip,kind:"video",start:.15,mode:"loop"};
     updateUI();drawPreview(1)
   });
   await thumb(0).dragTo(target("back"),{targetPosition:corner});
   assert.ok(await p.evaluate(()=>{
     const tr=normalize(structuredClone(project)).tracks[0];
     return tr.motionBg.photoFirst && !motionOf(tr) && !motionOf(selected()) &&
       !himeExportVisuals({track:tr},lineup).length
   }));
   await target("back").click({position:corner});await p.click("#slotClear");
   assert.ok(await p.evaluate(()=>motionOf(selected())?.start===.15));
   await p.evaluate(()=>{$("motionClear").click();updateUI();drawPreview(1)});
   // A playing video can be paused for a still, then restored from Montage.
   await p.evaluate(async()=>{
     const pack=await practicePack(),clip=pack.p.tracks[0].clips[0];
     files.set(clip.id,pack.blobs.get(clip.id));
     project.settings.templateBackOpacity=100;
     Object.assign(selected(),{clips:[clip],clipsOn:true,clipMode:"musical",musicFull:true});
     updateUI();drawPreview(1)
   });
   await thumb(0).dragTo(target("back"),{targetPosition:corner});
   assert.ok(await p.evaluate(()=>!himeHasEdit(selected())&&selected().clips.length===1&&project.settings.templateBackOpacity<100));
   assert.deepEqual(await roles(),[original,original]);
   await p.evaluate(()=>$("undoCuts").click());
   assert.ok(await p.evaluate(()=>himeHasEdit(selected())));
   await thumb(1).dragTo(target("back"),{targetPosition:corner});
   assert.deepEqual(await roles(),[second,original]);
   await p.click("#play");
   await p.waitForFunction(()=>playing&&$("artSlots").hidden);
   await thumb(0).dragTo(p.locator("#screen"),{targetPosition:corner});
   assert.deepEqual(await roles(),[original,original]);
   assert.ok(await p.evaluate(()=>!playing));
   const layouts=await p.evaluate(()=>studioLayouts.map(row=>row[0]));
   for(const layout of layouts){
     await set({layout,lyricMotion:"scroll"});
     for(const role of ["back","title","artist","lyrics"])assert.ok(await target(role).isVisible(),layout+" · "+role)
   }
   for(const mode of ["still","negativeXL","overlayWord"]){
     await set({layout:"caption-film",lyricMotion:mode});
     await target("lyrics").click();
     assert.equal(await focus(),"lyricsText")
   }
   await p.click('[data-panel="framing"]');assert.equal(await target("back").isVisible(),false);
   await p.click('[data-panel="style"]');assert.ok(await target("back").isVisible());
   await p.evaluate(()=>$("screen").classList.add("stage-picking"));assert.equal(await target("lyrics").isVisible(),false);
   await p.evaluate(()=>$("screen").classList.remove("stage-picking"));
   await set({layout:"full",showTemplateArtist:false,showTemplateTitle:false,lyricsOn:false});
   for(const role of ["title","artist","lyrics"])assert.equal(await target(role).count(),0);
   await p.setViewportSize({width:390,height:844});await set({lyricsOn:true,lyricMotion:"fade"});
   await target("lyrics").click();assert.equal(await focus(),"lyricsText");
   assert.deepEqual(errors,[]);
   console.log("OK · "+layouts.length+" modèles, survol, édition, refrain répété, LRC, glisser-déposer image et fichier, vidéo restaurée, cadrage, suivi, mobile")
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
