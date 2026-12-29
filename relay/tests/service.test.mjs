import test from "node:test";
import assert from "node:assert/strict";
import {createHash} from "node:crypto";
import {createServer} from "node:http";
import {once} from "node:events";
import handle from "../api/video.mjs";
import {video} from "../service.mjs";
const origin="https://himehitmann.github.io",url="https://youtu.be/aqz-KE-bpKQ";
const route="https://service.test/api/video",key="test".repeat(10)+"abc";
const headers={origin,"X-Hime-Video":"best","Content-Type":"text/plain",Authorization:"Bearer "+key};
function post(body=url,overrides={}){return new Request(route,{method:"POST",body,headers:{...headers,...overrides}})}
function mock(t,{truncated=false,badAudio=false}={}){
  const fetches=[];
  const file=(id,extra={})=>({url:"https://cdn.googlevideo.com/videoplayback?itag="+id,mimeType:"video/mp4",width:1280,height:720,...extra});
  const data={playabilityStatus:{status:"OK"},videoDetails:{title:"Essai",videoId:"aqz-KE-bpKQ"},streamingData:{
    formats:[file(18)],adaptiveFormats:[file(137,{width:1920,height:1080}),file(140,{mimeType:"audio/mp4"})]}};
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    fetches.push(raw);
    assert.equal(options.credentials,"omit");assert.equal(options.redirect,"manual");
    assert.ok(!new Headers(options.headers).has("authorization"));
    if(raw.startsWith("https://www.youtube.com/"))
      return new Response("var ytInitialPlayerResponse = "+JSON.stringify(data),{headers:{"Content-Type":"text/html"}});
    const id=new URL(raw).searchParams.get("itag");
    if(badAudio&&id==="140")return new Response(null,{status:403});
    const body=id==="140"?"son":id==="137"?"film":"complet";
    return new Response(body,{headers:{"Content-Type":"video/mp4","Content-Length":String(body.length+Number(truncated)),"Set-Cookie":"session=hidden"}})
  });
  return fetches
}
test("Accès fermé, origine étrangère, URL arbitraire et charge excessive sans requête sortante",async t=>{
  const log=mock(t),opts={authorize:()=>true};
  assert.equal((await video(post())).status,403);
  assert.equal((await video(post(url,{origin:"https://example.test"}),opts)).status,403);
  assert.equal((await video(post("https://example.test/photo"),opts)).status,400);
  assert.equal((await video(post("x".repeat(5000)),opts)).status,400);
  const pre=await video(new Request(route,{method:"OPTIONS",headers:{origin}}));
  assert.equal(pre.status,204);assert.equal(pre.headers.get("access-control-allow-origin"),origin);
  assert.deepEqual(log,[])
});
test("Assemblage demandé, transfert des deux pistes et repli combiné explicite",async t=>{
  mock(t);
  const best=await video(post(),{authorize:()=>true});
  assert.equal(best.headers.get("x-hime-split"),"4");
  assert.equal(best.headers.get("x-hime-total"),"7");
  assert.equal(best.headers.get("set-cookie"),null);
  assert.equal(await best.text(),"filmson");
  const alt=await video(post(url,{"X-Hime-Video":"combined"}),{authorize:()=>true});
  assert.equal(await alt.text(),"complet")
});
test("Un MP4 tronqué provoque une erreur, sans fichier annoncé comme terminé",async t=>{
  mock(t,{truncated:true});
  await assert.rejects((await video(post(),{authorize:()=>true})).arrayBuffer(),/incomplet/)
});
test("Service HTTP avec accès privé, son indisponible et repli combiné",async t=>{
  const send=globalThis.fetch;
  const old=process.env.HIME_ACCESS_SHA256;
  process.env.HIME_ACCESS_SHA256=createHash("sha256").update(key).digest("hex");
  const log=mock(t,{badAudio:true}),server=createServer(handle);
  server.listen(0,"127.0.0.1");await once(server,"listening");
  const api="http://127.0.0.1:"+server.address().port+"/api/video";
  try{
    const res=await send(api,{method:"POST",headers:{...headers,Authorization:"Bearer "+key+"X"},body:url});
    assert.equal(res.status,403);assert.equal(log.length,0);
    const ok=await send(api,{method:"POST",headers,body:url});
    assert.equal(ok.headers.get("x-hime-fallback"),"1");
    assert.match(ok.headers.get("access-control-expose-headers"),/X-Hime-Fallback/);
    assert.equal(ok.status,200);assert.equal(await ok.text(),"complet");
    assert.equal(ok.headers.get("access-control-allow-origin"),origin);
    assert.match(ok.headers.get("cache-control"),/no-store/);
    assert.equal(log.length,4)
  }finally{server.close();if(old===undefined)delete process.env.HIME_ACCESS_SHA256;else process.env.HIME_ACCESS_SHA256=old}
});
test("Connexion durable signée uniquement pour le domaine configuré",async t=>{
  const {default:connect}=await import("../api/connect.mjs");
  const {createHmac}=await import("node:crypto");
  const secret=createHash("sha256").update(key).digest("hex");
  const domain="hime-test.vercel.app";
  const config={HIME_ACCESS_SHA256:secret,VERCEL_PROJECT_PRODUCTION_URL:domain};
  const old=Object.fromEntries(Object.keys(config).map(k=>[k,process.env[k]]));
  Object.assign(process.env,config);
  const server=createServer(connect);
  server.listen(0,"127.0.0.1");await once(server,"listening");
  try{
    const query=host=>new Promise((resolve,reject)=>{
      import("node:http").then(({get})=>get({port:server.address().port,hostname:"127.0.0.1",headers:{host}},res=>{
        let body="";
        res.setEncoding("utf8");
        res.on("data",chunk=>{body+=chunk});
        res.on("end",()=>resolve({headers:res.headers,statusCode:res.statusCode,body}))
      }).on("error",reject))
    });
    const good=await query(domain),other=await query("unknown.vercel.app");
    assert.equal(other.statusCode,403);assert.equal(good.statusCode,302);
    const mac=createHmac("sha256",secret).update("hime-video/"+domain+".0").digest("base64url");
    const dest=new URL(good.headers.location);
    assert.equal(dest.origin+dest.pathname,origin+"/karaoke/");
    assert.match(dest.search,/^\?v=[a-f0-9]{12}$/);
    assert.equal(dest.hash,"#service-video="+domain+".0."+mac);
    assert.ok(!good.headers.location.includes(secret));
    assert.equal(good.body,"");
    assert.equal(good.headers["referrer-policy"],"no-referrer");
    assert.equal(other.headers.location,undefined);
    assert.ok(!other.body.includes(secret));
    for(const entry of [undefined,"sensitive-setting-please-do-not-print"]){
      if(entry===undefined)delete process.env.HIME_ACCESS_SHA256;
      else process.env.HIME_ACCESS_SHA256=entry;
      const invalid=await query(domain);
      assert.equal(invalid.statusCode,503);
      assert.equal(invalid.headers.location,undefined);
      assert.match(invalid.headers["cache-control"],/no-store/);
      assert.match(invalid.headers["content-type"],/text\/html/);
      assert.match(invalid.headers["content-security-policy"],/frame-ancestors 'none'/);
      assert.match(invalid.body,/HIME_ACCESS_SHA256/);
      assert.match(invalid.body,/Redeploy/);
      assert.ok(!invalid.body.includes(secret)&&!invalid.body.includes(key));
      if(entry)assert.ok(!invalid.body.includes(entry));
      const forbidden=await query("unknown.vercel.app");
      assert.equal(forbidden.statusCode,403);
      assert.doesNotMatch(forbidden.body,/HIME_ACCESS_SHA256/);
    }
  }finally{
    server.close();
    for(const [k,v] of Object.entries(old))if(v===undefined)delete process.env[k];else process.env[k]=v
  }
})
