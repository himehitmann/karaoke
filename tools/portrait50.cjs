"use strict";
// CHROMIUM=/usr/bin/chromium HIME_RENDER=1 node tools/portrait50.cjs
// HIME_CPU=1 exercises the non-WebGL route. All media is from this repository.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,".."));
const origin="http://127.0.0.1:8461";
const file="index.html";
async function load(p){
 await p.context().route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||route.request().method()!=="GET")return route.abort();
    const local=path.join(root,decodeURIComponent(url.pathname));
    if(!fs.existsSync(local)||!fs.realpathSync(local).startsWith(root+path.sep)||
       !fs.statSync(local).isFile())return route.abort();
    return route.fulfill({path:local})
  });
  const result=await p.goto(origin+"/"+file);
  assert.ok(result.ok()&&(await result.body()).equals(fs.readFileSync(path.join(root,file))));
  await p.evaluate(()=>studioReady);
  await p.click("#startProject");
  await p.evaluate(async()=>{
    const payload=await readProject(await (await fetch("./exemples/Les-heures-bleues.hime")).blob());
    const image=await (await fetch("./exemples/portrait-hime.png")).blob();
    payload.blobs.set("portrait",new File([image],"portrait-hime.png",{type:"image/png"}));
    const tr=payload.p.tracks[0];tr.coverId=tr.backId="portrait";tr.clipMode="continuous";
    tr.motionBg=null;tr.clips=[];tr.cuts=[];tr.cues=[{text:"La ville dort",t:0,e:3}];tr.lyrics=tr.cues[0].text;
    payload.p.tracks=[tr];
    Object.assign(payload.p.settings,{format:"wide",resolution:720,fps:24,layout:"caption-film",transition:"cut",fade:0,
      enhanceMode:"off",motion:false,lyricsOn:false,backBlur:0,backVeil:0,signOn:false,particleKind:"none",filmTitles:false});
    payload.p.images.push({id:"portrait",name:"portrait-hime.png",kind:"cover"});
    await installProject(payload);await getImage("portrait").decode();
    await document.fonts.ready;await rhythmFor(selected())?.ready;
    seekTo(1.42,false)
  });
}
(async()=>{
  const browser=await chromium.launch({args:process.env.HIME_CPU?["--disable-webgl"]:[],executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:910},reducedMotion:"reduce",serviceWorkers:"block"});
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    p.setDefaultTimeout(30000);
    await load(p);
    await p.click('[data-panel="framing"]');
    await p.click('#portraitBox > summary');
    await p.click('#portraitDetect');await p.waitForFunction(()=>!$("portraitDetect").disabled);

    const pose=await p.evaluate(()=>selected().portrait);
    assert.equal(pose?.kind,"drawing");
    assert.ok(Math.abs(pose.l.x-.353)<.04&&Math.abs(pose.m.y-.606)<.04);
    await p.click("#portraitManual");
    const dot=async(x,y)=>p.evaluate(([x,y])=>{
      const cv=$("portraitGuide"), b=cv.getBoundingClientRect(),r=pinImageRect(cv,getImage("portrait"));
      return [b.left+(r.x+x*r.w)*b.width/cv.width,b.top+(r.y+y*r.h)*b.height/cv.height]
    },[x,y]);
    await p.locator("#portraitGuide").scrollIntoViewIfNeeded();
    for(const point of [[.35,.43],[.65,.43],[.5,.60]])await p.mouse.click(...await dot(...point));
    assert.ok(await p.isVisible("#portraitTools"));
    await p.mouse.move(...await dot(.35,.43));
    await p.mouse.down();await p.mouse.move(...await dot(.325,.42),{steps:3});await p.mouse.up();
    assert.ok(Math.abs(await p.evaluate(()=>selected().portrait.l.x)-.325)<.009);
    await p.click("#portraitDetect");await p.waitForFunction(()=>!$("portraitDetect").disabled);
    await p.fill("#portraitAmount","0");
    await p.click("#portraitOn+.switch");await p.click("#portraitOn+.switch");
    assert.deepEqual(await p.evaluate(()=>selected().portrait),pose);
    console.log("Visage détecté, points placés puis déplacés, animation réactivée.");
    const data=await p.evaluate(()=>{
     const tr=selected(),s=project.settings;
     const c=document.createElement("canvas");c.width=640;c.height=360;
     const context=c.getContext("2d",{willReadFrequently:true});
     const diff=(a,b)=>a.reduce((n,x,i)=>n+(Math.abs(x-b[i])>4),0);
     const shot=(layout,enhanceMode="off",enabled=true)=>{
       tr.portrait.enabled=enabled;
       renderFrame(c,1.42,lineup,{...s,layout,enhanceMode});
       return context.getImageData(0,0,640,360).data
     };
     const out={};
     for(const [layout] of studioLayouts){
       const results=[];
       for(const entry of ["back","cover","both"]){
         tr.coverId=entry==="back"?null:"portrait";tr.backId=entry==="cover"?null:"portrait";
         const base=shot(layout,"off",false);
         const animated=shot(layout);
         const enhanced=shot(layout,"anime",false);
         results.push([diff(base,animated),diff(base,enhanced)])
       }
       out[layout]=results
     }
     tr.portrait.enabled=true;
     return out
    });
    for(const [layout,res] of Object.entries(data))for(const [i,[blink,grade]] of res.entries()){
      assert.ok(blink>100,layout+" · mouvement manquant "+i);
      assert.ok(grade>100,layout+" · amélioration absente "+i)
    }
    console.log(Object.keys(data).length+" modèles × 3 affectations, animation et qualité visibles.");
    const paint=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
    const read=()=>p.evaluate(()=>$("previewCanvas").toDataURL());
    await p.click("#portraitBox > summary");
    await paint();
    const before=await read();
    const seen=new Set([before]);
    for(const mode of ["auto","detail","clean","anime"]){
      await p.click('[data-repair="'+mode+'"]');await paint();
      assert.equal(await p.inputValue("#enhanceMode"),mode);
      assert.ok(await p.isVisible("#enhanceZoom"));
      const image=await read();
      assert.ok(image!==before,mode+" · aucun changement");
      seen.add(image);
      await p.click("#compareImage");await paint();
      assert.ok(await read()===before,mode+" · source modifiée");
      await p.click("#compareImage");await paint();
      assert.ok(await read()===image,mode+" · après différent")
    }
    assert.ok(seen.size>=4);
    await p.fill("#enhanceAmount","0");
    await paint();assert.ok(await read()===before);
    await p.click('[data-repair="detail"]');await paint();
    assert.ok(Number(await p.inputValue("#enhanceAmount"))>0);
    await p.evaluate(()=>{$("backBlur").value="14";$("backBlur").dispatchEvent(new Event("input"))});
    await paint();
    assert.ok(await p.isVisible("#qualityUnblur"));
    await p.click("#qualityUnblur");await paint();
    assert.equal(await p.inputValue("#backBlur"),"0");
    const restored=await p.evaluate(async()=>{
      const project=await readProject(projectBlob());
      return [project.p.settings.enhanceMode,project.p.tracks[0].portrait]
    });
    assert.deepEqual(restored,["detail",pose]);
    console.log("Les quatre traitements, la comparaison, le flou et la sauvegarde .hime sont vérifiés.");
    if(process.env.HIME_OUTPUT){
      fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
      await p.locator("#qualityBox").screenshot({path:path.join(process.env.HIME_OUTPUT,"qualite.png")})
    }
    if(process.env.HIME_RENDER)await checkVideo(p);
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

async function checkVideo(p){
  await p.click('[data-repair="anime"]');
  await p.evaluate(()=>openExport({trackId:selected().id,start:0,end:2,format:"wide"}));
  await p.selectOption("#resolution","720");
  await p.selectOption("#fps","24");
  if(await p.isVisible("#destination"))await p.selectOption("#destination","download");
  if(await p.isVisible("#skipWaitRow"))await p.click("#skipWaitRow");
  await p.waitForFunction(()=>!$("startExport").disabled);
  await p.click("#startExport");
  await p.waitForFunction(()=>!exporting,null,{timeout:120000});
  assert.ok(await p.isVisible("#checkVideo"),await p.innerText("#exportInfo"));
  const result=await p.evaluate(async()=>{
    const video=$("checkVideo"),cv=document.createElement("canvas");
    cv.width=video.videoWidth;cv.height=video.videoHeight;
    const c=cv.getContext("2d",{willReadFrequently:true});
    const read=()=>c.getImageData(0,0,cv.width,cv.height).data;
    const times=[];
    for(const t of [15/24,34/24]){
      await himeVideoWait(video,"seeked",()=>{video.currentTime=t});
      c.drawImage(video,0,0);
      const actual=read(),s=exportSettings(),tr=selected();
      renderFrame(cv,t,lineup,s);
      const expected=read();
      renderFrame(cv,t,lineup,{...s,enhanceMode:"off"});
      const original=read();
      tr.portrait.enabled=false;
      try{renderFrame(cv,t,lineup,s)}finally{tr.portrait.enabled=true}
      const still=read();
      const measure=(baseline)=>{
        let count=0,target=0,base=0;
        for(let i=0;i<actual.length;i++){
          if(Math.abs(expected[i]-baseline[i])<6)continue;
          count++;
          target+=Math.abs(expected[i]-actual[i]);base+=Math.abs(baseline[i]-actual[i])
        }
        return count>100&&target<base
      };
      times.push([measure(original),measure(still)])
    }
    return times
  });
  assert.deepEqual(result,[[true,true],[true,true]]);
  if(process.env.HIME_OUTPUT){
    const waiting=p.waitForEvent("download");
    await p.click("#videoDownload");
    const video=await waiting;
    await video.saveAs(path.join(process.env.HIME_OUTPUT,"portrait"+path.extname(video.suggestedFilename())))
  }
  console.log("Export décodé à 720p · mouvement et qualité présents sur les deux images contrôlées.")
}
