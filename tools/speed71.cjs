"use strict";
// CHROMIUM=/usr/bin/chromium node tools/speed71.cjs
// Simulate preparation, polling and attachments. Use a real local MP4, the
// normal studio, its browser database and the browser's download manager.
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{createHash}=require("node:crypto");
const root=path.resolve(__dirname,".."),home="https://himehitmann.github.io/karaoke/";
const api="https://www.savevideokit.com/api/v1/",storage="hime:video:tasks:v1";
const link=id=>"https://www.youtube.com/watch?v="+id;
const hash=value=>createHash("sha256").update(value).digest("hex");
const bytes=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const cors={"access-control-allow-origin":"*","access-control-allow-methods":"POST,GET,OPTIONS","access-control-allow-headers":"content-type"};
const origin=/u.origin!=="(https:\/\/[0-9a-f]{32}\.r2\.cloudflarestorage\.com)"/.exec(fs.readFileSync(path.join(root,"video-public.js"),"utf8"))[1];
function signed(id){
  const u=new URL(origin+"/downvideo/dl/"+(Math.floor(Date.now()/1000)+1800)+"/"+"b".repeat(32)+"/"+id+".mp4");
  u.searchParams.set("response-content-disposition",'attachment; filename="'+id+'.mp4"');
  u.searchParams.set("X-Amz-Algorithm","AWS4-HMAC-SHA256");
  u.searchParams.set("X-Amz-Signature","f".repeat(64));
  return u
}
const id="BaW_jenozKc",other="aqz-KE-bpKQ",first="task-0001",second="task-0002";
const asset=signed(other),calls=[],errors=[],downloads=[];
let reply,gate,jobs=0;
function hold(){
  const {promise,resolve}=Promise.withResolvers();
  gate=resolve;
  reply=()=>promise
}
function release(){gate?.({status:"success"});gate=null}
async function handle(route){
  const req=route.request(),u=new URL(req.url());
  try{
    if(u.href.startsWith(home)){
      const f=path.resolve(root,decodeURIComponent(u.pathname.slice(9))||"index.html");
      assert.ok(f.startsWith(root+path.sep));
      return route.fulfill({path:f})
    }
    const headers=await req.allHeaders();
    for(const name of ["authorization","cookie","referer"])assert.equal(headers[name],undefined,name);
    if(u.href===asset.href){
      assert.ok(req.isNavigationRequest(),"only a native download should touch the storage address");
      calls.push("native");
      return route.fulfill({contentType:"video/mp4",headers:{"content-disposition":asset.searchParams.get("response-content-disposition")},body:bytes})
    }
    assert.ok(u.href.startsWith(api),"unexpected host "+u.hostname);
    if(req.method()==="OPTIONS")return route.fulfill({status:204,headers:cors});
    if(u.href===api+"download"){
      assert.equal(req.method(),"POST");
      const source=req.postDataJSON().url;
      assert.ok([link(id),link(other)].includes(source));
      calls.push("start");
      return route.fulfill({headers:cors,json:{task_id:"task-"+String(++jobs).padStart(4,"0")}})
    }
    const match=/^\/api\/v1\/tasks\/(task-\d{4})(\/file)?$/.exec(u.pathname);
    assert.ok(match);assert.equal(req.method(),"GET");
    if(match[2]){
      calls.push("file");
      return route.fulfill({contentType:"video/mp4",headers:cors,body:bytes})
    }
    calls.push(match[1]);
    const data=await reply(match[1]);
    try{
      await route.fulfill({status:data.code||200,headers:cors,json:{task_id:match[1],...data}})
    }catch(error){if(!req.failure())throw error}
  }catch(error){errors.push(error.message);return route.abort().catch(()=>{})}
}
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  const context=await browser.newContext({acceptDownloads:true,viewport:{width:1440,height:940}});
  const p=await context.newPage();
  p.setDefaultTimeout(25000);
  p.on("pageerror",error=>errors.push(error.stack||String(error)));
  p.on("download",d=>downloads.push(d));
  await context.route("**/*",handle);
  const ready=async()=>{
    await p.evaluate(()=>studioReady);
    await p.waitForSelector("#videoLink",{state:"visible"})
  };
  const submit=async(mode="Save",input=link(id))=>{
    await p.fill("#videoLink",input);
    await p.click("#videoLink"+mode)
  };
  const finish=async()=>{
    await p.waitForFunction(()=>$("videoLinkBusy").hidden);
    assert.deepEqual(errors,[]);
    return p.textContent("#videoLinkStatus")
  };
  const records=()=>p.evaluate(key=>JSON.parse(sessionStorage.getItem(key)||"[]"),storage);
  const expectCalls=expected=>assert.deepEqual(calls.splice(0),expected);
  const waitPoll=async(input)=>{
    const read=p.waitForRequest(r=>r.url().startsWith(api+"tasks/")&&r.method()==="GET");
    await submit("Save",input);await read
  };
  try{
    await p.goto(home);await ready();
    // Stop the UI while a request is pending. Late success cannot deliver
    // a file. Only a task ID, a link digest and an expiry may survive reload.
    hold();await waitPoll();
    await p.click("#videoLinkCancel");release();
    assert.match(await finish(),/annulé/i);
    assert.equal(downloads.length,0);
    expectCalls(["start",first]);
    const [saved]=await records();
    assert.deepEqual(Object.keys(saved).sort(),["expires","id","key"]);
    assert.equal(saved.key,hash(link(id)));assert.equal(saved.id,first);
    assert.equal(await p.evaluate(key=>localStorage.getItem(key),storage),null);
    await p.reload();await ready();expectCalls([]);
    // Progress is per track. During transfer, creating a new project must
    // not cancel preparation or turn it into an unsolicited replacement.
    const steps=[{downloaded_bytes:700000,total_bytes:1000000,percent:70},{downloaded_bytes:13000,total_bytes:20000,percent:65}];
    hold();const delayed=reply;
    reply=()=>steps.length?{status:"running",progress:steps.shift()}:delayed();
    await submit("Import","https://youtu.be/"+id+"?si=discard");
    await p.waitForFunction(()=>$("videoLinkProgress").value===700000);
    assert.equal(await p.evaluate(()=>$("videoLinkProgress").max),1000000);
    assert.ok(await p.isVisible("#importStage"));
    await p.evaluate(()=>$("newProject").click());
    await p.waitForFunction(()=>$("homeHub").hidden&&!$("workspace").inert);
    await p.waitForFunction(()=>$("videoLinkProgress").value===13000);
    assert.equal(await p.evaluate(()=>$("videoLinkProgress").max),20000);
    assert.match(await p.textContent("#videoLinkStatus"),/Deuxième piste/);
    await p.waitForFunction(()=>$("videoLinkElapsed").textContent!=="0:00");
    assert.ok(await p.isVisible("#videoLinkCancel"));
    const initial=await p.evaluate(()=>currentProjectStore.id);
    release();
    assert.match(await finish(),/prête/);
    assert.equal(await p.evaluate(()=>currentProjectStore.id),initial);
    assert.equal(await p.evaluate(()=>project.tracks.length),0);
    assert.equal(downloads.length,0);
    assert.ok(await p.isVisible("#videoLinkOpen"));
    expectCalls([first,first,first,"file"]);
    await p.click("#videoLinkOpen");await finish();
    assert.ok(await p.evaluate(()=>selected()?.directVideo));
    assert.notEqual(await p.evaluate(()=>currentProjectStore.id),initial);
    expectCalls([]);
    console.log("OK · annulation, reprise après rechargement, progression et ouverture à la demande");
    // A cached task may expire server-side before its local TTL. Restart
    // once only. No preliminary /file request for a validated attachment.
    await p.reload();await ready();
    hold();await waitPoll(link(other));
    await p.click("#videoLinkCancel");release();await finish();
    expectCalls(["start",second]);
    await p.reload();await ready();
    reply=key=>key===second?{status:"expired"}:{status:"success",result_url:asset.href};
    const download=p.waitForEvent("download").catch(()=>null);
    await submit("Save","https://m.youtube.com/shorts/"+other);
    const status=await finish(),file=await download;
    assert.ok(file,status);
    assert.deepEqual(fs.readFileSync(await file.path()),bytes);
    assert.equal(downloads.length,1);
    expectCalls([second,"start","task-0003","native"]);
    assert.equal((await records()).find(s=>s.key===hash(link(other)))?.id,"task-0003");
    assert.equal(JSON.stringify(await records()).includes("Signature"),false);
    assert.equal(context.pages().length,1);
    console.log("OK · expiration serveur et téléchargement direct sans requête redondante");
    await p.evaluate(({storage,key})=>sessionStorage.setItem(storage,JSON.stringify([
      {key,id:"invalid/handle",expires:Date.now()+60000},
      {key,id:"old-expired",expires:Date.now()-1}
    ])),{storage,key:hash(link(other))});
    await p.reload();await ready();expectCalls([]);
    assert.deepEqual(await records(),[]);assert.deepEqual(errors,[]);
    console.log("OK · tâches périmées ou invalides ignorées");
    // A real provider can fail at 100% of the video stream, before audio.
    reply=()=>({status:"failed",error:"HTTP Error 403: Forbidden (internal info)",
      progress:{percent:100,downloaded_bytes:511133382,total_bytes:511133382}});
    await submit("Save",link(other));
    const interrupted=await finish();
    assert.match(interrupted,/interrompue.*accès refusé/i);
    assert.doesNotMatch(interrupted,/internal info|vérifie.*lien/i);
    assert.equal(downloads.length,1);
    expectCalls(["start","task-0004"]);
    assert.deepEqual(await records(),[]);
    console.log("OK · aucune vidéo muette ou deuxième requête en cas d’échec de la piste audio");
  }finally{release();await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
