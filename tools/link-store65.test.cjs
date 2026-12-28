"use strict";
// HIME_BROWSER=1 CHROMIUM=/usr/bin/chromium node --test tools/link-store65.test.cjs
// Test the actual project store, the native .hime format and the clip importer.
// The origin is a local fixture. No external URL or account is ever used.
const {test}=require("node:test");
const assert=require("node:assert/strict"),path=require("node:path"),fs=require("node:fs");
const {createHash}=require("node:crypto");
const root=path.resolve(__dirname,"..");
const digest=file=>createHash("sha256").update(file).digest("hex");
const key=digest("tiktok:1234567890123456789");
const expected=digest(fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4")));
const check=process.env.HIME_BROWSER==="1"?test:test.skip;
check("Liens vidéo · réutilisation locale de la source dans les projets",async t=>{
  const browser=await require("playwright").chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  t.after(()=>browser.close());
  const context=await browser.newContext({serviceWorkers:"block"}),page=await context.newPage();
  const errors=[];
  page.on("pageerror",e=>errors.push(String(e)));
  const origin="https://hime.test";
  await context.route("**/*",route=>{
    const url=new URL(route.request().url()),file=path.resolve(root,"."+url.pathname);
    if(url.origin===origin&&file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
    return route.abort()
  });
  const start=async()=>{
    await page.goto(origin+"/index.html");
    await page.evaluate(()=>studioReady)
  };
  await start();
  const save=async meta=>page.evaluate(async({key,meta})=>{
    const file=new File([await (await fetch("/exemples/Styles-Hime.mp4")).blob()],"Clip.mp4",{type:"video/mp4"});
    await himeOpenVideoFile(file);
    const ok=await HimeProjects.rememberVideo(key,selected().clips[0].id,meta);
    return ok
  },{key,meta});
  const lookup=edit=>page.evaluate(async({key,edit})=>{
    const res=await HimeProjects.findVideo(key,edit,new AbortController().signal);
    if(!res)return null;
    const {file,...meta}=res,bytes=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
    return {...meta,digest:Array.from(new Uint8Array(bytes),n=>n.toString(16).padStart(2,"0")).join("")}
  },{key,edit});
  const original={format:" · 720 × 720",combined:false,converted:false};
  await t.test("L’original reste identique après réouverture et hors connexion",async()=>{
    assert.equal(await save(original),true);
    assert.deepEqual(await lookup(false),{...original,digest:expected});
    await start();
    await context.setOffline(true);
    assert.deepEqual(await lookup(true),{...original,digest:expected});
    assert.deepEqual(await lookup(false),{...original,digest:expected});
    await context.setOffline(false);
    assert.equal(await page.evaluate(()=>currentProjectStore===null&&project.tracks.length===0),true)
  });
  await t.test("Aucune lecture de média pour un autre identifiant, annulation respectée",async()=>{
    const result=await page.evaluate(async()=>{
      const get=IDBObjectStore.prototype.get,reads=[];
      IDBObjectStore.prototype.get=function(k){if(this.name==="media"||k==="current")reads.push(k);return get.call(this,k)};
      try{
        const miss=await HimeProjects.findVideo("e".repeat(64),true);
        let aborted=false;
        try{await HimeProjects.findVideo("e".repeat(64),true,AbortSignal.abort())}
        catch(e){aborted=e.name==="AbortError"}
        return {miss,aborted,reads}
      }finally{IDBObjectStore.prototype.get=get}
    });
    assert.deepEqual(result,{miss:null,aborted:true,reads:[]})
  });
  await t.test("La corbeille et les copies .hime ne laissent pas de lien exploitable",async()=>{
    await page.click("[data-open-project]");
    await page.waitForFunction(()=>selected()?.directVideo);
    const data=await page.evaluate(async key=>{
      const copy=projectBlob(),payload=await readProject(copy);
      const leaked=JSON.stringify(payload.p).includes(key);
      const from=currentProjectStore.id;
      await installProject(payload);
      await flushSave();
      const {rows}=await HimeProjects.list();
      await HimeProjects.remove(rows.find(row=>row.id===from));
      return {leaked,copy:!!selected()?.directVideo,original:from===currentProjectStore.id}
    },key);
    assert.deepEqual(data,{leaked:false,copy:true,original:false});
    assert.equal(await lookup(true),null)
  });
  await t.test("Les copies de travail et les versions de repli ne sont jamais téléchargées comme original",async()=>{
    for(const override of [{combined:true},{converted:true}]){
      const meta={...original,...override};
      assert.equal(await save(meta),true);
      assert.deepEqual(await lookup(true),{...meta,digest:expected});
      assert.equal(await lookup(false),null)
    }
  });
  await t.test("Retrait du plan, puis remplacement sous le même ID, invalident la référence",async()=>{
    assert.equal(await save(original),true);
    await page.evaluate(async()=>{
      const tr=selected();
      tr.clips=[];
      dirty();await flushSave()
    });
    assert.equal(await lookup(false),null);
    assert.equal(await save(original),true);
    await page.evaluate(async()=>{
      const id=selected().clips[0].id;
      files.set(id,new File([files.get(id)],"Remplacement.mp4",{type:"video/mp4"}));
      dirtyBlobs.add(id);dirty();await flushSave()
    });
    assert.equal(await lookup(false),null);
    assert.equal(await page.evaluate(key=>HimeProjects.rememberVideo(key,"invalide"),key),false)
  });
  await t.test("Une annulation en cours de lecture et un retrait concurrent ne renvoient jamais le média",async()=>{
    assert.equal(await save(original),true);
    await page.evaluate(async key=>{
      const get=IDBObjectStore.prototype.get;
      try{
        for(const action of ["cancel","detach"]){
          const task=new AbortController();
          let started=false;
          IDBObjectStore.prototype.get=function(k){
            if(!started&&this.name==="media"&&String(k).startsWith("part/")){
              started=true;
              if(action==="cancel")task.abort();
              else selected().clips=[]
            }
            return get.call(this,k)
          };
          try{
            const result=await HimeProjects.findVideo(key,false,task.signal);
            if(action==="cancel"||result!==null)throw Error("Lecture obsolète")
          }catch(e){if(action!=="cancel"||e.name!=="AbortError")throw e}
          if(!started)throw Error("Le test n’a pas lu de morceaux")
        }
      }finally{IDBObjectStore.prototype.get=get;dirty();await flushSave()}
    },key)
  });
  await t.test("Une source incomplète est ignorée",async()=>{
    assert.equal(await save(original),true);
    await page.evaluate(async()=>{
      const tx=currentProjectStore.db.transaction("media","readwrite"),store=tx.objectStore("media");
      const record=await reqResult(store.get(selected().clips[0].id));
      store.delete(record.prefix+0);
      await txDone(tx)
    });
    assert.equal(await lookup(false),null)
  });
  await t.test("La source avant conversion reste privée au projet et retrouve ses octets au téléchargement",async()=>{
    const meta={...original,converted:true};
    assert.equal(await save(meta),true);
    const result=await page.evaluate(async({key,meta})=>{
      const clipId=selected().clips[0].id,source=files.get(clipId);
      const file=new File([source,"ORIGINAL"],"Original.mp4",{type:"video/mp4"});
      const ok=await HimeProjects.rememberVideo(key,clipId,{...meta,original:file});
      const backup=await readProject(projectBlob());
      return {ok,size:backup.blobs.size,untouched:backup.blobs.get(clipId).size===source.size,id:currentProjectStore.id}
    },{key,meta});
    assert.ok(result.ok&&result.untouched&&result.size===1);
    await start();
    await page.evaluate(()=>{
      window.originalReads=0;
      const get=IDBObjectStore.prototype.get;
      IDBObjectStore.prototype.get=function(k){
        if(String(k).startsWith("video-original/"))window.originalReads++;
        return get.call(this,k)
      }
    });
    assert.deepEqual(await lookup(true),{...meta,digest:expected});
    assert.equal(await page.evaluate(()=>window.originalReads),0);
    const bytes=Buffer.concat([fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4")),Buffer.from("ORIGINAL")]);
    assert.deepEqual(await lookup(false),{...original,digest:digest(bytes)});
    assert.equal(await page.evaluate(()=>window.originalReads),1);
    await page.evaluate(async id=>{
      const {rows}=await HimeProjects.list();
      await HimeProjects.remove(rows.find(row=>row.id===id))
    },result.id);
    assert.equal(await lookup(false),null)
  });
  await t.test("Taille, quota et variante de repli ne compromettent ni le projet ni son original",async()=>{
    const meta={...original,converted:true};
    assert.equal(await save(meta),true);
    for(const mode of ["size","quota","combined"]){
      const accepted=await page.evaluate(async({key,meta,mode})=>{
        const clipId=selected().clips[0].id;
        const piece=new Blob([new Uint8Array(1024**2)]);
        const file=new File(Array(mode==="size"?129:1).fill(piece),"Fichier.mp4",{type:"video/mp4"});
        const put=IDBObjectStore.prototype.put;
        IDBObjectStore.prototype.put=function(value,k){
          if(mode==="quota"&&String(k).startsWith("video-original/"))throw new DOMException("quota","QuotaExceededError");
          return put.call(this,value,k)
        };
        try{return await HimeProjects.rememberVideo(key,clipId,{...meta,original:file,combined:mode==="combined"})}
        finally{IDBObjectStore.prototype.put=put}
      },{key,meta,mode});
      assert.equal(accepted,true);
      assert.equal(await lookup(false),null);
      assert.equal((await lookup(true)).digest,expected)
    }
  });
  assert.deepEqual(errors,[])
});
