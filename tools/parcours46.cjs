"use strict";
// Requires Playwright with Chromium installed, or CHROMIUM=/path/to/chromium.
// node tools/parcours46.cjs tests four viewports. HIME_WIDTH selects one.
// HIME_OFFLINE=1 exercises the standalone build. HIME_OUTPUT saves screenshots.
// HIME_SWEEP=1 checks named search destinations and HIME_OPTIONS=1 visits
// every layout, motion, look and multiple selector lists. HIME_RENDER=1 also
// encodes a short video from the bundled demo. HIME_ROOT compares a git archive.
// HIME_HUB=1 checks project history, isolated example URLs and local recovery.
// HIME_SETTINGS=1 exercises inspector jumps and saves the custom player settings.
// HIME_MONTAGE=1 checks automatic cuts, optionally with HIME_PROJECT=/path/to/fixture.hime.
// Requests are answered from the selected local checkout, never a live site.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const root=fs.realpathSync(process.env.HIME_ROOT||path.join(__dirname,".."));
const origin="http://127.0.0.1:8519";
const file=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";
const studioURL=origin+"/"+file;
const out=process.env.HIME_OUTPUT;
const sizes=[[1440,900],[390,844],[1024,768],[320,680]];

async function isolatedStudio(browser,width,height){
  const touch=width<500;
  const context=await browser.newContext({viewport:{width,height},reducedMotion:"reduce",
    serviceWorkers:"block",isMobile:touch,hasTouch:touch,permissions:[]});
  const page=await context.newPage();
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
  const result=await page.goto(studioURL);
  assert.equal(page.url(),studioURL);
  assert.ok(result.ok()&&(await result.body()).equals(fs.readFileSync(path.join(root,file))));
  await page.evaluate(()=>studioReady);
  await page.locator("#startProject").waitFor();
  assert.equal(await page.locator("[data-open-project]").count(),0);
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
      const ids=["homeHub","projectHistory","inspectorScroll","settingResults","cutPanel","videosPane","shotRail"];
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
  }
  async newProject(){
    await this.click("#startProject");
    await this.page.locator("#homeHub").waitFor({state:"hidden"});
    await this.page.waitForFunction(()=>!loading&&!importing);
    assert.deepEqual(await this.page.evaluate(()=>[project.tracks.length,project.images.length]),[0,0]);
    assert.ok(await this.page.isVisible("#format"));
    assert.equal(await this.page.locator("#buildList,#buildSing,#quickBuild").count(),0)
  }
  async rename(title){
    await this.click("#renameProject");
    await this.page.fill("#projectNameInput",title);
    await this.click("#projectConfirm");
    assert.equal(await this.page.textContent("#projectTitle"),title)
  }
  async history(size){
    const p=this.page;
    await p.locator("#startProject").waitFor();
    await p.waitForFunction(n=>$("projectHistory").querySelectorAll("[data-open-project]").length===n,size);
    assert.equal(await p.locator("#projectHistory [data-delete-project]").count(),size);
    assert.ok(!await p.isVisible("#demo"));
    return p.locator("#projectHistory [data-open-project]").evaluateAll(nodes=>nodes.map(el=>el.dataset.openProject))
  }
  async open(id){
    await this.click('[data-open-project="'+id+'"]');
    await this.page.locator("#homeHub").waitFor({state:"hidden"});
    await this.page.waitForFunction(()=>!loading&&!importing)
  }
  async backup(){
    await this.click("#projectMenuButton");
    const [download]=await Promise.all([this.page.waitForEvent("download"),this.click("#backup")]);
    assert.ok(download.suggestedFilename().endsWith(".hime"));
    return {name:"Essai.hime",mimeType:"application/octet-stream",buffer:fs.readFileSync(await download.path())}
  }
  async restore(projectFile){
    const p=this.page;
    await this.click("#projectMenuButton");
    const [pick]=await Promise.all([p.waitForEvent("filechooser"),this.click("#restore")]);
    const old=await p.evaluateHandle(()=>project);
    try{
      await pick.setFiles(projectFile);
      await p.waitForFunction(previous=>project!==previous&&!loading&&!importing,old,{timeout:60000})
    }finally{await old.dispose()}
  }
  async start(){
    const p=this.page;
    await this.history(0);
    assert.equal(await p.locator("#homeHub [data-starter]").count(),0);
    await this.screen("empty");
    await this.homeControls();
    await this.newProject();
    if(await p.isVisible("#themeSwitch")){
      const mode=await p.getAttribute("#themeSwitch","aria-pressed");
      await this.click("#themeSwitch");
      assert.notEqual(await p.getAttribute("#themeSwitch","aria-pressed"),mode);
      await this.screen("theme");
      await this.click("#themeSwitch");
      assert.equal(await p.getAttribute("#themeSwitch","aria-pressed"),mode)
    }
    await this.click("#demo");
    await p.waitForFunction(()=>project.tracks.length===2&&!$("demo").disabled);
    await this.screen("demo");
    const title=await p.textContent("#projectTitle");
    await this.click("#homeButton");
    const [id]=await this.history(1);
    await this.open(id);
    assert.equal(await p.textContent("#projectTitle"),title);
    assert.equal(await p.evaluate(()=>project.tracks.length),2);
    for(const library of ["images","videos","audio"]){
      if(!await p.isVisible("#mediaLibrary"))await this.click("#switchPane");
      assert.ok(await p.isVisible("#"+library+"Pane"));
      if(library==="videos")await this.screen("videos")
    }
    await this.rename("Mon essai");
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
    assert.equal(await p.locator("#panel-lyrics #karaokeOn").count(),1);
    assert.equal(await p.locator("#fxHighlightRow").count(),0);
    const karaoke=await p.isChecked("#karaokeOn");
    for(const value of [!karaoke,karaoke]){
      await this.click("#karaokeOn + .switch");
      assert.equal(await p.isChecked("#karaokeOn"),value);
      assert.equal(await p.evaluate(()=>project.settings.karaokeOn),value);
      assert.equal(await p.isVisible("#karaokeGuide"),value);
      const id=value?"karaokeGuide":"lyricCase";
      const before=await p.inputValue("#"+id);
      for(const option of await p.locator("#"+id+" option").evaluateAll(options=>options.map(o=>o.value))){
        await p.selectOption("#"+id,option);
        assert.equal(await p.evaluate(id=>project.settings[id],id),option);
      }
      await p.selectOption("#"+id,before);
      assert.equal(await p.inputValue("#lyricMotion"),"negative");
    }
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
  async settings(){
    const p=this.page;
    const jump=async(pane,label)=>{
      const link=p.locator("#panel-"+pane+" .section-links").getByRole("button",{name:label,exact:true});
      await this.click(link);
      await this.frame();
      const bounds=await link.evaluate(b=>{
        const target=$(b.getAttribute("aria-controls"));
        const box=target.getBoundingClientRect(),scroll=$("inspectorScroll").getBoundingClientRect();
        return [target.tagName!=="DETAILS"||target.open,box.top>=b.getBoundingClientRect().bottom-2,
          box.top<scroll.bottom-4,b.getAttribute("aria-pressed")]
      });
      assert.deepEqual(bounds,[true,true,true,"true"],pane+" / "+label+" "+bounds)
    };
    const seek=async(term,id)=>{
      await p.keyboard.press("Control+k");
      await p.fill("#settingQuery",term);
      await p.press("#settingQuery","Enter");
      await this.frame();
      assert.equal(await p.evaluate(()=>document.activeElement.id),id,term)
    };
    await seek("nightcore","speedNight");
    await seek("vitesse","playbackSpeed");
    await p.keyboard.press("Escape");
    await this.panel("style");
    await p.selectOption("#layout","vinyl-crystal");
    await jump("style","Vibrations");
    await this.click('[data-shake="hard"]');
    assert.ok(await p.isChecked("#shakeOn"));
    assert.equal(await p.inputValue("#shakeAmount"),"76");
    await this.click('[data-shake="gentle"]');
    await p.fill("#shakeAmount","51");
    assert.equal(await p.getAttribute('[data-shake="gentle"]',"aria-pressed"),"false");
    await this.screen("vibration");
    await jump("style","Bandes");
    await this.click("label:has(#barsWave) span");
    await p.fill("#barsOpacity","78");
    await p.fill("#barsFade","86");
    await p.fill("#barsFadeOpacity","7");
    await this.click("label:has(#barsOn) span");
    assert.equal(await p.inputValue("#barsFadeOpacity"),"7");
    await this.screen("fondu");
    await jump("style","Couleurs");
    await p.fill("#templateBack","#eaf3ff");
    await p.fill("#templateBackOpacity","52");
    await p.fill("#templateAccent","#ec968a");
    await p.fill("#templateAccentStrength","63");
    await p.fill("#templateInk","#3f1858");
    await p.fill("#templateInkStrength","84");
    await this.screen("opacite");
    const expected={layout:"vinyl-crystal",shakeOn:true,shakeAmount:51,barsOpacity:78,barsFade:86,
      barsFadeOpacity:7,barsWave:false,barsOn:true,templateBackOpacity:52,templateAccentStrength:63,templateInkStrength:84};
    const states=await p.evaluate(async keys=>{
      const {p}=await readProject(projectBlob());
      return [p.settings,himePersonalStyle(project.settings).patch].map(s=>Object.fromEntries(keys.map(k=>[k,s[k]])))
    },Object.keys(expected));
    assert.deepEqual(states,[expected,expected]);
    await jump("style","Modèle");
    await seek("opacite du fond","templateBackOpacity");
    await seek("fondu des bordures","barsFade");
    for(const [pane,label] of [["signature","Position"],["framing","Portrait"],["looks","Transitions"],["clips","Rythme"]]){
      await this.panel(pane);
      await jump(pane,label)
    }
    console.log("Raccourcis, réglages, projet et style",this.width,"OK")
  }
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
      await this.restore(path.resolve(process.env.HIME_PROJECT))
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
    const backup=await this.backup();
    await this.rename("Avant restauration");
    await this.restore(backup);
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

// Use the same browser profile through the whole sequence. The two sources
// deliberately share a filename. Importing A's backup reuses its media IDs.
async function historyJourneys(browser,width,height){
  const s=await isolatedStudio(browser,width,height),p=s.page;
  try{
    const songs=JSON.parse(fs.readFileSync(path.join(root,"exemples/sons-demo.json")));
    async function importPair(i,title){
      if(!await p.isVisible("#mediaLibrary"))await s.click("#switchPane");
      if(!await p.isVisible("#pickAudio"))await s.click("#switchPane");
      const [pick]=await Promise.all([p.waitForEvent("filechooser"),s.click(i?"#pickAudio":"#emptyPrompt")]);
      await pick.setFiles([
        {name:"Piste.mp3",mimeType:"audio/mpeg",buffer:Buffer.from(songs.tracks[i],"base64")},
        {name:"Piste.lrc",mimeType:"text/plain",buffer:Buffer.from("[00:00.15]"+title)}
      ]);
      await p.waitForFunction(t=>selected()?.lyrics?.includes(t)&&!importing,title);
      await p.selectOption("#format",i?"square":"tall");
      await s.rename(title)
    }
    const snapshot=()=>p.evaluate(async()=>{
      const tr=selected(),file=files.get(tr.fileId);
      return {title:project.title,format:project.settings.format,lyrics:tr.lyrics,
        cues:tr.cues.map(c=>[c.t,c.text]),bytes:file.size,
        sample:Array.from(new Uint8Array(await file.slice(1024,1064).arrayBuffer()))}
    });
    const reload=async count=>{
      await p.reload();
      await p.evaluate(()=>studioReady);
      assert.equal(p.url(),studioURL);
      return s.history(count)
    };
    await s.newProject();
    await importPair(0,"Clair de lune");
    const a=await snapshot();
    await s.click("#homeButton");
    const [first]=await s.history(1);
    assert.deepEqual(await reload(1),[first]);
    for(const key of ["Space","Control+k","Escape"]){
      await p.keyboard.press(key);await s.frame();
      assert.ok(await p.isVisible("#homeHub"),key);
      assert.ok(!await p.isVisible("#settingsFinder"),key)
    }
    await s.open(first);
    assert.deepEqual(await snapshot(),a);
    const backup=await s.backup();
    await s.click("#projectMenuButton");
    await s.click("#newProject");
    await p.waitForFunction(()=>!project.tracks.length&&!loading&&!importing);
    await importPair(1,"Marée haute");
    const b=await snapshot();
    assert.notEqual(a.bytes,b.bytes);
    await s.click("#homeButton");
    const pair=await s.history(2);
    const second=pair.find(id=>id!==first);
    assert.ok(pair.includes(first)&&second!==undefined);
    await s.open(second);
    assert.deepEqual(await snapshot(),b);
    await s.restore(backup);
    assert.deepEqual(await snapshot(),a);
    await s.rename("Copie de lune");
    await s.click("#homeButton");
    const entries=await s.history(3);
    const copy=entries.find(id=>!pair.includes(id));
    assert.equal(new Set(entries).size,3);
    await s.screen("history");
    const remove='[data-delete-project="'+first+'"]';
    await s.click(remove);await s.click("#projectCancel");
    assert.deepEqual(await s.history(3),entries);
    await s.click(remove);await s.click("#projectConfirm");
    assert.deepEqual(new Set(await s.history(2)),new Set([second,copy]));
    assert.deepEqual(new Set(await reload(2)),new Set([second,copy]));
    await s.open(copy);
    assert.deepEqual(await snapshot(),{...a,title:"Copie de lune"});
    await s.click("#homeButton");
    await s.history(2);
    await s.open(second);
    assert.deepEqual(await snapshot(),b);
    // A second tab shares IndexedDB. Exercise the fallback for browsers
    // without database enumeration and ensure it cannot overwrite B.
    const side=await p.context().newPage();
    side.setDefaultTimeout(18000);
    side.on("pageerror",error=>s.errors.push(error.message));
    await side.addInitScript(()=>Object.defineProperty(indexedDB,"databases",{value:undefined}));
    await side.goto(studioURL);
    await side.click('[data-open-project="'+second+'"]');
    await side.getByText(/autre onglet/).first().waitFor();
    assert.ok(await side.isVisible("#homeHub"));
    await side.click('[data-open-project="'+copy+'"]');
    await side.locator("#homeHub").waitFor({state:"hidden"});
    assert.equal(await side.textContent("#projectTitle"),"Copie de lune");
    await side.click("#homeButton");
    await side.locator("#startProject").waitFor();
    await side.close();
    assert.deepEqual(await snapshot(),b);
    await s.click("#homeButton");
    await s.history(2);
    const [chooser]=await Promise.all([p.waitForEvent("filechooser"),s.click("#startOpen")]);
    await chooser.setFiles(backup);
    await p.locator("#homeHub").waitFor({state:"hidden"});
    assert.deepEqual(await snapshot(),a);
    await s.click("#homeButton");
    await s.history(3);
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
    await s.screen("start-drop");
    await s.click("#homeButton");
    const ids=await s.history(4);
    // Older builds stored the only project in the unsuffixed database.
    // A newer recovery journal should win on opening it, without replacing
    // any of the four independent projects saved by this browser session.
    await p.evaluate(async()=>{
      const request=indexedDB.open("hime-studio-montage",1);
      request.onupgradeneeded=()=>{
        request.result.createObjectStore("project");
        request.result.createObjectStore("media")
      };
      const db=await reqResult(request);
      const tx=db.transaction("project","readwrite"),done=txDone(tx);
      const old={...blankProject(),title:"Ancien projet",savedAt:1};
      tx.objectStore("project").put(old,"current");
      await done;
      db.close();
      const draft={...old,title:"Ancien projet récupéré",savedAt:2};
      localStorage.setItem("hime-studio-reprise-v1",JSON.stringify({p:draft,media:[]}))
    });
    assert.deepEqual(new Set(await reload(5)),new Set([...ids,"main"]));
    await s.open("main");
    assert.equal(await p.textContent("#projectTitle"),"Ancien projet récupéré");
    await s.click("#homeButton");
    await s.history(5);
    await s.open(second);
    assert.deepEqual(await snapshot(),b);
    assert.deepEqual(s.issues,[]);
    assert.deepEqual(s.errors,[]);
    console.log("Historique",width,"création, sauvegarde, copie, annulation, suppression, isolation et réouverture OK")
  }finally{await p.context().close()}
}

// Follow the public example URLs in one storage context. A different example
// must not inherit the previous song, visual, or user edits.
async function exampleJourneys(browser,width,height){
  const studio=await isolatedStudio(browser,width,height),p=studio.page;
  const links={etoiles:"sky",pasteque:"mint",minuit:"train",beaute:"bloom"};
  const profiles=new Set();
  try{
    for(const [key,name] of Object.entries(links)){
      await p.goto(studioURL+"?essai="+key);
      await p.evaluate(()=>studioReady);
      await p.waitForFunction(name=>selected()?.himeStarter===name&&!importing&&!loading,name);
      await p.locator("#homeHub").waitFor({state:"hidden"});
      profiles.add(await p.evaluate(()=>JSON.stringify(project.settings)));
      await studio.screen("start-"+name);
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
      await p.evaluate(()=>flushSave())
    }
    assert.equal(profiles.size,4);
    await p.goto(studioURL+"?essai=etoiles");
    await p.evaluate(()=>studioReady);
    await p.waitForFunction(()=>selected()?.himeStarter==="sky"&&!loading&&!importing);
    assert.ok(!await p.evaluate(()=>selected().exampleSound));
    await p.goto(studioURL);
    const entries=await studio.history(4);
    assert.ok(entries.includes("modele-sky"));
    await studio.open("modele-sky");
    assert.equal(await p.evaluate(()=>selected()?.himeStarter),"sky");
    assert.ok(!await p.evaluate(()=>selected().exampleSound));
    if(width===1440&&!process.env.HIME_OFFLINE){
      for(const key of ["1","clip","atelier","chant","reprise"]){
        await p.goto(studioURL+"?essai="+key);
        await p.evaluate(()=>studioReady);
        assert.ok(!await p.isVisible("#homeHub"),key);
        if(key==="atelier")assert.ok(await p.isVisible("#practice"));
        else assert.ok(await p.evaluate(()=>project.tracks.length>0),key)
      }
    }
    assert.deepEqual(studio.issues,[]);
    assert.deepEqual(studio.errors,[]);
    console.log("Liens directs",width,Object.keys(links).join(", "))
  }finally{await p.context().close()}
}

(async()=>{
  if(out)fs.mkdirSync(out,{recursive:true});
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    const run=sizes.filter(([width])=>!process.env.HIME_WIDTH||width===Number(process.env.HIME_WIDTH));
    assert.ok(run.length,"HIME_WIDTH doit correspondre à un des écrans de test");
    for(const [width,height]of run){
      if(process.env.HIME_HUB){
        await historyJourneys(browser,width,height);
        await exampleJourneys(browser,width,height)
      }
      const s=await isolatedStudio(browser,width,height);
      try{
        await s.start();
        await s.search();
        await s.edit();
        await s.finish();
        if(process.env.HIME_OPTIONS)await s.choices();
        if(process.env.HIME_MONTAGE)await s.montage();
        if(process.env.HIME_SWEEP)await s.sweep();
        if(process.env.HIME_SETTINGS)await s.settings();
        assert.deepEqual(s.issues,[]);
        assert.deepEqual(s.errors,[])
      }finally{
        console.log(width,JSON.stringify({activations:s.taps,ms:s.timings,issues:s.issues,errors:s.errors}));
        await s.page.context().close()
      }
    }
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
