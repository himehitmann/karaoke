"use strict";
// CHROMIUM=/usr/bin/chromium node tools/multilink65.cjs
// Exercise the real studio, service and resolvers against synthetic HTML and
// CDN responses. No platform access, deployment or personal key is required.
const {chromium}=require("playwright");
const assert=require("node:assert/strict"), fs=require("node:fs"), path=require("node:path"), os=require("node:os");
const {execFileSync:exec}=require("node:child_process"), {createHash,createHmac}=require("node:crypto");
const root=path.resolve(__dirname,".."), site="https://himehitmann.github.io", home=site+"/karaoke/";
const service="https://hime-test.vercel.app/api/video", host=new URL(service).hostname;
const digest=b=>createHash("sha256").update(b).digest();
const key="a".repeat(43),pin=digest(digest(key)).toString("hex");
const proof=createHmac("sha256",digest(key).toString("hex")).update("hime-video/"+host+".0").digest("base64url");
const activation="#acces-video="+key+"&service-video="+host+".0."+proof;

function source(dir){
  const filename=path.join(dir,"fixture.mp4");
  exec("ffmpeg",["-nostdin","-v","error","-f","lavfi","-i","testsrc2=s=3840x2160:r=24:d=0.75",
    "-f","lavfi","-i","sine=frequency=600:sample_rate=48000:d=0.75","-c:v","libx264","-threads","3",
    "-preset","ultrafast","-crf","18","-c:a","aac","-movflags","+faststart",filename]);
  const {streams}=JSON.parse(exec("ffprobe",["-v","error","-show_streams","-of","json",filename]));
  assert.deepEqual(streams.map(s=>s.codec_name),["h264","aac"]);
  assert.deepEqual([streams[0].width,streams[0].height,+streams[0].nb_frames],[3840,2160,18]);
  assert.ok(+streams[1].nb_frames>0);
  return fs.readFileSync(filename)
}

const note="6411cf99000000001300b6d9",post="1578353380363501568",attachment="1578353250088411138";
const tt="7777777777777777777",yt="aqz-KE-bpKQ",bv="BV17x411w7KC";
const media="https://video.twimg.com/ext_tw_video/"+attachment+"/pu/vid/avc1/3840x2160/full.mp4";
const fx="https://api.fxtwitter.com/2/status/"+post;
const tests=[
  ["YouTube","https://m.youtube.com/shorts/"+yt+"?list=test&si=ignore","https://www.youtube.com/watch?v="+yt,
    "https://rr1---sn-test.googlevideo.com/videoplayback?itag=full"],
  ["Bilibili","https://m.bilibili.com/video/"+bv+"?spm_id_from=tracking&p=2#t=4","https://www.bilibili.com/video/"+bv+"/?p=2",
    "https://upos-sz-mirrorali.bilivideo.com/upgcxcode/89/47/279786/279786-1.mp4"],
  ["TikTok","https://m.tiktok.com/@demo/video/"+tt+"/?lang=fr","https://www.tiktok.com/@demo/video/"+tt,
    "https://v16-webapp-prime.tiktok.com/video/tos/example/clip/"],
  ["RedNote","分享视频 http://xhslink.com/o/AbCdEf345?utm_source=ignore，复制链接","https://xhslink.com/o/AbCdEf345",
    "https://sns-video-qc.xhscdn.com/stream/110/258/clip_1234.mp4"],
  ["X","https://mobile.twitter.com/clip/status/"+post+"/video/2?lang=fr",fx,media]
];
const invalid=["https://www.youtube.com/watch?v="+yt+"&v="+yt,"https://www.tiktok.com/@demo",
  "https://bilibili.com/video/"+bv+"?p=0","https://x.com/clip/status/"+post+"/video/5",
  "https://www.rednote.com/explore/"+note+"?xsec_token=one&xsec_token=two","https://youtu.be/"+yt+" https://xhslink.com/o/AbCdEf345"];

function html(name,url,size){
  const large={width:3840,height:2160,size}, small={width:640,height:360};
  const tags={
    YouTube:"var ytInitialPlayerResponse="+JSON.stringify({videoDetails:{videoId:yt},playabilityStatus:{status:"OK"},
      streamingData:{formats:[{...small,url:url+"small",mimeType:"video/mp4"},{...large,url,mimeType:"video/mp4"}]}}),
    Bilibili:"window.__INITIAL_STATE__="+JSON.stringify({videoData:{bvid:bv,state:0,rights:{download:1},
      pages:[{page:1,cid:1},{page:2,cid:279786}]}})+";window.__playinfo__="+JSON.stringify({code:0,data:{cid:279786,durl:[{url,...large}]}}),
    TikTok:JSON.stringify({__DEFAULT_SCOPE__:{"webapp.video-detail":{statusCode:0,itemInfo:{itemStruct:{id:tt,
      video:{...small,playAddr:url+"small/",bitrateInfo:[{CodecType:"h264",PlayAddr:{UrlList:[url],Width:3840,Height:2160,DataSize:size}}]}}}}}}),
    RedNote:"window.__INITIAL_STATE__="+JSON.stringify({note:{noteDetailMap:{[note]:{note:{noteId:note,type:"video",
      video:{media:{stream:{h264:[{...small,masterUrl:url+"?small"},{...large,masterUrl:url}]}}}}}}}})
  };
  return new Response((name==="TikTok"?'<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">':"<script>")+tags[name]+"</script>",
    {headers:{"Content-Type":"text/html"}})
}

async function check(browser,video,bytes,[name,input,canonical,cdn]){
  const context=await browser.newContext({serviceWorkers:"block",acceptDownloads:true,viewport:{width:1360,height:840}});
  const calls=[],errors=[],outgoing=[],page=await context.newPage();
  const destination="https://www.xiaohongshu.com/explore/"+note+"?xsec_token=fixture";
  const originalFetch=globalThis.fetch;
  globalThis.fetch=async (url,options)=>{
    outgoing.push(url);
    assert.equal(options.credentials,"omit");
    assert.equal(new Headers(options.headers).has("authorization"),false);
    if(url===cdn)return new Response(bytes,{headers:{"Content-Type":"video/mp4","Content-Length":String(bytes.length)}});
    if(name==="RedNote"&&url===canonical)return Response.redirect(destination+"&utm_tracking=ignore");
    assert.equal(url,name==="RedNote"?destination:canonical);
    return html(name,cdn,bytes.length)
  };
  try{
    page.setDefaultTimeout(25000);
    page.on("pageerror",e=>errors.push(e.message));
    context.on("page",()=>errors.push("unexpected tab"));
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url()),headers=await req.allHeaders();
      try{
        if(u.href!==service)assert.equal(headers.authorization,undefined);
        if(u.href.startsWith(home)){
          const f=path.resolve(root,decodeURIComponent(u.pathname.slice(9))||"index.html");
          assert(f.startsWith(root+path.sep));
          if(f===path.join(root,"video-link.js")){
            const code=fs.readFileSync(f,"utf8").replace(/const installation="[0-9a-f]{64}"/,'const installation="'+pin+'"');
            return route.fulfill({body:code,contentType:"text/javascript"})
          }
          return route.fulfill({path:f})
        }
        assert.equal(headers.cookie,undefined);assert.equal(headers.referer,undefined);
        if(u.href===service){
          const request=new Request(service,{method:req.method(),headers,body:req.postData()});
          if(req.method()!=="OPTIONS"){
            calls.push(req.postData());
            assert.equal(req.method(),"POST");assert.equal(req.postData(),canonical);
            assert.equal(headers.authorization,"Bearer "+key)
          }
          const r=await video(request,{authorize:r=>r.headers.get("authorization")==="Bearer "+key});
          return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())})
        }
        assert.equal(name,"X");assert.equal(req.method(),"GET");calls.push(u.href);
        const cors={"access-control-allow-origin":site};
        if(u.href===fx)return route.fulfill({headers:cors,json:{code:200,status:{id:post,type:"status",provider:"twitter",
          author:{protected:false},media:{all:[{type:"photo"},{type:"video",id:attachment,
            formats:[{url:media.replace("3840x2160","640x360")},{url:media}]}]}}}});
        assert.equal(u.href,media);
        return route.fulfill({headers:cors,contentType:"video/mp4",body:bytes})
      }catch(e){errors.push(e.message);return route.abort()}
    });
    await page.goto(home+activation);
    await page.evaluate(()=>studioReady);
    await page.waitForFunction(()=>$("videoLinkStatus").textContent.includes("activés"));
    if(name==="YouTube")for(const bad of invalid){
      await page.fill("#videoLink",bad);
      await page.click("#videoLinkSave");
      await page.waitForFunction(()=>$("videoLinkBusy").hidden&&$("videoLinkStatus").textContent.length);
      assert.deepEqual(calls,[]);assert.deepEqual(errors,[])
    }
    await page.locator("#videoLink").evaluate((field,s)=>{
      const data=new DataTransfer();data.setData("text/plain",s);
      field.dispatchEvent(new ClipboardEvent("paste",{clipboardData:data,bubbles:true,cancelable:true}))
    },input);
    assert.ok((await page.inputValue("#videoLink")).startsWith("https://"));
    assert.deepEqual(calls,[]);assert.deepEqual(outgoing,[]);
    async function bothButtons(){
      const dl=page.waitForEvent("download").catch(()=>null);
      await page.click("#videoLinkSave");
      await page.waitForFunction(()=>$("videoLinkBusy").hidden);
      assert.deepEqual(errors,[]);
      assert.match(await page.textContent("#videoLinkStatus"),/3840 × 2160.*Sans réencodage/);
      const downloaded=await dl;
      assert.ok(downloaded&&bytes.equals(fs.readFileSync(await downloaded.path())));
      await page.click("#videoLinkImport");
      await page.waitForFunction(()=>$("videoLinkBusy").hidden);
      const clip=await page.evaluate(async()=>{
        if(!selected()?.directVideo)throw Error($("videoLinkStatus").textContent);
        const file=files.get(selected().clips[0].id), movie=document.createElement("video");
        movie.src=URL.createObjectURL(file);
        try{
          await new Promise((ok,fail)=>{movie.onloadeddata=ok;movie.onerror=()=>fail(Error("Decoding failed"))});
          return {size:[movie.videoWidth,movie.videoHeight],duration:movie.duration,tracks:project.tracks.length,
            hash:Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())))}
        }finally{URL.revokeObjectURL(movie.src)}
      });
      assert.deepEqual(clip,{size:[3840,2160],duration:.75,tracks:1,hash:Array.from(digest(bytes))});
      assert.equal(page.url(),home);assert.equal(context.pages().length,1);
    }
    await bothButtons();
    // A reload discards the in-memory handoff. The project must still yield
    // the same file from IndexedDB with an equivalent URL and no network.
    await page.goto(home);
    await page.evaluate(()=>studioReady);
    await context.setOffline(true);
    await page.fill("#videoLink",name==="X"?"https://x.com/i/status/"+post+"/video/2":canonical);
    await bothButtons();
    assert.deepEqual(errors,[]);
    assert.deepEqual(calls,name==="X"?[fx,media]:[canonical]);
    assert.deepEqual(outgoing,name==="X"?[]:name==="RedNote"?[canonical,destination,cdn]:[canonical,cdn]);
    console.log("OK · "+name+" simulé · téléchargement et import 3840 × 2160 H.264 + AAC identiques, y compris hors connexion")
  }finally{globalThis.fetch=originalFetch;await context.close()}
}

async function main(){
  const {video}=await import("../relay/service.mjs");
  const dir=fs.mkdtempSync(path.resolve(os.tmpdir(),"hime-links-"));
  let browser;
  try{
    const bytes=source(dir);
    browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined,env:{...process.env,TMPDIR:dir},downloadsPath:dir});
    for(const entry of tests)await check(browser,video,bytes,entry)
  }finally{await browser?.close();fs.rmSync(dir,{recursive:true,force:true})}
}
main().catch(e=>{console.error(e);process.exitCode=1});
