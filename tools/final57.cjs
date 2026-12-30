// CHROMIUM=/usr/bin/chromium node tools/final57.cjs  (requires FFmpeg and ffprobe)
"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync:run}=require("node:child_process");
const root=path.resolve(__dirname,".."),host="https://hime.test",tmp=fs.mkdtempSync(path.join(os.tmpdir(),"hime-final-"));
function ffmpeg(...args){return run("ffmpeg",["-v","error","-nostdin",...args])}
async function check(p,mute){
  const input=path.join(tmp,mute?"portrait.mp4":"film.mp4"),output=input+".result.mp4";
  const size=mute?"180x320":"320x180";
  ffmpeg("-f","lavfi","-i","color=c=blue:s="+size+":r=30:d=1",
    ...mute?["-an"]:["-f","lavfi","-i","sine=frequency=600:duration=1.5","-vf","tpad=stop_duration=0.5","-c:a","aac"],
    "-c:v","libx264","-pix_fmt","yuv420p",input);
  if(mute)await p.evaluate(()=>document.querySelector("#newProject").click());
  await p.waitForFunction(()=>!loading&&!project.tracks.length&&!$("workspace").inert);
  await p.setInputFiles("#emptyImport",input);
  await p.waitForFunction(()=>!himePending&&selected()?.directVideo&&!$("workspace").inert);
  const original=await p.evaluate(()=>[dimensions().join("x"),lineup.duration,selected().clipMode,
    !!selected().silentVideo,project.settings.videoOnly,project.settings.quality]);
  assert.deepEqual(original,[size,mute?1:1.5,"continuous",mute,true,"max"]);
  await p.fill("#signText","Hime");
  await p.click("#signCard");
  await p.waitForFunction(()=>!HimeFinal.pending());
  await p.selectOption("#cardSeconds","2");
  await p.waitForFunction(()=>!HimeFinal.pending());
  assert.equal(await p.evaluate(()=>lineup.outputDuration),original[1]);
  assert.equal(await p.evaluate(()=>lineup.card.overlay),true);
  assert.equal(await p.evaluate(()=>lineup.card.native),!mute);
  // Only an explicit extension may add a silent black slate.
  await p.evaluate(()=>$("cardAppend").click());
  await p.waitForFunction(()=>!HimeFinal.pending());
  const verify=async()=>{
    const [dur,start]=await p.evaluate(()=>[lineup.outputDuration,lineup.card?.start]);
    assert.ok(Math.abs(start-1)<.06,"card at "+start);assert.ok(Math.abs(dur-3)<.06,"duration "+dur)
  };
  await verify();
  await p.click("#signAcross");
  assert.equal(await p.evaluate(()=>lineup.duration),original[1]);
  await p.click("#signCard");await p.selectOption("#cardSeconds","2");await p.waitForFunction(()=>!HimeFinal.pending());await verify();
  await p.click("#homeButton");
  await p.locator("#projectHistory .project-open").first().click();
  await p.waitForFunction(()=>!$("workspace").inert&&$("homeHub").hidden&&!HimeFinal.pending());
  await verify();
  await p.click("#openExport");await p.click("#startExport");
  await p.waitForFunction(()=>!exporting&&!!$("videoDownload").href);
  const download=p.waitForEvent("download");
  await p.click("#videoDownload");await (await download).saveAs(output);
  const data=JSON.parse(run("ffprobe",["-v","error","-show_streams","-of","json",output]));
  const video=data.streams.find(stream=>stream.codec_type==="video");
  assert.equal(video.width+"x"+video.height,size);
  assert.ok(Math.abs(+video.duration-3)<.09);
  const samples=ffmpeg("-i",output,"-map","0:a","-ar","8000","-ac","1","-f","f32le","-");
  const audio=new Float32Array(samples.buffer,samples.byteOffset,samples.length/4);
  const energy=at=>audio.slice(8000*at,8000*at+1000).reduce((sum,v)=>sum+v*v,0);
  assert.equal(energy(.25)>.2,!mute);
  // Audio over a pre-existing black frame still belongs to the source.
  assert.equal(energy(1.25)>.2,!mute);assert.ok(energy(2.5)<.001);
  const frame=at=>ffmpeg("-ss",String(at),"-i",output,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-");
  const src=frame(.6),card=frame(2);
  assert.ok(src[2]>210&&src[0]<12);
  assert.ok(card[0]<8&&card[1]<8&&card[2]<8);
  assert.ok(card.some((n,i)=>n>80&&i>card.length*.3&&i<card.length*.7));
  console.log("OK",size,video.duration,"s",mute?"sans piste source":"son continu sur le noir existant");
  await p.keyboard.press("Escape")
}
async function fade(p,shade){
  const input=path.join(tmp,"fade-"+shade+".mp4"),output=input+".result.mp4";
  ffmpeg("-f","lavfi","-i","color=c=red:s=384x216:r=30:d=3",
    "-f","lavfi","-i","sine=frequency=450:duration=3","-vf","fade=t=out:st=2:d=1:c="+shade,
    "-c:a","aac","-c:v","libx264","-pix_fmt","yuv420p",input);
  await p.evaluate(()=>$("newProject").click());
  await p.waitForFunction(()=>!loading&&!project.tracks.length&&!$("workspace").inert);
  await p.setInputFiles("#emptyImport",input);
  await p.waitForFunction(()=>!himePending&&selected()?.directVideo&&!$("workspace").inert);
  await p.fill("#signText","Hime");
  await p.click("#signCard");
  await p.waitForFunction(()=>!HimeFinal.pending());
  const verify=async()=>{
    const [dur,card]=await p.evaluate(()=>[lineup.outputDuration,lineup.card]);
    assert.ok(card.native&&card.overlay&&!card.finish,JSON.stringify(card));
    assert.equal(card.shade,shade);
    assert.ok(Math.abs(card.start-2)<.18,JSON.stringify(card));
    assert.equal(dur,3)
  };
  await verify();
  await p.click("#homeButton");
  await p.locator("#projectHistory .project-open").first().click();
  await p.waitForFunction(()=>!$("workspace").inert&&$("homeHub").hidden&&!HimeFinal.pending());
  await verify();
  await p.click("#openExport");await p.click("#startExport");
  await p.waitForFunction(()=>!exporting&&!!$("videoDownload").href);
  const download=p.waitForEvent("download");
  await p.click("#videoDownload");await (await download).saveAs(output);
  const data=JSON.parse(run("ffprobe",["-v","error","-show_streams","-of","json",output]));
  for(const kind of ["video","audio"]){
    const stream=data.streams.find(s=>s.codec_type===kind);
    assert.ok(Math.abs(+stream.duration-3)<.09)
  }
  const frame=(file,at)=>ffmpeg("-ss",String(at),"-i",file,"-frames:v","1","-f","rawvideo","-pix_fmt","rgb24","-");
  // A solid slate, a duplicate fade or a frozen frame would change the
  // independent corner sample. Check the first, middle and last quarters.
  for(const at of [1.50,2.25,2.5,2.75,2.9]){
    const src=frame(input,at),result=frame(output,at);
    for(let i=0;i<3;i++)assert.ok(Math.abs(src[i]-result[i])<17,at+" expected "+src[i]+", got "+result[i]);
    let changed=0;
    for(let y=76;y<140;y++)for(let x=118;x<266;x++){
      const offset=(y*384+x)*3;
      if(Math.abs(src[offset]-result[offset])>40||Math.abs(src[offset+1]-result[offset+1])>40)changed++
    }
    if(at===1.5)assert.equal(changed,0);
    if(at===2.5)assert.ok(changed>5,"Signature visible au milieu du fondu")
  }
  console.log("OK · "+shade+" · 3 s, son, progression du fondu et signature");
  if(process.env.HIME_OUTPUT)fs.copyFileSync(output,path.join(process.env.HIME_OUTPUT,"final-"+shade+".mp4"));
  await p.keyboard.press("Escape")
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
    await check(p,false);await check(p,true);
    await p.click('[data-panel="signature"]');await p.click("#directHD");
    assert.deepEqual(await p.evaluate(()=>dimensions()),[1080,1920]);
    await p.setViewportSize({width:390,height:844});
    await p.locator("#directCrop").waitFor();
    assert.equal(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),true);
    await p.setViewportSize({width:1366,height:900});
    await fade(p,"black");await fade(p,"white");
    assert.deepEqual(errors,[])
  }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
