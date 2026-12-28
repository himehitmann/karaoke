import test from "node:test";
import assert from "node:assert/strict";
import {isYouTubeMedia, resolveYouTube} from "../youtube.mjs";

const id="aqz-KE-bpKQ", watch="https://www.youtube.com/watch?v="+id;
const title='} brace " \\ { é 🌊';
const MiB=1024**2;
function video(width=640, height=360, extra={}) {
  return {width,height,url:"https://rr1---sn-test.googlevideo.com/videoplayback?itag="+height,
    mimeType:'video/mp4; codecs="avc1.42001E, mp4a.40.2"',contentLength:"42000",...extra};
}
function audio(extra={}) {
  return {url:"https://r1---sn-test.googlevideo.com/videoplayback?itag=140",
    mimeType:'audio/mp4; codecs="mp4a.40.2"',bitrate:128000,contentLength:"1234",...extra};
}
const response = (streamingData,extra={}) => ({
  videoDetails:{title,videoId:id},playabilityStatus:{status:"OK"},streamingData,...extra
});
function mock(t, payload) {
  return t.mock.method(globalThis,"fetch",async (url,opts)=>{
    assert.equal(url,watch);
    assert.equal(opts.redirect,"manual");
    assert.equal(opts.credentials,"omit");
    assert.equal(opts.cache,"no-store");
    if (typeof payload === "function") return payload(url,opts);
    const html="<script>var ytInitialPlayerResponse = "+JSON.stringify(payload)+"; evil()</script>";
    return new Response(html,{headers:{"Content-Type":"text/html; charset=utf-8"}});
  });
}
test("YouTube · canonicalise uniquement les liens vers une vidéo, sans suivi ni liste", async t=>{
  const fetch=mock(t,response({formats:[video()]}));
  for (const raw of [watch+"&list=abc&index=3","https://youtu.be/"+id+"?si=abc",
    "https://music.youtube.com/watch?v="+id,"https://m.youtube.com/shorts/"+id,
    "https://youtube.com/embed/"+id+"#t=4","https://www.youtube.com/live/"+id+"/"]) {
    assert.deepEqual(await resolveYouTube(raw),{title,streams:[
      {mime:'video/mp4',url:video().url,width:640,height:360,size:42000}
    ]});
  }
  for(const s of ["http://youtu.be/"+id,watch+"&v="+id,watch+"a","https://www.youtube.com.evil.test/watch?v="+id,
     "https://user@youtube.com/watch?v="+id,"https://youtube.com:8080/watch?v="+id,"https://youtube.com/playlist?list="+id,
     "https://localhost/watch?v="+id,"https://youtu.be/"+id+"/path"])await assert.rejects(resolveYouTube(s),/Colle/);
  assert.equal(fetch.mock.callCount(),6);
});
test("YouTube · liste stricte de serveurs et de chemins de lecture",()=>{
  assert.equal(isYouTubeMedia(video().url),true);
  for(const bad of ["http://rr2.googlevideo.com/videoplayback","https://a.googlevideo.com.evil.test/videoplayback",
    "https://evilgooglevideo.com/videoplayback","https://localhost/video","https://rr2.googlevideo.com/redirect",
    "https://rr1.googlevideo.com:8443/videoplayback","https://secret@rr1.googlevideo.com/videoplayback",
    "https://rr2.googlevideo.com/videoplayback\n","https://rr2.googlevideo.com/videoplayback#test"])
    assert.equal(isYouTubeMedia(bad),false,bad);
});
test("YouTube · meilleure image en MP4, son d’origine et repli combiné",async t=>{
  const alt=audio({bitrate:192000,audioTrack:{audioIsDefault:false},url:audio().url+"&track=2"});
  const data={formats:[video(),video(1280,720)],adaptiveFormats:[video(1920,1080),
    video(3840,2160,{fps:60,contentLength:undefined,url:video(3840,2160).url+"&clen=3000000"}),
    video(3840,2160,{fps:30}),video(7680,4320,{contentLength:String(1100*MiB)}),audio(),alt]};
  mock(t,response(data));
  const result=await resolveYouTube(watch);
  assert.equal(result.streams.length,2);
  assert.equal(result.streams[0].size,3000000);
  assert.equal(result.streams[1].url,audio().url);
  assert.equal(result.combined.height,720);
});
test("YouTube · contrôle de la taille totale et réserve du remux",async t=>{
  const data={formats:[video()],adaptiveFormats:[video(1920,1080,{contentLength:String(1019*MiB)}),
    audio({contentLength:String(2*MiB)})]};
  mock(t,response(data));
  assert.equal((await resolveYouTube(watch)).streams[0].height,360);
  data.formats[0].contentLength=String(1024*MiB+1);
  await assert.rejects(resolveYouTube(watch),/1 Gio/);
});
test("YouTube · aucune piste muette ou protégée, expirée ou partielle",async t=>{
  const data={formats:[],adaptiveFormats:[video(1920,1080)]};
  mock(t,response(data));
  for(const f of [video(undefined,undefined,{drmFamilies:["TEST"]}),
      video(undefined,undefined,{cipher:"abcd"}),video(undefined,undefined,{signatureCipher:"abcd"}),
      video(undefined,undefined,{url:video().url+"&expire=1"}),video(undefined,undefined,{url:video().url+"&range=0-1000"}),
      video(undefined,undefined,{url:"https://evil.test/videoplayback"})]){
    data.formats=[f];
    await assert.rejects(resolveYouTube(watch),/fichier direct avec son/);
  }
});
test("YouTube · refuse les restrictions de lecture, redirects et incohérences",async t=>{
  let p;
  mock(t,()=>p instanceof Response?p:new Response("<script>window[\"ytInitialPlayerResponse\"] = "+JSON.stringify(p)+"</script>",
    {headers:{"Content-Type":"text/html"}}));
  const data={formats:[video()]};
  for (const extra of [{playabilityStatus:{status:"LOGIN_REQUIRED"}},{videoDetails:{videoId:"invalid0000"}},
    {videoDetails:{videoId:id,isPrivate:true}},{videoDetails:{videoId:id,isLive:true}},
    {microformat:{playerMicroformatRenderer:{isUnlisted:true}}},{streamingData:{...data,licenseInfos:["protected"]}}]) {
    p=response(data,extra);
    await assert.rejects(resolveYouTube(watch),/accès|directs|demande une connexion/);
  }
  p=new Response(null,{status:302,headers:{Location:"https://evil.test"}});
  await assert.rejects(resolveYouTube(watch),/accès/);
  p=response(data);
  assert.equal((await resolveYouTube(watch)).streams[0].height,360);
});
test("YouTube · conserve l’annulation sans exposer de message du serveur",async t=>{
  const stop=new AbortController();
  mock(t,()=>{throw Error("confidential")});
  await assert.rejects(resolveYouTube(watch),/ne répond pas/);
  stop.abort();
  await assert.rejects(resolveYouTube(watch,stop.signal),{name:"AbortError"});
});
