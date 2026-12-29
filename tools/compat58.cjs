// CHROMIUM=/usr/bin/chromium node tools/compat58.cjs [HEVC-AAC.mp4]
// Requires ffmpeg (x264 and x265), ffprobe, Playwright and jsDelivr access
// or FFMPEG_CORE_DIR containing the pinned ffmpeg-core.js and ffmpeg-core.wasm.
"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path");
const {execFileSync:run}=require("node:child_process");
const tmp=fs.mkdtempSync(path.join(os.tmpdir(),"hime-compat-"));
const ffmpeg=(...args)=>run("ffmpeg",["-nostdin","-v","error",...args]);
const probe=file=>JSON.parse(run("ffprobe",["-v","error","-show_streams","-of","json",file])).streams;
const hash=file=>ffmpeg("-i",file,"-map","0:a:0","-c","copy","-f","hash","-").toString();
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const p=await browser.newPage(),out=path.join(tmp,"out.mp4");
    const requests=[],errors=[];
    p.on("request",r=>{if(r.url().startsWith("https://cdn."))requests.push([r.method(),r.url()])});
    p.on("pageerror",e=>errors.push(e.message));
    await p.route("https://hime.test/",r=>r.fulfill({contentType:"text/html",body:"<input type=file>"}));
    await p.goto("https://hime.test/");
    await p.addScriptTag({path:path.resolve(__dirname,"../video-compat.js")});
    const native=path.join(tmp,"black.mp4");
    ffmpeg("-f","lavfi","-i","color=black:s=180x320:d=0.5","-c:v","libx264",native);
    await p.setInputFiles("input",native);
    assert.equal(await p.evaluate(async()=>{
      const f=document.querySelector("input").files[0];
      return await himeCompatibleVideo(f)===f
    }),true);
    assert.equal(requests.length,0);
    assert.equal(await p.evaluate(async()=>{
      const c=new AbortController();
      const promise=himeCompatibleVideo(document.querySelector("input").files[0],c.signal);
      c.abort();return promise.catch(e=>e.name)
    }),"AbortError");
    assert.equal(requests.length,0);
    // loadeddata is not a guarantee of a drawable frame. Leave the first
    // canvas transparent, then let Chromium draw the actual black video.
    const race=await p.evaluate(async()=>{
      const f=document.querySelector("input").files[0];
      const proto=CanvasRenderingContext2D.prototype,draw=proto.drawImage;
      let attempts=0;
      try{
        proto.drawImage=function(...args){
          if(++attempts>1)return draw.apply(this,args)
        };
        const file=await himeCompatibleVideo(f);
        return {original:file===f,attempts}
      }finally{proto.drawImage=draw}
    });
    assert.ok(race.original&&race.attempts>=2);
    assert.equal(requests.length,0);
    console.log("OK · lecture native sans CDN, première image noire, première image tardive et annulation");
    const cdn="https://cdn.jsdelivr.net/**";
    await p.route(cdn,r=>r.fulfill({headers:{"access-control-allow-origin":"*"},body:"invalid code"}));
    const message=await p.evaluate(()=>himeCompatibleVideo(new File(["?"],"invalid.mp4")).catch(e=>e.message));
    assert.match(message,/Convertisseur vidéo indisponible/);
    await p.unroute(cdn);
    requests.length=0;
    console.log("OK · refus des fichiers modifiés sur le CDN");
    if(process.env.FFMPEG_CORE_DIR)await p.route(cdn,r=>r.fulfill({
      path:path.join(process.env.FFMPEG_CORE_DIR,path.basename(new URL(r.request().url()).pathname)),
      headers:{"access-control-allow-origin":"*"}
    }));
    const src=process.argv[2]||path.join(tmp,"source.mp4");
    if(!process.argv[2])ffmpeg("-f","lavfi","-i","testsrc2=s=320x180:d=1","-f","lavfi","-i","sine=d=1",
      "-c:v","libx265","-x265-params","log-level=error:pools=none","-tag:v","hvc1","-c:a","aac",src);
    const input=probe(src).find(s=>s.codec_type==="video");
    assert.equal(input.codec_name,"hevc");
    await p.setInputFiles("input",src);
    const result=await p.evaluate(async()=>{
      const f=document.querySelector("input").files[0],status=[];
      const video=await himeCompatibleVideo(f,null,msg=>status.push(msg));
      window.result=video;
      return {native:video===f,status}
    });
    assert.deepEqual(errors,[]);
    if(result.native){
      assert.equal(requests.length,0);
      console.log("HEVC natif sur cet appareil, aucune conversion demandée");
      return
    }
    assert.equal(requests.length,2);
    assert.ok(requests.every(([method,url])=>method==="GET"&&url.startsWith("https://cdn.jsdelivr.net/npm/@ffmpeg/core@")));
    assert.ok(result.status.some(s=>s.includes("%")));
    const repeat=await p.evaluate(async()=>{
      const f=document.querySelector("input").files[0],status=[];
      const file=await himeCompatibleVideo(f,null,msg=>status.push(msg));
      const c=new AbortController();
      const pending=himeCompatibleVideo(f,c.signal);
      c.abort();
      const cancelled=await pending.catch(e=>e.name);
      // A different File with the same name and size cannot use this result.
      const duplicate=new File([f],f.name,{type:f.type});
      const ctl=new AbortController();
      const distinct=await himeCompatibleVideo(duplicate,ctl.signal,()=>ctl.abort()).catch(e=>e.name);
      return {same:file===window.result,status,cancelled,distinct}
    });
    assert.deepEqual(repeat,{same:true,status:[],cancelled:"AbortError",distinct:"AbortError"});
    assert.equal(requests.length,2);
    console.log("OK · réutilisation de la copie H.264 vérifiée, annulation et isolation des fichiers homonymes");
    const pending=p.waitForEvent("download");
    await p.evaluate(()=>{
      const a=document.createElement("a");
      a.href=URL.createObjectURL(window.result);a.download="out.mp4";a.click()
    });
    await (await pending).saveAs(out);
    const output=probe(out).find(s=>s.codec_type==="video");
    assert.equal(output.codec_name,"h264");
    assert.equal(output.width,input.width);assert.equal(output.height,input.height);
    assert.ok(Math.abs(output.duration-input.duration)<.05);
    assert.equal(hash(src),hash(out));
    await p.unroute(cdn);
    await p.route(cdn,r=>r.abort());
    await p.context().setOffline(true);
    // The optional asynchronous cache write may still be in flight.
    await p.waitForFunction(async urls=>{
      const cache=await caches.open("hime-converter-0.12.10");
      return (await Promise.all(urls.map(url=>cache.match(url)))).every(Boolean)
    },requests.map(([,url])=>url),{timeout:10000});
    // A bad video still reaches the local decoder, without a CDN request.
    const resultOffline=await p.evaluate(()=>himeCompatibleVideo(new File(["?"],"invalid.mp4")).catch(e=>e.message));
    assert.match(resultOffline,/Conversion vidéo impossible/);
    assert.equal(requests.length,2);
    console.log("OK · démarrage du convertisseur en cache hors connexion");
    console.log("OK · H.264",output.width,output.height,output.duration,"s, AAC identique");
  }finally{await browser.close();fs.rmSync(tmp,{recursive:true,force:true})}
})().catch(err=>{console.error(err);process.exitCode=1});
