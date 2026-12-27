"use strict";
// CHROMIUM=/usr/bin/chromium node tools/partage57.cjs
// Exercise the real post-export UI with a local MP4, including the browser
// download and popup. No live creator service, clipboard or device is used.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://studio.test";
const fixture="exemples/Styles-Hime.mp4";
async function exercise(browser,native){
  const context=await browser.newContext({serviceWorkers:"block",acceptDownloads:true,
    viewport:native?{width:360,height:740}:{width:1280,height:840}});
  const pages=[],errors=[],downloads=[];
  try {
    await context.route("**/*",route=>{
      const req=route.request(),url=new URL(req.url());
      if(req.method()!=="GET")return route.abort();
      if(url.origin===origin){
        const file=path.resolve(root,"."+decodeURIComponent(url.pathname));
        if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
      }else if(req.isNavigationRequest()){
        pages.push(url.href);
        return route.fulfill({contentType:"text/html",body:"<p>Local creator page</p>"})
      }
      return route.abort()
    });
    const page=await context.newPage();
    page.setDefaultTimeout(7500);
    page.on("pageerror",error=>errors.push(String(error)));
    page.on("download",download=>downloads.push(download));
    await page.goto(origin+"/index.html");
    await page.evaluate(async({fixture,native})=>{
      const file=await (await fetch("./"+fixture)).blob(),filename="Rendu.mp4";
      window.copies=[];window.shares=[];
      Object.defineProperties(navigator,{
        clipboard:{value:{writeText:async text=>copies.push(text)}},
        canShare:{value:({files})=>native&&files[0].type==="video/mp4"},
        share:{value:async({title,text,files})=>{
          const a=new Uint8Array(await file.arrayBuffer()),b=new Uint8Array(await files[0].arrayBuffer());
          shares.push({title,text,name:files[0].name,correct:a.length===b.length&&a.every((v,i)=>v===b[i])})
        }}
      });
      const seq={duration:20,speed:1,parts:[{start:0,end:20,track:{directVideo:true,title:"La mer du soir.mov"}}]};
      for(const id of ["exportOptions","startExport"])$(id).hidden=true;
      $("videoDownload").href=URL.createObjectURL(file);
      $("videoDownload").download=filename;
      $("videoDownload").hidden=false;
      $("exportDialog").showModal();
      HimePublish.ready({file,filename,seq,settings:{format:"wide"},title:"Projet 1"})
    },{fixture,native});
    const fits=selector=>page.locator(selector).evaluate(node=>node.scrollWidth<=node.clientWidth);
    assert.ok(await fits("#exportDialog"));
    const downloaded=native?null:page.waitForEvent("download");
    await page.locator("#quickRed").click();
    await page.locator("#publishDialog").waitFor();
    assert.equal(await page.locator("#publishRed").getAttribute("aria-pressed"),"true");
    assert.equal(await page.locator("#publishName").inputValue(),"La mer du soir");
    assert.ok(await fits("#publishDialog"));
    if(native){
      await page.waitForFunction(()=>shares.length===1);
      const share=await page.evaluate(()=>shares[0]);
      assert.ok(share.correct);assert.equal(share.name,"Rendu.mp4");
      assert.match(share.text,/#MontageVideo/);
      assert.equal(pages.length+downloads.length,0)
    }else{
      const download=await downloaded;
      assert.deepEqual(fs.readFileSync(await download.path()),fs.readFileSync(path.join(root,fixture)));
      assert.equal(download.suggestedFilename(),"Rendu.mp4");
      assert.equal(pages[0],"https://creator.xiaohongshu.com/publish/publish");
      assert.match(await page.evaluate(()=>copies[0]),/La mer du soir/);
    }
    await page.locator("#publishTik").click();
    await page.locator("#publishText").fill("Ce soir sous les étoiles");
    await page.locator("#publishClose").click();
    const popup=native?null:context.waitForEvent("page");
    await page.locator("#quickTik").click();
    if(native){
      await page.waitForFunction(()=>shares.length===2);
      assert.match(await page.evaluate(()=>shares[1].text),/sous les étoiles/);
      assert.equal(pages.length+downloads.length,0)
    }else{
      await (await popup).waitForLoadState();
      assert.equal(pages[1],"https://www.tiktok.com/tiktokstudio/upload");
      assert.match(await page.evaluate(()=>copies[1]),/sous les étoiles/);
      assert.equal(downloads.length,1)
    }
    await page.locator("#publishYT").click();
    assert.ok(await page.locator("#publishDirect").isVisible());
    await page.locator("#publishClose").click();
    await page.locator("#closeExport").click();
    await page.locator("#publishQuick").waitFor({state:"hidden"});
    assert.deepEqual(errors,[]);
    console.log("OK · RedNote, TikTok, YouTube · "+(native?"partage mobile simulé":"copie, onglets simulés et téléchargement vérifié"))
  }finally{await context.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{for(const native of [false,true])await exercise(browser,native)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
