"use strict";
// CHROMIUM=/usr/bin/chromium node tools/liens57.cjs
// Test both buttons, the same browser tab and the actual project importer.
// Hosts are intercepted. No external website, authentication or user storage.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {execFileSync:exec}=require("node:child_process");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."), publicSite="https://himehitmann.github.io", localSite="http://127.0.0.1:48192";
const video=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const {createHash,createHmac}=require("node:crypto");
const hash=v=>createHash("sha256").update(v).digest();
const key="a".repeat(43), secret=hash(key).toString("hex"), pin=hash(hash(key)).toString("hex");
const service="https://hime-test.vercel.app/api/video";
function signed(host,until){
  const prefix=host+"."+until;
  const proof=createHmac("sha256",secret).update("hime-video/"+prefix).digest("base64url");
  return prefix+"."+proof
}
const trial="#acces-video="+key+"&service-video="+signed("hime-test.tmp.now",Date.now()-1);
const stable="#service-video="+signed(new URL(service).hostname,0);
const direct="https://media.test/Essai.mp4", youtube="https://www.youtube.com/watch?v=BaW_jenozKc";
const tiktok="https://www.tiktok.com/@demo/video/7711122233344455566";
const headers={"access-control-allow-origin":"*","content-type":"video/mp4"};
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  const context=await browser.newContext({serviceWorkers:"block",acceptDownloads:true,viewport:{width:1360,height:840}});
  const track=type=>exec("ffmpeg",["-nostdin","-loglevel","error","-f","lavfi","-i",
    type==="v"?"color=blue:s=320x240:r=24:d=2":"sine=d=2",type==="v"?"-c:v":"-c:a",type==="v"?"libx264":"aac",
    "-movflags","+frag_keyframe+empty_moov+default_base_moof","-f","mp4","pipe:1"]);
  const image=track("v"),sound=track("a"),dual=Buffer.concat([image,sound]);
  let api=0,downloads=0,requests=[],errors=[],fail="",unblock;
  try{
    await context.route("**/*",route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.origin==="https://www.savevideokit.com"){
        if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:{"access-control-allow-origin":"*","access-control-allow-headers":"content-type","access-control-allow-methods":"POST"}});
        assert.equal(req.method(),"POST");
        assert.equal(req.postDataJSON().url,youtube);
        return route.fulfill({headers:{"access-control-allow-origin":"*"},status:429,json:{}})
      }
      if(url.href===direct){assert.equal(req.headers().authorization,undefined);downloads++;return route.fulfill({headers,body:video})}
      if(url.origin==="https://media.test")return route.fulfill({headers,body:"<html>not a video</html>"});
      if(url.origin===localSite && url.pathname==="/voice-api/video"){
        api++;
        assert.equal(req.method(),"POST");
        assert.equal(req.postData(),youtube);
        assert.equal(req.headers()["x-hime"],"local");
        return route.fulfill({headers:{...headers,"x-hime-title":"Essai"},body:video})
      }
      if(url.href===service){
        const cors={...headers,"access-control-allow-origin":publicSite,"access-control-expose-headers":"x-hime-title,x-hime-format,x-hime-total"};
        if(req.method()==="OPTIONS")return route.fulfill({headers:{...cors,"access-control-allow-headers":"x-hime-video, authorization","access-control-allow-methods":"POST"},status:204});
        assert.equal(req.method(),"POST");
        assert.equal(req.headers()["x-hime-video"],fail==="opted"?"combined":"best");
        assert.equal(req.headers()["authorization"],"Bearer "+"a".repeat(43));
        assert.equal(req.headers()["cookie"],undefined);
        assert.equal(req.headers()["referer"],undefined);
        requests.push(req.postData());
        if(fail==="wait")return new Promise(resolve=>{unblock=()=>resolve(route.abort())});
        if(fail==="pair")return route.fulfill({headers:{...cors,"content-type":"application/octet-stream",
          "x-hime-split":String(image.length),"x-hime-total":String(dual.length),
          "access-control-expose-headers":"x-hime-split,x-hime-total"},body:dual});
        if(fail==="partial")return route.fulfill({status:206,headers:cors,body:video.subarray(0,1024)});
        if(fail==="cut")return route.fulfill({headers:cors,body:video.subarray(0,1024)});
        if(fail==="audio")return route.fulfill({headers:cors,body:sound});
        if(fail==="lower")return route.fulfill({headers:{...cors,"x-hime-format":"320x180",
          "x-hime-fallback":"1","access-control-expose-headers":"x-hime-format,x-hime-fallback"},body:video});
        if(fail==="network")return route.abort();
        if(fail==="notready")return route.fulfill({status:422,body:"TikTok ne donne pas accès aux informations de cette vidéo. Vérifie sa disponibilité.",headers:{...cors,"content-type":"text/plain"}});
        if(fail==="unavailable")return route.fulfill({status:422,body:"Aucun flux accessible.",headers:{...cors,"content-type":"text/plain"}});
        return route.fulfill({headers:{...cors,"x-hime-title":"Vid%C3%A9o%20publique","x-hime-format":"720x720",
          "x-hime-total":String(video.length+(fail==="short"?1:0))},body:video})
      }
      if([publicSite,localSite].includes(url.origin)){
        const key=url.pathname.replace(/^\/karaoke\//,"/"),file=path.resolve(root,"."+decodeURIComponent(key==="/" ? "/index.html":key));
        if(file===path.join(root,"video-link.js")){
          const code=fs.readFileSync(file,"utf8").replace(/const installation="[0-9a-f]{64}"/,'const installation="'+pin+'"');
          return route.fulfill({body:code,contentType:"text/javascript"})
        }
        if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
      }
      errors.push("unexpected host: "+url.origin);
      return route.abort()
    });
    const page=await context.newPage();
    context.on("page",()=>errors.push("unexpected new tab"));
    page.on("pageerror",e=>errors.push(String(e)));
    page.setDefaultTimeout(25000);
    const status=async(text)=>page.waitForFunction(t=>document.getElementById("videoLinkStatus").textContent.includes(t),text);
    const source=publicSite+"/karaoke/";
    await page.goto(source);await page.evaluate(()=>studioReady);
    await page.fill("#videoLink",youtube);await page.click("#videoLinkSave");
    await status("Limite horaire");assert.equal(requests.length,0);
    await page.goto(source+"?v=test"+trial);
    await status("bibliothèque privée");assert.equal(new URL(page.url()).hash,"");
    await page.fill("#videoLink",youtube);await page.click("#videoLinkSave");
    await status("Limite horaire");assert.equal(requests.length,0);
    assert.equal(await page.evaluate(()=>localStorage.getItem("hime:video:host")),"library");
    await page.goto(source+"?v=bad"+stable.replace("hime-test","unknown"));
    await status("invalide");assert.equal(requests.length,0);
    await page.goto(source+"?v=stable"+stable);
    await status("activés");assert.equal(new URL(page.url()).hash,"");
    await page.goto(source+"?v=retry"+trial);
    await status("activés");assert.equal(new URL(page.url()).hash,"");
    await page.goto(source);await page.evaluate(()=>studioReady);
    await page.fill("#videoLink","https://youtu.be/BaW_jenozKc?list=skip&si=tracking");
    assert.equal(api,0);
    assert.deepEqual(requests,[]);
    async function save(name){
      const event=page.waitForEvent("download");
      await page.click("#videoLinkSave");
      const d=await event;
      assert.equal(d.suggestedFilename(),name);
      assert.ok(fs.readFileSync(await d.path()).equals(video));
    }
    await save("Vidéo publique.mp4");
    assert.deepEqual(requests,[youtube]);
    await status("Sans réencodage");
    await page.fill("#videoLink",tiktok+"?is_copy_url=1#test");
    await save("Vidéo publique.mp4");
    await page.click("#videoLinkImport");
    await page.waitForFunction(()=>project.tracks[0]?.directVideo && document.getElementById("videoLinkBusy").hidden);
    assert.deepEqual(requests,[youtube,tiktok]);
    assert.equal(page.url(),source);
    assert.equal(await page.locator("#videosPane #videoLinkForm").count(),1);
    await page.click("#openVideoLink");
    await page.fill("#videoLink",youtube);
    const first=await page.evaluate(()=>project.title);
    for(const [code,hint] of [["unavailable","Aucun flux"],["network","inaccessible"],["short","incomplet"],["cut","incomplet"],["partial","incomplet"],["audio","sans piste vidéo"]]){
      fail=code;await page.click("#videoLinkSave");await status(hint);
      assert.equal(await page.evaluate(()=>project.title),first)
    }
    fail="lower";
    let silent=0;
    const count=()=>silent++;
    page.on("download",count);
    await page.click("#videoLinkSave");await status("définition inférieure");
    assert.match(await page.innerText("#videoLinkStatus"),/320 × 180/);
    assert.equal(silent,0);
    page.off("download",count);
    fail="opted";
    const option=page.waitForEvent("download");
    await page.click("#videoLinkAlternative");
    assert.ok(fs.readFileSync(await (await option).path()).equals(video));
    await status("Version de repli");
    fail="wait";
    await page.click("#videoLinkImport");
    await page.waitForSelector("#videoLinkCancel");
    await page.click("#videoLinkCancel");
    await status("annulé");
    unblock?.();fail="pair";
    assert.equal(await page.evaluate(()=>project.title),first);
    await page.click("#videoLinkImport");
    await page.waitForFunction(t=>project.title!==t&&project.tracks[0]?.directVideo&&document.getElementById("videoLinkBusy").hidden,first);
    assert.equal(page.url(),source);
    assert.ok(Math.abs(await page.evaluate(()=>selected().duration)-2)<.1);
    await page.click("#openVideoLink");
    await page.fill("#videoLink",youtube);
    const joined=page.waitForEvent("download");
    await page.click("#videoLinkSave");
    const joinedFile=await (await joined).path();
    const packets=(input,select)=>exec("ffmpeg",["-v","error","-i",input?"pipe:0":joinedFile,
      "-map","0:"+select+":0","-c","copy","-f","hash","-"],{input}).toString().trim();
    assert.equal(packets(null,"v"),packets(image,"v"));
    assert.equal(packets(null,"a"),packets(sound,"a"));
    fail="";
    await page.fill("#videoLink","https://media.test/page");
    await page.click("#videoLinkSave");await status("lien direct");
    await page.fill("#videoLink",direct);
    await save("Essai.mp4");
    await page.click("#videoLinkImport");
    await page.waitForFunction(()=>project.tracks[0]?.directVideo && document.getElementById("videoLinkBusy").hidden);
    assert.equal(downloads,2);assert.equal(api,0);
    // A project link should survive a browser reload, failed service, offline
    // mode and tracking query changes. A different ID must not reuse it.
    const before=requests.length;
    fail="notready";
    await page.goto(source+"?v=again");await page.evaluate(()=>studioReady);
    await context.setOffline(true);
    await page.fill("#videoLink",tiktok.replace("www.","m.")+"/?lang=fr");
    await save("Vidéo publique.mp4");
    await page.click("#videoLinkImport");
    await page.waitForFunction(()=>project.tracks[0]?.directVideo&&document.getElementById("videoLinkBusy").hidden);
    assert.equal(requests.length,before);
    await context.setOffline(false);
    await page.click("#openVideoLink");
    const another=tiktok.slice(0,-1)+"7";
    await page.fill("#videoLink",another);
    await page.click("#videoLinkImport");
    await status("informations");
    assert.equal(requests.length,before+1);
    assert.ok(await page.isVisible("#videoLinkBrowse"));
    await page.setInputFiles("#videoLinkFile",path.join(root,"exemples/Styles-Hime.mp4"));
    await page.waitForFunction(()=>document.getElementById("videoLinkStatus").textContent.includes("Fichier vidéo importé"));
    await page.goto(source+"?v=manual");await page.evaluate(()=>studioReady);
    await page.fill("#videoLink",another);
    await page.click("#videoLinkSave");await status("informations");
    assert.equal(requests.length,before+2); // Manual match is never passed off as the source.
    await page.click("#videoLinkImport");
    await page.waitForFunction(()=>document.getElementById("videoLinkStatus").textContent.includes("retrouvée"));
    assert.equal(requests.length,before+2);
    fail="";
    await page.setViewportSize({width:380,height:760});
    await page.goto(localSite+"/#"+new URLSearchParams({video:youtube}));
    await page.waitForFunction(()=>document.getElementById("videoLink").value);
    assert.equal(await page.inputValue("#videoLink"),youtube);
    assert.equal(new URL(page.url()).hash,"");
    assert.equal(api,0);
    assert.equal(await page.evaluate(()=>project.tracks.length),0);
    await page.press("#videoLink","Enter");
    await page.waitForFunction(()=>project.tracks[0]?.directVideo && document.getElementById("videoLinkBusy").hidden);
    assert.equal(api,1);assert.equal(context.pages().length,1);assert.deepEqual(errors,[]);
    console.log("OK · même onglet, téléchargement intact, import TikTok/YouTube simulé, lien direct, annulation, panne, projet préservé et mode local mobile.")
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
