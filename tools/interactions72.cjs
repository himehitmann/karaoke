"use strict";
// CHROMIUM=/usr/bin/chromium node tools/interactions72.cjs
// Measure bursts in a real project. Assert counts and final state, not CPU speed.
const assert=require("node:assert/strict"),path=require("node:path");
const {chromium}=require("playwright");
const root=path.join(__dirname,".."),origin="https://hime.test/";
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:920},deviceScaleFactor:1,reducedMotion:"reduce",serviceWorkers:"block"});
    const errors=[];
    page.on("pageerror",error=>errors.push(error.message));
    await page.route("**/*",route=>{
      const url=route.request().url();
      if(!url.startsWith(origin))return route.abort();
      const name=new URL(url).pathname.slice(1)||"index.html";
      const file=name==="studio.js"&&process.env.HIME_STUDIO ? path.resolve(process.env.HIME_STUDIO) : path.join(root,name);
      return route.fulfill({path:file})
    });
    await page.goto(origin);
    await page.evaluate(()=>studioReady);
    await page.click("#startProject");
    const result=await page.evaluate(async()=>{
      await installProject(await readProject(await (await fetch("./exemples/Les-heures-bleues.hime")).blob()));
      const frame=()=>new Promise(requestAnimationFrame);

      const tr=selected(),text=$("lyricsText"),word=$("wordLine"),cues=$("cueList");
      // A paused transcript with one line every two seconds.
      tr.duration=2000;rebuildTimeline();
      const lines=Array.from({length:1000},(_,i)=>"["+Math.floor(i/30)+":"+String(i*2%60).padStart(2,"0")+"]Au bord du lac "+i).join("\n");
      const type=value=>{text.value=value;text.dispatchEvent(new Event("input",{bubbles:true}))};
      panel("lyrics");type(lines);
      $("wordEditor").open=$("cueDetails").open=true;
      await document.fonts.ready;await frame();await frame();
      let cueBuilds=0,wordBuilds=0;
      const draw=drawCues,editor=refreshWordEditor;
      drawCues=(...args)=>{cueBuilds++;return draw(...args)};
      refreshWordEditor=(...args)=>{wordBuilds++;return editor(...args)};
      const first=word.options[0],entry=cues.firstElementChild;
      const start=performance.now();
      for(let i=0;i<8;i++)type(lines+" mot "+i);
      const sync=performance.now()-start;
      const applied=tr.lyrics===text.value&&tr.cues.length===1000&&tr.cues.at(-1).text.endsWith("mot 7");
      await frame();
      const elapsed=performance.now()-start;
      const typing={sync,elapsed,cueBuilds,wordBuilds,applied,unchanged:first===word.options[0]&&entry===cues.firstElementChild,last:word.options[999]?.textContent};
      type((lines+" mot 7").replace("Au bord du lac 0","Première ligne modifiée"));await frame();
      const updated=cues.firstElementChild.textContent.includes("Première ligne modifiée")&&word.options[0].textContent.includes("Première ligne modifiée");
      panel("style");await frame();cueBuilds=wordBuilds=0;
      const hiddenStart=performance.now();
      for(let i=0;i<6;i++)seekTo(lineup.parts[i%3].start+1);
      const hidden={cueBuilds,wordBuilds,elapsed:performance.now()-hiddenStart};
      panel("lyrics");await frame();
      const fresh=selected()===project.tracks.at(-1)&&cues.dataset.tap==="0"&&
        $("cueReview").dataset.track===selected().id&&word.options.length<1000;
      seekTo(0);await frame();
      const restored=selected()===tr&&word.options.length===1000&&word.options[999].textContent.endsWith("mot 7");
      const size=dimensions();
      return {typing,hidden,fresh,restored,updated,size}
    });
    console.log(JSON.stringify(result));assert.deepEqual(errors,[]);
    const {typing,hidden}=result;
    assert.ok(typing.applied&&typing.unchanged);
    assert.ok(typing.last.endsWith("mot 7"));
    assert.equal(typing.cueBuilds,1);assert.equal(typing.wordBuilds,1);
    assert.equal(hidden.cueBuilds,0);assert.equal(hidden.wordBuilds,0);
    assert.ok(result.fresh&&result.restored&&result.updated);
    assert.deepEqual(result.size,[1080,1920])
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
