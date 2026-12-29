"use strict";
// CHROMIUM=/usr/bin/chromium node tools/free70.cjs
// All requests, including task creation, are intercepted. The studio, file
// download, MP4 decoder and browser project store are real.
const {chromium}=require("playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");
const root=path.resolve(__dirname,".."),home="https://himehitmann.github.io/karaoke/";
const api="https://www.savevideokit.com/api/v1/",job="6db6e882-f962-42c5-b1dd-07229bd5021d";
const task=api+"tasks/"+job,bytes=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const sha256=data=>createHash("sha256").update(data).digest("hex"),expectedHash=sha256(bytes);
const cors={"access-control-allow-origin":"*","access-control-allow-methods":"POST, GET, OPTIONS",
  "access-control-allow-headers":"content-type"};
const yt="BaW_jenozKc",bv="BV17x411w7KC",note="6411cf99000000001300b6d9";
const examples=[
  ["https://youtu.be/"+yt+"?si=discard#t=9","https://www.youtube.com/watch?v="+yt],
  ["https://m.youtube.com/shorts/"+yt+"?list=test&si=discard","https://www.youtube.com/watch?v="+yt],
  ["https://m.bilibili.com/video/"+bv+"?spm_id_from=tracking&p=2#t=4","https://www.bilibili.com/video/"+bv+"/?p=2"],
  ["https://b23.tv/AbCdEf345?utm_source=discard","https://b23.tv/AbCdEf345"],
  ["https://www.xiaohongshu.com/explore/"+note+"?utm_source=test#discard","https://www.xiaohongshu.com/explore/"+note],
  ["http://xhslink.com/o/AbCdEf345?utm_source=discard","https://xhslink.com/o/AbCdEf345"]
];

async function check(browser,[input,canonical],mode){
  const context=await browser.newContext({serviceWorkers:"block",acceptDownloads:true});
  const page=await context.newPage(),errors=[],calls=[],downloads=[];
  const started=Promise.withResolvers(),release=Promise.withResolvers(),returned=Promise.withResolvers();
  page.setDefaultTimeout(20000);
  page.on("pageerror",error=>errors.push(error.message));
  page.on("download",download=>downloads.push(download));
  context.on("page",()=>errors.push("unexpected popup"));
  try{
    // A clean cookie jar alone wouldn't catch a regression to credentials:include.
    await page.addInitScript(()=>{
      const original=window.fetch;
      window.linkFetchOptions=[];
      window.fetch=function(input,init){
        const url=input instanceof Request?input.url:new URL(input,location.href).href;
        if(url.startsWith("https://www.savevideokit.com/"))
          window.linkFetchOptions.push([init?.credentials??input.credentials,init?.referrerPolicy??input.referrerPolicy]);
        return original.call(this,input,init)
      }
    });
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      try{
        if(u.href.startsWith(home)){
          const file=path.resolve(root,decodeURIComponent(u.pathname.slice(9))||"index.html");
          assert.ok(file.startsWith(root+path.sep));
          return route.fulfill({path:file})
        }
        assert.ok(u.href.startsWith(api),"unexpected external request: "+u.origin);
        const headers=await req.allHeaders();
        for(const name of ["cookie","authorization","referer"])assert.equal(headers[name],undefined,name);
        if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
        if(u.href===api+"download"){
          calls.push("start");
          assert.equal(req.method(),"POST");
          assert.match(headers["content-type"],/^application\/json\b/);
          assert.deepEqual(req.postDataJSON(),{url:canonical,format:"best",audio_only:false,delivery:"merge",option_id:""});
          if(mode==="network")return route.abort("failed");
          if(mode==="limit")return route.fulfill({headers:cors,status:429,json:{detail:"Rate limit exceeded"}});
          return route.fulfill({headers:cors,json:{task_id:mode==="invalid"?"../untrusted":job}})
        }
        assert.equal(req.method(),"GET");
        if(u.href===task){
          calls.push("status");
          if(mode==="cancel"){
            started.resolve();
            await release.promise;
            // A completed task reported after cancellation must never trigger /file.
            try{await route.fulfill({headers:cors,json:{status:"success"}})}catch{}finally{returned.resolve()}
            return
          }
          return route.fulfill({headers:cors,json:{status:"success"}})
        }
        assert.equal(u.href,task+"/file");
        calls.push("file");
        return route.fulfill({headers:cors,contentType:"video/mp4",body:bytes})
      }catch(error){errors.push(error.message);return route.abort()}
    });
    await page.goto(home);
    await page.evaluate(()=>studioReady);
    assert.equal(await page.evaluate(()=>localStorage.getItem("hime:video:access")),null);
    await page.fill("#videoLink",input);
    assert.deepEqual(calls,[]);
    async function finish(){
      await page.waitForFunction(()=>$("videoLinkBusy").hidden);
      assert.deepEqual(errors,[]);
      const status=await page.textContent("#videoLinkStatus");
      assert.doesNotMatch(status,/github|connecte le service/i);
      assert.ok(await page.isHidden("#videoLinkSetup"));
      return status
    }
    async function click(button){
      await page.click("#videoLink"+button);
      return finish()
    }
    if(mode==="save"||mode==="import"){
      if(mode==="save"){
        for(const link of [input,canonical]){
          await page.fill("#videoLink",link);
          const event=page.waitForEvent("download").catch(()=>null);
          const status=await click("Save");
          assert.match(status,/Sans réencodage/i);
          const saved=await event;
          assert.ok(saved,status);
          assert.equal(sha256(fs.readFileSync(await saved.path())),expectedHash)
        }
      }
      const status=await click("Import");
      assert.ok(await page.evaluate(()=>selected()?.directVideo),status);
      const clip=await page.evaluate(async()=>{
        const file=files.get(selected().clips[0].id),movie=document.createElement("video");
        movie.src=URL.createObjectURL(file);
        try{
          await new Promise((ok,fail)=>{movie.onloadeddata=ok;movie.onerror=()=>fail(Error("MP4 decode failed"))});
          const hash=new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer()));
          return {size:[movie.videoWidth,movie.videoHeight],hash:Array.from(hash,b=>b.toString(16).padStart(2,"0")).join("")}
        }finally{URL.revokeObjectURL(movie.src)}
      });
      assert.deepEqual(clip,{size:[540,960],hash:expectedHash});
      assert.equal(downloads.length,mode==="save"?2:0);
      assert.deepEqual(calls,["start","status","file"],"one task per source")
    }else{
      if(mode==="cancel"){
        await page.click("#videoLinkSave");
        await Promise.race([started.promise,page.waitForFunction(()=>$("videoLinkBusy").hidden)]);
        assert.deepEqual(calls,["start","status"]);
        await page.click("#videoLinkCancel");
        release.resolve();
        await returned.promise;
        assert.match(await finish(),/annulé/i);
        assert.deepEqual(calls,["start","status"])
      }else{
        const status=await click(mode==="invalid"?"Import":"Save");
        assert.ok(status);
        assert.doesNotMatch(status,/Sans réencodage|importée/i);
        assert.deepEqual(calls,["start"],mode+" must not start another task")
      }
      assert.equal(downloads.length,0);
      if(mode==="invalid"){
        assert.ok(await page.isVisible("#importStage"));
        await page.click("#videoLinkReset");
        await page.waitForSelector("#homeHub")
      }
      assert.ok(await page.isVisible("#homeHub"));
      for(const button of ["Save","Import"])assert.ok(await page.isEnabled("#videoLink"+button))
    }
    assert.deepEqual(await page.evaluate(()=>window.linkFetchOptions),calls.map(()=>["omit","no-referrer"]));
    assert.deepEqual(errors,[]);
    assert.equal(context.pages().length,1)
  }finally{release.resolve();await context.close()}
}
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{
    for(const mode of ["limit","invalid","network","cancel"])await check(browser,examples[0],mode);
    for(const [index,sample] of examples.entries())await check(browser,sample,index%2?"import":"save");
    console.log("OK · YouTube, Bilibili et RedNote simulés sans compte · URL, confidentialité, refus, annulation et copie exacte du MP4.")
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
