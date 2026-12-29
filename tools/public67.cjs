"use strict";
// CHROMIUM=/usr/bin/chromium node tools/public67.cjs
// Test TikTok from a clean browser on the Pages origin. Intercept all HTTP
// requests, including metadata and video. Decode the actual local MP4.
const {chromium}=require("playwright");
const assert=require("node:assert/strict"),fs=require("node:fs"),path=require("node:path");
const {createHash}=require("node:crypto");
const root=path.resolve(__dirname,".."),home="https://himehitmann.github.io/karaoke/";
const bytes=fs.readFileSync(path.join(root,"exemples/Styles-Hime.mp4"));
const id="7777777771111111111",canonical="https://www.tiktok.com/@studio/video/"+id;
const byId="https://www.tiktok.com/@/video/"+id;
const media="https://v16-notes.tiktokcdn-us.com/"+"a".repeat(32)+"/1234abcd/video/tos/foo/bar";
const mirror=media.replace("v16-notes","v19-clip").replace("1234abcd","7654abcd");
const eu="https://v58.tiktokcdn-eu.com/video/tos/no1a/tos-no1a-v-0068c001-no/"+"b".repeat(38)+"/?x=sample";
const signedEU=eu.replace("v58","v77").replace("/video/tos/","/"+"c".repeat(32)+"/1234abcd/video/tos/");
const alt=mirror.replace("/foo/bar","/foo/other");
const other=fs.readFileSync(path.join(root,"exemples/Styles-Hime-2.mp4"));
const good={id,author:{unique_id:"studio"},hdplay:media,hd_size:bytes.length,title:"Démo"};
const cors={"access-control-allow-origin":"*"};
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{
    const context=await browser.newContext({serviceWorkers:"block",acceptDownloads:true});
    const p=await context.newPage(),errors=[],calls=[],downloads=[];
    p.setDefaultTimeout(22000);
    p.on("pageerror",err=>errors.push(err.message));
    p.on("download",download=>downloads.push(download));
    context.on("page",()=>errors.push("unexpected popup"));
    let result,block,expected=canonical,apiStatus,cdnStatus,alternate;
    await context.route("**/*",async route=>{
      const req=route.request(),u=new URL(req.url());
      try{
        if(u.href.startsWith(home)){
          const f=path.resolve(root,u.pathname.slice(9)||"index.html");
          assert(f.startsWith(root+path.sep));
          return route.fulfill({path:f})
        }
        const headers=await req.allHeaders();
        assert.equal(req.method(),"GET");
        for(const h of ["cookie","authorization","referer"])assert.equal(headers[h],undefined);
        if(u.origin==="https://www.tikwm.com"){
          const standard=!u.searchParams.has("hd");
          const renewed=expected===canonical&&calls.length>=3&&u.searchParams.get("url")===byId;
          calls.push(renewed?"renew":standard?"lookup":"api");
          assert.equal(u.pathname,"/api/");
          assert.equal(u.searchParams.get("url"),renewed?byId:expected);
          if(renewed)assert.equal(standard,false);
          if(!standard)assert.equal(u.searchParams.get("hd"),"1");
          assert.deepEqual([...u.searchParams.keys()].sort(),standard?["url"]:["hd","url"]);
          const status=apiStatus||200;
          apiStatus=undefined;
          return route.fulfill({headers:cors,status,contentType:"application/json",body:Array.isArray(result)?result.shift():result})
        }
        assert.ok([media,mirror,alt,eu,signedEU].includes(u.href));
        calls.push(u.href===media?"cdn":u.href===mirror?"mirror":u.href===eu?"eu":u.href===signedEU?"eu-cors":"other");
        if(u.href===signedEU)return route.fulfill({headers:{"access-control-allow-origin":"https://unrelated.example"},contentType:"video/mp4",body:bytes});
        if(cdnStatus==="network")return route.abort();
        if(u.href===media&&cdnStatus)return route.fulfill({headers:cors,status:cdnStatus,body:"Unavailable"});
        if(block){
          block.started();
          await block.hold;
          return route.abort().catch(()=>{})
        }
        return route.fulfill({headers:cors,contentType:"video/mp4",body:u.href!==media&&alternate?alternate:bytes})
      }catch(e){errors.push(e.message);return route.abort()}
    });
    async function open(){
      await p.goto(home);
      await p.evaluate(()=>studioReady);
      assert.equal(await p.evaluate(()=>localStorage.getItem("hime:video:access")),null);
      await p.fill("#videoLink",expected.replace("www.","m.")+"/?lang=fr&tracking=remove#discard");
      assert.deepEqual(calls,[]);
    }
    const finish=async()=>{
      await p.waitForFunction(()=>$("videoLinkBusy").hidden);
      assert.deepEqual(errors,[]);
      return p.textContent("#videoLinkStatus")
    };
    const click=async what=>{await p.click("#videoLink"+what);return finish()};
    const metadata=data=>JSON.stringify({code:0,data});
    await open();
    for(const [name,response] of [
      ["foreign CDN",metadata({...good,hdplay:media.replace(".com/",".com.example.org/")})],
      ["unrecognized EU path",metadata({...good,hdplay:eu.replace("/tos-no1a-","/other-")})],
      ["different video",metadata({...good,id:"7777777771111111112"})],
      ["downloads disabled",metadata({...good,item_control:{can_download:false}})],
      ["invalid JSON","{"],["empty result",metadata({})],["provider error",JSON.stringify({code:-1,data:good})]
    ]){
      result=response;
      const status=await click("Save");
      assert.deepEqual(calls.splice(0),["api"],name+" · "+status);
      assert.ok(status&&!status.includes("Sans réencodage"),name);
      assert.equal(downloads.length,0);
      assert.ok(await p.isVisible("#videoLinkImport"))
    }
    result=metadata(good);
    const started=Promise.withResolvers(),hold=Promise.withResolvers();
    block={started:started.resolve,hold:hold.promise};
    try{
      await p.click("#videoLinkImport");
      await Promise.race([started.promise,p.waitForFunction(()=>$("videoLinkBusy").hidden)]);
      assert.deepEqual(calls.splice(0),["api","cdn"]);
      await p.click("#videoLinkCancel");
      await finish();
      await p.waitForSelector("#homeHub");
      assert.equal(await p.inputValue("#videoLink"),"");
      assert.ok(await p.isEnabled("#videoLink"));
      await p.fill("#videoLink",canonical);
      assert.equal(downloads.length,0)
    }finally{hold.resolve();block=null}
    async function download(button="Save",body=bytes){
      const status=await click(button);
      if(button==="Alternative")assert.match(status,/repli/i);
      assert.match(status,/Sans réencodage/);
      await p.waitForFunction(()=>$("videoLinkSave").disabled===false);
      const file=downloads.shift()||await p.waitForEvent("download");
      assert.ok(body.equals(fs.readFileSync(await file.path())));
      downloads.length=0
    }
    async function edit(){
      const status=await click("Import");
      assert.ok(await p.evaluate(()=>selected()?.directVideo),status);
      const clip=await p.evaluate(async()=>{
        const file=files.get(selected().clips[0].id),movie=document.createElement("video");
        movie.src=URL.createObjectURL(file);
        try{
          await new Promise((ok,fail)=>{movie.onloadeddata=ok;movie.onerror=()=>fail(Error("Decode failed"))});
          const hash=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
          return {size:[movie.videoWidth,movie.videoHeight],hash:Array.from(new Uint8Array(hash))}
        }finally{URL.revokeObjectURL(movie.src)}
      });
      assert.deepEqual(clip,{size:[540,960],hash:Array.from(createHash("sha256").update(bytes).digest())});
    }
    // A throttling response is terminal. A gateway outage can be retried.
    apiStatus=429;
    assert.match(await click("Save"),/Trop de demandes/);
    assert.deepEqual(calls.splice(0),["api"]);
    assert.equal(downloads.length,0);
    apiStatus=503;
    await download();
    assert.deepEqual(calls.splice(0),["api","api","cdn"]);
    await open();
    const limited=JSON.stringify({code:-1,msg:"Rate limit: 1 request per second"});
    result=[limited,metadata(good)];
    await download();
    assert.deepEqual(calls.splice(0),["api","api","cdn"]);
    await open();
    // Test a real CORS rejection (HTTP 200 with a mismatched origin) and a throttled
    // second lookup. Only the same video object via a fresh HD link is OK.
    const blocked=metadata({...good,hdplay:signedEU,play:signedEU,size:bytes.length});
    result=[blocked,limited,metadata({...good,hdplay:eu})];
    await download();
    assert.deepEqual(calls.splice(0),["api","eu-cors","lookup","renew","eu"]);
    await open();
    result=[blocked,limited,limited];
    assert.match(await click("Save"),/import direct/);
    assert.equal(await p.getAttribute("#videoLinkNative","href"),signedEU);
    assert.deepEqual(calls.splice(0),["api","eu-cors","lookup","renew"]);
    result=[blocked,limited,metadata({...good,privateItem:true})];
    assert.doesNotMatch(await click("Save"),/import direct/);
    assert.equal(await p.getAttribute("#videoLinkNative","href"),null);
    assert.deepEqual(calls.splice(0),["api","eu-cors","lookup","renew"]);
    result=metadata({...good,hd_size:bytes.length+1});
    assert.doesNotMatch(await click("Save"),/Sans réencodage/);
    assert.deepEqual(calls.splice(0),["api","cdn"]);
    assert.equal(downloads.length,0);
    cdnStatus="network";
    result=metadata(good);
    assert.match(await click("Import"),/import direct/);
    assert.equal(await p.getAttribute("#videoLinkNative","href"),media);
    assert.deepEqual(calls.splice(0),["api","cdn","api","renew"]);
    await p.fill("#videoLink",canonical);
    assert.equal(await p.getAttribute("#videoLinkNative","href"),null);
    cdnStatus=503;
    // A renewed URL for a different object must not silently lower quality.
    result=[metadata(good),metadata({id,play:alt,size:other.length})];
    assert.match(await click("Save"),/autre version/);
    assert.deepEqual(calls.splice(0),["api","cdn","api"]);
    assert.equal(downloads.length,0);
    result=metadata({id,play:alt,size:other.length});
    alternate=other;
    await download("Alternative",other);
    assert.deepEqual(calls.splice(0),["api","other"]);
    // When both references point to the same object but a server is
    // blocked by CORS, the second listing can provide another host.
    alternate=undefined;
    result=[metadata({...good,play:media,size:bytes.length}),metadata({id,play:mirror,size:bytes.length})];
    await download();
    assert.deepEqual(calls.splice(0),["api","cdn","lookup","mirror"]);
    await open();
    result=[metadata({...good,play:media,size:bytes.length}),metadata({id,play:alt,size:bytes.length})];
    assert.match(await click("Save"),/autre version/);
    assert.deepEqual(calls.splice(0),["api","cdn","lookup"]);
    assert.equal(downloads.length,0);
    // A changed file size OR changed object path requires explicit approval.
    // Use real MP4 bytes for the offered lower-quality alternative.
    for(const [play,file] of [[mirror,other],[alt,bytes]]){
      alternate=file;
      result=metadata({...good,play,size:file.length});
      assert.match(await click("Save"),/autre version/);
      assert.deepEqual(calls.splice(0),["api","cdn","api","renew"]);
      assert.equal(downloads.length,0);
      assert.ok(await p.isVisible("#videoLinkAlternative"));
      await download("Alternative",file);
      assert.deepEqual(calls.splice(0),["api",play===mirror?"mirror":"other"]);
    }
    // Same object and same length served by another CDN host. No dialog.
    alternate=undefined;
    result=metadata({...good,play:mirror,size:bytes.length});
    await download();
    assert.ok(await p.isHidden("#videoLinkAlternative"));
    await edit();
    assert.deepEqual(calls.splice(0),["api","cdn","mirror"]);
    cdnStatus=undefined;
    await open();
    await context.setOffline(true);
    await p.fill("#videoLink",byId);
    await download();
    await p.fill("#videoLink","https://m.tiktok.com/share/video/"+id+"/?track=no");
    await edit();
    assert.deepEqual(calls,[]);
    // Start with Import on a new URL too. A successful download from this
    // browser's project must not mask a failure on the first direct import.
    await context.setOffline(false);
    const secondId="7777777771111111113";
    expected=canonical.replace(id,secondId);
    result=metadata({...good,id:secondId});
    await open();
    await edit();
    assert.deepEqual(calls,["api","cdn"]);
    assert.deepEqual(errors,[]);
    assert.equal(context.pages().length,1);
    console.log("OK · TikTok simulé sans compte · lien nettoyé, refus, annulation, reprise, choix de qualité et copie exacte dans les deux parcours, y compris hors connexion.")
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
