// CHROMIUM=/usr/bin/chromium node tools/lecture44.cjs http://127.0.0.1:8435/
const {chromium}=require("playwright"),assert=require("node:assert/strict");
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:910},reducedMotion:"reduce"});
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    p.setDefaultTimeout(25000);
    await p.goto(process.argv[2]||"http://127.0.0.1:8435/",{waitUntil:"domcontentloaded"});
    await p.evaluate(()=>studioReady);
    if(!new URL(p.url()).searchParams.has("essai"))await p.click("#startProject");
    await p.locator("#homeHub").waitFor({state:"hidden"});
    await p.evaluate(async()=>{
      const payload=await readProject(await (await fetch("./exemples/Les-heures-bleues.hime")).blob());
      const tr=payload.p.tracks[0];payload.p.tracks=[tr];
      tr.clips=tr.clips.slice(0,1);tr.clipMode="amv";
      Object.assign(payload.p.settings,{format:"tall",resolution:720,playbackSpeed:1.25,cutFx:"adaptive"});
      await installProject(payload);
      await document.fonts.ready
    });
    await p.click("#quickClips");
    await p.click('[data-edit="story"]');
    assert.equal(await p.textContent("#activeLabel"),"Anime");
    await p.selectOption("#autoLook","keep");
    await p.click("#autoBuild");
    await p.waitForFunction(()=>selected().clipMode==="story"&&!himePending);
    assert.equal(await p.textContent("#activeLabel"),"Récit");
    assert.equal(await p.inputValue("#clipMode"),"story");
    if(process.env.EDIT_SCREEN)await p.locator("#panel-clips").screenshot({path:process.env.EDIT_SCREEN});
    await p.evaluate(()=>{
      window.check44={photo:0,waiting:0,video:0,empty:0};
      const src=CanvasRenderingContext2D.prototype.drawImage;
      const draw=drawMovingBackground;
      let active=false;
      drawMovingBackground=function(...args){
        active=args[2]===selected();
        const n=check44.video+check44.waiting;
        try{return draw(...args)}
        finally{if(active&&n>0&&n===check44.video+check44.waiting)check44.empty++;active=false}
      };
      CanvasRenderingContext2D.prototype.drawImage=function(img,...args){
        if(active){
          if(img===defaultArt)check44.photo++;
          else if(img instanceof HTMLVideoElement)check44.video++;
          else if(heldBackgrounds.some(entry=>entry.surface===img))check44.waiting++
        }
        return src.call(this,img,...args)
      }
    });
    await p.click("#play");
    await p.waitForFunction(()=>playing&&position>1.3);
    await p.evaluate(async()=>{
      for(const t of [4.1,7.87,2.1,8.36,1.9,5.5]){
        seekTo(t);
        await new Promise(resolve=>setTimeout(resolve,130))
      }
    });
    await p.waitForFunction(()=>playing&&position>8.5);
    await p.click("#play");
    const stats=await p.evaluate(()=>({...check44,speed:lineup.speed,format:project.settings.format}));
    console.log(stats);
    assert.equal(stats.format,"tall");assert.equal(stats.speed,1.25);
    assert.equal(stats.photo,0);assert.equal(stats.empty,0);assert.ok(stats.video>=5);
    await p.click("#continuousClip");
    assert.equal(await p.textContent("#activeLabel"),"Lecture continue");
    assert.ok(await p.evaluate(async()=>{
      const tr=selected(),file=await readProject(projectBlob());
      return file.p.tracks[0].clipMode==="continuous"&&[0,.73,1.7,2.55,5.1].every(t=>
        Math.abs(himeSource(tr,t).sourceTime-t%2.5)<.0001)
    }));
    await p.click("#undoCuts");
    assert.equal(await p.textContent("#activeLabel"),"Récit");
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
