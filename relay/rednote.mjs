// Public RedNote share pages. No platform account or private API, never
// evaluate inline code and never derive a media URL from a storage key.
const BAD = "RedNote attend le lien public d’une vidéo ou un lien xhslink.";
const LOGIN = "RedNote demande une connexion ou limite l’accès à cette vidéo. Utilise ton fichier si tu le possèdes.";
const REFUSED = "RedNote n’autorise pas l’accès à cette vidéo.";
const UNAVAILABLE = "RedNote ne fournit pas de vidéo publique lisible pour ce lien.";
const LATER = "RedNote ne répond pas pour le moment. Réessaie plus tard.";
const LARGE = "RedNote propose une vidéo de plus de 1 Gio. Importe le fichier depuis ton appareil.";
const UA = "Hime/1.0 (+https://himehitmann.github.io/karaoke/)";
const pageHost = /^(?:(?:www|m)\.)?(?:xiaohongshu|rednote)\.com$/;

function https(raw,max=4096){
  if(typeof raw!=="string"||raw.length>max||!/^https:\/\//i.test(raw)||/[\s\\\x00-\x1f\x7f]/.test(raw))return;
  let u;
  try{u=new URL(raw)}catch{return}
  if(!u.username&&!u.password&&!u.port)return u
}
function page(raw){
  const u=https(raw);
  if(!u)throw Error(BAD);
  const path=u.pathname.replace(/\/$/,"");
  if(/^(?:www\.)?xhslink\.(?:com|cn)$/.test(u.hostname)&&/^\/(?:[A-Za-z]\/)?[\w-]{4,64}$/.test(path))
    return {url:u.origin+path};
  const match=/^\/(?:explore|discovery\/item|user\/profile\/[a-f0-9]{24})\/([a-f0-9]{24})$/i.exec(path);
  if(!pageHost.test(u.hostname)||!match)throw Error(BAD);
  const url=new URL(u.origin+path);
  for(const name of ["xsec_token","xsec_source"]){
    const values=u.searchParams.getAll(name);
    if(values.length>1||values[0]?.length>1024)throw Error(BAD);
    if(values[0])url.searchParams.set(name,values[0])
  }
  return {id:match[1].toLowerCase(),url:url.href,origin:u.origin}
}
export const normalizeRedNote=raw=>page(raw).url;

export function isRedNoteMedia(raw){
  const u=https(raw,16384);
  return !!u&&!u.hash&&/^sns-video(?:-[a-z0-9]{1,16})?\.xhscdn\.com$/.test(u.hostname)&&
    /^\/(?:stream|pre_post|transcode)\/(?:[a-zA-Z0-9_-]+\/)*[a-zA-Z0-9_-]+(?:\.mp4)?$/.test(u.pathname)
}

async function readHTML(body){
  const reader=body.getReader(),decoder=new TextDecoder();
  let total=0,html="";
  try{
    while(true){
      const {value,done}=await reader.read();
      if(done)return html+decoder.decode();
      total+=value.byteLength;
      if(total>6*1024**2)throw Error(UNAVAILABLE);
      html+=decoder.decode(value,{stream:true})
    }
  }finally{await reader.cancel().catch(()=>{})}
}

// Some pages serialize missing fields as the literal undefined. Replace
// bare values only, so descriptions containing the word remain intact.
function initialState(html){
  const start=/<script\b[^>]*>\s*window\.__INITIAL_STATE__\s*=\s*(?=\{)/i.exec(html);
  if(!start)throw Error(UNAVAILABLE);
  const tail=html.slice(start.index+start[0].length), end=tail.search(/<\/script\s*>/i);
  if(end<0)throw Error(UNAVAILABLE);
  const json=tail.slice(0,end).trim().replace(/;$/,"");
  let quote=false,offset=0;
  const parts=[];
  for(let i=0;i<json.length;i++){
    if(quote&&json[i]==="\\"){i++;continue}
    if(json[i]==='"')quote=!quote;
    else if(!quote&&json.startsWith("undefined",i)){
      parts.push(json.slice(offset,i),"null");
      offset=i+9;i+=8;
    }
  }
  parts.push(json.slice(offset));
  try{return JSON.parse(parts.join(""))}catch{throw Error(UNAVAILABLE)}
}

function restricted(x){
  return x?.isPrivate||x?.private||x?.isDeleted||x?.isBlocked||x?.isPaid||x?.isLive||
    x?.needLogin||x?.loginRequired||x?.disableDownload||x?.downloadDisabled||
    x?.canDownload===false||x?.allowDownload===false||x?.isDrm||x?.isDRM||x?.drm||x?.encrypted
}
function publicNote(state,id){
  const desktop=state?.note, mobile=state?.noteData;
  if(restricted(state)||restricted(desktop)||restricted(mobile))throw Error(REFUSED);
  if(desktop?.firstNoteId&&desktop.firstNoteId!==id)throw Error(REFUSED);
  const entry=desktop?.noteDetailMap?desktop.noteDetailMap[id]:mobile?.data;
  const note=desktop?.noteDetailMap?entry?.note:entry?.noteData;
  if(!note||note.noteId!==id||note.type!=="video")throw Error(UNAVAILABLE);
  if(restricted(entry)||restricted(note)||restricted(note.video)||restricted(note.video?.media)||
     note.shareInfo?.unShare||note.shareInfo?.disableDownload||note.shareInfo?.canDownload===false)
    throw Error(REFUSED);
  return note
}

async function load(start,signal){
  let current=start;
  for(let hop=0;hop<=4;hop++){
    signal?.throwIfAborted();
    const r=await fetch(current.url,{signal,credentials:"omit",redirect:"manual",cache:"no-store",
      headers:{Accept:"text/html","User-Agent":UA}});
    const location=r.headers.get("location");
    if([301,302,303,307,308].includes(r.status)&&location){
      await r.body?.cancel();
      let next;
      try{
        const dst=new URL(location,current.url);
        if(pageHost.test(dst.hostname)&&/^\/(?:website-login|login|passport)(?:\/|$)/.test(dst.pathname))throw Error(LOGIN);
        next=page(dst.href)
      }catch(e){throw Error(e.message===LOGIN?LOGIN:REFUSED)}
      if(current.id&&next.id!==current.id)throw Error(REFUSED);
      current=next;
      continue
    }
    if(!current.id||!r.ok||!r.body||!/^text\/html\b/i.test(r.headers.get("content-type")||"")){
      await r.body?.cancel();
      if(r.status===401||r.status===403)throw Error(LOGIN);
      if(r.status===429||r.status>=500)throw Error(LATER);
      throw Error(UNAVAILABLE)
    }
    const note=publicNote(initialState(await readHTML(r.body)),current.id);
    return {note,origin:current.origin}
  }
  throw Error(UNAVAILABLE)
}

const positive=n=>Number.isSafeInteger(+n)&&+n>0?+n:0;
export async function resolveRedNote(raw,signal){
  const start=page(raw);
  let result;
  try{result=await load(start,signal)}
  catch(e){
    signal?.throwIfAborted();
    if([LOGIN,REFUSED,UNAVAILABLE,LATER].includes(e?.message))throw e;
    throw Error(LATER)
  }
  signal?.throwIfAborted();
  const {note,origin}=result, choices=[];
  const media=note.video?.media;
  const tracks=media?.stream;
  for(const codec of ["h264","h265","av1"]){
    if(!Array.isArray(tracks?.[codec]))continue;
    for(const v of tracks[codec]){
      if(!v||restricted(v)||v.hasAudio===false||v.audioChannels===0||
          (v.format&&!/^(?:mp4|video\/mp4)$/i.test(v.format)))continue;
      const urls=[v.masterUrl,...(Array.isArray(v.backupUrls)?v.backupUrls:[])];
      // RedNote also publishes legacy HTTP media links. Upgrade to TLS
      // before validation, and never retry over HTTP.
      const url=urls.filter(x=>typeof x==="string").map(x=>x.replace(/^http:\/\//i,"https://")).find(isRedNoteMedia);
      if(!url)continue;
      choices.push({url,codec,width:positive(v.width),height:positive(v.height),
        size:positive(v.size)||positive(v.sizeBytes),fps:positive(v.fps),rate:positive(v.videoBitrate)||positive(v.avgBitrate)})
    }
  }
  choices.sort((a,b)=>b.width*b.height-a.width*a.height||b.fps-a.fps||b.rate-a.rate||b.size-a.size);
  const usable=choices.filter(v=>v.size<=1024**3),best=usable[0];
  if(!best)throw Error(choices.length?LARGE:UNAVAILABLE);
  const variant=best.codec!=="h264"&&usable.find(v=>v.codec==="h264"&&v.url!==best.url);
  const title=Array.from(String(note.title||note.desc||"").replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g," ").trim()).slice(0,120).join("")||"RedNote "+note.noteId;
  const stream=({url,size,width,height})=>({url,mime:"video/mp4",headers:{Referer:origin+"/","User-Agent":UA},
    ...(size?{size}:{}),...(width&&height?{width,height}:{})});
  return {title,streams:[stream(best)],...(variant?{combined:stream(variant)}:{})}
}
