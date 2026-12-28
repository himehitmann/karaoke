"use strict";
// CHROMIUM=/usr/bin/chromium node tools/offline-browser63.cjs
// Test the built site. Each scenario has an isolated browser context and a real
// service worker. After the first unavailable file the server only returns 503.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),http=require("node:http");
const {chromium}=require("playwright");
const root=path.join(__dirname,"..");
const read=name=>fs.readFileSync(path.join(root,name));
const mime=new Map(JSON.parse(read("offline-assets.json")).files.map(f=>[f.path,f.mime]));
mime.set("offline-assets.json","application/json");
mime.set("sw.js","text/javascript");

function tone(){
  const rate=24000,n=2*rate,b=Buffer.alloc(44+2*n);
  b.write("RIFF");b.writeUInt32LE(36+2*n,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(2*rate,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(2*n,40);
  for(let i=0;i<n;i++) b.writeInt16LE(6000*Math.sin(i*Math.PI*880/rate),44+2*i);
  return {name:"reprise.wav",mimeType:"audio/wav",buffer:b}
}

async function exportClip(page){
  await page.click("#startProject");
  await page.locator("#homeHub").waitFor({state:"hidden"});
  await page.setInputFiles("#emptyImport",[tone(),
    {name:"reprise.lrc",mimeType:"text/plain",buffer:Buffer.from("[00:00.15]Reprise hors ligne\n[00:01.30]Le test")},
    {name:"reprise.webp",mimeType:"image/webp",buffer:read("exemples/onde.webp")}]);
  await page.waitForFunction(()=>project.tracks.length===1&&!importing&&!loading);
  await page.click("#openExport");
  await page.selectOption("#resolution","720");
  await page.selectOption("#fps","24");
  await page.selectOption("#container","mp4");
  if(await page.isVisible("#destination")) await page.selectOption("#destination","download");
  if(await page.isVisible("#skipWaitRow")) await page.click("#skipWaitRow");
  await page.waitForFunction(()=>!$("startExport").disabled);
  await page.click("#startExport");
  await page.waitForFunction(()=>!exporting,null,{timeout:60000});
  assert.ok(await page.isVisible("#checkVideo"),await page.innerText("#exportInfo"));
  await page.waitForFunction(()=>$("checkVideo").videoWidth>0);
  const clip=await page.evaluate(async()=>{
    const v=$("checkVideo");
    await himeVideoWait(v,"seeked",()=>v.currentTime=1.04);
    return [v.videoWidth,v.videoHeight,v.duration]
  });
  assert.deepEqual(clip.slice(0,2),[1280,720]);
  assert.ok(Math.abs(clip[2]-2)<.05);
  return clip
}

async function scenario(browser,interrupt,label){
  const ctx=await browser.newContext();
  let disconnected=false;
  const server=http.createServer((req,res)=>{
    const p=new URL(req.url,"http://127.0.0.1/").pathname;
    const name=p.slice("/hime/".length)||"index.html";
    if(interrupt(name)) disconnected=true;
    if(disconnected || !p.startsWith("/hime/") || !mime.has(name)){
      res.writeHead(503);res.end();return
    }
    res.setHeader("Content-Type",mime.get(name));
    res.setHeader("Cache-Control","no-store");
    res.end(read(name));
  });
  try {
    await new Promise(resolve=>server.listen(0,"127.0.0.1",resolve));
    const page=await ctx.newPage(),errors=[];
    page.setDefaultTimeout(25000);
    page.on("pageerror",err=>errors.push(err.message));
    const url="http://127.0.0.1:"+server.address().port+"/hime/";
    const ready=()=>page.waitForFunction(label=>navigator.serviceWorker.controller &&
      document.getElementById("offlineStatus").textContent.startsWith(label) &&
      !document.getElementById("offline").disabled,label);
    await page.goto(url);
    await page.waitForFunction(()=>document.getElementById("offlineStatus").textContent!=="");
    await page.evaluate(()=>document.getElementById("offline").click());
    await ready();
    assert.ok(disconnected);
    await ctx.setOffline(true);
    await page.goto(url+"?v=insitu");
    await ready();
    await page.evaluate(async()=>{ await (await import("./offline-ui.js?v=4")).initOfflineUI().verify() });
    await ready();
    console.log(label,"· vérification locale et relecture du MP4",await exportClip(page));
    assert.deepEqual(errors,[]);
  } finally {
    await ctx.close();
    server.closeAllConnections();
    server.close()
  }
}

(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
  try {
    await scenario(browser,key=>key.startsWith("recognition/"),"Mode léger");
    await scenario(browser,key=>key==="exemples/Les-heures-bleues.hime","Studio seul");
  } finally { await browser.close() }
})().catch(err=>{console.error(err);process.exitCode=1});
