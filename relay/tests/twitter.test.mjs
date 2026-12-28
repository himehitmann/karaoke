import test from "node:test";
import assert from "node:assert/strict";
import {normalizeTwitter,resolveTwitter,isTwitterMedia} from "../twitter.mjs";

const id="1578353380363501568",mediaId="1578353250088411138";
const link="https://x.com/clip/status/"+id;
const direct="https://video.twimg.com/ext_tw_video/"+mediaId+"/pu/vid/avc1/";
const best=direct+"720x720/clip-high.mp4?tag=12";
const video={
  type:"video",id:mediaId,width:1500,height:1500,url:best,
  formats:[
    {url:direct+"720x720/clip-low.mp4",container:"mp4",bitrate:720000},
    {url:direct+"540x540/clip-max.mp4",container:"mp4",bitrate:2000000},
    {url:best,container:"mp4",bitrate:1280000},
    {url:direct+"2160x2160/list.m3u8",container:"m3u8"},
    {url:direct+"1080x1080/silent.mp4",has_audio:false}
  ]
};
function post(all=[video],extra={}){
  return {code:200,status:{type:"status",provider:"twitter",id,author:{screen_name:"clip",protected:false},media:{all},...extra}}
}
test("X · normalise les liens mobiles, garde le bon média et supprime le suivi",()=>{
  for(const domain of ["www.twitter.com","x.com","twitter.com","m.x.com","mobile.twitter.com"]){
    for(const prefix of ["clip","i","i/web"]){
      const base="https://"+domain+"/"+prefix+"/status/"+id;
      assert.equal(normalizeTwitter(base+"/?s=20#photo"),"https://x.com/i/status/"+id);
      assert.equal(normalizeTwitter(base+"/video/3?lang=fr"),"https://x.com/i/status/"+id+"/video/3")
    }
  }
});
test("X · valide le lien avant la première requête, puis limite les MP4 aux chemins publics du CDN",async t=>{
  const fetch=t.mock.method(globalThis,"fetch",async()=>{throw Error("unexpected")});
  for(const bad of [link.replace("https:","http:"),link.replace("x.com","x.com.fake"),link.replace("x.com","foo@x.com"),
    link.replace("x.com","x.com:1234"),link+"/photo/1",link+"/video/0",link+"/video/5",link+"/video/1/other",
    link.replace("clip",".."),link.replace("clip","%2e%2e"),link.replace(id,"0"),link.replace(id,"12%2f13")]){
    await assert.rejects(resolveTwitter(bad),/X attend/)
  }
  assert.equal(fetch.mock.callCount(),0);
  assert.equal(isTwitterMedia(best),true);
  assert.equal(isTwitterMedia("https://video.twimg.com/amplify_video/"+mediaId+"/vid/1280x720/clip.mp4"),true);
  for(const bad of [null,link,best.replace("https:","http:"),best.replace("video.twimg.com","video.twimg.com.bad"),
    best.replace("video.twimg.com","bad@video.twimg.com"),best.replace("video.twimg.com","video.twimg.com:442"),
    best.replace("/pu/","/file/"),best.replace(".mp4",".m3u8"),best.replace("/avc1/","/../"),best+"#frag"])
    assert.equal(isTwitterMedia(bad),false)
});
test("X · récupère le MP4 au maximum de pixels puis débit et ne transmet que l’ID public",async t=>{
  const signal=new AbortController().signal;
  t.mock.method(globalThis,"fetch",async(url,options)=>{
    assert.equal(url,"https://api.fxtwitter.com/2/status/"+id);
    assert.deepEqual(options,{signal,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"});
    return Response.json(post())
  });
  const result=await resolveTwitter(link+"?s=20&lang=fr#tracking",signal);
  assert.equal(result.title,"X @clip "+id);
  assert.deepEqual(result.streams,[{url:best,width:720,height:720,mime:"video/mp4"}])
});
test("X · distingue les pièces jointes, ne remplace jamais une vidéo par une autre",async t=>{
  const other="1234567890123456789";
  const alt={...video,id:other,url:best.replace(mediaId,other),formats:[]};
  const media=[{type:"photo"},video,alt];
  t.mock.method(globalThis,"fetch",async()=>Response.json(post(media)));
  assert.equal((await resolveTwitter(link)).streams[0].url,best);
  assert.equal((await resolveTwitter(link+"/video/3")).streams[0].url,alt.url);
  await assert.rejects(resolveTwitter(link+"/video/1"),/MP4/);
  await assert.rejects(resolveTwitter(link+"/video/4"),/MP4/)
});
test("X · refuse un compte protégé, un ID différent, un statut indisponible ou un média restreint",async t=>{
  let data;
  t.mock.method(globalThis,"fetch",async()=>Response.json(data));
  for(const bad of [{author:{protected:true}},{author:{}},{id:"333"},{type:"tombstone"},
     {provider:"bluesky"},{withheld:true},{private:true},{restricted:true}]){
    data=post([video],bad);
    await assert.rejects(resolveTwitter(link),/X ne fournit/)
  }
  for(const bad of [{id:"333"},{drm:true},{allow_download:false},{downloadable:false},{type:"photo"},
    {formats:[{url:best,drm:true}]},{formats:[{url:best,container:"m3u8"}]},
    {formats:[{url:best+"#not-video"}]},{formats:[{url:best.replace("video.twimg.com","other.tv")}]}]){
    data=post([{...video,...bad}]);
    await assert.rejects(resolveTwitter(link),/MP4/)
  }
  data=post([{...video,formats:[{url:best,size:1024**3+1}]}]);
  await assert.rejects(resolveTwitter(link),/1 Gio/);
  data=post([{...video,formats:[{url:best,size:1024**3+1},{url:best.replace("720x720","540x540"),size:552}]}]);
  const result=await resolveTwitter(link);
  assert.equal(result.streams[0].width,540);
  assert.equal(result.streams[0].size,552)
});
test("X · réponses limitées, sans données serveur en clair, avec annulation",async t=>{
  let reply;
  const fetch=t.mock.method(globalThis,"fetch",async()=>reply());
  for(reply of [
    ()=>new Response("private",{status:429}),()=>new Response("private",{status:403}),
    ()=>new Response("invalid"),()=>Response.redirect("https://example.test/"),
    ()=>Response.json({code:404,status:null}),()=>Response.json(post(),{headers:{"Content-Length":"3000000"}}),
    ()=>Response.json({code:200,...post(),huge:"a".repeat(2200000)}),
    ()=>{throw Error("private server error")}
  ]){
    await assert.rejects(resolveTwitter(link),e=>/^X /.test(e.message)&&!e.message.includes("private"))
  }
  const count=fetch.mock.callCount();
  await assert.rejects(resolveTwitter(link,AbortSignal.abort()),{name:"AbortError"});
  assert.equal(fetch.mock.callCount(),count)
});
