"use strict";
// HIME_BROWSER=1 CHROMIUM=/usr/bin/chromium node --test tools/video-join64.test.cjs
const {test,before,after}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync:exec,spawnSync}=require("node:child_process");
const src=fs.readFileSync(path.join(__dirname,"..","video-join.js"),"utf8");
const {himeJoinVideo:join,himeValidateMP4:validate}=Function("window",src+";return window")({});
const ff=["ffmpeg","ffprobe"].every(name=>spawnSync(name,["-version"]).status===0);
const media=ff?test:test.skip;
let tmp;
const file=name=>new File([fs.readFileSync(path.join(tmp,name))],name,{type:"video/mp4"});
const modes={classic:"faststart",dash:"dash",relative:"empty_moov+frag_keyframe+default_base_moof",
  absolute:"empty_moov+frag_keyframe+delay_moov"};
before(()=>{
  if(!ff)return;
  tmp=fs.mkdtempSync(path.join(os.tmpdir(),"hime-tracks-"));
  for(const [name,flags] of Object.entries(modes)){
    const gen=(tag,source,opts)=>exec("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i",source,...opts,
      "-movflags","+"+flags,name+"-"+tag+".mp4"],{cwd:tmp});
    gen("v","testsrc2=s=160x90:r=25:d=2.1",["-c:v","libx264","-g","20","-bf","3","-threads","1"]);
    gen("a","sine=f=442:r=48000:d=2.1",["-c:a","aac"])
  }
});
after(()=>{if(tmp)fs.rmSync(tmp,{recursive:true,force:true})});

function packets(name,stream){
  const out=exec("ffprobe",["-v","error","-select_streams",stream,"-show_packets","-show_entries",
    "packet=pts,dts,data_hash","-show_data_hash","sha256","-of","json",name],{cwd:tmp});
  return JSON.parse(out).packets.map(({pts,dts,data_hash})=>[pts,dts,data_hash])
}
for(const [v,a] of [...Object.keys(modes).map(m=>[m,m]),["dash","classic"],["classic","relative"]]){
  media("Assemblage MP4 · paquets et horodatages inchangés ("+v+" / "+a+")",async()=>{
    const video=file(v+"-v.mp4"),audio=file(a+"-a.mp4"),messages=[];
    const out=await join(video,audio,new AbortController().signal,m=>messages.push(m));
    assert.equal(out.name,video.name);assert.equal(out.type,"video/mp4");assert.ok(messages.length);
    await validate(out);
    const bytes=Buffer.from(await out.arrayBuffer());
    assert.ok(bytes.indexOf("moov")<bytes.indexOf("mdat"));assert.equal(bytes.indexOf("moof"),-1);
    fs.writeFileSync(path.join(tmp,"result.mp4"),bytes);
    assert.deepEqual(packets("result.mp4","v"),packets(video.name,"v"));
    assert.deepEqual(packets("result.mp4","a"),packets(audio.name,"a"));
    exec("ffmpeg",["-nostdin","-v","error","-xerror","-i","result.mp4","-f","null","-"],{cwd:tmp})
  })
}
test("Assemblage MP4 · annulation, fichiers invalides et limite avant lecture",async()=>{
  const ctl=new AbortController();ctl.abort();
  const bad=new File(["<!doctype html>"],"vide.mp4");
  await assert.rejects(join(bad,bad,ctl.signal),{name:"AbortError"});
  await assert.rejects(join(bad,bad),/assemblées/);
  await assert.rejects(join({size:1024**3},bad),/1 Gio/)
});
media("Assemblage MP4 · piste manquante, index hors des données, fragment tronqué",async()=>{
  const v=file("classic-v.mp4"),a=file("classic-a.mp4");
  await assert.rejects(join(v,v),/assemblées/);
  const bytes=Buffer.from(await v.arrayBuffer());
  bytes.writeUInt32BE(0,bytes.indexOf("stco")+12);
  await assert.rejects(join(new File([bytes],v.name),a),/assemblées/);
  await assert.rejects(join(v,file("dash-a.mp4").slice(0,-500)),/assemblées/);
  const ctl=new AbortController();
  await assert.rejects(join(v,a,ctl.signal,()=>ctl.abort()),{name:"AbortError"})
});
(ff&&process.env.HIME_BROWSER==="1"?test:test.skip)("Assemblage MP4 · lecture et recherche sans réseau dans Chromium",async()=>{
  const browser=await require("playwright").chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{
    const p=await browser.newPage({offline:true});
    await p.setContent('<input type="file" multiple><video muted playsinline></video>');
    await p.addScriptTag({content:src});
    for(const mode of ["classic","dash"]){
      await p.setInputFiles("input",["v","a"].map(tag=>path.join(tmp,mode+"-"+tag+".mp4")));
      const result=await p.evaluate(async()=>{
        const f=document.querySelector("input").files;
        const movie=await window.himeJoinVideo(f[0],f[1]);
        const v=document.querySelector("video"),url=URL.createObjectURL(movie);
        async function wait(event,go){
          return new Promise((ok,fail)=>{
            v.onerror=()=>fail(Error(v.error?.message));
            const timer=setTimeout(()=>fail(Error("délai "+event)),5000);
            v.addEventListener(event,()=>{clearTimeout(timer);ok()},{once:true});go()
          })
        }
        try{
          await wait("loadeddata",()=>{v.src=url});
          await wait("seeked",()=>{v.currentTime=1.6});
          const ctx=document.createElement("canvas").getContext("2d");ctx.drawImage(v,0,0);
          const sound=await new OfflineAudioContext(1,1,48000).decodeAudioData(await movie.arrayBuffer());
          return [v.videoWidth,v.videoHeight,v.duration,ctx.getImageData(0,0,100,50).data.some((x,i)=>i%4!==3&&x>60),
            sound.getChannelData(0).some(x=>Math.abs(x)>.01)]
        }finally{URL.revokeObjectURL(url)}
      });
      assert.deepEqual(result.slice(0,2),[160,90]);assert.ok(result[2]>2&&result[2]<2.3);
      assert.deepEqual(result.slice(3),[true,true])
    }
  }finally{await browser.close()}
});

media("Téléchargement · bloque une réponse MP4 partielle et un fichier audio renommé",async()=>{
  for(const name of Object.keys(modes)){
    const video=file(name+"-v.mp4"),audio=file(name+"-a.mp4");
    assert.equal(await validate(video),"160x90");
    await assert.rejects(validate(video.slice(0,video.size-1)),/incomplet/);
    await assert.rejects(validate(audio),/sans piste vidéo/);
    await assert.rejects(validate(video,AbortSignal.abort()),{name:"AbortError"})
  }
});
