import test from "node:test";
import assert from "node:assert/strict";
import {resolveRedNote,normalizeRedNote,isRedNoteMedia} from "../rednote.mjs";

const id="6411cf99000000001300b6d9", other="674051740000000007027a15";
const page="https://www.xiaohongshu.com/explore/"+id;
const share="https://xhslink.com/o/AbCdEf345";
const target="https://www.rednote.com/discovery/item/"+id;
const url="https://sns-video-qc.xhscdn.com/stream/110/258/clip_1234.mp4?abc=def";
const avc={masterUrl:url,width:1920,height:1080,fps:30,size:1234,format:"mp4"};
const clip={noteId:id,title:'Mon "undefined" clip',type:"video",video:{media:{stream:{h264:[avc]}}}};
function html(content){
  return new Response('<script type="text/javascript">window.__INITIAL_STATE__='+content+';</script>',{headers:{"Content-Type":"text/html; charset=utf-8"}})
}
const doc=note=>html(JSON.stringify({note:{firstNoteId:id,noteDetailMap:{[id]:{note}}}}).replace('{"note":','{"extra":undefined,"note":'));

test("RedNote · liens de partage sans paramètres parasites, domaines exacts",()=>{
  assert.equal(normalizeRedNote(share+'?tracking=foo'),share);
  assert.equal(normalizeRedNote("https://xhslink.cn/Mixed123/"),"https://xhslink.cn/Mixed123");
  assert.equal(normalizeRedNote(target+"/?source=a&xsec_source=app&xsec_token=abc%3D&utm_medium=social#bad"),
    target+"?xsec_token=abc%3D&xsec_source=app");
  assert.equal(normalizeRedNote("https://www.rednote.com/user/profile/"+other+"/"+id),
    "https://www.rednote.com/user/profile/"+other+"/"+id);
  for(const s of ["http://xhslink.com/o/AbCdEf345",share.replace(".com",".com.evil.test"),
      page.replace("www.","user@www."),page.replace(".com",".com:8080"),page+"/other",
      page+"?xsec_token=a&xsec_token=b",page.replace("explore","login"),"https://example.test/"])
    assert.throws(()=>normalizeRedNote(s),/RedNote/);
  assert.ok(isRedNoteMedia(url));
  for(const s of [null,url.replace("https:","http:"),url.replace("cdn.com","cdn.com.evil.test"),
    url.replace("cdn.com","cdn.com:8080"),url.replace("sns-video-qc","localhost"),
    url.replace("/stream/","/profile/"),url.replace(".mp4",".m3u8"),url+"#url",
    url.replace("/258/","/258%2f/"),url.replace("sns-video","user@sns-video")])
    assert.equal(isRedNoteMedia(s),false)
});

test("RedNote · suit la chaîne publique du partage et sélectionne le MP4 4K avec repli AVC",async t=>{
  const requests=[];
  t.mock.method(globalThis,"fetch",async(raw,options)=>{
    requests.push(raw);
    assert.equal(options.credentials,"omit");assert.equal(options.redirect,"manual");
    assert.equal(options.headers.Cookie,undefined);
    if(requests.length===1)return Response.redirect(page+"?xsec_token=example&utm_tracking=1");
    if(requests.length===2)return Response.redirect(target+"?share_id=1&xsec_token=example");
    const u=url.replace("clip_1234.mp4","hq.mp4");
    const high={...avc,width:3840,height:2160,masterUrl:"https://evil.test/",backupUrls:[u.replace("https:","http:")],fps:60};
    return doc({...clip,video:{media:{stream:{h264:[avc],h265:[{...high,fps:30,masterUrl:url},high],
      av1:[{...high,width:7680,size:1024**3+1}]}}}})
  });
  const result=await resolveRedNote(share);
  assert.deepEqual(requests,[share,page+"?xsec_token=example",target+"?xsec_token=example"]);
  assert.equal(result.title,clip.title);
  assert.equal(result.streams.length,1);assert.equal(result.streams[0].width,3840);
  assert.equal(result.streams[0].url,url.replace("clip_1234.mp4","hq.mp4"));
  assert.equal(result.streams[0].headers.Referer,"https://www.rednote.com/");
  assert.equal(result.combined.url,url);
  assert.ok(!JSON.stringify(result).includes("xsec_token"))
});

test("RedNote · page mobile, identité de la vidéo, restrictions et taille",async t=>{
  let note=clip;
  t.mock.method(globalThis,"fetch",async()=>html(JSON.stringify({noteData:{data:{noteData:note}}})));
  assert.equal((await resolveRedNote(page)).streams[0].url,url);
  for(const change of [{type:"normal"},{noteId:other},{isPrivate:true},{needLogin:true},
    {shareInfo:{unShare:true}},{canDownload:false},{video:{isDRM:true,media:clip.video.media}}]){
    note={...clip,...change};await assert.rejects(resolveRedNote(page),/RedNote/)
  }
  for(const v of [{...avc,masterUrl:"https://example.test/video.mp4"},{...avc,hasAudio:false},
    {...avc,format:"hls"},{...avc,drm:true},{...avc,size:1024**3+1}]){
    note={...clip,video:{media:{stream:{h264:[v]}}}};
    await assert.rejects(resolveRedNote(page),v.size>1024**3?/1 Gio/:/RedNote/)
  }
});

test("RedNote · arrête les connexions, substitutions, réorientations et réponses non conformes",async t=>{
  let result,calls=0;
  t.mock.method(globalThis,"fetch",async()=>{calls++;return result});
  for(const location of ["https://www.rednote.com/website-login/error?private=42",page.replace(id,other),share,
      "https://example.test/explore/"+id,"http://www.rednote.com/explore/"+id]){
    result=Response.redirect(location);calls=0;
    await assert.rejects(resolveRedNote(page),e=>e.message.startsWith("RedNote")&&!e.message.includes("42"));
    assert.equal(calls,1)
  }
  for(result of [html("globalThis.secret=123"),new Response("private",{status:403}),
    new Response("private",{status:429}),new Response("<div/>",{headers:{"Content-Type":"text/html"}})])
    await assert.rejects(resolveRedNote(page),e=>e.message.startsWith("RedNote")&&!e.message.includes("private"));
  await assert.rejects(resolveRedNote(page,AbortSignal.abort()),{name:"AbortError"})
});
