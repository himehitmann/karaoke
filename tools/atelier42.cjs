const {chromium}=require("playwright"),assert=require("node:assert/strict"),fs=require("node:fs");
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:910},reducedMotion:"reduce"});
  p.setDefaultTimeout(60000);
  const errors=[];
  p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
  await p.goto(process.argv[2]||"http://127.0.0.1:8423/",{waitUntil:"domcontentloaded"});
  await p.evaluate(()=>studioReady);
  if(!new URL(p.url()).searchParams.has("essai"))await p.click("#startProject");
  await p.locator("#homeHub").waitFor({state:"hidden"});
  await p.evaluate(()=>importPracticeSounds());
  await p.waitForFunction(()=>project.tracks.length===2);
  await p.click("#quickLyrics");
  for(const id of ["lyricsWords","lyricsTiming","lyricsLook","lyricsScene"]){
    await p.click("#"+id);
    for(const panel of ["lyricsTextPanel","lyricsTimingPanel","lyricsLookPanel"])assert.ok(await p.isVisible("#"+panel))
  }
  assert.ok(await p.isVisible("#stagePick"));
  await p.click("#subjectBehind + .switch");
  assert.ok(await p.isVisible("#stageDepth"));
  await p.click("#subjectBehind + .switch");
  await p.click("#lyricsLook");await p.click("#openMotions");
  await p.click('[data-motion="negative"]');
  assert.equal(await p.inputValue("#lyricMotion"),"negative");
  assert.ok(await p.isChecked("#fxNegativeAuto"));
  if(process.env.SHEET){
    const sheet=await p.evaluate(()=>{
      const cv=document.createElement("canvas"),out=document.createElement("canvas");
      cv.width=640;cv.height=360;out.width=1280;out.height=1440;
      const ctx=out.getContext("2d");
      for(const [i,layout] of ["vinyl","vinyl-airy","stream-player","cd-astral","winter-player","sky-player","lyric-notebook","mist-player"].entries()){
        renderFrame(cv,1.7,lineup,{...project.settings,layout,lyricMotion:i%2?"negative":"kinetic",lyricsOn:true});
        ctx.drawImage(cv,i%2*640,Math.floor(i/2)*360)
      }
      return out.toDataURL().split(",")[1]
    });
    fs.writeFileSync(process.env.SHEET,Buffer.from(sheet,"base64"))
  }
  await p.click('[data-panel="looks"]');
  for(const format of ["wide","square","tall","portrait","custom"]){
    await p.selectOption("#format",format);
    const results=await p.evaluate(()=>{
      const s=project.settings,initial=[s.format,s.resolution,s.layout,...dimensions(s)].join("/");
      return Object.keys(himeLooks).filter(id=>{
        $("look-"+id).click();
        return [s.format,s.resolution,s.layout,...dimensions(s)].join("/")!==initial||s.cutFx!==himePresets[id].cutFx
      })
    });
    assert.deepEqual(results,[],format)
  }
  await p.click("#onlyGrade + .switch");
  assert.ok(await p.isChecked("#onlyGrade"));
  assert.deepEqual(await p.evaluate(()=>{
    const s=project.settings,initial=JSON.stringify({...s,grade:0,gradeOnModel:0});
    return Object.keys(himeLooks).filter(id=>{
      $("look-"+id).click();
      return JSON.stringify({...s,grade:0,gradeOnModel:0})!==initial||s.grade!==himePresets[id].grade
    })
  }),[]);
  for(const width of [390,320]){
    await p.setViewportSize({width,height:800});
    await p.keyboard.press("Control+k");
    await p.fill("#settingQuery","derrière");
    await p.keyboard.press("Enter");
    await p.waitForFunction(()=>document.activeElement.id==="subjectBehind");
    assert.ok(await p.isVisible("#stagePick"));
    assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
  }
  assert.deepEqual(errors,[]);console.log("Paroles, suivi, négatif et 22 styles × 5 formats OK")
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
