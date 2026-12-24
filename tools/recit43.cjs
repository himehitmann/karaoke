// CHROMIUM=/usr/bin/chromium node tools/recit43.cjs http://127.0.0.1:8435/
// HIME_PREVIEW points to an optional output directory for the project and demo reel.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");

async function preview(p,dir){
  fs.mkdirSync(dir,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"hime-recit-"));
  try{
    const [file,music]=await p.evaluate(async()=>{
      const encode=blob=>new Promise((resolve,reject)=>{
        const reader=new FileReader();
        reader.onerror=()=>reject(reader.error);
        reader.onload=()=>resolve(reader.result.split(",")[1]);
        reader.readAsDataURL(blob)
      });
      return Promise.all([encode(projectBlob()),encode(files.get(selected().fileId))])
    });
    fs.writeFileSync(path.join(dir,"Recit.hime"),Buffer.from(file,"base64"));
    const audio=path.join(tmp,"music.mp3");
    fs.writeFileSync(audio,Buffer.from(music,"base64"));
    await p.evaluate(()=>{exporting=true;motionExact=true});
    // A comparison reel. The saved project itself keeps Diptyque throughout.
    for(let start=0;start<288;start+=12){
      const images=await p.evaluate(async first=>{
        const canvas=document.createElement("canvas"),frames=[];
        canvas.width=1280;canvas.height=720;
        const layout=first<96?"reflet-player":first<192?"window-player":"diptych";
        const s={...project.settings,layout};
        if(first<192)Object.assign(s,{lyricMotion:"duet",fxAccent:"",grade:"raw"});
        for(let i=0;i<12;i++){
          const t=(first+i)/24;
          await syncMotion(t,lineup);
          renderFrame(canvas,t,lineup,s);
          frames.push(canvas.toDataURL("image/jpeg",.94).split(",")[1])
        }
        return frames
      },start);
      images.forEach((v,i)=>fs.writeFileSync(path.join(tmp,(start+i)+".jpg"),Buffer.from(v,"base64")))
    }
    execFileSync("ffmpeg",["-v","error","-y","-framerate","24","-i",path.join(tmp,"%d.jpg"),"-i",audio,
      "-c:v","libx264","-pix_fmt","yuv420p","-threads","2","-crf","17","-c:a","aac","-b:a","192k",
      "-movflags","+faststart","-t","12",path.join(dir,"Hime-Recit.mp4")])
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}

(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:910},reducedMotion:"reduce"});
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    p.setDefaultTimeout(20000);
    await p.goto(process.argv[2]||"http://127.0.0.1:8435/",{waitUntil:"domcontentloaded"});
    await p.evaluate(()=>studioReady);
    if(!new URL(p.url()).searchParams.has("essai"))await p.click("#startProject");
    await p.locator("#homeHub").waitFor({state:"hidden"});
    await p.evaluate(async()=>{
      const payload=await readProject(await (await fetch("./exemples/Les-heures-bleues.hime")).blob());
      const tr=payload.p.tracks[0],lines=["La ville dort","Au bord de l’eau","Un trait de lumière","Et la mer se lève","La ville dort","Sous le même ciel"];
      payload.p.tracks=[tr];
      tr.cues=lines.map((text,i)=>({text,t:i*2,e:i*2+1.98}));
      tr.lyrics=lines.join("\n");
      Object.assign(payload.p.settings,{format:"wide",resolution:720,showTemplateProgress:true,
        templateInk:"",templateAccent:"",templateBack:"",backBlur:0,backVeil:0});
      await installProject(payload);
      await document.fonts.ready
    });
    await p.click('[data-panel="style"]');
    for(const id of ["reflet-player","window-player","diptych"]){
      await p.click("#compositionList summary");
      await p.click('[data-layout="'+id+'"]');
      assert.equal(await p.inputValue("#layout"),id)
    }
    await p.click("#quickLyrics");
    await p.click("#lyricsLook");
    await p.click("#openMotions");
    for(const id of ["halftone","duet","medallion","caustic","quill","salvo"]){
      await p.click('[data-motion="'+id+'"]');
      assert.equal(await p.inputValue("#lyricMotion"),id)
    }
    await p.click("#quickClips");
    await p.click('[data-edit="story"]');
    assert.equal(await p.inputValue("#autoLook"),"cuts");
    await p.selectOption("#autoLook","keep");
    await p.click("#autoBuild");
    await p.waitForFunction(()=>selected().clipMode==="story"&&!himePending);
    const check=await p.evaluate(async()=>{
      const s=project.settings,plan=himePlan(selected()),saved=await readProject(projectBlob());
      return {format:s.format,resolution:s.resolution,layout:s.layout,lyricMotion:s.lyricMotion,
        effect:himeAdaptiveFx(selected(),8),saved:saved.p.tracks[0].clipMode,
        refrain:plan.find(c=>c.reason==="refrain")?.t,plans:plan.length}
    });
    console.log(check);
    assert.equal(check.format,"wide");
    assert.equal(check.resolution,720);
    assert.equal(check.layout,"diptych");
    assert.equal(check.lyricMotion,"halftone");
    assert.equal(check.saved,"story");
    assert.equal(check.refrain,8);
    assert.equal(check.effect,"panes");
    const before=await p.evaluate(()=>JSON.stringify(project.settings));
    for (const [q,selector] of [
      ["Pochette miroir",'[data-layout="reflet-player"]'],["fenetre",'[data-layout="window-player"]'],
      ["diptyque",'[data-layout="diptych"]'],["duo",'[data-motion="duet"]'],
      ["pastille",'[data-motion="medallion"]'],["caustique",'[data-motion="caustic"]'],
      ["tanmraa",'[data-motion="salvo"]'],["pinceau",'[data-motion="quill"]'],["trame",'[data-motion="halftone"]'],["recit",'[data-edit="story"]'],["Volets obliques","#cutFx"]
    ]){
      await p.fill("#settingQuery",q);
      await p.press("#settingQuery","Enter");
      await p.waitForFunction(sel=>document.activeElement?.matches(sel),selector,{timeout:3500});
      assert.ok(await p.isVisible(selector),q)
    }
    assert.equal(await p.evaluate(()=>JSON.stringify(project.settings)),before);
    if(process.env.HIME_PREVIEW)await preview(p,process.env.HIME_PREVIEW);
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
