// Built from relay/twitter.mjs by tools/build.py
(() => {
// Shared by the browser and the relay. The public FxEmbed API receives only
// the numeric post ID. Download directly from X's CDN with no session data.
// https://docs.fxembed.com/api/twitter/operations/2statusid/
const INVALID="X attend le lien d’une publication publique contenant une vidéo.";
const BLOCKED="X ne fournit pas cette publication publique. Utilise ton fichier si tu le possèdes.";
const UNAVAILABLE="X ne répond pas pour le moment. Réessaie plus tard.";
const NO_VIDEO="X ne propose pas de vidéo MP4 accessible pour cette publication.";
const LIMIT="X propose une vidéo de plus de 1 Gio. Importe le fichier depuis ton appareil.";
const MAX=1024**3;
const DETAILS_LIMIT=2*1024**2;

function https(raw){
  if(typeof raw!=="string"||raw.length>4096||!/^https:\/\//i.test(raw)||
     /[\x00-\x20\x7f\\]/.test(raw)||/\/(?:\.|%2e){1,2}(?:\/|\?|#|$)/i.test(raw))return;
  try{
    const url=new URL(raw);
    if(url.protocol==="https:"&&!url.username&&!url.password&&!url.port)return url
  }catch{}
}

function post(raw){
  const u=https(raw);
  if(!u||!/^(?:(?:www|mobile|m)\.)?(?:x|twitter)\.com$/.test(u.hostname))throw Error(INVALID);
  const match=/^\/(?:[A-Za-z0-9_]{1,15}|i\/web)\/status\/([1-9]\d{0,19})(?:\/video\/([1-4]))?\/?$/.exec(u.pathname);
  if(!match)throw Error(INVALID);
  return {id:match[1],position:Number(match[2])||0}
}

function normalizeTwitter(raw){
  const {id,position}=post(raw);
  return "https://x.com/i/status/"+id+(position?"/video/"+position:"")
}

function media(raw){
  const u=https(raw);
  if(!u||u.hostname!=="video.twimg.com"||u.hash)return;
  // The thumbnail can have more pixels than the highest published MP4.
  const path=/^\/(?:ext_tw_video|amplify_video)\/([1-9]\d{0,19})\/(?:pu\/)?vid\/(?:(?:avc1|av01|hvc1|hev1|vp09)\/)?([1-9]\d{1,4})x([1-9]\d{1,4})\/[\w-]+\.mp4$/.exec(u.pathname);
  if(!path)return;
  return {id:path[1],width:Number(path[2]),height:Number(path[3])}
}

function isTwitterMedia(raw){
  return !!media(raw)
}

async function details(id,signal){
  const response=await fetch("https://api.fxtwitter.com/2/status/"+id,{
    signal,credentials:"omit",cache:"no-store",redirect:"error",referrerPolicy:"no-referrer"
  });
  if(!response.ok||!response.body||!/^application\/json\b/i.test(response.headers.get("content-type")||"")||
      Number(response.headers.get("content-length"))>DETAILS_LIMIT){
    await response.body?.cancel();
    if(response.status===429||response.status>=500)throw Error(UNAVAILABLE);
    return null
  }
  const reader=response.body.getReader(),decoder=new TextDecoder();
  let length=0,text="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)break;
      length+=value.byteLength;
      if(length>DETAILS_LIMIT)return null;
      text+=decoder.decode(value,{stream:true})
    }
  }finally{await reader.cancel().catch(()=>{})}
  return JSON.parse(text+decoder.decode())
}

async function resolveTwitter(raw,signal){
  const {id,position}=post(raw);
  signal?.throwIfAborted();
  let json;
  try{json=await details(id,signal)}
  catch(e){
    signal?.throwIfAborted();
    if(e instanceof TypeError)throw new TypeError(UNAVAILABLE);
    throw Error(UNAVAILABLE)
  }
  signal?.throwIfAborted();
  const status=json?.status;
  if(json?.code!==200||status?.type!=="status"||status.provider!=="twitter"||status.id!==id||
     status.author?.protected!==false||status.withheld||status.restricted||status.private)throw Error(BLOCKED);
  const all=Array.isArray(status.media?.all)?status.media.all:[];
  // Position is the attachment number, including any preceding photo.
  const video=position?all[position-1]:all.find(m=>m?.type==="video");
  if(video?.type!=="video"||video.drm||video.is_drm||video.downloadable===false||
     video.allow_download===false||video.restricted)throw Error(NO_VIDEO);
  const formats=Array.isArray(video.formats)?video.formats:[];
  const choices=[];
  let tooBig=false;
  for(const entry of formats.length?formats:[video]){
    const shape=media(entry?.url);
    if(!shape||shape.id!==video.id||entry.drm||entry.is_drm||entry.has_audio===false||
       (entry.container&&entry.container!=="mp4")||(entry.content_type&&entry.content_type!=="video/mp4"))continue;
    const size=Number(entry.size??entry.content_length);
    if(size>MAX){tooBig=true;continue}
    const {width,height}=shape;
    const bitrate=Number.isSafeInteger(entry.bitrate)?entry.bitrate:0;
    choices.push({bitrate,width,height,url:entry.url,mime:"video/mp4",
      ...(Number.isSafeInteger(size)&&size>0?{size}:{})})
  }
  if(!choices.length)throw Error(tooBig?LIMIT:NO_VIDEO);
  choices.sort((a,b)=>b.width*b.height-a.width*a.height||b.bitrate-a.bitrate);
  const {bitrate,...best}=choices[0];
  const handle=status.author.screen_name;
  const author=/^[a-zA-Z0-9_]{1,15}$/.test(handle||"")?" @"+handle:"";
  return {title:"X"+author+" "+id+(position?" - "+position:""),streams:[best]}
}

window.HimeTwitter=Object.freeze({resolveTwitter,isTwitterMedia,normalizeTwitter});
})();
