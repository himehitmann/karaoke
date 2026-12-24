// Real project import, portrait analysis, save/reload and illustration reel.
// CHROMIUM=/usr/bin/chromium HIME_PREVIEW=/tmp/demo node tools/atelier44.cjs
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
async function reel(p,dir){
  fs.mkdirSync(dir,{recursive:true});
  const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"hime-portrait-"));
  try{
    const [file,music]=await p.evaluate(async()=>{
      const encode=blob=>new Promise((resolve,reject)=>{
        const reader=new FileReader();reader.onerror=()=>reject(reader.error);
        reader.onload=()=>resolve(reader.result.split(",")[1]);reader.readAsDataURL(blob)
      });
      return Promise.all([encode(projectBlob()),encode(files.get(selected().fileId))])
    });
    fs.writeFileSync(path.join(dir,"Ecouteurs.hime"),Buffer.from(file,"base64"));
    fs.writeFileSync(path.join(tmp,"song.mp3"),Buffer.from(music,"base64"));
    await p.evaluate(()=>{exporting=true;motionExact=true});
    // Change the model for comparison only. The project keeps the phone.
    for(let start=0;start<288;start+=12){
      const frames=await p.evaluate(async first=>{
        const out=[],cv=document.createElement("canvas");
        cv.width=1280;cv.height=720;
        const s={...project.settings};
        if(first>=96)Object.assign(s,{layout:"signal-player",lyricMotion:"caustic",fxSize:148,
          particleKind:"spectral",particleOpacity:78,particleSize:108,particleDensity:56,
          signOn:true,signText:"Hime",signMotion:"rimlight",signPos:"tr",signSize:125,
          signColor:"#ffe7c0",signAlpha:92,signPeriod:3,fxAccent:"#ffbfdd"});
        if(first>=192)Object.assign(s,{layout:"caption-film",filmTitles:false,fxSize:102,
          lyricMotion:first<240?"medallion":"salvo",fxAccent:"#ffc282",fxInk:"#fffafd",
          signMotion:"holo",signPos:"br",signSize:135,particleKind:"rings",particleOpacity:43});
        for(let i=0;i<12;i++){
          const t=(first+i)/24;
          await syncMotion(t,lineup);renderFrame(cv,t,lineup,s);
          out.push(cv.toDataURL("image/jpeg",.94).split(",")[1])
        }
        return out
      },start);
      frames.forEach((v,i)=>fs.writeFileSync(path.join(tmp,(start+i)+".jpg"),Buffer.from(v,"base64")))
    }
    execFileSync("ffmpeg",["-v","error","-y","-framerate","24","-i",path.join(tmp,"%d.jpg"),"-i",path.join(tmp,"song.mp3"),
      "-c:v","libx264","-pix_fmt","yuv420p","-threads","2","-crf","17","-c:a","aac","-b:a","192k","-movflags","+faststart",
      "-t","12",path.join(dir,"Hime-Atelier.mp4")])
  }finally{fs.rmSync(tmp,{recursive:true,force:true})}
}
(async()=>{
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:910},reducedMotion:"reduce"});
    const errors=[];
    p.on("pageerror",e=>{errors.push(e.message);console.error(e.message)});
    p.setDefaultTimeout(30000);
    await p.goto(process.argv[2]||"http://127.0.0.1:8435/",{waitUntil:"domcontentloaded"});
    await p.evaluate(()=>studioReady);
    if(!new URL(p.url()).searchParams.has("essai"))await p.click("#startProject");
    await p.locator("#homeHub").waitFor({state:"hidden"});
    await p.evaluate(async()=>{
      const payload=await readProject(await (await fetch("./exemples/Les-heures-bleues.hime")).blob());
      const image=await (await fetch("./exemples/portrait-hime.png")).blob();
      payload.blobs.set("portrait",new File([image],"portrait-hime.png",{type:"image/png"}));
      const tr=payload.p.tracks[0];tr.coverId="portrait";tr.clipMode="continuous";
      const lines=["La ville dort","Au bord de l’eau","Une lumière","Sur la mer","Le jour se lève","Tout le ciel devient bleu"];
      tr.cues=lines.map((text,i)=>({text,t:i*2,e:i*2+1.99}));tr.lyrics=lines.join("\n");
      Object.assign(payload.p.settings,{format:"wide",resolution:720,fps:24,layout:"pocket-player",transition:"cut",fade:0,
        lyricMotion:"quill",showTemplateProgress:true,templateInk:"",templateAccent:"",templateBack:"",
        fxAccent:"#7c438b",fxInk:"#34283e",backBlur:0,backVeil:0});
      payload.p.images.push({id:"portrait",name:"portrait-hime.png",kind:"cover"});
      await installProject(payload);await getImage("portrait").decode();
      await document.fonts.ready;await rhythmFor(selected())?.ready
    });
    await p.fill("#settingQuery","cheveux");await p.press("#settingQuery","Enter");
    await p.click("#portraitDetect");await p.waitForFunction(()=>!$("portraitDetect").disabled);
    const pose=await p.evaluate(()=>selected().portrait);
    assert.equal(pose?.kind,"drawing");
    assert.ok(Math.abs(pose.l.x-.353)<.05&&Math.abs(pose.r.x-.647)<.05&&Math.abs(pose.m.y-.606)<.05);
    await p.click("#portraitEyes");
    assert.equal(await p.evaluate(()=>selected().portrait.eyes),false);
    await p.click("#portraitEyes");
    await p.click("#portraitTry");await p.click("#portraitTry");
    await p.evaluate(async()=>{
      const saved=await readProject(projectBlob());
      await installProject(saved);await getImage("portrait").decode();
      await rhythmFor(selected())?.ready
    });
    assert.deepEqual(await p.evaluate(()=>selected().portrait),pose);
    assert.ok(await p.evaluate(()=>{
      const track=selected(),img=getImage(track.coverId);
      const a=portraitImage(img,track,track.coverId,1.42,project.settings);
      return a!==img&&portraitImage(img,track,"unchanged",1.42,project.settings)===img
    }));
    if(process.env.HIME_PREVIEW)await reel(p,process.env.HIME_PREVIEW);
    assert.deepEqual(errors,[]);
    console.log("Portrait · détection, réglages, lecture, sauvegarde et réouverture OK")
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
