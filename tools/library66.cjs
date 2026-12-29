"use strict";
// CHROMIUM=/usr/bin/chromium node tools/library66.cjs
// Test with a disposable activation, a simulated GitHub endpoint and a
// real project. No private repository, deployment or platform accounts.
const assert=require("node:assert/strict"),{chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),os=require("node:os");
const {execFileSync}=require("node:child_process");
const {createHash,createHmac}=require("node:crypto");
const root=path.resolve(__dirname,".."),site="https://himehitmann.github.io/karaoke/";
const digest=bytes=>createHash("sha256").update(bytes).digest();
const key="x".repeat(43),pin=digest(digest(key)).toString("hex");
const id="7777777771111111111",link="https://www.tiktok.com/@studio/video/"+id;
const file="TikTok-"+id,base="https://github.com/test/private/raw/refs/heads/hime-sources/"+file;
const video=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const dir=fs.mkdtempSync(path.join(os.tmpdir(),"hime-fixture-"));
const source=path.join(dir,"video-link.js");
function activation(date){
  const legacy="sample.tmp.now."+date;
  const proof=createHmac("sha256",digest(key).toString("hex")).update("hime-video/"+legacy).digest("base64url");
  return "#acces-video="+key+"&service-video="+legacy+"."+proof
}
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{
    fs.mkdirSync(path.join(dir,"tools"));
    fs.copyFileSync(path.join(__dirname,"source-index.cjs"),path.join(dir,"tools","source-index.cjs"));
    fs.writeFileSync(source,fs.readFileSync(path.join(root,"video-link.js"),"utf8")
        .replace(/const installation="[0-9a-f]{64}"/,'const installation="'+pin+'"'));
    fs.writeFileSync(path.join(dir,file+".mp4"),video);
    execFileSync(process.execPath,["tools/source-index.cjs","test/private",dir],{cwd:dir,input:key});
    const script=fs.readFileSync(source,"utf8");
    for(const value of [id,key,"test/private"])assert(!script.includes(value));
    const c=await browser.newContext({serviceWorkers:"block"}),p=await c.newPage();
    p.setDefaultTimeout(20000);
    const remote=[],errors=[],lookups=[];
    p.on("pageerror",e=>errors.push(e.message));
    await c.route("**/*",route=>{
      const req=route.request(),u=new URL(req.url());
      if(u.href.startsWith(site)){
        const f=path.resolve(root,u.pathname.slice(9)||"index.html");
        if(f===path.join(root,"video-link.js"))return route.fulfill({body:script,contentType:"text/javascript"});
        if(f.startsWith(root+path.sep)&&fs.existsSync(f))return route.fulfill({path:f})
      }
      if(u.origin==="https://www.tikwm.com"){
        lookups.push([u.searchParams.get("url"),req.headers().authorization,req.headers().referer]);
        return route.fulfill({status:200,contentType:"application/json",headers:{"access-control-allow-origin":"*"},body:'{"code":-1}'})
      }
      remote.push([u.href,req.headers()["authorization"],req.headers().referer]);
      if(u.href===base+".mp4")return route.fulfill({body:"GitHub session placeholder",contentType:"text/plain"});
      return route.abort()
    });
    async function open(fragment=""){
      await p.goto(site+"?n="+Date.now()+fragment);
      await p.evaluate(()=>studioReady);
      await p.waitForFunction(()=>location.hash==="");
    }
    const click=async what=>{
      await p.click("#videoLink"+what);
      await p.waitForFunction(()=>$("videoLinkBusy").hidden);
    };
    for(const time of [Date.now()-1,Date.now()+86400000]){
      const before=remote.length;
      await open(activation(time));
      await p.waitForFunction(()=>localStorage.getItem("hime:video:host")==="library");
      await p.fill("#videoLink",link+"?lang=fr");
      const req=c.waitForEvent("request",{predicate:q=>q.url()===base+".mp4"});
      await click("Save");assert.equal(remote.length,before);
      await p.click("#videoLinkBackup");await req;
      assert(await p.isVisible("#videoLinkBackup"));
      await p.fill("#videoLink",link+"2");await click("Save");
      assert(await p.isHidden("#videoLinkBackup"));
      assert.equal(await p.locator("#videoLinkSetup").count(),0);
      await p.evaluate(()=>localStorage.clear())
    }
    await open("#acces-video="+key+"&service-video=library");
    await p.waitForFunction(()=>localStorage.getItem("hime:video:host")==="library");
    const pathToBackup=await p.evaluateHandle(async bytes=>{
      const file=new File([Uint8Array.from(atob(bytes),c=>c.charCodeAt(0))],"source.mp4",{type:"video/mp4"});
      await himeOpenVideoFile(file);
      return projectBlob()
    },video.toString("base64"));
    await p.evaluate(async blob=>{
      const f=new File([blob],"archive.hime");
      await importHimeProject(f)
    },pathToBackup);
    await open();await c.setOffline(true);
    await p.fill("#videoLink",link.replace("www.","m.")+"/");
    const download=p.waitForEvent("download");
    await click("Save");
    assert.deepEqual(digest(fs.readFileSync(await (await download).path())),digest(video));
    await click("Import");assert(await p.evaluate(()=>selected()?.directVideo));
    assert.deepEqual(lookups,[link,link+"2",link,link+"2"].map(body=>[body,undefined,undefined]));
    assert.deepEqual(remote,Array(2).fill([base+".mp4",undefined,undefined]));
    assert.deepEqual(errors,[]);
    console.log("OK · ancien accès, bibliothèque, isolation des liens, sauvegarde vérifiée et récupération hors connexion")
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1}).finally(()=>fs.rmSync(dir,{recursive:true,force:true}));
