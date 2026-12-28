import test from "node:test";
import assert from "node:assert/strict";
import {isTikTokMedia, resolveTikTok} from "../tiktok.mjs";

const id = "7777777777777777777", page = "https://www.tiktok.com/@demo/video/" + id;
const media = "https://v16-webapp-prime.tiktok.com/video/tos/example/clip/";
const avc = {playAddr:media+"?video=avc", width:720, height:1280, size:553, bitrate:4000, codecType:"h264"};
function version(height, rate, url = media+"?video="+height+"-"+rate) {
  return {CodecType:"h265_hvc1",Bitrate:rate,PlayAddr:{UrlList:[url],Height:height,Width:height*9/16,DataSize:"900"}};
}
function response(patch = {}) {
  const itemStruct = {id, desc:"Titre de la vidéo", video:avc, ...patch};
  const data = {__DEFAULT_SCOPE__:{"webapp.video-detail":{statusCode:0,itemInfo:{itemStruct}}}};
  return new Response('<script type="application/json" id="__UNIVERSAL_DATA_FOR_REHYDRATION__">'+JSON.stringify(data)+'</script>', {
    headers:[["Content-Type","text/html; charset=utf-8"],
      ["Set-Cookie","unrelated=example; Domain=.tiktok.com; Path=/"],
      ["Set-Cookie","tt_chain_token=media-only; Domain=.tiktok.com; Path=/; Secure"]]});
}
test("TikTok · lien court validé et expurgé, résolution puis débit, repli AVC", async t => {
  const calls = [];
  t.mock.method(globalThis,"fetch",async (url,options) => {
    calls.push(url);
    assert.equal(options.credentials,"omit");
    assert.equal(options.redirect,"manual");
    assert.equal(options.headers.Cookie,undefined);
    if (calls.length === 1) return Response.redirect(page+"?share=discard",302);
    return response({video:{...avc,bitrateInfo:[version(720,1000),version(1920,1800),version(1920,2800),
      version(3072,9999,"https://invalid.example/video.mp4")]}});
  });
  const result = await resolveTikTok("https://vm.tiktok.com/ZZZexample/?tracking=remove");
  assert.deepEqual(calls,["https://vm.tiktok.com/ZZZexample/",page]);
  assert.equal(result.title,"Titre de la vidéo");
  assert.equal(result.streams.length,1);
  assert.equal(result.streams[0].url,media+"?video=1920-2800");
  assert.equal(result.streams[0].headers.Cookie,"tt_chain_token=media-only");
  assert.equal(result.streams[0].headers.Referer,page);
  assert.equal(result.streams[0].size,900);
  assert.equal(result.combined.url,avc.playAddr);
});
test("TikTok · le cookie propre à la page reste sur son domaine", async t => {
  const other = media.replace("tiktok.com","tiktokcdn.com");
  t.mock.method(globalThis,"fetch",async () => response({video:{...avc,playAddr:other}}));
  const result = await resolveTikTok(page);
  assert.equal(result.streams[0].headers.Cookie,undefined);
  assert.equal(result.combined,undefined);
});
test("TikTok · aucune requête vers une adresse hors liste, même par redirection", async t => {
  const calls = [];
  t.mock.method(globalThis,"fetch",async url => {
    calls.push(url);
    return Response.redirect("https://other.invalid/private",302);
  });
  for (const bad of [page.replace("https:","http:"),page.replace("www.","user@www."),
      page.replace(".com",".com.other.invalid"),page.replace(".com",".com:4711"),page+"/other"])
    await assert.rejects(resolveTikTok(bad));
  assert.equal(calls.length,0);
  await assert.rejects(resolveTikTok("https://vt.tiktok.com/abcde/"));
  assert.equal(calls.length,1);
  for (const bad of [page,media.replace("https:","http:"),media.replace("v16","user@v16"),
    media.replace("tiktok.com","tiktok.com.other.invalid"),media.replace("/video/tos/","/other/"),
    media.replace("tiktok.com","tiktok.com:48192"),media+"#frag",media+"%2fother",null])
    assert.equal(isTikTokMedia(bad),false);
});
test("TikTok · pas de substitution, de contenu privé ou de dépassement", async t => {
  let patch;
  t.mock.method(globalThis,"fetch",async () => response(patch));
  for (patch of [{id:"5555555555555555555"},{privateItem:true},{forFriend:true},{secret:true},
    {item_control:{can_download:false}},{video:{...avc,isDRM:true}},{imagePost:{}},
    {video:{...avc,playAddr:"https://other.invalid/video.mp4"}}])
    await assert.rejects(resolveTikTok(page),/accès/);
  patch = {video:{...avc,size:1024**3+1}};
  await assert.rejects(resolveTikTok(page),/1 Gio/);
});
test("TikTok · réponse illisible et annulation", async t => {
  t.mock.method(globalThis,"fetch",async () => new Response("<html></html>",{headers:{"Content-Type":"text/html"}}));
  await assert.rejects(resolveTikTok(page),/accès/);
  await assert.rejects(resolveTikTok(page,AbortSignal.abort()),{name:"AbortError"});
});

test("TikTok · serveur régional des États-Unis, chemin vidéo et domaine exact",()=>{
  assert.equal(isTikTokMedia("https://v16-webapp-prime.us.tiktok.com/video/tos/a/clip"),true);
  assert.equal(isTikTokMedia("https://v16-webapp-prime.us.tiktok.com.example.com/video/tos/a/clip"),false)
});

test("TikTok · reprend une seule fois après une panne, jamais après une restriction",async t=>{
  let status=503,count=0;
  t.mock.method(globalThis,"fetch",async()=>{
    count++;
    if(count===1)return new Response("",{status});
    return response({video:avc})
  });
  const result=await resolveTikTok(page);
  assert.equal(result.streams[0].url,avc.playAddr);
  assert.equal(count,2);
  for(status of [401,403,429]){
    count=0;await assert.rejects(resolveTikTok(page));assert.equal(count,1)
  }
});
test("TikTok · précise l’échec sans reproduire une réponse de plateforme",async t=>{
  let reply;
  t.mock.method(globalThis,"fetch",async()=>reply);
  for(const [res,phrase] of [
    [new Response("private",{status:403}),/refuse la lecture/],
    [Response.redirect("https://example.test/invalid",302),/redirige/],
    [new Response("private",{headers:{"Content-Type":"text/html"}}),/accès à la page/],
    [new Response('<script id="__UNIVERSAL_DATA_FOR_REHYDRATION__">{"private":true}</script>',{headers:{"Content-Type":"text/html"}}),/informations/]
  ]){
    reply=res;await assert.rejects(resolveTikTok(page),e=>phrase.test(e.message)&&!e.message.includes("private"))
  }
});
test("TikTok · anciennes pages publiques, vérification de l’ID et refus prioritaires",async t=>{
  const item={id,video:avc},tag=(id,value)=>'<script id="'+id+'">'+JSON.stringify(value)+'</script>';
  const old=tag('SIGI_STATE',{ItemModule:{'777':{id:'777'},[id]:item}});
  const next=tag('__NEXT_DATA__',{props:{pageProps:{statusCode:0,itemInfo:{itemStruct:item}}}});
  let body;
  t.mock.method(globalThis,"fetch",async()=>new Response(body,{headers:{"Content-Type":"text/html"}}));
  for (body of [old,next])assert.equal((await resolveTikTok(page)).streams[0].url,avc.playAddr);
  for (body of [
    tag('__UNIVERSAL_DATA_FOR_REHYDRATION__',{__DEFAULT_SCOPE__:{'webapp.video-detail':{statusCode:10216}}})+old,
    tag('SIGI_STATE',{VideoPage:{statusCode:1},ItemModule:{[id]:item}})+next,
    tag('SIGI_STATE',{ItemModule:{[id]:{...item,id:'777'}}}),
    tag('SIGI_STATE',{ItemModule:{[id]:{...item,itemControl:{canDownload:false}}}}),
    tag('__NEXT_DATA__',{props:{pageProps:{statusCode:null,itemInfo:{itemStruct:item}}}})
  ]) await assert.rejects(resolveTikTok(page));
});
