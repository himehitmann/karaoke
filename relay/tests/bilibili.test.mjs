import test from "node:test";
import assert from "node:assert/strict";
import {resolveBilibili,isBilibiliMedia,normalizeBilibili} from "../bilibili.mjs";

const id="BV17x411w7KC",watch="https://www.bilibili.com/video/"+id+"/";
const cdn="https://upos-sz-mirrorali.bilivideo.com/upgcxcode/89/47/279786/279786-1-";
const track=(n,overrides={})=>({
  mimeType:"video/mp4",width:1920,height:1080,frameRate:"60000/1001",
  codecs:"avc1.64001E",baseUrl:cdn+n+".m4s",bandwidth:2_000_000,...overrides
});
const sound=track("30280",{mimeType:"audio/mp4",codecs:"mp4a.40.2",width:0,height:0,bandwidth:192000});
const videoData={aid:170001,bvid:id,title:'Exemple " } ; {',cid:279786,pages:[{cid:279786,page:1}],state:0,rights:{download:1}};
const dash={video:[track("30080")],audio:[sound]};
function response(data={dash},v=videoData){
  const html='<script>window.__playinfo__='+JSON.stringify({code:0,data})+'</script>'+
    '<script>window.__INITIAL_STATE__ = '+JSON.stringify({videoData:v})+';(function(){})()</script>';
  return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8"}})
}
test("Bilibili · liens mobiles, code court sensible à la casse, partie et suppression du suivi",()=>{
  assert.equal(normalizeBilibili("https://m.bilibili.com/video/"+id+"?spm_id_from=tracking&p=1#test"),watch);
  assert.equal(normalizeBilibili("https://bilibili.com/video/av170001?p=7&t=54"),"https://www.bilibili.com/video/av170001/?p=7");
  assert.equal(normalizeBilibili("https://b23.tv/aBC90/?from=search"),"https://b23.tv/aBC90");
  for(const bad of [watch+"?p=1&p=2",watch+"?p=0",watch+"?p=1.5",watch+"?p=10000",
    "https://bilibili.com/video/BV17x411w7K","https://www.bilibili.com/bangumi/play/ep34",
    watch.replace("www.","user@www."),watch.replace("www.","www.other."),watch.replace(".com",".com:8443"),
    watch.replace("https:","http:"),"https://b23.tv/abc/xyz","https://www.bilibili.com.invalid/video/"+id])
    assert.throws(()=>normalizeBilibili(bad),/^Error: Bilibili /)
});
test("Bilibili · domaines vidéo et chemins autorisés uniquement",()=>{
  assert.equal(isBilibiliMedia(cdn+"30080.m4s?deadline=2000000000"),true);
  assert.equal(isBilibiliMedia(cdn.replace("upos-sz-mirrorali.bilivideo.com","upos-hz-mirrorakam.akamaized.net")+"16.mp4"),true);
  for(const bad of ["http://localhost",cdn.replace("https:","http:")+"80.m4s",cdn+"80.m3u8",cdn+"80.m4s#fragment",
    cdn.replace("upgcxcode","index")+"80.m4s",cdn.replace(".com/",".com.example/")+"80.m4s",
    cdn.replace(".com/",".com:8080/")+"80.m4s",cdn.replace("https://","https://user@")+"80.m4s",
    cdn+"80%2F.m4s",cdn.replace("upos-sz-mirrorali.bilivideo.com","other.akamaized.net")+"80.m4s",null])
    assert.equal(isBilibiliMedia(bad),false)
});
test("Bilibili · redirection de partage, meilleure résolution et son AAC, repli MP4",async t=>{
  const urls=[],alt=cdn+"16.mp4",best=cdn+"30120.m4s";
  const highest=track("30120",{baseUrl:"https://cdn.invalid/file.m4s",backupUrl:[best],width:3840,height:2160,bandwidth:6_000_000});
  const data={dash:{video:[...dash.video,highest,{...highest,frameRate:30,baseUrl:cdn+"30121.m4s"}],
    audio:[{...sound,bandwidth:640000,codecs:"ec-3"},sound]},durl:[{url:alt,size:7000}]};
  t.mock.method(globalThis,"fetch",async(raw,init)=>{
    assert.equal(init.redirect,"manual");assert.equal(init.credentials,"omit");assert.equal(init.headers.Cookie,undefined);
    urls.push(raw);
    return urls.length===1?Response.redirect(watch+"?share_source=abc",302):response(data)
  });
  const result=await resolveBilibili("https://b23.tv/XyZ987?spm_id_from=tracking");
  assert.deepEqual(urls,["https://b23.tv/XyZ987",watch]);
  assert.equal(result.title,videoData.title);
  assert.equal(result.streams.length,2);
  assert.equal(result.streams[0].url,best);
  assert.equal(result.streams[0].width,3840);
  assert.equal(result.streams[0].headers.Referer,watch);
  assert.equal(result.streams[1].url,sound.baseUrl);
  assert.equal(result.combined.url,alt);
  assert.equal(result.combined.size,7000)
});
test("Bilibili · empêche les substitutions de vidéo, de partie et de domaine",async t=>{
  const log=[];let reply;
  t.mock.method(globalThis,"fetch",async url=>{log.push(url);return reply});
  reply=Response.redirect("https://example.test/unknown",302);
  await assert.rejects(resolveBilibili("https://b23.tv/xyZ456"));assert.equal(log.length,1);
  reply=response({dash},{...videoData,bvid:"BV1000000000"});
  await assert.rejects(resolveBilibili(watch),/accès/);
  reply=response();await assert.rejects(resolveBilibili(watch+"?p=2"),/partie/);
  const two={...videoData,pages:[...videoData.pages,{page:2,cid:444,part:"Deux"}]};
  reply=response({dash},two);await assert.rejects(resolveBilibili(watch+"?p=2"),/MP4/);
  reply=response({durl:[{url:cdn.replaceAll("279786","444")+"80.mp4"}]},two);
  const output=await resolveBilibili(watch+"?p=2");
  assert.match(output.title,/Deux/);assert.equal(output.streams.length,1);
  assert.equal(output.streams[0].headers.Referer,watch+"?p=2");
  reply=response();assert.equal((await resolveBilibili("https://www.bilibili.com/video/av170001/")).streams.length,2)
});
test("Bilibili · pas de contenu privé, payant, protégé, silencieux ou hors limite",async t=>{
  let reply;
  t.mock.method(globalThis,"fetch",async()=>reply);
  for(const v of [{state:-1},{is_private:true},{is_live:true},{rights:{download:0}},{rights:{pay:1}},{rights:{ugc_pay:1}},{redirect_url:"https://example.test"}]){
    reply=response({dash},{...videoData,...v});await assert.rejects(resolveBilibili(watch),/accès/)
  }
  for(const data of [{dash,is_preview:1},{dash,need_login:true},{dash,is_drm:true},{dash,drm_type:1},
    {dash:{...dash,audio:[]}},{dash:{...dash,video:[track("30280",{contentProtection:{}})]}},
    {dash:{...dash,video:[track("30120",{baseUrl:cdn+"80.m4s?deadline=1"})]}},
    {durl:[{url:cdn+"1.mp4"},{url:cdn+"2.mp4"}]},{durl:[{url:cdn+"80.flv"}]}]){
    reply=response(data);await assert.rejects(resolveBilibili(watch),/^Error: Bilibili /)
  }
  for(const data of [{dash:{...dash,video:[track("30080",{size:1024**3})]}},{durl:[{url:cdn+"80.mp4",size:1024**3+1}]}]){
    reply=response(data);await assert.rejects(resolveBilibili(watch),/1 Gio/)
  }
});
test("Bilibili · vérification humaine distinguée, pas de réessai ni de fuite du message serveur",async t=>{
  let n=0;t.mock.method(globalThis,"fetch",async()=>{
    n++;
    if(n===1)return new Response('<title>验证码_哔哩哔哩</title><div id="risk-captcha-app"></div>',{headers:{"Content-Type":"text/html"}});
    throw Error("sensitive")
  });
  await assert.rejects(resolveBilibili(watch),/vérification humaine/);assert.equal(n,1);
  await assert.rejects(resolveBilibili(watch),e=>e.message.startsWith("Bilibili ")&&!e.message.includes("sensitive"));
  await assert.rejects(resolveBilibili(watch,AbortSignal.abort()),{name:"AbortError"});assert.equal(n,2)
});
