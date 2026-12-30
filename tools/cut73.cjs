// CHROMIUM=/usr/bin/chromium node tools/cut73.cjs  (requires FFmpeg and ffprobe)
"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync:run}=require("node:child_process");
const root=path.resolve(__dirname,".."),host="https://hime.test",tmp=fs.mkdtempSync(path.join(os.tmpdir(),"hime-final-"));
function ffmpeg(...args){return run("ffmpeg",["-v","error","-nostdin",...args])}
async function check(p){
  const input=path.join(tmp,"trois.mp4"),output=input+".result.mp4";
  ffmpeg("-f","lavfi","-i","color=red:s=320x180:r=30:d=1[r];color=lime:s=320x180:r=30:d=1[g];color=blue:s=320x180:r=30:d=1[b];[r][g][b]concat=n=3:v=1:a=0",
    "-f","lavfi","-i","sine=frequency=300:d=1[a];sine=frequency=600:d=1[b];sine=frequency=900:d=1[c];[a][b][c]concat=n=3:v=0:a=1",
    "-c:a","aac","-c:v","libx264","-pix_fmt","yuv420p",input);
  await p.waitForFunction(()=>!loading&&!project.tracks.length&&!$("workspace").inert);
  await p.setInputFiles("#emptyImport",input);
  await p.waitForFunction(()=>!himePending&&selected()?.directVideo&&!$("workspace").inert);
  for(const width of [1440,1280,1024,850,768,390,320]){
    await p.setViewportSize({width,height:800});
    const fits=await p.evaluate(()=>["quickBar","quickTrim","quickCrop"].every(id=>{
      const e=$(id);return e.offsetWidth>0&&e.scrollWidth<=e.offsetWidth&&!e.disabled
    }));
    assert.equal(fits,true,"Commandes visibles à "+width+" px");
  }
  await p.setViewportSize({width:1366,height:768});
  await p.click("#quickCrop");await p.waitForFunction(()=>$("videoCropDialog").open&&!$("saveVideoCrop").disabled);
  await p.fill("#cropLeft","10");await p.fill("#cropRight","10");await p.click("#saveVideoCrop");
  assert.deepEqual(await p.evaluate(()=>dimensions()),[256,180]);
  await p.click("#quickTrim");await p.waitForFunction(()=>$("trimPreview").readyState>=2);
  const rail=await p.locator("#trimRail").boundingBox(),y=rail.y+rail.height/2;
  for(const [x,sign] of [[rail.x,-1],[rail.x+rail.width,1]]){
    await p.mouse.move(x+sign*7,y);await p.mouse.down();
    await p.mouse.move(x-sign*rail.width/3,y,{steps:5});await p.mouse.up()
  }
  assert.ok(await p.evaluate(()=>Math.abs($("trimIn").valueAsNumber-1)<.1&&Math.abs($("trimOut").valueAsNumber-2)<.1));
  await p.click("#closeTrimClip");
  async function select(start,end){
    await p.click("#quickTrim");await p.waitForFunction(()=>$("trimPreview").readyState>=2);
    await p.fill("#trimIn",String(start));await p.fill("#trimOut",String(end));
  }
  const state=()=>p.evaluate(()=>[lineup.duration,selected().clips[0].duration,himeSource(selected(),.5).sourceTime,himeSource(selected(),1.5).sourceTime]);
  await p.evaluate(()=>{
    const tr=selected();
    tr.cueMode="manual";tr.cueKind="timed";tr.lyrics="Rouge\nVert\nBleu";
    tr.cues=tr.lyrics.split("\n").map((text,t)=>({text,t,e:t+1}));
    tr.wordCues=tr.cues.map(c=>[{...c}]);tr.lyricKeys={2:{text:"Bleu",index:0}}
  });
  const lines=()=>p.evaluate(()=>{
    const tr=selected();
    return [tr.lyrics,tr.cues.map(c=>[c.t,c.e]),tr.wordCues.map(([w])=>[w.text,w.t,w.e]),Object.keys(tr.lyricKeys)]
  });
  const before=await lines(),after=["Rouge\nBleu",[[0,1],[1,2]],[["Rouge",0,1],["Bleu",1,2]],["1"]];
  await select(1,2);

  await p.click("#removeTrim");assert.deepEqual(await state(),[2,3,.5,2.5]);
  assert.deepEqual(await lines(),after);
  await p.click("#quickUndoTrim");assert.deepEqual(await state(),[3,3,.5,1.5]);
  assert.deepEqual(await lines(),before);
  await select(.5,2.5);await p.click("#saveTrim");assert.deepEqual(await state(),[2,3,1,2]);
  assert.deepEqual((await lines())[1],[[0,.5],[.5,1.5],[1.5,2]]);
  await select(.25,2.75);await p.click("#saveTrim");assert.deepEqual(await state(),[2.5,3,.75,1.75]);
  await p.click("#quickTrim");await p.click("#resetTrim");assert.deepEqual(await state(),[3,3,.5,1.5]);
  assert.deepEqual(await lines(),before);
  await select(1,2);await p.click("#removeTrim");
  await p.click("#homeButton");await p.locator("#projectHistory .project-open").first().click();
  await p.waitForFunction(()=>!$("workspace").inert&&$("homeHub").hidden&&!HimeFinal.pending());
  assert.deepEqual(await state(),[2,3,.5,2.5]);
  assert.deepEqual(await lines(),after);
  await p.click("#quickTrim");await p.click("#resetTrim");
  assert.deepEqual(await lines(),before);
  await p.click("#quickUndoTrim");assert.deepEqual(await lines(),after);
  const analysis=await p.evaluate(async()=>{
    const tr=selected(),{speech}=await pcmFor(tr);
    const original=himeExportSequence({trackId:tr.id,start:.5,end:1.75,original:true});
    return [speech.length,himeSource(original.parts[0].track,1.25).sourceTime]
  });
  assert.deepEqual(analysis,[32000,2.25]);
  await p.click("#openExport");await p.click("#startExport");
  await p.waitForFunction(()=>!exporting&&!!$("videoDownload").href);
  const download=p.waitForEvent("download");
  await p.click("#videoDownload");await (await download).saveAs(output);
  const data=JSON.parse(run("ffprobe",["-v","error","-show_streams","-of","json",output]));
  const video=data.streams.find(stream=>stream.codec_type==="video");
  assert.equal(video.width,256);assert.equal(video.height,180);
  assert.ok(Math.abs(+video.duration-2)<.09);
  const samples=ffmpeg("-i",output,"-map","0:a","-ar","8000","-ac","1","-f","f32le","-");
  const audio=new Float32Array(samples.buffer,samples.byteOffset,samples.length/4);
  const frequency=at=>audio.slice(8000*at,8000*at+2000).filter((v,i,a)=>v>0&&a[i-1]<=0).length*4;
  assert.ok(Math.abs(frequency(.5)-300)<8);assert.ok(Math.abs(frequency(1.5)-900)<8);
  const frame=at=>ffmpeg("-ss",String(at),"-i",output,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-");
  const src=frame(.6),tail=frame(1.2);
  assert.ok(src[0]>210&&src[2]<12);assert.ok(tail[2]>210&&tail[0]<12);
  console.log("OK · découpe, restauration, reprise, export",video.duration,"s",frequency(.5),frequency(1.5),"Hz");
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const p=await browser.newPage({serviceWorkers:"block",viewport:{width:1366,height:900}});
    const errors=[];p.on("pageerror",e=>errors.push(e.message));p.setDefaultTimeout(30000);
    await p.route("**/*",route=>{
      const url=new URL(route.request().url()),file=path.resolve(root,"."+decodeURIComponent(url.pathname));
      if(url.origin===host&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
      return route.abort()
    });
    await p.goto(host+"/index.html");await p.evaluate(()=>studioReady);
    await p.click("#startProject");
    await check(p);
    assert.deepEqual(errors,[])
  }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
