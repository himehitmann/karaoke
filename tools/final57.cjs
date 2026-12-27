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
  const verify=async()=>{
    const [dur,start]=await p.evaluate(()=>[lineup.outputDuration,lineup.card?.start]);
    assert.ok(Math.abs(start-1)<.06,"card at "+start);assert.ok(Math.abs(dur-3)<.06,"duration "+dur)
  };
  await verify();
  await p.click("#signAcross");
  assert.equal(await p.evaluate(()=>lineup.duration),original[1]);
  await p.click("#signCard");await p.selectOption("#cardSeconds","2");await verify();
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
    assert.deepEqual(errors,[])
  }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
