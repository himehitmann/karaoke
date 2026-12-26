"use strict";
// CHROMIUM=/usr/bin/chromium HIME_RENDER=1 node tools/photos50.cjs
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,".."));
const origin="http://127.0.0.1:8461";
const file=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";
function song(){
  // Original 120 bpm test loop. The editor must find the beats itself.
  const rate=24000,n=rate*13,bytes=n*2,b=Buffer.alloc(44+bytes);
  b.write("RIFF");b.writeUInt32LE(36+bytes,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(bytes,40);
  for(let i=0;i<n;i++){
    const t=i/rate,k=Math.floor(t*2),x=t%0.5,w=2*Math.PI*x;
    const kick=Math.sin(w*52+12*(1-Math.exp(-x*58)))*Math.exp(-14*x);
    const chord=[220,164.81,196,146.83][Math.floor(k/4)%4];
    const note=[1,1.5,2,2.25,2.5,2,1.5,1.25][k%8]*chord;
    const sound=.48*kick+(.27*Math.sin(w*note)+.17*Math.sin(w*chord/2)+.04*Math.sin(w*2.005*note))*Math.exp(-5*x)*Math.min(1,120*x,(.5-x)*70);
    b.writeInt16LE(29000*sound*Math.min(1,13-t),44+2*i)
  }
  return {name:"Retour.wav",mimeType:"audio/wav",buffer:b}
}
async function load(p){
  await p.context().route("**/*",route=>{
    const url=new URL(route.request().url()),local=path.join(root,decodeURIComponent(url.pathname));
    if(url.origin!==origin||!fs.existsSync(local)||!fs.realpathSync(local).startsWith(root+path.sep))return route.abort();
    if(process.env.HIME_OFFLINE&&url.pathname!=="/"+file)return route.abort();
    return route.fulfill({path:local})
  });
  await p.goto(origin+"/"+file);
  await p.evaluate(()=>studioReady);
  await p.click("#startProject");
  await p.locator("#homeHub").waitFor({state:"hidden"});
  await p.setInputFiles("#emptyImport",[song(),{name:"Retour.lrc",mimeType:"text/plain",
    buffer:Buffer.from("[00:00.15]Sous les étoiles\n[00:02.30]Le ciel s’allume\n[00:05.00]Au loin\n[00:07.00]Sous les étoiles\n[00:09.10]Le ciel s’allume\n[00:10.50]")}]);
  await p.waitForFunction(()=>project.tracks.length===1&&!importing&&!loading);
  await p.evaluate(async()=>{
    await rhythmFor(selected()).ready;
    Object.assign(project.settings,{format:"tall",resolution:720,fps:24,lyricsOn:false,enhanceMode:"off",signText:"Hime"});
    rebuildTimeline(true);updateUI()
  });
  await p.click('[data-panel="clips"]');
  await p.click("#photoBoard summary");
  await p.click('[data-photo-mode="echo"]');
  const [dialog]=await Promise.all([p.waitForEvent("filechooser"),p.click("#photoAdd")]);
  await dialog.setFiles(["portrait-hime.png","pochette.webp","collections.webp","onde.webp"].map(name=>path.join(root,"exemples",name)));
  await p.waitForFunction(()=>selected().photoEdit?.slots.length===4&&!importing);
  await p.evaluate(()=>prepareAssets(lineup));
}
async function verifyExport(p,mode){
  await p.click("#openExport");
  await p.selectOption("#resolution","720");
  await p.selectOption("#fps","24");
  if(await p.isVisible("#destination"))await p.selectOption("#destination","download");
  if(await p.isVisible("#skipWaitRow"))await p.click("#skipWaitRow");
  await p.waitForFunction(()=>!$("startExport").disabled);
  await p.click("#startExport");
  await p.waitForFunction(()=>!exporting,null,{timeout:180000});
  assert.ok(await p.isVisible("#checkVideo"),await p.innerText("#exportInfo"));
  const result=await p.evaluate(async()=>{
    const video=$("checkVideo"),cv=document.createElement("canvas");
    cv.width=video.videoWidth;cv.height=video.videoHeight;
    const c=cv.getContext("2d",{willReadFrequently:true});
    const read=()=>c.getImageData(0,0,cv.width,cv.height).data;
    const diffs=[];
    const s=exportSettings(),tr=selected(),plan=HimePhotos.plan(tr,s);
    for(const frame of [...plan.cuts.map(cut=>Math.ceil(cut.t*24)+5),285,304]){
      const t=frame/24;
      if(t>=video.duration)continue;
      await himeVideoWait(video,"seeked",()=>{video.currentTime=t+.003});
      c.drawImage(video,0,0);
      const actual=read();
      renderFrame(cv,t,lineup,s);
      const expected=read();
      let error=0;
      for(let i=0;i<actual.length;i+=4)error+=Math.abs(expected[i+1]-actual[i+1]);
      diffs.push(error/(cv.width*cv.height))
    }
    return diffs
  });
  console.log(mode,"écarts moyens du vert",result.map(x=>+x.toFixed(2)));

  if(process.env.HIME_DEMO){
    const [download]=await Promise.all([p.waitForEvent("download"),p.click("#videoDownload")]);
    await download.saveAs(path.join(process.env.HIME_DEMO,"Hime-"+mode+".mp4"))
  }
  assert.ok(result.length>=4&&Math.max(...result)<10);
  await p.click("#closeExport")
}
module.exports={load,verifyExport};
if(require.main===module)(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:910},reducedMotion:"reduce",serviceWorkers:"block"});
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    p.setDefaultTimeout(14000);
    await load(p);
    console.log("Montage",await p.textContent("#photoTiming"));
    const slots=()=>p.evaluate(()=>selected().photoEdit.slots);
    const ids=await slots();
    assert.equal(new Set(ids).size,4);
    await p.dragAndDrop('[data-slot="0"]','[data-slot="2"]');
    assert.deepEqual(await slots(),[ids[2],ids[1],ids[0],ids[3]]);
    await p.dragAndDrop('#images [data-id="'+ids[0]+'"]','[data-slot="0"]');
    assert.equal((await slots())[0],ids[0]);
    await p.dragAndDrop('#images [data-id="'+ids[2]+'"]','[data-slot="2"]');
    assert.deepEqual(await slots(),ids);
    await p.click(".photo-cell:first-child .photo-remove");
    assert.equal((await slots())[0],null);
    await p.click("#photoFill");
    assert.deepEqual(await slots(),ids);
    await p.click("#photoOn + .switch");
    assert.equal(await p.evaluate(()=>selected().photoEdit.enabled),false);
    await p.click("#photoOn + .switch");
    await p.evaluate(async()=>{
      const payload=await readProject(projectBlob());
      await installProject(payload);await prepareAssets(lineup);await rhythmFor(selected()).ready;
      Object.assign(project.settings,{endStyle:"black",endDuration:2.5,signWindow:"finish",signPos:"center",
        signStyle:"glow",signColor:"#ffffff",signMotion:"focusStar",signEdge:"fade",signDrift:"off",
        signAlpha:100,signPeriod:3,signOnce:true,signOn:true,signSize:85,signFont:"italic"});
      updateSettings()
    });
    assert.deepEqual(await slots(),ids);
    const hashes=new Set();
    for(const mode of process.env.HIME_MODE?[process.env.HIME_MODE]:["echo","slow","pulse","orbit"]){
      await p.click('[data-panel="clips"]');
      if(!await p.isVisible("#photoSetup"))await p.click("#photoBoard summary");
      await p.click('[data-photo-mode="'+mode+'"]');
      const info=await p.evaluate(()=>{
        const tr=selected(),s=project.settings,plan=HimePhotos.plan(tr,s);
        const cv=document.createElement("canvas");cv.width=225;cv.height=400;
        const frame=t=>{renderFrame(cv,t,lineup,s);return cv.toDataURL()};
        const from=frame(.7),to=frame(5.45),back=frame(.7);
        return {source:plan.source,returns:plan.choruses.length,cuts:plan.cuts.length,from,changed:from!==to,same:from===back}
      });
      hashes.add(info.from);
      console.log(mode,info.source,info.returns,info.cuts);
      assert.ok(info.changed&&info.same&&info.cuts>1);
      assert.equal(info.source,"lyrics");assert.ok(info.returns>=2);
      if(mode==="orbit"){
        const diff=await p.evaluate(()=>{
          const tr=selected(),s=project.settings,plan=HimePhotos.plan(tr,s);
          const cut=plan.cuts[Math.min(4,plan.ids.length)];
          const cv=document.createElement("canvas");cv.width=225;cv.height=400;
          const ctx=cv.getContext("2d",{willReadFrequently:true});
          const read=t=>{
            HimePhotos.paint(ctx,cv.width,cv.height,tr,t,s);
            return ctx.getImageData(0,0,cv.width,cv.height).data
          };
          const a=read(cut.t-.001),b=read(cut.t);
          let error=0;
          for(let i=1;i<a.length;i+=4)error+=Math.abs(a[i]-b[i]);
          return error/(cv.width*cv.height)
        });
        console.log("Raccord du carrousel",diff);
        assert.ok(diff<2,"Le portrait doit garder son cadrage au raccord plein écran")
      }
      if(process.env.HIME_CAPTURE){
        await p.evaluate(()=>seekTo(.64));
        await p.screenshot({path:path.join(process.env.HIME_CAPTURE,mode+".jpg")})
      }
      if(process.env.HIME_RENDER)await verifyExport(p,mode)
    }
    if(!process.env.HIME_MODE)assert.equal(hashes.size,4);
    if(process.env.HIME_DEMO){
      await p.evaluate(()=>{project.title="Retour · Montage photo";seekTo(.64);dirty()});
      await p.click("#projectMenuButton");
      const [backup]=await Promise.all([p.waitForEvent("download"),p.click("#backup")]);
      await backup.saveAs(path.join(process.env.HIME_DEMO,"Montage-photo.hime"))
    }
    for(const width of [390,820,1280]){
      await p.setViewportSize({width,height:840});
      await p.click('[data-panel="clips"]:visible');
      assert.ok(await p.evaluate(()=>$("photoBoard").scrollWidth<=$("photoBoard").clientWidth+2));
    }
    assert.deepEqual(errors,[]);
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
