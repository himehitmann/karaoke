"use strict";
// CHROMIUM=/usr/bin/chromium node tools/import72.cjs
// Two real Chromium tabs with simulated origins. Exercise the real Worker
// against the sample MP4, including abort, retry and browser Back.
const assert=require("node:assert/strict"),fs=require("fs"),path=require("path");
const {chromium}=require("playwright");
const root=path.resolve(__dirname,".."),pages=process.argv.includes("--pages");
const workerOrigin=pages?"https://hime-lyrics-studio.formaskills-examens.workers.dev":"https://hime.test.workers.dev";
const site=pages?"https://himehitmann.github.io":workerOrigin, prefix=pages?"/karaoke":"";
const api="https://www.savevideokit.com/api/v1/",yt="lZbbH7zZvNQ";
const bytes=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const provider=fs.readFileSync(path.join(root,"video-public.js"),"utf8");
const bucket=/u.origin!=="(https:\/\/[0-9a-f]{32}\.r2\.cloudflarestorage\.com)"/.exec(provider)[1];
function signed({name="test.mp4",age=15,ttl=1800,pathTTL=1700}={}){
  const issued=new Date(Date.now()-age*1000).toISOString().replace(/[-:]|\.\d{3}/g,"");
  const url=new URL(bucket+"/downvideo/dl/"+(Math.floor(Date.now()/1000)+pathTTL)+"/"+"b".repeat(32)+"/"+name);
  url.searchParams.set("response-content-disposition",'attachment; filename="'+name+'"');
  url.searchParams.set("X-Amz-Algorithm","AWS4-HMAC-SHA256");
  url.searchParams.set("X-Amz-Credential","c".repeat(32)+"/"+issued.slice(0,8)+"/auto/s3/aws4_request");
  url.searchParams.set("X-Amz-Date",issued);
  url.searchParams.set("X-Amz-Expires",String(ttl));
  url.searchParams.set("X-Amz-SignedHeaders","host");
  url.searchParams.set("X-Amz-Signature","f".repeat(64));
  return {url:url.href,name}
}
(async()=>{
 const b=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
 const c=await b.newContext({viewport:{width:1440,height:940},serviceWorkers:"block"});
 const {default:worker}=await import("../cloudflare/worker.js");
 const errors=[],downloads=[],task="valid-task-id";
 const link="https://www.youtube.com/watch?v="+yt;
 const record=signed({name:yt+".mp4"});
 const calls={posts:0,delivery:0,workers:0,reads:0};
 let ready=false;
 const cors={"Access-Control-Allow-Origin":"*","Access-Control-Allow-Headers":"content-type","Access-Control-Allow-Methods":"GET,POST"};
 global.fetch=async url=>{
   assert.equal(String(url),record.url);
   calls.delivery++;
   return new Response(bytes,{headers:{"Content-Length":String(bytes.length),"Content-Type":"video/mp4","Content-Disposition":'attachment; filename="'+yt+'.mp4"'}})
 };
 await c.route("**/*",async route=>{
   const req=route.request(),u=new URL(req.url());
   try{
     if(u.origin===workerOrigin&&u.pathname==="/api/import"){
         calls.workers++;
         const h=await req.allHeaders();
         assert.equal(h.origin,site);assert.equal(h.cookie,undefined);assert.equal(req.method(),"POST");
         const r=await worker.fetch(new Request(u,{method:req.method(),headers:h,body:req.postDataBuffer()}),{});
         assert.equal(r.status,200);
         return route.fulfill({status:r.status,headers:Object.fromEntries(r.headers),body:Buffer.from(await r.arrayBuffer())})
     }
     if(u.origin===site&&u.pathname.startsWith(prefix+"/")){
       const local=u.pathname.slice(prefix.length);
       const f=path.resolve(root,"."+local+(local==="/"?"index.html":""));
       assert.ok(f.startsWith(root+path.sep));
       return route.fulfill({path:f})
     }
     if(req.url().startsWith(api)){
       if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
       if(req.method()==="POST"){
         assert.equal(req.postDataJSON().url,link);calls.posts++;
         return route.fulfill({json:{task_id:task},headers:cors})
       }
       assert.equal(req.url(),api+"tasks/"+task);calls.reads++;
       return route.fulfill({headers:cors,json:ready?{status:"success",task_id:task,result_url:record.url}:
         {status:"running",progress:{eta:61,total_bytes:10000,downloaded_bytes:3400}}})
     }
     throw Error(u.origin)
   }catch(e){errors.push(String(e));await route.abort().catch(()=>{})}
 });
 async function tab(width){
   const p=await c.newPage();p.setDefaultTimeout(18000);
   if(width)await p.setViewportSize({width,height:844});
   p.on("pageerror",e=>errors.push(String(e)));p.on("download",d=>downloads.push(d));
   await p.goto(site+prefix+"/");await p.evaluate(()=>studioReady);
   return p
 }
 async function start(p,address=link){
   await p.fill("#videoLink",address);
   await p.click("#videoLinkImport");
   await p.waitForFunction(()=>$("homeHub").hidden&&!$("importStage").hidden);
   await p.waitForFunction(()=>$("videoLinkStatus").textContent.includes("34 %"));
   assert.ok(await p.isVisible("#videoLinkCancel"));
   assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 async function home(p){
   await p.waitForFunction(()=>!$("homeHub").hidden&&!$("videoLink").disabled);
   assert.equal(await p.inputValue("#videoLink"),"");
   assert.equal(await p.evaluate(()=>$("homeVideo").contains($("videoLink"))),true)
 }
 try{
   const p=await tab(),q=await tab(390);
   await p.fill("#videoLink",link);await p.waitForTimeout(100);
   assert.equal(calls.posts,0);
   await Promise.all([start(p),start(q,"https://youtu.be/"+yt)]);
   assert.equal(calls.posts,1);
   console.log("OK · deux imports simultanés, une seule préparation");
   if(process.env.HIME_OUTPUT)for(const page of [p,q])await page.screenshot({path:path.join(process.env.HIME_OUTPUT,"import-"+page.viewportSize().width+".png")});
   await q.click("#videoLinkCancel");await home(q);
   assert.equal(await q.evaluate(async()=>(await HimeProjects.list()).rows.length),0);
   await p.goBack();await home(p);
   await start(p);await p.keyboard.press("Escape");await home(p);
   assert.equal(calls.posts,1);
   console.log("OK · annulation mobile, retour du navigateur et Échap sans projet fantôme");
   await start(p);
   await p.evaluate(()=>{project.title="Réglages conservés";dirty()});
   await p.click("#homeButton");await home(p);
   assert.ok(await p.evaluate(async()=>(await HimeProjects.list()).rows.some(item=>item.title==="Réglages conservés")));
   await start(q);ready=true;
   await q.waitForFunction(()=>selected()?.directVideo&&$("videoLinkBusy").hidden);
   assert.ok(await q.isHidden("#importStage"));
   const result=await q.evaluate(async()=>{
     const blob=files.get(selected().clips[0].id);
     return Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256",await blob.arrayBuffer())))
   });
   assert.deepEqual(result,Array.from(require("crypto").createHash("sha256").update(bytes).digest()));
   await q.goBack();await home(q);
   assert.equal(await q.evaluate(async()=>(await HimeProjects.list()).rows.length),2);
   console.log("OK · retour après import, projet conservé et octets intacts");
   await p.fill("#videoLink",link);await p.click("#videoLinkImport");
   await p.waitForFunction(()=>selected()?.directVideo&&$("videoLinkBusy").hidden);
   assert.equal(calls.delivery,1);assert.equal(calls.workers,1);assert.equal(calls.posts,1);
   assert.deepEqual(downloads,[]);assert.deepEqual(errors,[]);
   console.log("OK · réutilisation locale, aucun téléchargement")
 }catch(e){
   console.error(errors,calls);
   for(const p of c.pages())console.error(await p.evaluate(()=>[$("videoLinkStatus").textContent,$("homeHub").hidden,$("importStage").hidden,$("videoLinkBusy").hidden]));
   throw e
 }finally{await b.close()}
})().catch(error=>{console.error(error);process.exitCode=1});
