"use strict";
// node --test tools/cloudflare72.test.cjs
// All requests, including the signed URLs, are fixtures. No remote services.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const worker=import("../cloudflare/worker.js").then(m=>m.default);
const provider=fs.readFileSync(path.resolve(__dirname,"../video-public.js"),"utf8");
const bucket=/u.origin!=="(https:\/\/[0-9a-f]{32}\.r2\.cloudflarestorage\.com)"/.exec(provider)[1];
const origin="https://hime.test",pages="https://himehitmann.github.io",endpoint=origin+"/api/import";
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
const mediaHeaders={
  "Content-Type":"video/mp4","Content-Length":"4",
  "Content-Disposition":'attachment; filename="test.mp4"',
  "Set-Cookie":"untrusted=1","X-Private":"private"
};
const request=(data=signed(),options={})=>new Request(options.endpoint||endpoint,{
  method:options.method||"POST",
  headers:{origin:pages,"Content-Type":"text/plain;charset=UTF-8",...options.headers},
  body:options.method?undefined:typeof data==="string"?data:JSON.stringify(data)
});
const route=async(req,env={})=>(await worker).fetch(req,env);
function stub(t,fn){
  const original=global.fetch;
  global.fetch=fn;
  t.after(()=>{global.fetch=original})
}
test("Fichiers statiques, méthode et origine de la page",async t=>{
  let count=0;stub(t,()=>{count++;throw Error()});
  const response=await route(new Request(origin+"/studio.js"),{ASSETS:{fetch:req=>new Response(new URL(req.url).pathname)}});
  assert.equal(await response.text(),"/studio.js");
  for(const other of ["","null","https://himehitmann.github.io.example","http://hime.test","https://hime.test:1234"]){
    const denied=await route(request(undefined,{headers:{origin:other}}));
    assert.equal(denied.status,403);
    assert.equal(denied.headers.get("Access-Control-Allow-Origin"),null)
  }
  for(const source of [origin,pages]){
    const cors=await route(request(undefined,{method:"OPTIONS",headers:{origin:source,"Access-Control-Request-Method":"POST"}}));
    assert.equal(cors.status,204);assert.equal(cors.headers.get("Access-Control-Allow-Origin"),source);
    assert.equal(cors.headers.has("Access-Control-Allow-Credentials"),false)
  }
  assert.equal((await route(request(undefined,{method:"GET"}))).status,405);
  assert.equal((await route(request(undefined,{endpoint:endpoint+"?x=1"}))).status,400);
  assert.equal((await route(request(undefined,{headers:{"Content-Type":"application/json"}}))).status,415);
  assert.equal((await route(request(undefined,{headers:{"Content-Length":"5000"}}))).status,413);
  assert.equal((await route(request(" ".repeat(4800)+JSON.stringify(signed())))).status,400);
  assert.equal(count,0)
});
test("Aucun appel pour un autre compte, un chemin modifié ou une signature invalide ou expirée",async t=>{
  let count=0;stub(t,()=>{count++;throw Error()});
  const {name,url}=signed();
  const invalid=[
    "invalid",{}, {name,url,debug:true},{name:"other.mp4",url},signed({name:"active.html"}),
    signed({name:"../test.mp4"}),signed({ttl:9999}),signed({age:-120}),signed({pathTTL:7200}),
    ...[url.replace(bucket,"https://other.invalid"),url.replace(bucket,bucket+".invalid"),
      url.replace("https://","https://user@"),url.replace("https:","http:"),
      url.replace("/dl/","/other/../dl/"),url.replace("/dl/","/dl/%2e%2e/dl/"),
      url.replace("downvideo","another"),url+"#hidden",url+"&extra=1",
      url+"&X-Amz-Expires=1800",url.replace("aws4_request","other"),url.replace("=host","=other"),
      url.replace("f".repeat(64),"f"),url.replace("X-Amz-Signature","X-Amz-Other")
    ].map(url=>({name,url}))
  ];
  for(const payload of invalid)assert.equal((await route(request(payload))).status,400);
  for(const payload of [signed({age:120,ttl:60}),signed({pathTTL:-2})]){
    assert.equal((await route(request(payload))).status,410)
  }
  assert.equal(count,0)
});
test("Copie exacte, en flux, sans cookies, en-têtes privés ni redirection",async t=>{
  const data=signed(),gate=Promise.withResolvers();
  let called=0;
  stub(t,async(url,options)=>{
    called++;
    assert.equal(url,data.url);assert.equal(options.method,"GET");
    assert.equal(options.redirect,"manual");assert.equal(options.credentials,"omit");
    assert.equal(options.cache,"no-store");assert.equal(options.referrerPolicy,"no-referrer");
    assert.deepEqual(Object.keys(options.headers),["Accept-Encoding"]);
    const body=new ReadableStream({
      async start(controller){
        controller.enqueue(Uint8Array.of(0,255));await gate.promise;
        controller.enqueue(Uint8Array.of(12,65));controller.close()
      }
    });
    return new Response(body,{headers:mediaHeaders})
  });
  const result=await route(request(data,{headers:{origin,cookie:"input=discard","Authorization":"discard"}}));
  assert.equal(result.status,200);assert.equal(called,1);
  for(const key of ["Set-Cookie","X-Private","Location","Content-Disposition"])assert.equal(result.headers.has(key),false);
  assert.equal(result.headers.get("Content-Type"),"application/octet-stream");
  assert.equal(result.headers.get("Content-Length"),"4");
  assert.equal(result.headers.get("X-Hime-Total"),"4");
  assert.equal(result.headers.get("Access-Control-Allow-Origin"),origin);
  assert.equal(result.headers.get("Access-Control-Expose-Headers"),"Content-Length, X-Hime-Total");
  assert.match(result.headers.get("Cache-Control"),/no-store/);
  const reader=result.body.getReader();
  assert.deepEqual((await reader.read()).value,Uint8Array.of(0,255));
  gate.resolve();assert.deepEqual((await reader.read()).value,Uint8Array.of(12,65));
  assert.ok((await reader.read()).done)
});
test("Erreurs opaques, refus des redirections, tailles excessives et médias tronqués",async t=>{
  let reply;
  stub(t,()=>reply());
  for(const [status,headers,expected] of [
    [307,{Location:"https://other.invalid/"},502],[404,{},404],[206,{},502],
    [200,{"Content-Type":"text/html"},502],[200,{"Content-Disposition":"inline"},502],
    [200,{"Content-Length":"1073741825"},413],[200,{"Content-Length":""},502],
    [200,{"Content-Range":"bytes 1-4/10"},502],[200,{"Content-Encoding":"gzip"},502]
  ]){
    reply=()=>new Response("private",{status,headers:{...mediaHeaders,...headers}});
    const res=await route(request());
    assert.equal(res.status,expected);assert.equal(await res.text(),"");
    assert.equal(res.headers.has("location"),false)
  }
  reply=()=>{throw Error("private")};
  const failed=await route(request());assert.equal(failed.status,502);assert.equal(await failed.text(),"");
  for(const body of ["short","x"]){
    reply=()=>new Response(body,{headers:mediaHeaders});
    const result=await route(request());
    await assert.rejects(result.arrayBuffer())
  }
});
