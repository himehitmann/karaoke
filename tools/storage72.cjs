"use strict";
// CHROMIUM=/usr/bin/chromium node --test tools/storage72.cjs
// Use a real persistent profile and a filesystem-backed File, not an
// in-memory browser context. Network and test data stay local.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),os=require("node:os"),path=require("node:path"),crypto=require("node:crypto");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."),origin="https://hime.test",key="f".repeat(64);
test("Vidéos · stockage natif, reprise hors ligne et repli portable",async t=>{
  const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hime-storage-"));
  const source=path.join(dir,"fixture.mp4"),errors=[];
  // A legal MP4 free-space box allows a large video without a large fixture.
  const pad=Buffer.alloc(16*1024**2+133);
  pad.writeUInt32BE(pad.length,0);pad.write("free",4);pad.fill(crypto.randomBytes(65536),8);
  const bytes=Buffer.concat([fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4")),pad]);
  fs.writeFileSync(source,bytes);
  const expected=crypto.createHash("sha256").update(bytes).digest("hex");
  let context;
  t.after(async()=>{await context?.close();fs.rmSync(dir,{recursive:true,force:true})});
  async function boot(){
    context=await chromium.launchPersistentContext(path.join(dir,"profile"),{
      executablePath:process.env.CHROMIUM||undefined,serviceWorkers:"block"
    });
    const page=context.pages()[0]||await context.newPage();
    page.on("pageerror",error=>errors.push(String(error)));
    await context.route("**/*",route=>{
      const url=new URL(route.request().url()),file=path.resolve(root,"."+url.pathname);
      if(url.origin===origin&&file.startsWith(root+path.sep)&&fs.existsSync(file))return route.fulfill({path:file});
      return route.abort()
    });
    await page.goto(origin+"/index.html");await page.evaluate(()=>studioReady);
    await page.evaluate(()=>{
      window.fileHash=async file=>Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await file.arrayBuffer())),n=>n.toString(16).padStart(2,"0")).join("");
      window.mediaRecord=(db,id)=>reqResult(db.transaction("media").objectStore("media").get(id))
    });
    return page
  }
  let page=await boot();
  await page.evaluate(()=>{
    const input=document.createElement("input");input.id="test-source";input.type="file";document.body.append(input)
  });
  await page.setInputFiles("#test-source",source);
  const first=await page.evaluate(async key=>{
    await himeOpenVideoFile(document.querySelector("#test-source").files[0]);
    const clipId=selected().clips[0].id,session=currentProjectStore;
    const indexing=HimeProjects.rememberVideo(key,clipId);
    const found=await HimeProjects.findVideo(key,true);
    const record=await mediaRecord(session.db,clipId);
    const keys=await reqResult(session.db.transaction("media").objectStore("media").getAllKeys());
    return {id:session.id,clipId,indexed:await indexing,hash:await fileHash(found.file),native:record.blob instanceof Blob&&!(record.blob instanceof File),keys}
  },key);
  assert.equal(first.indexed,true);assert.equal(first.hash,expected);assert.ok(first.native);
  assert.deepEqual(first.keys,[first.clipId]);
  await context.close();context=null;
  fs.truncateSync(source,0); // Ensure the next process cannot use the source file.
  page=await boot();
  await t.test("Après redémarrage, la source, la sauvegarde .hime et l’ancien lecteur retrouvent chaque octet",async()=>{
    const result=await page.evaluate(async({id,clipId,key})=>{
      const session=await HimeProjects.acquire(id),payload=await readStored(session);
      await installProject(payload,session);
      const entry=await mediaRecord(session.db,clipId);
      const legacy=new File([entry.blob],entry.name,{type:entry.blob.type});
      const pack=await readProject(projectBlob()),linked=await HimeProjects.findVideo(key,false);
      const corrupt=await storedFile(session.db,{...entry,blob:entry.blob.slice(0,-1)},entry.name);
      const hashes=await Promise.all([files.get(clipId),pack.blobs.get(clipId),legacy,linked.file].map(fileHash));
      return {hashes,corrupt}
    },{...first,key});
    assert.deepEqual(result,{hashes:Array(4).fill(expected),corrupt:null})
  });
  await t.test("Annuler une recherche pendant l’indexation ne bloque ni l’index ni les autres vidéos",async()=>{
    const result=await page.evaluate(async({clipId,key})=>{
      const save=flushSave;
      let release;
      try{
        flushSave=()=>new Promise(resolve=>{release=resolve});
        const saving=HimeProjects.rememberVideo(key,clipId);
        const controller=new AbortController();
        const lookup=HimeProjects.findVideo(key,true,controller.signal);
        controller.abort();
        const cancelled=await lookup.catch(error=>error.name);
        const other=await HimeProjects.findVideo("e".repeat(64),true);
        release();return {cancelled,other,indexed:await saving}
      }finally{flushSave=save;release?.()}
    },{...first,key});
    assert.deepEqual(result,{cancelled:"AbortError",other:null,indexed:true})
  });
  await t.test("L’ancien projet survit au quota et un refus de copie déclenche le repli sans perte",async()=>{
    const result=await page.evaluate(async({clipId,key})=>{
      const db=currentProjectStore.db,put=IDBObjectStore.prototype.put,previous=files.get(clipId);
      const replacement=new File([previous,"NEW"],previous.name,{type:previous.type});
      let mode="quota",refused=0;
      IDBObjectStore.prototype.put=function(value,k){
        if(this.name==="media"&&value?.blob&&(mode==="blocked"||k===clipId)){
          refused++;throw new DOMException("Test",mode==="quota"?"QuotaExceededError":"DataCloneError")
        }
        return put.call(this,value,k)
      };
      try{
        files.set(clipId,replacement);dirtyBlobs.add(clipId);dirty();await flushSave();
        const old=await mediaRecord(db,clipId),hash=await fileHash(old.blob),pending=dirtyBlobs.has(clipId);
        mode="clone";dirty();await flushSave();
        const record=await mediaRecord(db,clipId),file=await storedFile(db,record,record.name);
        const stale=await HimeProjects.findVideo(key,true);
        mode="blocked";dirtyBlobs.add(clipId);dirty();await flushSave();
        const blocked=await mediaRecord(db,clipId);
        const portable=record.encoding===mediaEncoding&&blocked.encoding===mediaEncoding&&!dirtyBlobs.has(clipId);
        return {hash,pending,refused,portable,restored:await fileHash(file)===await fileHash(replacement),stale}
      }finally{IDBObjectStore.prototype.put=put}
    },{...first,key});
    assert.deepEqual(result,{hash:expected,pending:true,refused:3,portable:true,restored:true,stale:null})
  });
  assert.deepEqual(errors,[])
});
