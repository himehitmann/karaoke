"use strict";
// CHROMIUM=/usr/bin/chromium node tools/recadrage57.cjs
// A silent MP4 with four colour quadrants. No network, accounts, or user media.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const root=fs.realpathSync(path.join(__dirname,"..")),host="https://studio.test";
const fixture=execFileSync("ffmpeg",["-hide_banner","-loglevel","error","-f","lavfi","-i",
  "color=black:s=640x360:d=1:r=25,drawbox=x=0:y=0:w=320:h=180:color=red:t=fill,"+
  "drawbox=x=320:y=0:w=320:h=180:color=blue:t=fill,drawbox=x=0:y=180:w=320:h=180:color=yellow:t=fill,"+
  "drawbox=x=320:y=180:w=320:h=180:color=green:t=fill","-pix_fmt","yuv420p","-c:v","libx264",
  "-preset","ultrafast","-movflags","frag_keyframe+empty_moov","-f","mp4","pipe:1"]);
const video={name:"Quadrants.mp4",mimeType:"video/mp4",buffer:fixture};

(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  const p=await browser.newPage({serviceWorkers:"block",reducedMotion:"reduce",viewport:{width:1440,height:840}});
  const errors=[];p.on("pageerror",e=>{errors.push(e.message);console.error(e.stack)});
  p.setDefaultTimeout(15000);
  await p.route("**/*",route=>{
    const url=new URL(route.request().url()),file=path.resolve(root,"."+decodeURIComponent(url.pathname));
    if(url.origin===host&&file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file});
    return route.abort()
  });
  async function drag(selector,dx,dy){
    const r=await p.locator(selector).boundingBox(),x=r.x+r.width/2,y=r.y+r.height/2;
    await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dx,y+dy,{steps:5});await p.mouse.up()
  }
  async function open(){
    await p.click("#videoSources .video-crop-btn");
    await p.waitForSelector("#saveVideoCrop:enabled")
  }
  async function save(){
    await p.click("#saveVideoCrop");await p.waitForSelector("#videoCropDialog",{state:"hidden"})
  }
  async function sample(){
    return p.evaluate(async()=>{
      const canvas=document.createElement("canvas");
      [canvas.width,canvas.height]=dimensions();
      const seq=himeExportSequence(null,project.settings,true);
      function pixels(){
        renderFrame(canvas,.3,seq);
        const ctx=canvas.getContext("2d");
        return [[.05,.05],[.5,.5],[.95,.95]].map(([x,y])=>[...ctx.getImageData(x*canvas.width,y*canvas.height,1,1).data])
      }
      await syncMotion(.3,seq);
      const preview=pixels();
      exporting=motionExact=true;
      try{
        await syncMotion(.3,seq);
        return {preview,frame:pixels(),size:dimensions(),crop:selected().clips[0].videoCrop}
      }finally{exporting=motionExact=false}
    })
  }
  try{
    await p.goto(host+"/index.html",{waitUntil:"domcontentloaded"});
    await p.evaluate(()=>studioReady);
    await p.click("#startProject");
    await p.setInputFiles("#clipFiles",video);
    await p.waitForFunction(()=>!himePending&&selected()?.clips?.length===1);
    assert.deepEqual(await p.evaluate(()=>dimensions()),[640,360]);
    await open();assert.ok(await p.isChecked("#cropFormat"));
    for(const [side,x,y] of [["left",35,0],["right",-40,0],["top",0,30],["bottom",0,-25]]){
      await drag('[data-edge="'+side+'"]',x,y);
      assert.ok(+await p.inputValue("#crop"+side[0].toUpperCase()+side.slice(1))>5,side)
    }
    const before=+await p.inputValue("#cropLeft");
    await drag("#cropRect",10,8);
    assert.ok(+await p.inputValue("#cropLeft")>before);
    await p.click("#resetVideoCrop");
    await p.fill("#cropLeft","50");await p.fill("#cropBottom","50");
    for(const [width,height] of [[390,830],[820,660],[1440,840]]){
      await p.setViewportSize({width,height});
      assert.ok(await p.evaluate(()=>$("videoCropDialog").scrollWidth<=$("videoCropDialog").clientWidth+1))
    }
    await save();
    const result=await sample();
    assert.deepEqual(result.size,[320,180]);
    assert.deepEqual(result.frame,result.preview);
    for(const [r,g,b] of result.frame)assert.ok(r<15&&g<15&&b>240);
    const saved=await p.evaluate(async()=>{
      const payload=await readProject(projectBlob());
      await installProject(payload);
      return selected().clips[0].videoCrop
    });
    assert.deepEqual(saved,result.crop);
    await open();await p.click("#resetVideoCrop");await p.click("#cancelVideoCrop");
    assert.deepEqual((await sample()).crop,saved);
    await open();await p.click("#cropFormatRow");
    await p.selectOption("#cropFit","cover");
    await p.locator("#cropZoom").focus();await p.keyboard.press("Home");
    await drag("#cropResult",40,-20);
    assert.ok(+await p.inputValue("#cropX")>0&&+await p.inputValue("#cropY")<0);
    await save();
    const resized=await sample();
    assert.deepEqual(resized.size,[320,180]);
    assert.equal(resized.crop.zoom,10);
    assert.equal(resized.crop.fit,"cover");
    assert.deepEqual(resized.frame,resized.preview);
    assert.ok(resized.frame.every(color=>color.slice(0,3).every(n=>n<12)));
    await open();await p.click("#resetVideoCrop");await save();
    assert.deepEqual(await p.evaluate(()=>dimensions()),[640,360]);
    await p.setInputFiles("#clipFiles",{...video,name:"Autre vidéo.mp4"});
    await p.waitForFunction(()=>!himePending&&selected().clips.length===2);
    await p.locator("#videoSources .video-crop-btn").last().click();
    await p.waitForSelector("#saveVideoCrop:enabled");
    assert.ok(!await p.isVisible("#cropFormatRow"));
    await p.fill("#cropRight","25");await save();
    assert.deepEqual(await p.evaluate(()=>selected().clips.map(c=>c.videoCrop?.right||0)),[0,25]);
    assert.deepEqual(await p.evaluate(()=>dimensions()),[640,360]);
    assert.deepEqual(errors,[]);
    console.log("Recadrage, déplacement, taille, sortie, aperçu, restauration et second clip OK")
  }finally{await browser.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
