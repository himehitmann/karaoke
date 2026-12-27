"use strict";
// CHROMIUM=/usr/bin/chromium node tools/liens57.cjs
// Exercise both origins with an actual MP4 and simulated network responses.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."), publicSite="https://himehitmann.github.io", hostedSite="https://hime-liens-video.saslor-2204.chatgpt.site", localSite="http://127.0.0.1:48192";
const video=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const direct="https://media.test/Essai.mp4", youtube="https://www.youtube.com/watch?v=BaW_jenozKc";
const headers={"access-control-allow-origin":"*","content-type":"video/mp4"};

async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  const context=await browser.newContext({serviceWorkers:"block",acceptDownloads:true,viewport:{width:1360,height:840}});
  let api=0,downloads=0,hosted=[],errors=[];
  try{
    await context.route("**/*",route=>{
      const req=route.request(), url=new URL(req.url());
      if(url.href===direct){downloads++;return route.fulfill({headers,body:video})}
      if(url.origin==="https://media.test")return route.fulfill({headers,body:"<html>not a video</html>"});
      if(url.origin===localSite && url.pathname==="/voice-api/video"){
        api++;
        assert.equal(req.method(),"POST");
        assert.equal(req.postData(),youtube);
        assert.equal(req.headers()["x-hime"],"local");
        return route.fulfill({headers:{...headers,"x-hime-title":"Essai"},body:video})
      }
      if(url.origin===hostedSite && url.pathname==="/video"){
        assert.equal(req.method(),"POST");
        assert.equal(req.headers().origin,hostedSite);
        hosted.push(req.postData());
        return route.fulfill({headers:{"content-type":"video/mp4","x-hime-title":"Exemple"},body:video})
      }
      if([publicSite,localSite,hostedSite].includes(url.origin)){
        const file=path.resolve(root,"."+decodeURIComponent(url.pathname==="/" ? "/index.html":url.pathname));
        if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
      }
      return route.abort()
    });
    const page=await context.newPage();
    page.on("pageerror",e=>errors.push(String(e)));
    page.setDefaultTimeout(15000);
    await page.goto(publicSite+"/");
    await page.fill("#videoLink",youtube+"&list=skip&si=tracking");
    assert.equal(api,0);
    assert.deepEqual(hosted,[]);
    const fromPrivate=context.waitForEvent("page").then(async tab=>{
      const download=await tab.waitForEvent("download");
      assert.ok(fs.readFileSync(await download.path()).equals(video));
      return tab
    });
    await page.click("#videoLinkSave");
    const tab=await fromPrivate;
    assert.deepEqual(hosted,[youtube]);
    await tab.fill("#videoLink","https://www.tiktok.com/@demo/video/7711122233344455566?is_copy_url=1");
    await tab.click("#videoLinkImport");
    await tab.waitForFunction(()=>project.tracks[0]?.directVideo && document.getElementById("videoLinkBusy").hidden);
    assert.deepEqual(hosted,[youtube,"https://www.tiktok.com/@demo/video/7711122233344455566"]);
    assert.equal(await tab.locator("#videosPane #videoLinkForm").count(),1);
    await tab.close();
    await page.click("#startProject");
    await page.click("#openVideoLink");
    await page.fill("#videoLink","https://media.test/page");
    await page.click("#videoLinkSave");
    await page.waitForFunction(()=>document.getElementById("videoLinkStatus").textContent.includes("lien direct"));
    await page.fill("#videoLink",direct);
    const save=page.waitForEvent("download");
    await page.click("#videoLinkSave");
    const output=await save;
    assert.equal(output.suggestedFilename(),"Essai.mp4");
    assert.ok(fs.readFileSync(await output.path()).equals(video));
    await page.click("#videoLinkImport");
    await page.waitForFunction(()=>project.tracks[0]?.directVideo && document.getElementById("videoLinkBusy").hidden);
    assert.equal(downloads,2);
    assert.equal(api,0);
    await page.setViewportSize({width:380,height:760});
    await page.goto(localSite+"/#"+new URLSearchParams({video:youtube}));
    await page.waitForSelector("#videoLink");
    assert.equal(await page.inputValue("#videoLink"),youtube);
    assert.equal(new URL(page.url()).hash,"");
    assert.equal(api,0);
    assert.equal(await page.evaluate(()=>project.tracks.length),0);
    await page.press("#videoLink","Enter");
    await page.waitForFunction(()=>project.tracks[0]?.directVideo && document.getElementById("videoLinkBusy").hidden);
    assert.equal(api,1);
    assert.deepEqual(errors,[]);
    console.log("OK · private studio, link handoff after click only, direct MP4 download and import, HTML rejected, local fragment, no automatic transfer, mobile project.")
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
