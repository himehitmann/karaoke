"use strict";
// CHROMIUM=/usr/bin/chromium node tools/native70.cjs
// Simulate a temporary cross-origin attachment that permits a browser download
// but not fetch(). Import must not create a download or a second window.
const {chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const root=path.resolve(__dirname,".."),site="https://himehitmann.github.io/karaoke/";
const yt="BaW_jenozKc",link="https://www.youtube.com/watch?v="+yt;
const api="https://www.savevideokit.com/api/v1/",job="6ac8b9fa-cd26-4684-8cfe-30ad1923a991";
const cors={"access-control-allow-origin":"*","access-control-allow-methods":"POST,GET","access-control-allow-headers":"content-type"};
const bytes=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const host=/u.origin!=="(https:\/\/[0-9a-f]{32}\.r2\.cloudflarestorage\.com)"/.exec(fs.readFileSync(path.join(root,"video-public.js"),"utf8"))[1];
const result=new URL(host+"/downvideo/dl/"+(Math.floor(Date.now()/1000)+1800)+"/"+"b".repeat(32)+"/"+yt+".mp4");
const disposition='attachment; filename="'+yt+'.mp4"';
result.searchParams.set("response-content-disposition",disposition);
result.searchParams.set("X-Amz-Algorithm","AWS4-HMAC-SHA256");
result.searchParams.set("X-Amz-Signature","f".repeat(64));
async function exercise(browser,mode){
  const context=await browser.newContext({acceptDownloads:true});
  const p=await context.newPage(),errors=[],downloads=[];
  let jobs=0,reads=0,nav=0,offline=false;
  p.setDefaultTimeout(20000);
  p.on("pageerror",e=>errors.push(String(e)));
  p.on("download",d=>downloads.push(d));
  await context.route("**/*",async r=>{
    const req=r.request(),url=req.url();
    try{
      if(url.startsWith(site)){
        const f=path.resolve(root,new URL(url).pathname.slice(9)||"index.html");
        assert.ok(f.startsWith(root+path.sep));return r.fulfill({path:f})
      }
      assert.equal(offline,false);
      if(url.startsWith(api)){
        if(req.method()==="OPTIONS")return r.fulfill({status:204,headers:cors});
        if(url===api+"download"){
          jobs++;assert.equal(req.postDataJSON().url,link);
          return r.fulfill({headers:cors,json:{task_id:job}})
        }
        if(url===api+"tasks/"+job){
          reads++;
          if(reads===1&&mode==="Import")return r.fulfill({headers:cors,json:{status:"running",progress:{percent:42,downloaded_bytes:390099}}});
          const out=new URL(result);
          if(mode==="unsafe")out.host="example.org";
          if(mode==="wrong")out.pathname=out.pathname.replace(yt,"aqz-KE-bpKQ");
          return r.fulfill({headers:cors,json:{task_id:job,status:"success",result_url:out.href}})
        }
        assert.equal(url,api+"tasks/"+job+"/file");
        return r.fulfill({status:307,headers:{...cors,location:result.href}})
      }
      if(url==="https://hime-lyrics-studio.formaskills-examens.workers.dev/api/import"){
        assert.equal(req.method(),"POST");
        assert.equal(req.postDataJSON().url,result.href);
        return r.abort() // Simulate an unavailable bridge. Import must never download.
      }
      assert.equal(url,result.href);
      const h=await req.allHeaders();
      assert.equal(h.referer,undefined);
      if(req.isNavigationRequest())nav++;
      return r.fulfill({contentType:"video/mp4",headers:{"content-disposition":disposition,"access-control-allow-origin":"https://www.savevideokit.com"},body:bytes})
    }catch(e){errors.push(e.message);return r.abort()}
  });
  try{
    await p.goto(site);await p.evaluate(()=>studioReady);
    await p.fill("#videoLink",link);
    const valid=["Save","Import","Drop"].includes(mode);
    const saved=mode==="Save"?p.waitForEvent("download").catch(()=>null):null;
    if(mode==="Drop")await p.setViewportSize({width:390,height:844});
    await p.click("#videoLink"+(mode==="Import"||mode==="Drop"?"Import":"Save"));
    await p.waitForFunction(()=>$("videoLinkBusy").hidden);
    assert.equal(jobs,1);
    if(valid){
      if(mode!=="Save"){
        assert.equal(nav,0);assert.equal(downloads.length,0);
        assert.ok(await p.isVisible("#importStage"));
        assert.ok(await p.isVisible("#videoLinkReset"));
        assert.ok(await p.isVisible("#videoLinkSave"));
        assert.equal(await p.locator("#videoLinkForm a[href]").count(),0);
        assert.match(await p.textContent("#videoLinkStatus"),/bloquée/);
      }else{
      const d=await saved;
      assert.ok(d,await p.textContent("#videoLinkStatus"));
      assert.deepEqual(fs.readFileSync(await d.path()),bytes);
      assert.equal(p.url(),site);assert.equal(context.pages().length,1);
      assert.equal(d.suggestedFilename(),yt+".mp4");
      assert.ok(await p.isVisible("#videoLinkBrowse"));
      assert.equal(nav,1);assert.equal(downloads.length,1);
      }
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
      if(mode==="Import"||mode==="Drop"){
        if(mode==="Drop")await p.evaluate(({data,name})=>{
          const transfer=new DataTransfer();
          transfer.items.add(new File([Uint8Array.from(atob(data),c=>c.charCodeAt(0))],name,{type:"video/mp4"}));
          $("importStage").dispatchEvent(new DragEvent("drop",{dataTransfer:transfer,bubbles:true,cancelable:true}))
        },{data:bytes.toString("base64"),name:yt+" (1).mp4"});
        else await p.setInputFiles("#videoLinkFile",{name:yt+".mp4",mimeType:"video/mp4",buffer:bytes});
        await p.waitForFunction(()=>selected()?.directVideo&&$("videoLinkBusy").hidden);
        await p.reload();await p.evaluate(()=>studioReady);
        offline=true;await context.setOffline(true);
        await p.fill("#videoLink","https://youtu.be/"+yt+"?si=discard");
        await p.click("#videoLinkImport");
        await p.waitForFunction(()=>selected()?.directVideo&&$("videoLinkBusy").hidden);
        assert.equal(jobs,1);
        assert.match(await p.textContent("#videoLinkStatus"),/retrouvée/i)
      }else{
        await p.fill("#videoLink","https://youtu.be/aqz-KE-bpKQ");
        assert.equal(await p.locator("#videoLinkForm a[href]").count(),0)
      }
    }else{
      assert.equal(nav,0);assert.equal(downloads.length,0);
      assert.equal(await p.locator("#videoLinkForm a[href]").count(),0)
    }
    assert.deepEqual(errors,[]);
    console.log("OK",mode)
  }finally{await context.close()}
}
(async()=>{
  const b=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{for(const mode of ["Save","Import","Drop","unsafe","wrong"])await exercise(b,mode)}
  finally{await b.close()}
})().catch(e=>{console.error(e);process.exitCode=1})
