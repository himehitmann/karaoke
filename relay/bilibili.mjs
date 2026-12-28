// Public UGC video pages only. Read static player JSON without running scripts,
// accessing private APIs, signing requests or using browser credentials.
const MAX=1024**3, MAX_PAIR=MAX-4*1024**2;
const INVALID="Bilibili attend un lien vers une vidéo BV ou av, ou un lien de partage b23.tv.";
const UNAVAILABLE="Bilibili ne donne pas accès à cette vidéo publique. Importe le fichier si tu le possèdes.";
const CHECK="Bilibili demande une vérification humaine au service. Tu peux associer un fichier vidéo à ce lien.";
const MISS="Bilibili ne fournit pas de pistes MP4 publiques avec son pour cette vidéo.";
const LIMIT="Bilibili propose un fichier de plus de 1 Gio. Importe le fichier original.";
const PART="Bilibili ne fournit pas la partie demandée dans ce lien.";
const LATER="Bilibili ne répond pas pour le moment. Réessaie plus tard.";
const positive=n=>Number.isSafeInteger(+n)&&+n>0?+n:0;

function https(raw,length){
  if(typeof raw!=="string"||raw.length>length||/[\s\\\x00-\x1f\x7f]/.test(raw))return;
  try{
    const u=new URL(raw);
    if(u.protocol==="https:"&&!u.port&&!u.username&&!u.password)return u
  }catch{}
}
function page(raw){
  const u=https(raw,4096);
  if(!u)throw Error(INVALID);
  const parts=u.searchParams.getAll("p");
  if(parts.length>1||parts.length&&!/^[1-9]\d{0,3}$/.test(parts[0]))throw Error(INVALID);
  const part=Number(parts[0]||1),suffix=part===1?"":"?p="+part;
  if(u.hostname==="b23.tv"&&/^\/[A-Za-z0-9_-]{4,48}\/?$/.test(u.pathname))
    return {url:u.origin+u.pathname.replace(/\/$/,"")+suffix,part};
  if(!/^(?:(?:www|m)\.)?bilibili\.com$/.test(u.hostname))throw Error(INVALID);
  const id=/^\/video\/(BV[0-9A-Za-z]{10}|av[1-9]\d{0,18})\/?$/.exec(u.pathname)?.[1];
  if(!id)throw Error(INVALID);
  return {url:"https://www.bilibili.com/video/"+id+"/"+suffix,id,part}
}
export const normalizeBilibili=raw=>page(raw).url;

export function isBilibiliMedia(raw){
  const u=https(raw,16384);
  return !!u&&!u.hash&&
    (/^[a-z0-9][a-z0-9-]{0,62}\.bilivideo\.(?:com|cn)$/.test(u.hostname)||
      /^upos-(?:hz|sz)-mirrorakam\.akamaized\.net$/.test(u.hostname))&&
    /^\/upgcxcode\/(?:[A-Za-z0-9_-]+\/){1,6}[A-Za-z0-9_-]+\.(?:mp4|m4s)$/.test(u.pathname)
}
async function documentText(body){
  const reader=body.getReader(),decoder=new TextDecoder();
  let bytes=0,text="";
  try{
    while(true){
      const {done,value}=await reader.read();
      if(done)return text+decoder.decode();
      bytes+=value.byteLength;
      if(bytes>8*1024**2)throw Error(UNAVAILABLE);
      text+=decoder.decode(value,{stream:true})
    }
  }finally{await reader.cancel().catch(()=>{})}
}
// Extract only the assigned JSON object. Titles can contain escaped braces,
// quotes or semicolons, and window.__INITIAL_STATE__ may precede more code.
function assigned(html,marker){
  const match=marker.exec(html);
  if(!match)return;
  const start=match.index+match[0].length;
  let depth=0,quoted=false;
  for(let i=start;i<html.length;i++){
    const c=html[i];
    if(quoted&&c==="\\"){i++;continue}
    if(c==='"'){quoted=!quoted;continue}
    if(quoted)continue;
    if(c==="{")depth++;
    if(c==="}"&&--depth===0)return JSON.parse(html.slice(start,i+1))
  }
}

async function publicPlayer(target,signal){
  let requested=target.id&&target;
  for(let hop=0;hop<=3;hop++){
    const r=await fetch(target.url,{signal,credentials:"omit",redirect:"manual",cache:"no-store",
      headers:{Accept:"text/html","User-Agent":"Hime/1.0 (+https://himehitmann.github.io/karaoke/)"}});
    if([301,302,303,307,308].includes(r.status)&&r.headers.get("location")){
      await r.body?.cancel();
      const next=page(new URL(r.headers.get("location"),target.url).href);
      if(next.url===target.url||requested&&!next.id)throw Error(UNAVAILABLE);
      if((requested||target.part!==1)&&next.part!==target.part)throw Error(PART);
      if(!requested&&next.id)requested=next;
      target=next;
      continue
    }
    if(!requested||!r.ok||!r.body||!/^text\/html\b/i.test(r.headers.get("content-type")||"")){
      await r.body?.cancel();
      throw Error(r.status===429||r.status>=500?LATER:UNAVAILABLE)
    }
    const html=await documentText(r.body);
    if(/id=["']risk-captcha-app["']|<title>验证码/.test(html))throw Error(CHECK);
    const state=assigned(html,/\bwindow\.__INITIAL_STATE__\s*=\s*(?=\{)/);
    const video=state?.videoData;
    const matches=id=>id.startsWith("BV")?video?.bvid===id:"av"+video?.aid===id;
    const rights=video?.rights;
    if(!video||!matches(target.id)||!matches(requested.id)||video.redirect_url||
      (video.state!=null&&Number(video.state)!==0)||video.is_private||video.is_live||
      rights?.pay||rights?.ugc_pay||rights?.is_stein_gate||rights?.download===0||
      rights?.download===false||video.is_drm||video.is_preview)throw Error(UNAVAILABLE);
    const part=video.pages?.find?.(item=>item?.page===target.part);
    if((target.part>1||video.pages?.length)&&!part)throw Error(PART);
    const play=assigned(html,/\bwindow\.__playinfo__\s*=\s*(?=\{)/);
    const data=play?.data;
    if(!data||play.code!==0||data.is_preview||data.isPreview||data.need_login||data.need_vip||
        data.is_drm||data.drm_type||data.dash?.is_drm||data.dash?.drm)throw Error(UNAVAILABLE);
    const cid=positive(part?.cid??video.cid);
    if(!cid||data.cid!=null&&positive(data.cid)!==cid)throw Error(PART);
    const title=String(video.title||target.id)+(target.part>1?" · "+(part.part||target.part):"");
    return {title:Array.from(title.replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g," ")).slice(0,120).join("").trim(),
      data,cid,referer:target.url}
  }
  throw Error(UNAVAILABLE)
}

function choose({title,data,cid,referer}){
  const headers={Referer:referer};
  function stream(entry,mime,combined=false){
    if(!entry||entry.is_drm||entry.drm||entry.drm_type||entry.content_protection||entry.contentProtection)return;
    const audio=mime==="audio/mp4";
    if(!combined){
      if((entry.mimeType||entry.mime_type)!==mime)return;
      if(!(audio?/^mp4a\.40\./:/^(?:avc[13]|hvc1|hev1|av01|vp09)\./i).test(entry.codecs||""))return
    }
    const backup=entry.backupUrl||entry.backup_url;
    const urls=[entry.baseUrl,entry.base_url,entry.url,...(Array.isArray(backup)?backup:[])];
    const url=urls.find(value=>{
      if(!isBilibiliMedia(value))return false;
      const u=new URL(value),expiry=positive(u.searchParams.get("deadline"));
      if(expiry&&expiry<=Date.now()/1000+5)return false;
      // Do not return page 1 on a multipart request that lost its p parameter.
      return u.pathname.split("/").includes(String(cid))&&u.pathname.endsWith(combined?".mp4":".m4s")
    });
    if(!url)return;
    const width=positive(entry.width),height=positive(entry.height),size=positive(entry.size);
    if(!audio&&!combined&&(!width||!height))return;
    const [num,den=1]=String(entry.frameRate||entry.frame_rate||0).split("/");
    return {pixels:width*height,fps:Number(num)/Number(den)||0,rate:positive(entry.bandwidth),size,
      file:{url,mime,headers,...(size?{size}:{}),...(width&&height?{width,height}:{})}}
  }
  const tracks=kind=>(Array.isArray(data.dash?.[kind])?data.dash[kind]:[])
    .map(t=>stream(t,kind+"/mp4")).filter(Boolean)
    .sort((a,b)=>b.pixels-a.pixels||b.fps-a.fps||b.rate-a.rate);
  const videos=tracks("video"),sounds=tracks("audio");
  const single=Array.isArray(data.durl)&&data.durl.length===1&&stream(data.durl[0],"video/mp4",true);
  const fallback=single&&single.size<=MAX&&single.file;
  for(const video of videos){
    if(fallback&&single.pixels>video.pixels)break;
    const audio=sounds.find(a=>video.size+a.size<=MAX_PAIR);
    if(audio)return {title,streams:[video.file,audio.file],...(fallback?{combined:fallback}:{})}
  }
  if(fallback)return {title,streams:[fallback]};
  throw Error(single||videos.length&&sounds.length?LIMIT:MISS)
}
export async function resolveBilibili(raw,signal){
  signal?.throwIfAborted();
  try{
    const info=await publicPlayer(page(raw),signal);
    signal?.throwIfAborted();
    return choose(info)
  }catch(e){
    signal?.throwIfAborted();
    if([INVALID,UNAVAILABLE,CHECK,MISS,LIMIT,PART,LATER].includes(e?.message))throw Error(e.message);
    throw Error(UNAVAILABLE)
  }
}
