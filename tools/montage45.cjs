// CHROMIUM=/usr/bin/chromium node tools/montage45.cjs http://127.0.0.1:8455/ song.wav rush.mp4
// For one MP4 with its own soundtrack pass - instead of song.wav.
// Optional HIME_RENDER=/absolute/folder saves the real MP4 export and its editable .hime.
// Use HIME_TALL=1 for the accelerated 9:16 journey, HIME_BPM=120 for a known tempo.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const [url,song,file]=process.argv.slice(2);
const dir=process.env.HIME_RENDER,tall=!!process.env.HIME_TALL,embedded=song==="-";
const out=suffix=>path.join(dir,"Musical"+(tall?"-vertical":"")+suffix);
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  const p=await browser.newPage({viewport:{width:1540,height:950},reducedMotion:"reduce",serviceWorkers:"block"});
  const errors=[];
  p.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
  p.setDefaultTimeout(45000);
  try{
    await p.goto(url||"http://127.0.0.1:8455/");
    await p.evaluate(()=>studioReady);
    if(!new URL(p.url()).searchParams.has("essai"))await p.click("#startProject");
    await p.locator("#homeHub").waitFor({state:"hidden"});
    if(!embedded){
      await p.setInputFiles("#audioFiles",song);
      await p.waitForFunction(()=>!!selected()&&!importing)
    }
    if(tall){
      await p.selectOption("#format","tall");
      await p.click("#speedToggle");await p.click("#speedNight");await p.click("#speedToggle")
    }
    await p.click("#quickClips");
    assert.equal(await p.isChecked("#autoStart"),true);
    const start=Date.now();
    if(embedded){
      if(!await p.isVisible("#pickVideo"))await p.click("#switchPane");
      const picker=p.waitForEvent("filechooser");
      await p.click("#pickVideo");
      await (await picker).setFiles(file)
    }else await p.setInputFiles("#clipFiles",file);
    await p.waitForFunction(()=>!himePending&&selected().clips?.length===1,null,{timeout:120000});
    const result=await p.evaluate(()=>{
      const tr=selected(),map=rhythmFor(tr).map,cuts=himePlan(tr);
      return {cuts,speed:lineup.speed,bpm:map.bpm,format:project.settings.format,mode:tr.clipMode,
        scenes:tr.clips[0].scenes,beats:map.beats.map(b=>b.t),message:$("clipStatus").textContent}
    });
    console.log("Import",Date.now()-start,"ms",result.mode,result.format,result.speed,result.bpm,"BPM",result.scenes?.length,"scènes",result.message);
    console.log(result.cuts.map(c=>c.t+" "+(c.fx||"–")+" @"+c.indexInClip.toFixed(2)).join(", "));
    const {cuts,beats}=result;
    if(dir)fs.writeFileSync(out(".json"),JSON.stringify(result,null,2));
    assert.equal(result.mode,"musical");
    assert.equal(result.format,tall?"tall":"wide");
    assert.equal(result.speed,tall?1.25:1);
    assert.ok(cuts.length>2 && cuts.some(c=>c.fx&&c.fx!=="none"));
    assert.ok(cuts.every(c=>c.duration/result.speed>=.53));
    const onBeat=cuts.slice(1).filter(c=>beats.some(b=>Math.abs(c.t-b)<.016));
    console.log(onBeat.length,"coupes sur une attaque /",cuts.length-1);
    if(process.env.HIME_BPM){
      assert.ok(Math.abs(result.bpm-Number(process.env.HIME_BPM))<=1);
      assert.equal(onBeat.length,cuts.length-1)
    }
    const plan=()=>p.evaluate(()=>himePlan(selected()).map(c=>[c.t,c.indexInClip]));
    const original=await plan();
    assert.equal(await p.textContent("#videoCount"),"1");
    if(!tall&&process.env.HIME_BPM){
      await p.click("#speedToggle");await p.click("#speedNight");
      assert.ok((await p.textContent("#activeSummary")).includes((Number(process.env.HIME_BPM)*1.25)+" BPM"));
      await p.click("#speedNormal");await p.click("#speedToggle");
      assert.deepEqual(await plan(),original)
    }
    async function checkStill(index){
      const [t,blend]=await p.evaluate(()=>[position,himeMusicalBlend(selected(),position,project.settings)]);
      assert.ok(t>=cuts[index].t && t<cuts[index].t+.5*cuts[index].duration);
      assert.equal(Math.abs(blend),0,"Pausing on a thumbnail must show one shot only")
    }
    await p.locator("#shotRail button").nth(1).click();await checkStill(1);
    await p.click("#aheadShot");await checkStill(2);
    await p.click("#editFine summary");
    await p.locator("#cutReel button").nth(2).click();
    assert.ok(Math.abs(await p.evaluate(()=>position)-cuts[2].t)<.001);
    await p.click("#editFine summary");
    await p.click("#backShot");await p.click("#backShot");
    await p.selectOption("#musicFx","soft");assert.equal(await p.evaluate(()=>selected().musicFx),"soft");
    await p.selectOption("#musicFx","dry");assert.equal(await p.evaluate(()=>selected().musicFx),"dry");
    await p.selectOption("#musicFx","auto");
    await p.selectOption("#musicView","layout");assert.equal(await p.evaluate(()=>selected().musicFull),false);
    assert.equal(await p.isChecked("#clipBare"),false);
    await p.selectOption("#musicView","full");
    assert.equal(await p.isChecked("#clipBare"),true);
    await p.click("#clipBare + .switch");
    assert.equal(await p.inputValue("#musicView"),"layout");
    await p.click("#clipBare + .switch");
    assert.equal(await p.inputValue("#musicView"),"full");
    await p.click("#autoBuild");
    const rerolled=await plan();
    assert.deepEqual(original.map(x=>x[0]),rerolled.map(x=>x[0]));
    assert.notDeepEqual(original,rerolled);
    await p.click("#undoCuts");assert.deepEqual(await plan(),original);
    await p.click("#continuousClip");assert.equal(await p.textContent("#activeLabel"),"Lecture continue");
    await p.click("#undoCuts");assert.deepEqual(await plan(),original);
    // Observe actual draws, including the last decoded frame held on a seek.
    // Avoid reading back every video pixel and changing the preview cadence.
    await p.waitForFunction(()=>document.querySelectorAll("#shotRail canvas").length &&
      [...document.querySelectorAll("#shotRail canvas")].every(c=>c.getContext("2d").getImageData(16,16,1,1).data[3]));
    await p.evaluate(()=>{
      const stats=window.mixCheck={frames:0,photo:0,empty:0,overlap:0,seen:[]};
      const paint=drawMovingBackground,draw=CanvasRenderingContext2D.prototype.drawImage;
      const seen=new Set();
      let active=null;
      drawMovingBackground=function(ctx,bg,tr,w,h,t,...rest){
        if(!playing||tr!==selected())return paint(ctx,bg,tr,w,h,t,...rest);
        const count=stats.frames;
        active=ctx;
        try{return paint(ctx,bg,tr,w,h,t,...rest)}
        finally{
          active=null;
          if(count===stats.frames)stats.empty++;
          else{
            if(stats.frames-count>1)stats.overlap++;
            seen.add(himeFindCut(himePlan(tr),t).t);stats.seen=[...seen]
          }
        }
      };
      CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
        if(active===this){
          stats.frames++;
          if(img===defaultArt)stats.photo++
        }
        return draw.call(this,img,...args)
      }
    });
    await p.click("#playEdit");
    const last=cuts.at(-1);
    await p.waitForFunction(t=>position>=t,Math.min(last.t+.14,28),{timeout:60000});
    if(await p.evaluate(()=>playing))await p.click("#playEdit");
    await p.waitForFunction(()=>!playing);
    const stats=await p.evaluate(()=>window.mixCheck);
    console.log("Aperçu",stats);
    assert.equal(stats.empty,0);assert.equal(stats.photo,0);
    assert.ok(stats.overlap>0&&stats.seen.length>=3);
    if(last.t<28)assert.equal(stats.seen.length,cuts.length);
    assert.match(await p.textContent("#shotName"),/Plan [0-9]+ \/ [0-9]+/);
    await p.evaluate(()=>seekTo(0));
    const saved=await p.evaluate(async()=>{
      const payload=await readProject(projectBlob());
      await installProject(payload);await rhythmFor(selected()).ready;panel("clips");
      return {n:payload.blobs.size,mode:selected().clipMode,fx:selected().musicFx,full:selected().musicFull}
    });
    assert.deepEqual(saved,{n:embedded?1:2,mode:"musical",fx:"auto",full:true});
    assert.deepEqual(await plan(),original);
    for(const [width,height] of [[390,830],[1112,728],[1540,950]]){
      await p.setViewportSize({width,height});
      await p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
      const overflow=await p.evaluate(()=>["cutPanel","autoStyles","musicalSettings","shotRail"].filter(key=>{
        const el=$(key);return el.scrollWidth>el.clientWidth+1
      }));
      assert.deepEqual(overflow,[],String(width));
      if(dir)await p.screenshot({path:out("-"+width+".jpg"),quality:90})
    }
    if(dir){
      const backup=p.waitForEvent("download");
      await p.click("#projectMenuButton");await p.click("#backup");
      await (await backup).saveAs(out(".hime"));
      await p.click("#openExport");
      await p.selectOption("#resolution","720");await p.selectOption("#fps","30");
      await p.selectOption("#destination","download");
      if(await p.isVisible("#skipWaitRow"))await p.locator("#skipWaitRow").click();
      await p.waitForFunction(()=>!$("startExport").disabled);
      console.log(await p.textContent("#exportInfo"));
      await p.click("#startExport");
      await p.waitForFunction(()=>!exporting,null,{timeout:480000});
      console.log(await p.textContent("#exportInfo"),await p.textContent("#checkStatus"));
      const download=p.waitForEvent("download");await p.click("#videoDownload");
      await (await download).saveAs(out(".mp4"))
    }
    assert.deepEqual(errors,[]);
    console.log("Import, montage, transitions, navigation, annulation et réouverture OK")
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
