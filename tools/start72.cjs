"use strict";
// CHROMIUM=/usr/bin/chromium node --test tools/start72.cjs
// Hold the actual studio.js response until the user finishes interacting.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://hime.test";
const address=origin+"/exemples/Styles-Hime.mp4?early=1";
test("Accueil utilisable pendant le chargement du studio",async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  t.after(()=>browser.close());
  function scenario(name,check,example=false){
    return t.test(name,async()=>{
      const context=await browser.newContext({serviceWorkers:"block"}),page=await context.newPage();
      const gate=Promise.withResolvers(),requests=[],errors=[],downloads=[];
      page.setDefaultTimeout(15000);
      page.on("pageerror",error=>errors.push(String(error)));
      page.on("download",download=>downloads.push(download));
      await context.route("**/*",async route=>{
        const url=new URL(route.request().url()),file=path.resolve(root,"."+url.pathname);
        if(url.origin!==origin||!file.startsWith(root+path.sep)||!fs.existsSync(file))return route.abort();
        if(url.pathname==="/studio.js")await gate.promise;
        if(url.searchParams.has("early"))requests.push(url.href);
        return route.fulfill({path:file})
      });
      try{
        await page.goto(origin+"/index.html"+(example?"?essai=1":""),{waitUntil:"commit"});
        await page.waitForSelector("#projectFile",{state:"attached"});
        if(!example){
          await page.waitForSelector("#homeVideo #videoLink",{state:"visible"});
          assert.ok(await page.evaluate(()=>document.body.hasAttribute("data-hub")&&typeof window.himeHomeReady==="function"))
        }
        const ready=async()=>{
          assert.deepEqual(requests,[]);
          gate.resolve();
          await page.waitForLoadState("domcontentloaded");
          await page.evaluate(()=>studioReady);
          assert.equal(await page.evaluate(()=>typeof window.himeHomeReady),"undefined")
        };
        await check({page,ready,requests,downloads});
        assert.deepEqual(errors,[])
      }finally{gate.resolve();await context.close()}
    })
  }
  await scenario("La saisie reste active et modifier un lien annule la demande en attente",async({page,ready,requests})=>{
    await page.fill("#videoLink",address);
    await page.click("#videoLinkSave");
    await page.fill("#videoLink",address+"2");
    await page.press("#videoLink","ArrowLeft");
    const active=await page.evaluate(()=>document.activeElement.id);
    await ready();
    assert.equal(await page.inputValue("#videoLink"),address+"2");
    assert.equal(active,"videoLink");
    assert.equal(await page.evaluate(()=>document.activeElement.id),active);
    assert.deepEqual(requests,[]);
    assert.equal(await page.evaluate(()=>currentProjectStore),null);
    const complete=page.waitForEvent("download");
    await page.click("#videoLinkSave");await complete;
    assert.deepEqual(requests,[address+"2"])
  });
  await scenario("Entrée importe une seule fois après le démarrage",async({page,ready,requests,downloads})=>{
    await page.fill("#videoLink",address);await page.press("#videoLink","Enter");
    await ready();
    await page.waitForFunction(()=>selected()?.directVideo);
    assert.deepEqual(requests,[address]);assert.equal(downloads.length,0)
  });
  await scenario("Le double clic lance un seul téléchargement et conserve les octets",async({page,ready,requests,downloads})=>{
    await page.fill("#videoLink",address);await page.dblclick("#videoLinkSave");
    const complete=page.waitForEvent("download");
    await ready();const file=await complete;
    assert.deepEqual(fs.readFileSync(await file.path()),fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4")));
    assert.deepEqual(requests,[address]);assert.equal(downloads.length,1)
  });
  await scenario("Commencer crée un seul projet vide",async({page,ready})=>{
    await page.dblclick("#startProject");
    await ready();await page.waitForFunction(()=>currentProjectStore&&document.getElementById("homeHub").hidden);
    assert.deepEqual(await page.evaluate(async()=>{
      await flushSave();return [(await HimeProjects.list()).rows.length,project.tracks.length,project.images.length]
    }),[1,0,0])
  });
  await scenario("Le sélecteur de projet s’ouvre immédiatement et importe après l’attente",async({page,ready})=>{
    const opened=page.waitForEvent("filechooser");
    await page.click("#startOpen");const chooser=await opened;
    await chooser.setFiles({name:"Projet.hime",mimeType:"application/octet-stream",buffer:Buffer.from('{"title":"Test import","tracks":[]}')});
    await ready();await page.waitForFunction(()=>currentProjectStore&&project.title==="Test import")
  });
  await scenario("Des fichiers choisis remplacent la demande de lien encore en attente",async({page,ready,requests})=>{
    await page.fill("#videoLink",address);await page.click("#videoLinkImport");
    await page.setInputFiles("#emptyImport",path.join(root,"exemples/pochette.webp"));
    await ready();await page.waitForFunction(()=>project.images.length===1);
    assert.deepEqual(requests,[])
  });
  await scenario("Le dépôt conserve les fichiers une fois le transfert du navigateur expiré",async({page,ready})=>{
    const art=fs.readFileSync(path.join(root,"exemples/pochette.webp"));
    const prevented=await page.evaluate(value=>{
      const transfer=new DataTransfer();
      transfer.items.add(new File([Uint8Array.from(atob(value),c=>c.charCodeAt(0))],"Test.webp",{type:"image/webp"}));
      const event=new DragEvent("drop",{dataTransfer:transfer,bubbles:true,cancelable:true});
      document.getElementById("startDrop").dispatchEvent(event);transfer.items.clear();
      return event.defaultPrevented
    },art.toString("base64"));
    assert.ok(prevented);await ready();
    await page.waitForFunction(()=>project.images.length===1);
    assert.equal(await page.evaluate(()=>files.get(project.images[0].id).size),art.length)
  });
  await scenario("Les liens d’essai gardent le démarrage prévu",async({page})=>{
    assert.ok(await page.evaluate(()=>!window.himeHomeReady&&!document.body.hasAttribute("data-hub")&&document.getElementById("homeHub").hidden))
  },true)
});
