"use strict";
// Requires Playwright with Chromium installed, or CHROMIUM=/path/to/chromium.
// node tools/parcours46.cjs tests four viewports. HIME_WIDTH selects one.
// HIME_OFFLINE=1 exercises the standalone build. HIME_OUTPUT saves screenshots.
// HIME_SWEEP=1 checks named search destinations and HIME_OPTIONS=1 visits
// every layout, motion, look and multiple selector lists. HIME_RENDER=1 also
// encodes a short video from the bundled demo. HIME_ROOT compares a git archive.
// HIME_HUB=1 covers the four starter projects and direct file pickers in fresh sessions.
// HIME_MONTAGE=1 checks automatic cuts, optionally with HIME_PROJECT=/path/to/fixture.hime.
// Requests are answered from the selected local checkout, never a live site.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const root=fs.realpathSync(process.env.HIME_ROOT||path.join(__dirname,".."));
const origin="http://127.0.0.1:8519";
const file=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";
const out=process.env.HIME_OUTPUT;
const sizes=[[1440,900],[390,844],[1024,768],[320,680]];

async function isolatedStudio(browser,width,height){
  const touch=width<500;
  const page=await browser.newPage({viewport:{width,height},reducedMotion:"reduce",
    serviceWorkers:"block",isMobile:touch,hasTouch:touch,permissions:[]});
  page.setDefaultTimeout(18000);
  const errors=[];
  page.on("pageerror",error=>errors.push(String(error.stack||error)));
  await page.context().route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||route.request().method()!=="GET")return route.abort();
    if(process.env.HIME_OFFLINE&&url.pathname!=="/"+file)return route.abort();
    const local=path.join(root,decodeURIComponent(url.pathname));
    if(!fs.existsSync(local)||!fs.realpathSync(local).startsWith(root+path.sep)||
       !fs.statSync(local).isFile())return route.abort();
    return route.fulfill({path:local});
  });
  const result=await page.goto(origin+"/"+file);
  assert.equal(page.url(),origin+"/"+file);
  assert.ok(result.ok()&&(await result.body()).equals(fs.readFileSync(path.join(root,file))));
  await page.evaluate(()=>studioReady);
  assert.equal(await page.evaluate(()=>project.tracks.length),0);
  return new Studio(page,width,touch,errors);
}

class Studio{
  constructor(page,width,touch,errors){
    this.page=page;this.width=width;this.touch=touch;this.errors=errors;
    this.taps=0;this.timings={};this.issues=[];
  }
  async frame(){
    await this.page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  }
  async painted(selector){
    await this.page.waitForFunction(selector=>{
      const tiles=document.querySelectorAll(selector);
      return tiles.length>0&&Array.from(tiles).every(tile=>tile.getContext("2d").getImageData(4,4,1,1).data[3]>0)
    },selector,{polling:100})
  }
  async click(selector){
    const target=typeof selector==="string"?this.page.locator(selector):selector;
    if(this.touch)await target.tap();else await target.click();
    this.taps++
  }
  async time(name,selector){
    const target=this.page.locator(selector);
    await target.evaluate(el=>{
      window.clickTime=null;
      el.addEventListener("click",()=>{
        const t=performance.now();
        requestAnimationFrame(()=>requestAnimationFrame(()=>window.clickTime=Math.round(performance.now()-t)))
      },{capture:true,once:true})
    });
    await this.click(target);
    await this.page.waitForFunction(()=>window.clickTime!==null);
    this.timings[name]=await this.page.evaluate(()=>window.clickTime)
  }
  async screen(name){
    await this.frame();
    const faults=await this.page.evaluate(()=>{
      const ids=["homeHub","inspectorScroll","settingResults","cutPanel","videosPane","shotRail"];
      const boxes=[document.documentElement,document.querySelector(".transport"),...ids.map($)];
      return boxes.filter(el=>el?.clientWidth&&el.scrollWidth>el.clientWidth+1)
        .map(el=>(el.id||el.className||el.tagName)+" +"+(el.scrollWidth-el.clientWidth)+"px")
    });
    if(faults.length)this.issues.push(name+" "+faults.join(", "));
    if(out)await this.page.screenshot({path:path.join(out,this.width+"-"+name+".jpg"),quality:84})
  }
  async panel(name){
    if(!await this.page.isVisible('[data-panel="'+name+'"]'))await this.click("#switchPane");
    await this.time(name,'[data-panel="'+name+'"]');
    assert.ok(await this.page.isVisible("#panel-"+name),name);
    assert.equal(await this.page.locator('[data-panel="'+name+'"]').getAttribute("aria-pressed"),"true");
    await this.screen(name)
  }
  async homeControls(){
    const p=this.page;
    await p.locator("#homeHub").waitFor();
    await p.evaluate(()=>Promise.all(Array.from($("homeHub").querySelectorAll("img"),img=>img.decode())));
    await this.click("#hubHelp");
    await p.locator("#helpDialog").waitFor();
    await this.click("#closeHelp");
    assert.ok(!await p.isVisible("#hubMotion"));
    await p.emulateMedia({reducedMotion:"no-preference"});
    await p.locator("#hubMotion").waitFor();
    if(!this.touch){
      await p.mouse.move(30,60);
      await p.waitForFunction(()=>document.querySelector("#heroOnde .onde-face").style.transform);
      const left=await p.locator("#heroOnde .onde-face").evaluate(el=>el.style.transform);
      await p.mouse.move(this.width-20,230);
      await p.waitForFunction(prev=>document.querySelector("#heroOnde .onde-face").style.transform!==prev,left)
    }
    const animation=await p.getAttribute("#hubMotion","aria-pressed");
    await this.click("#hubMotion");
    assert.notEqual(await p.getAttribute("#hubMotion","aria-pressed"),animation);
    await this.click("#hubMotion");
    assert.equal(await p.getAttribute("#hubMotion","aria-pressed"),animation);
    await p.emulateMedia({reducedMotion:"reduce"});
    await p.locator("#hubMotion").waitFor({state:"hidden"});
    await this.click("#enterStudio");
    await p.locator("#homeHub").waitFor({state:"hidden"});
    assert.equal(await p.evaluate(()=>project.tracks.length),0);
    if(await p.isVisible("#themeSwitch")){
      const mode=await p.getAttribute("#themeSwitch","aria-pressed");
      await this.click("#themeSwitch");
      assert.notEqual(await p.getAttribute("#themeSwitch","aria-pressed"),mode);
      await this.screen("theme");
      await this.click("#themeSwitch");
      assert.equal(await p.getAttribute("#themeSwitch","aria-pressed"),mode)
    }
    await this.click("#homeButton");
    await p.locator("#homeHub").waitFor()
  }
  async start(){
    const p=this.page;
    await this.screen("empty");
    const home=await p.isVisible("#startDemo");
    if(home)await this.homeControls();
    await this.click("#demo");
    await p.waitForFunction(()=>project.tracks.length===2&&!$("demo").disabled);
    await this.screen("demo");
    if(home){
      await this.click("#homeButton");
      await p.locator("#homeHub").waitFor();
      await this.click('[data-starter="mint"]');
      await this.click("#projectCancel");
      const saved=p.waitForEvent("download");
      await this.click("#hubBackup");
      assert.ok((await saved).suggestedFilename().endsWith(".hime"));
      await this.click("#enterStudio");
      await p.locator("#homeHub").waitFor({state:"hidden"});
      assert.equal(await p.evaluate(()=>project.tracks.length),2)
    }
    for(const library of ["images","videos","audio"]){
      if(!await p.isVisible("#mediaLibrary"))await this.click("#switchPane");
      await this.click('[data-library="'+library+'"]');
      assert.ok(await p.isVisible("#"+library+"Pane"));
      if(library==="videos")await this.screen("videos")
    }
    await this.click("#renameProject");
    await p.fill("#projectNameInput","Mon essai");
    await this.click("#projectConfirm");
    assert.equal(await p.textContent("#projectTitle"),"Mon essai");
    await this.click("#play");
    await p.waitForFunction(()=>playing&&position>0);
    await this.click("#play");
    await p.waitForFunction(()=>!playing);
    await this.click("#speedToggle");
    await this.click("#speedNight");
    assert.equal(await p.evaluate(()=>lineup.speed),1.25);
    await this.click("#speedNormal");
    await this.click("#speedToggle");
    await this.click("#spatialSummary");
    await this.click("#spatialOrbit");
    assert.ok(await p.isVisible("#spatialPeriod"));
    await this.click("#spatialOff");
    await this.click("#spatialSummary")
  }
  async search(){
    const p=this.page;
    await p.keyboard.press("Control+k");
    assert.ok(await p.evaluate(()=>document.activeElement===$("settingQuery")));
    await p.fill("#settingQuery","zzzxyz");
    assert.equal(await p.locator("#settingResults button").count(),0);
    await p.press("#settingQuery","Escape");
    assert.ok(!await p.isVisible("#settingsFinder"));
    await p.fill("#settingQuery","couleur des paroles");
    await p.press("#settingQuery","ArrowDown");
    assert.ok(await p.evaluate(()=>$("settingResults").contains(document.activeElement)));
    await p.keyboard.press("Enter");
    await p.waitForFunction(()=>document.activeElement===$("fxInk"));
    assert.ok(!await p.isVisible("#settingsFinder"));
    await this.screen("found")
  }
  async edit(){
    const p=this.page;
    await this.panel("lyrics");
    await this.click("#lyricsScene");
    await this.click("#subjectBehind + .switch");
    assert.ok(await p.isVisible("#stageDepth"));
    await this.click("#subjectBehind + .switch");
    await this.click("#lyricsTiming");
    assert.ok(await p.isVisible("#lyricsTimingPanel"));
    await this.click("#lyricsWords");
    assert.ok((await p.inputValue("#lyricsText")).trim());
    await this.click("#lyricsLook");
    await this.time("motions","#openMotions");
    await this.screen("motions");
    await this.click('[data-motion="negative"]');
    assert.equal(await p.inputValue("#lyricMotion"),"negative");
    if(await p.isVisible("#motionClose"))await this.click("#motionClose");
    await this.panel("signature");
    await p.fill("#signText","Hime");
    assert.ok(await p.isChecked("#signOn"));
    for(const [id,value] of [["signStyle","negative"],["signMotion","orbit"],["signDrift","flag"],["signWindow","outro"]]){
      await p.selectOption("#"+id,value);
      assert.equal(await p.evaluate(id=>project.settings[id],id),value)
    }
    await this.click("#signDemo");
    await this.panel("looks");
    await p.selectOption("#format","tall");
    const initial=await p.inputValue("#layout");
    await this.click(p.locator("#lookGrid button").first());
    assert.equal(await p.inputValue("#format"),"tall");
    assert.equal(await p.inputValue("#layout"),initial);
    await this.panel("clips");
    for(const option of await p.locator("#autoStyles [data-edit]").all()){
      await this.click(option);
      assert.equal(await option.getAttribute("aria-pressed"),"true");
      assert.equal(await p.inputValue("#format"),"tall")
    }
    await this.click('[data-edit="musical"]');
    await this.panel("framing");
    await this.panel("style");
    const before=await p.inputValue("#layout");
    await this.click("#nextLayout");
    assert.notEqual(await p.inputValue("#layout"),before);
    await this.click("#prevLayout");
    assert.equal(await p.inputValue("#layout"),before);
    await this.click("#compositionList > summary");
    await this.click('button[data-layout="cd-night"]');
    assert.equal(await p.inputValue("#layout"),"cd-night");
    assert.ok(!await p.isVisible("#layoutGallery"))
  }
  // Drive the real finder for every distinct label. The main journey above
  // separately checks physical key, pointer and touch input.
  async sweep(){
    const report=await this.page.evaluate(async()=>{
      const q=$("settingQuery"),label=node=>node.firstChild.textContent;
      const paint=()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
      function matches(term){
        q.focus();q.value=term;
        q.dispatchEvent(new Event("input",{bubbles:true}));
        return [...$("settingResults").children]
      }
      const names=new Set([...matches("de").map(label),...studioLayouts.map(row=>row[1]),
        ...Object.values(motionNames),...Object.values(himeAutoProfiles).map(p=>p.title)]);
      const faults=[];
      for(const name of names){
        const button=matches(name).find(b=>label(b)===name);
        if(!button){faults.push([name,"absent"]);continue}
        button.click();await paint();
        const focus=document.activeElement,box=focus.closest("label")||focus;
        const {x,y,width,height}=box.getBoundingClientRect();
        const hit=document.elementFromPoint(x+width/2,y+height/2);
        if(focus===document.body||!$("settingsFinder").hidden||focus===q||focus.hidden||focus.disabled)
          faults.push([name,"sans cible",focus.id]);
        else if(!box.contains(hit))faults.push([name,"masqué",hit?.id||hit?.tagName]);
        document.querySelector("dialog[open]")?.close();
        if(!$("motionPicker").hidden)$("motionPicker").dispatchEvent(new Event("dismiss"))
      }
      return {labels:names.size,faults}
    });
    console.log("Recherche",this.width,JSON.stringify(report));
    assert.ok(report.labels>=120);
    this.issues.push(...report.faults)
  }
  async choices(){
    const p=this.page;
    const counts={};
    const values=selector=>p.locator(selector+" option").evaluateAll(options=>options.map(o=>o.value));
    await this.panel("style");
    const layouts=await values("#layout");
    for(const id of layouts){
      await this.click("#compositionList > summary");
      await this.click('button[data-layout="'+id+'"]');
      assert.equal(await p.inputValue("#layout"),id)
    }
    counts.layouts=layouts.length;
    await this.panel("lyrics");
    await this.click("#lyricsLook");await this.click("#openMotions");
    const motions=await p.locator("#motionList [data-motion]").all();
    for(const button of motions){
      if(!await p.isVisible("#motionPicker"))await this.click("#openMotions");
      const mode=await button.getAttribute("data-motion");
      await this.click(button);
      assert.equal(await p.inputValue("#lyricMotion"),mode)
    }
    counts.motions=motions.length;
    await this.painted("#motionList canvas");
    if(await p.isVisible("#motionPicker"))await this.click("#motionClose");
    await this.panel("looks");
    const looks=await p.locator("#lookGrid button").all();
    const format=await p.inputValue("#format"),layout=await p.inputValue("#layout");
    for(const button of looks){
      const id=(await button.getAttribute("id")).slice(5);
      await this.click(button);
      assert.ok(await p.evaluate(id=>project.settings.cutFx===himePresets[id].cutFx,id),id);
      assert.equal(await p.inputValue("#format"),format);
      assert.equal(await p.inputValue("#layout"),layout)
    }
    counts.looks=looks.length;
    await this.click("#panel-looks .look-tune > summary");
    for(const key of ["cutFx","grade"]){
      const options=await values("#"+key);
      for(const value of options){
        await p.selectOption("#"+key,value);
        assert.equal(await p.evaluate(id=>project.settings[id],key),value)
      }
      counts[key]=options.length
    }
    await this.panel("signature");
    for(const key of ["signWindow","signSpan","signEdge","signStyle","signMotion","signDrift","signPos","signFont"]){
      const options=await values("#"+key);
      for(const value of options){
        await p.selectOption("#"+key,value);
        assert.equal(await p.evaluate(id=>String(project.settings[id]),key),value)
      }
      counts[key]=options.length
    }
    assert.ok(counts.layouts>=24&&counts.motions>=32&&counts.looks>=22);
    console.log("Options",this.width,JSON.stringify(counts))
  }
  async montage(){
    const p=this.page;
    if(process.env.HIME_PROJECT){
      await this.click("#projectMenuButton");
      const pick=p.waitForEvent("filechooser");
      await this.click("#restore");
      await (await pick).setFiles(path.resolve(process.env.HIME_PROJECT));
      await this.click("#projectConfirm")
    }else{
      await this.panel("clips");
      const pick=p.waitForEvent("filechooser");
      await this.click("#clipDrop");
      await (await pick).setFiles(path.join(root,"exemples","Styles-Hime.mp4"))
    }
    await p.waitForFunction(()=>!importing&&!himePending&&selected()?.clips?.length===1,null,{timeout:150000});
    await this.panel("clips");
    await p.locator("#shotRail button").nth(1).waitFor();
    assert.equal(await p.textContent("#videoCount"),"1");
    const plan=()=>p.evaluate(()=>himePlan(selected()).map(c=>[c.t,c.indexInClip]));
    const before=await plan();
    assert.ok(before.length>2);
    await this.click(p.locator("#shotRail button").nth(1));
    await p.waitForFunction(()=>/^Plan 2 /.test($("shotName").textContent));
    assert.equal(await p.evaluate(()=>Math.abs(himeMusicalBlend(selected(),position,project.settings))),0);
    await this.click("#aheadShot");
    await p.waitForFunction(()=>/^Plan 3 /.test($("shotName").textContent));
    await this.painted("#shotRail canvas");
    await this.screen("plans");
    await this.click("#autoBuild");
    const after=await plan();
    assert.notDeepEqual(before,after);
    assert.deepEqual(before.map(x=>x[0]),after.map(x=>x[0]));
    await this.click("#undoCuts");assert.deepEqual(before,await plan())
  }
  async finish(){
    const p=this.page;
    await this.click("#quickDesc");
    assert.ok((await p.inputValue("#creditsText")).trim());
    await this.click("#closeCredits");
    await this.click("#projectMenuButton");
    const saved=p.waitForEvent("download");
    await this.click("#backup");
    const backup=await saved;
    assert.ok(backup.suggestedFilename().endsWith(".hime"));
    await this.click("#renameProject");
    await p.fill("#projectNameInput","Avant restauration");
    await this.click("#projectConfirm");
    assert.equal(await p.textContent("#projectTitle"),"Avant restauration");
    await this.click("#projectMenuButton");
    const pick=p.waitForEvent("filechooser");
    await this.click("#restore");
    await (await pick).setFiles({name:"Essai.hime",mimeType:"application/octet-stream",buffer:fs.readFileSync(await backup.path())});
    await this.click("#projectConfirm");
    await p.waitForFunction(()=>project.title==="Mon essai"&&project.settings.layout==="cd-night"&&!importing);
    await this.time("export","#openExport");
    await this.screen("export");
    await p.selectOption("#resolution","720");
    await p.selectOption("#fps","24");
    if(await p.isVisible("#destination"))await p.selectOption("#destination","download");
    if(await p.isVisible("#skipWaitRow"))await this.click("#skipWaitRow");
    await p.waitForFunction(()=>!$("startExport").disabled);
    if(process.env.HIME_RENDER&&this.width===1440){
      await this.click("#startExport");
      await p.locator("#videoDownload").waitFor({state:"visible",timeout:360000});
      const download=p.waitForEvent("download");
      await this.click("#videoDownload");
      const video=await download;
      assert.ok(fs.statSync(await video.path()).size>10000);
      assert.ok(await p.evaluate(()=>$("checkVideo").videoWidth>0));
      console.log("Export",video.suggestedFilename(),await p.textContent("#checkStatus"))
    }
    await this.click("#closeExport")
  }
}

// Fresh storage for every entry path, including the project picker. This
// makes a restore confirmation on top of an existing project a real failure.
async function homeJourneys(browser,width,height){
  const starts=["sky","mint","train","bloom","import","drop","open"];
  const profiles=new Set();
  for(const name of starts){
    const studio=await isolatedStudio(browser,width,height),p=studio.page;
    try{
      await p.locator("#homeHub").waitFor();
      if(name==="drop"){
        const art=fs.readFileSync(path.join(root,"exemples/portrait-hime.png"),"base64");
        await p.evaluate(encoded=>{
          const files=new DataTransfer();
          files.items.add(new File([Uint8Array.from(atob(encoded),c=>c.charCodeAt(0))],
            "Image.png",{type:"image/png"}));
          for(const type of ["dragover","drop"]){
            $("startDrop").dispatchEvent(new DragEvent(type,{bubbles:true,cancelable:true,dataTransfer:files}))
          }
        },art);
        await p.waitForFunction(()=>project.images.length===1&&!importing);
        assert.equal(await p.evaluate(()=>project.tracks.length),0);
        assert.ok(await p.isVisible("#imagesPane"));
        assert.ok(!await p.isVisible("#homeHub"));
        await studio.screen("start-drop");
        assert.deepEqual(studio.issues,[]);
        assert.deepEqual(studio.errors,[]);
        continue
      }else if(name==="import"||name==="open"){
        const pick=p.waitForEvent("filechooser");
        await studio.click(name==="import"?"#startImport":"#startOpen");
        const chooser=await pick;
        if(name==="import"){
          const songs=JSON.parse(fs.readFileSync(path.join(root,"exemples/sons-demo.json")));
          await chooser.setFiles([
            {name:"Afterglow.mp3",mimeType:"audio/mpeg",buffer:Buffer.from(songs.tracks[0],"base64")},
            {name:"Afterglow.lrc",mimeType:"text/plain",buffer:fs.readFileSync(path.join(root,"exemples/Afterglow.lrc"))}
          ]);
          await p.waitForFunction(()=>selected()?.lyrics?.includes("lavender")&&!importing)
        }else await chooser.setFiles(path.join(root,"exemples/Les-heures-bleues.hime"))
      }else await studio.click('[data-starter="'+name+'"]');
      await p.locator("#homeHub").waitFor({state:"hidden"});
      await p.waitForFunction(()=>selected()&&!importing&&!himePending);
      assert.equal(studio.taps,1);
      const snapshot=()=>p.evaluate(()=>JSON.stringify([project.title,selected().id,project.settings.layout,
        project.settings.format,project.settings.lyricMotion,project.settings.signText]));
      const initial=await snapshot();
      if(name!=="import"&&name!=="open")profiles.add(await p.evaluate(()=>JSON.stringify(project.settings)));
      await studio.screen("start-"+name);
      await studio.click("#homeButton");
      await p.locator("#homeHub").waitFor();
      await studio.click("#enterStudio");
      await p.locator("#homeHub").waitFor({state:"hidden"});
      assert.equal(await snapshot(),initial,"La reprise a remplacé le projet "+name);
      if(name==="sky"||name==="mint"){
        if(!await p.isVisible("#mediaLibrary"))await studio.click("#switchPane");
        const imageField=name==="sky"?"backId":"coverId";
        const original=await p.evaluate(key=>selected()[key],imageField);
        const art=p.waitForEvent("filechooser");
        await studio.click("#swapArt");
        await (await art).setFiles(path.join(root,"exemples/portrait-hime.png"));
        await p.waitForFunction(([key,id])=>selected()[key]&&selected()[key]!==id&&!importing,[imageField,original]);
        const before=await p.evaluate(key=>[selected()[key],selected().cues.map(c=>c.text)],imageField);
        const sounds=JSON.parse(fs.readFileSync(path.join(root,"exemples/sons-demo.json")));
        const song=p.waitForEvent("filechooser");
        await studio.click("#swapSong");
        await (await song).setFiles({name:"Essai.mp3",mimeType:"audio/mpeg",buffer:Buffer.from(sounds.tracks[1],"base64")});
        await p.waitForFunction(()=>!selected().exampleSound);
        assert.deepEqual(await p.evaluate(key=>[selected()[key],selected().cues.map(c=>c.text)],imageField),before)
      }
      assert.deepEqual(studio.issues,[]);
      assert.deepEqual(studio.errors,[])
    }finally{
      await p.context().close()
    }
  }
  assert.equal(profiles.size,4);
  console.log("Accueil",width,starts.join(", "))
}

(async()=>{
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    const run=sizes.filter(([width])=>!process.env.HIME_WIDTH||width===Number(process.env.HIME_WIDTH));
    assert.ok(run.length,"HIME_WIDTH doit correspondre à un des écrans de test");
    for(const [width,height]of run){
      if(process.env.HIME_HUB)await homeJourneys(browser,width,height);
      const s=await isolatedStudio(browser,width,height);
      try{
        await s.start();
        await s.search();
        await s.edit();
        await s.finish();
        if(process.env.HIME_OPTIONS)await s.choices();
        if(process.env.HIME_MONTAGE)await s.montage();
        if(process.env.HIME_SWEEP)await s.sweep();
        assert.deepEqual(s.issues,[]);
        assert.deepEqual(s.errors,[])
      }finally{
        console.log(width,JSON.stringify({activations:s.taps,ms:s.timings,issues:s.issues,errors:s.errors}));
        await s.page.context().close()
      }
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
