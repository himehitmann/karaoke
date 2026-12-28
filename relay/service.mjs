import {resolveTwitter,isTwitterMedia} from "./twitter.mjs";
import {resolveRedNote,isRedNoteMedia} from "./rednote.mjs";
import {resolveBilibili,isBilibiliMedia} from "./bilibili.mjs";
// The public service only accepts page links. It never accepts a caller's
// media URL, cookie, forwarding header, user agent or target host.
import {resolveYouTube,isYouTubeMedia} from "./youtube.mjs";
import {resolveTikTok,isTikTokMedia} from "./tiktok.mjs";
const MAX=1024**3, MAX_PAIR=MAX-4*1024**2;
const site="https://himehitmann.github.io";
const unavailable="La plateforme ne fournit pas de fichier public lisible pour ce lien.";
const limit="La vidéo dépasse la limite de 1 Gio.";
class Problem extends Error {
  constructor(message,status=422){super(message);this.status=status}
}
function number(s){const n=Number(s);return Number.isSafeInteger(n)&&n>0?n:0}
async function smallText(request){
  if(number(request.headers.get("content-length"))>4096||!request.body)throw new Problem("Lien invalide.",400);
  const reader=request.body.getReader(),decoder=new TextDecoder();
  let length=0,value="";
  try{
    while(true){
      const chunk=await reader.read();
      if(chunk.done)return value+decoder.decode();
      length+=chunk.value.byteLength;
      if(length>4096)throw new Problem("Lien trop long.",400);
      value+=decoder.decode(chunk.value,{stream:true});
    }
  }finally{await reader.cancel().catch(()=>{})}
}
async function source(value,signal){
  let url;
  try{url=new URL(value)}catch{}
  if(!url||url.protocol!=="https:"||url.username||url.password||url.port||/[\s\\]/.test(value))
    throw new Problem("Utilise un lien HTTPS public.",400);
  const sources=[
    [/^(?:(?:www|m|vm|vt)\.)?tiktok\.com$/,resolveTikTok,isTikTokMedia],
    [/^(?:(?:www|m|music)\.)?youtube\.com$|^(?:www\.)?youtu\.be$/,resolveYouTube,isYouTubeMedia],
    [/^(?:(?:www|m)\.)?bilibili\.com$|^b23\.tv$/,resolveBilibili,isBilibiliMedia],
    [/^(?:(?:www|m)\.)?(?:xiaohongshu|rednote)\.com$|^(?:www\.)?xhslink\.(?:com|cn)$/,resolveRedNote,isRedNoteMedia],
    [/^(?:(?:www|m|mobile)\.)?(?:x|twitter)\.com$/,resolveTwitter,isTwitterMedia]
  ];
  const provider=sources.find(([test])=>test.test(url.hostname));
  if(!provider)throw new Problem("Utilise un lien public TikTok, YouTube, Bilibili, X ou RedNote.",400);
  const [,resolve,valid]=provider;
  let info;
  try{info=await resolve(value,signal)}
  catch(e){
    // Only relay fixed diagnostics from our resolvers, never exception details.
    if(/^(?:YouTube |TikTok |X |Twitter |RedNote |Bilibili |Cette vidéo dépasse |Colle le lien |Les directs en cours )/.test(e?.message))
      throw new Problem(e.message);
    throw e
  }
  return {...info,valid};
}
async function cancel(list){
  for(const item of list)try{await item.body.cancel()}catch{}
}
async function openTracks(streams,valid,signal){
  const list=[];
  let total=0;
  try{
    for(const entry of streams){
      if(!valid(entry.url))throw new Problem(unavailable);
      const result=await fetch(entry.url,{method:"GET",signal,redirect:"manual",cache:"no-store",
        credentials:"omit",headers:entry.headers||{}});
      if(!result.body)throw new Problem(unavailable);
      const type=result.headers.get("content-type")||"";
      const size=number(result.headers.get("content-length"))||number(entry.size);
      list.push({body:result.body,size});
      if(result.status!==200||!(/^(?:video\/|audio\/|application\/(?:octet-stream|mp4)\b)/i.test(type)))
        throw new Problem(result.status===429?"La plateforme reçoit trop de demandes. Réessaie plus tard.":unavailable);
      total+=size;
      if(total>(streams.length>1?MAX_PAIR:MAX))throw new Problem(limit);
    }
    if(list.length===2&&!list[0].size)throw new Problem(unavailable);
    return list
  }catch(e){await cancel(list);throw e}
}
// Concatenation is a private transport protocol, not an MP4. Only Hime's
// browser muxer turns these bytes into a file. Backpressure limits memory.
function transfer(list,stop){
  let left=0,bytes=0,current=0,reader;
  const ceiling=list.length===1?MAX:MAX_PAIR;
  async function close(){
    stop.abort();
    await reader?.cancel().catch(()=>{});
    await cancel(list.slice(left+1));
  }
  return new ReadableStream({
    async pull(controller){
      try{
        while(left<list.length){
          reader??=list[left].body.getReader();
          const {value,done}=await reader.read();
          const expected=list[left].size;
          if(done){
            if(!current||expected&&current!==expected)throw Error("Fichier incomplet.");
            reader.releaseLock();reader=null;left++;current=0;continue
          }
          bytes+=value.byteLength;current+=value.byteLength;
          if(bytes>ceiling||expected&&current>expected)throw Error("Taille de la vidéo invalide.");
          controller.enqueue(value);return
        }
        controller.close()
      }catch(e){controller.error(e);await close()}
    },cancel:close
  })
}
export async function video(request,{authorize,origin=site}={}){
  const headers=new Headers({
    "Vary":"Origin","Cache-Control":"private, no-store","X-Content-Type-Options":"nosniff",
    "Access-Control-Expose-Headers":"X-Hime-Title, X-Hime-Split, X-Hime-Format, X-Hime-Alternative, X-Hime-Fallback, X-Hime-Total",
    "Referrer-Policy":"no-referrer"
  });
  const reply=(status,message)=>new Response(message,{status,headers});
  if(request.headers.get("origin")!==origin)return reply(403,"Origine refusée.");
  headers.set("Access-Control-Allow-Origin",origin);
  if(request.method==="OPTIONS"){
    headers.set("Access-Control-Allow-Methods","POST");
    headers.set("Access-Control-Allow-Headers","Content-Type, X-Hime-Video, Authorization");
    headers.set("Access-Control-Max-Age","600");return reply(204,null)
  }
  if(request.method!=="POST")return reply(405,"Méthode refusée.");
  if(!authorize||!await authorize(request))return reply(403,"Accès vidéo non activé sur cet appareil.");
  const mode=request.headers.get("X-Hime-Video");
  if(!["best","combined"].includes(mode)||!/^text\/plain\b/i.test(request.headers.get("Content-Type")||""))
    return reply(400,"Requête vidéo invalide.");
  const stop=new AbortController();
  const clock=AbortSignal.timeout(28000);
  const end=()=>stop.abort();
  clock.addEventListener("abort",end,{once:true});
  if(request.signal.aborted)end();else request.signal.addEventListener("abort",end,{once:true});
  try{
    const info=await source(await smallText(request),stop.signal);
    let streams=info.streams,alternative=info.combined;
    if(mode==="combined"){
      if(!alternative)throw new Problem("Cette vidéo n’a pas de version compatible.");
      streams=[alternative];alternative=null
    }
    let parts;
    try{parts=await openTracks(streams,info.valid,stop.signal)}catch(e){
      if(!alternative||stop.signal.aborted)throw e;
      streams=[alternative];alternative=null;
      parts=await openTracks(streams,info.valid,stop.signal);
      headers.set("X-Hime-Fallback","1")
    }
    const {width,height,mime}=streams[0];
    const title=String(info.title||"Vidéo").toWellFormed().slice(0,160).toWellFormed();
    headers.set("X-Hime-Title",encodeURIComponent(title));
    if(number(width)&&number(height))headers.set("X-Hime-Format",width+"x"+height);
    if(parts.every(p=>p.size))headers.set("X-Hime-Total",String(parts.reduce((n,p)=>n+p.size,0)));
    if(alternative)headers.set("X-Hime-Alternative","1");
    if(parts.length===2)headers.set("X-Hime-Split",String(parts[0].size));
    headers.set("Content-Type",parts.length===2?"application/octet-stream":mime==="video/webm"?mime:"video/mp4");
    return reply(200,transfer(parts,stop))
  }catch(e){
    stop.abort();
    if(clock.aborted)return reply(504,"La plateforme met trop de temps à répondre.");
    if(e instanceof Problem)return reply(e.status,e.message);
    // Never echo raw network errors, signed URLs or server headers.
    return reply(422,unavailable)
  }finally{clock.removeEventListener("abort",end)}
}
