"use strict";
// CHROMIUM=/usr/bin/chromium node --test tools/projects71.cjs
// Test on a private browser origin with local fixtures only. Count storage
// operations, not wall-clock milliseconds, so the checks also hold under load.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{chromium}=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://hime.test";
test("Projets · historique, index entre onglets et octets enregistrés",async t=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  t.after(()=>browser.close());
  const context=await browser.newContext({serviceWorkers:"block"}),errors=[];
  await context.route("**/*",route=>{
    const url=new URL(route.request().url()),file=path.resolve(root,"."+url.pathname);
    if(url.origin===origin&&file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
    return route.abort()
  });
  async function tab(){
    const page=await context.newPage();
    page.on("pageerror",error=>errors.push(String(error)));
    await page.goto(origin+"/index.html");await page.evaluate(()=>studioReady);
    return page
  }
  const page=await tab(),other=await tab(),key="a".repeat(64);
  await other.evaluate(async()=>{
    const blob=await (await fetch("/exemples/Styles-Hime.mp4")).blob();
    await himeOpenVideoFile(new File([blob],"Clip.mp4",{type:"video/mp4"}));
    await flushSave()
  });
  await t.test("L’accueil conserve ses lignes et une recherche sans résultat ne rouvre aucun projet",async()=>{
    const result=await page.evaluate(async key=>{
      for(let i=0;i<12;i++){
        const session=await HimeProjects.acquire("projet-test-"+i,true);
        const p=blankProject();p.title="Test "+i;p.savedAt=i+1;
        const tx=session.db.transaction("project","readwrite"),store=tx.objectStore("project");
        store.put(p,"current");store.put(HimeProjects.summary(p),"summary");await txDone(tx);
        session.close()
      }
      const refresh=async()=>{
        const list=HimeProjects.list;
        try{
          await new Promise((resolve,reject)=>{
            HimeProjects.list=async()=>{
              const result=await list().catch(reject);
              setTimeout(resolve,0);return result
            };
            window.dispatchEvent(new Event("focus"))
          })
        }finally{HimeProjects.list=list}
      };
      await refresh();
      const before=Array.from(document.querySelectorAll("[data-open-project]"));
      await refresh();
      const open=IDBFactory.prototype.open;
      let count=0;
      IDBFactory.prototype.open=function(...args){count++;return open.apply(this,args)};
      try{
        const miss=await HimeProjects.findVideo(key,true);
        return {miss,count,n:before.length,retained:before.every(button=>button.isConnected)}
      }finally{IDBFactory.prototype.open=open}
    },key);
    assert.deepEqual(result,{miss:null,count:0,n:13,retained:true})
  });
  await t.test("Un ajout dans l’autre onglet invalide l’index, avec repli si localStorage est inaccessible",async()=>{
    assert.ok(await other.evaluate(key=>HimeProjects.rememberVideo(key,selected().clips[0].id),key));
    const sizes=await page.evaluate(async key=>{
      const first=await HimeProjects.findVideo(key,true);
      const get=Storage.prototype.getItem;
      try{
        Storage.prototype.getItem=()=>{throw Error("bloqué")};
        const {rows}=await HimeProjects.list();
        const second=await HimeProjects.findVideo(key,true);
        return [rows.length,first?.file.size,second?.file.size]
      }finally{Storage.prototype.getItem=get}
    },key);
    const bytes=fs.statSync(path.join(root,"exemples/Styles-Hime.mp4")).size;
    assert.deepEqual(sizes,[13,bytes,bytes])
  });
  await t.test("Gros fichier · lecture croisée, partie tronquée et nettoyage en cas d’échec",async()=>{
    const result=await page.evaluate(async()=>{
      const session=await HimeProjects.acquire("projet-octets",true),{db}=session;
      try{
        const data=crypto.getRandomValues(new Uint8Array(65536));
        const file=new File([...Array(192).fill(data),data.slice(0,193)],"test.mp4",{type:"video/mp4"});
        const hash=async blob=>String(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())));
        const expected=await hash(file),record=await stageMedia(db,file),parts=[];
        const native=typeof Uint8Array.prototype.toBase64==="function";
        // Pre-update readers fetch keys by prefix + index, without partSize.
        for(let i=0;i<record.count;i++){
          const value=await reqResult(db.transaction("media").objectStore("media").get(record.prefix+i));
          if(typeof value!=="string")throw Error("Partie incompatible");
          parts.push(unpackBytes(value))
        }
        const oldReader=await hash(new Blob(parts))===expected;
        const newReader=await hash(await storedFile(db,record,file.name))===expected;
        const old={...record,prefix:"part/old/",count:Math.ceil(file.size/mediaChunkSize)};
        delete old.partSize;
        const bytes=new Uint8Array(await file.arrayBuffer());
        const tx=db.transaction("media","readwrite"),store=tx.objectStore("media");
        store.delete(record.prefix+1);
        for(let i=0;i<old.count;i++)store.put(packBytes(bytes.subarray(i*mediaChunkSize,(i+1)*mediaChunkSize)),old.prefix+i);
        await txDone(tx);
        const migrated=await hash(await storedFile(db,old,file.name))===expected;
        const missing=await storedFile(db,record,file.name);
        let failed=false;
        try{
          await stageMedia(db,{size:file.size,slice:(start,end)=>file.slice(start,start?end:1)})
        }catch{failed=true}
        const count=await reqResult(db.transaction("media").objectStore("media").count());
        return {grouped:record.count===(native?5:17),oldReader,newReader,migrated,missing,failed,clean:count===old.count+record.count-1}
      }finally{session.close()}
    });
    assert.deepEqual(result,{grouped:true,oldReader:true,newReader:true,migrated:true,missing:null,failed:true,clean:true})
  });
  assert.deepEqual(errors,[])
});
