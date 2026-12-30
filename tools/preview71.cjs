"use strict";
// CHROMIUM=/usr/bin/chromium node tools/preview71.cjs
// Measure bursts in a real project. Assert counts and final state, not CPU speed.
const assert=require("node:assert/strict"),path=require("node:path");
const {chromium}=require("playwright");
const root=path.join(__dirname,".."),origin="https://hime.test/";
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const page=await browser.newPage({viewport:{width:1600,height:920},deviceScaleFactor:2,reducedMotion:"reduce",serviceWorkers:"block"});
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
      const pointer=name=>$("seek").dispatchEvent(new PointerEvent(name,{bubbles:true}));
      function move(id,time){
        const node=$(id);
        node.value=String(time);node.dispatchEvent(new Event("input",{bubbles:true}))
      }
      $("transition").value="fade";$("transition").dispatchEvent(new Event("change",{bubbles:true}));
      await document.fonts.ready;await frame();previewFrame();await frame();
      const output=dimensions(),size=$("previewCanvas").width;
      const button=$("sequence").children[1];
      let seeks=0,inspectors=0,draws=0;
      const jump=seekTo,settings=updateSettings,paint=drawPreview;
      seekTo=(...args)=>{seeks++;return jump(...args)};
      updateSettings=(...args)=>{inspectors++;return settings(...args)};
      drawPreview=(...args)=>{draws++;return paint(...args)};
      let started=performance.now();
      for(let i=0;i<60;i++)move("fade",(i%12+1)*.25);
      const fadeMs=performance.now()-started;
      await frame();
      const fade={inspectors,stable:button===$("sequence").children[1],label:$("fadeValue").value,
        title:$("sequence").children[1].title,expected:lineup.parts[1].track.title+" · "+timeLabel(lineup.parts[1].start/lineup.speed),
        duration:lineup.duration,actual:project.tracks.reduce((t,s)=>t+s.duration,0)-6};
      draws=0;seeks=0;
      pointer("pointerdown");started=performance.now();
      for(let i=0;i<60;i++)move("seek",(i+1)*lineup.duration/64);
      const seekMs=performance.now()-started;
      await frame();
      const scrub={seeks,draws,width:$("previewCanvas").width,selected:selected()===project.tracks[2]};
      move("seek",2);pointer("pointerup");
      const release=position;
      await frame();await frame();
      const restored={size,width:$("previewCanvas").width,position,first:selected()===project.tracks[0]};
      move("seek",3);
      const keyboard=position;
      await playPlaylist();
      const running=playing;
      let forced=0;
      const sync=previewAudio.set.bind(previewAudio);
      previewAudio.set=(t,run,force)=>{if(force)forced++;return sync(t,run,force)};
      for(let i=0;i<12;i++)move("fade",(i+1)*.25);
      const restarts=forced;
      pointer("pointerdown");move("seek",1);move("seek",2);move("seek",11);
      await frame();
      const playingSeek=forced-restarts;
      pointer("pointercancel");stopPlay();
      Object.assign(project.settings,{songLooks:false,signOn:true,signText:"Hime",signWindow:"card",signKind:"text",signSpan:3,signAppend:true});
      rebuildTimeline();drawSequence();
      const last=$("sequence").lastElementChild;
      move("fade",2);
      await frame();
      const grow=Math.max(.25,lineup.card.duration/lineup.outputDuration*lineup.parts.length);
      const card=last===$("sequence").lastElementChild&&Math.abs(Number(last.style.flexGrow)-grow)<.00001;
      seekTo(lineup.card.start+1);
      const ending=last.getAttribute("aria-current")==="true";
      seekTo(1);
      const returned=last.getAttribute("aria-current")==="false";
      return {fade,scrub,fadeMs,seekMs,release,restored,keyboard,running,restarts,playingSeek,card,ending,returned,output,after:dimensions()}
    });
    console.log(JSON.stringify(result));
    assert.deepEqual(errors,[]);
    const {fade,scrub}=result;
    assert.equal(fade.inspectors,0);assert.ok(fade.stable);
    assert.equal(fade.label,"3 s");assert.equal(fade.title,fade.expected);
    assert.equal(fade.duration,fade.actual);
    assert.equal(scrub.seeks,1);assert.equal(scrub.draws,1);
    assert.ok(scrub.width<result.restored.size&&scrub.selected);
    assert.equal(result.release,2);assert.deepEqual(result.restored,{size:result.restored.size,width:result.restored.size,position:2,first:true});assert.equal(result.keyboard,3);
    assert.ok(result.running);assert.equal(result.restarts,0);assert.equal(result.playingSeek,1);
    assert.ok(result.card&&result.ending&&result.returned);
    assert.deepEqual(result.output,result.after)
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
