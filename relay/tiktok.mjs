// Public TikTok video pages only. All session state is created for this single
// request. Keep the stream URL and headers on the server, never in the JSON UI.
const INVALID = "Colle le lien d’une vidéo TikTok publique.";
const BLOCKED = "TikTok ne donne pas accès à cette vidéo publique. Importe le fichier depuis ton appareil.";
const LATER = "TikTok ne répond pas pour le moment. Réessaie dans quelques minutes.";
const CHECK = "TikTok ne donne pas accès à la page depuis ce service. Réessaie plus tard ou dépose le fichier.";
const NO_FILE = "TikTok ne donne pas accès à un fichier vidéo compatible pour ce lien.";
const HTTP_DENIED="TikTok refuse la lecture de cette page par le service. Dépose la vidéo si tu la possèdes.";
const REDIRECT="TikTok redirige vers une autre page. Utilise le lien complet d’une vidéo publique.";
const NOT_READY="TikTok ne transmet pas les informations de cette vidéo au studio. Tu peux utiliser le fichier vidéo sur ton appareil.";
const NO_PAGE="TikTok n’a pas renvoyé la page vidéo au studio. Utilise le fichier vidéo si tu l’as déjà.";
const UNREADABLE="TikTok a renvoyé une page incomplète. Réessaie plus tard.";
const LIMIT = "Cette vidéo dépasse la limite de 1 Gio.";
const UA = "Hime/1.0 (+https://himehitmann.github.io/karaoke/)";

function https(value) {
  if (typeof value !== "string" || /[\x00-\x20\\\x7f]/.test(value)) return;
  let u;
  try { u = new URL(value) } catch { return }
  if (u.protocol === "https:" && !u.port && !u.username && !u.password) return u;
}

export function isTikTokMedia(value) {
  const u = https(value);
  return !!u && !u.hash &&
    /^v\d{1,3}(?:-[a-z0-9]+)*\.(?:(?:us\.)?tiktok\.com|tiktokcdn\.com|tiktokcdn-us\.com)$/.test(u.hostname) &&
    /^\/video\/tos\/[a-zA-Z0-9_.\/-]+$/.test(u.pathname);
}

function pageURL(value) {
  const u = https(value);
  if (!u || value.length > 4096) throw Error(INVALID);
  const {hostname, pathname} = u;
  if (/^(?:(?:www|m)\.)?tiktok\.com$/.test(hostname)) {
    const m = /^\/@[a-zA-Z0-9_.]{1,48}\/video\/(\d{10,24})\/?$/.exec(pathname);
    if (m) return {url:"https://www.tiktok.com" + pathname.replace(/\/$/,""), id:m[1]};
    if (/^\/t\/[\w-]{4,48}\/?$/.test(pathname)) return {url:"https://www.tiktok.com" + pathname};
  }
  if (/^v[mt]\.tiktok\.com$/.test(hostname) && /^\/[\w-]{4,48}\/?$/.test(pathname))
    return {url:u.origin + pathname};
  throw Error(INVALID);
}

const isPublicStatus=value=>value===0||value==="0";
async function metadata(body,expected) {
  let html = "", bytes = 0;
  const reader = body.getReader(), decoder = new TextDecoder();
  try {
    while (true) {
      const {value,done} = await reader.read();
      if (done) break;
      bytes += value.byteLength;
      if (bytes > 6 * 1024 ** 2) throw Error(UNREADABLE);
      html += decoder.decode(value,{stream:true});
    }
  } finally { await reader.cancel().catch(() => {}) }
  html += decoder.decode();
  // Multiple versions of TikTok's public page exist. When a format is
  // present it is authoritative. Never fall through an explicit refusal.
  const data = {};
  const tags=/<script\b[^>]*\bid\s*=\s*["'](__UNIVERSAL_DATA_FOR_REHYDRATION__|SIGI_STATE|__NEXT_DATA__)["'][^>]*>([\s\S]*?)<\/script>/gi;
  for (const [,id,json] of html.matchAll(tags)) data[id]??=json;
  if (data.__UNIVERSAL_DATA_FOR_REHYDRATION__) {
    const page=JSON.parse(data.__UNIVERSAL_DATA_FOR_REHYDRATION__)?.__DEFAULT_SCOPE__?.["webapp.video-detail"];
    if(!page||!isPublicStatus(page.statusCode))throw Error(NOT_READY);
    return page.itemInfo?.itemStruct;
  }
  if (data.SIGI_STATE){
    const state=JSON.parse(data.SIGI_STATE);
    if(state?.VideoPage?.statusCode!=null&&!isPublicStatus(state.VideoPage.statusCode))throw Error(NOT_READY);
    return state?.ItemModule?.[expected];
  }
  if (data.__NEXT_DATA__){
    const page=JSON.parse(data.__NEXT_DATA__)?.props?.pageProps;
    if(!page||!isPublicStatus(page.statusCode))throw Error(NOT_READY);
    return page.itemInfo?.itemStruct;
  }
  throw Error(CHECK);
}

// Only forward TikTok's anonymous media cookie to a TikTok media subdomain.
// Some Fetch implementations combine several Set-Cookie lines in a single header.
function chainCookie(headers) {
  const cookies = headers.getSetCookie?.() ?? (headers.get("set-cookie") || "").split(/,(?=\s*[\w-]+=)/);
  for (const raw of cookies) {
    const cookie = raw.trim().split(";",1)[0];
    if (/^tt_chain_token=[^\x00-\x20;,\x7f]{1,4096}$/.test(cookie) &&
        /;\s*domain=\.?tiktok\.com(?:;|$)/i.test(raw) && /;\s*path=\/(?:;|$)/i.test(raw))
      return cookie;
  }
}

async function publicItem(start, signal) {
  let page = start;
  for (let hop = 0; hop <= 3; hop++) {
    const request = () => fetch(page.url,{signal, credentials:"omit", cache:"no-store", redirect:"manual",
      headers:{Accept:"text/html", "User-Agent":UA}});
    // A single retry for transient server errors. Never retry a platform
    // restriction, login wall, invalid response or rate limit.
    let res;
    try{res=await request()}catch{signal?.throwIfAborted()}
    if(!res||[502,503,504].includes(res.status)){
      await res?.body?.cancel();
      await new Promise(resolve=>setTimeout(resolve,300));
      signal?.throwIfAborted();
      try{res=await request()}catch{throw Error(LATER)}
    }
    if(res.status===429||res.status>=500){
      await res.body?.cancel();
      throw Error(LATER)
    }
    const location = res.headers.get("location");
    if ([301,302,303,307,308].includes(res.status) && location) {
      await res.body?.cancel();
      let next;
      try{next=pageURL(new URL(location,page.url).href)}catch{throw Error(REDIRECT)}
      if (page.id && page.id !== next.id) throw Error(BLOCKED);
      page = next;
      continue;
    }
    if (!page.id || !res.ok || !res.body || !/^text\/html\b/i.test(res.headers.get("content-type") || "")) {
      await res.body?.cancel();
      throw Error(res.status===401||res.status===403?HTTP_DENIED:NO_PAGE);
    }
    const item = await metadata(res.body,page.id);
    if (item?.id !== page.id || !item.video || item.privateItem || item.secret || item.forFriend ||
        item.isProhibited || item.takeDown || item.isReviewing || item.imagePost ||
        item.item_control?.can_download === false || item.itemControl?.canDownload === false || item.video.isDRM)
      throw Error(BLOCKED);
    return {item,referer:page.url,cookie:chainCookie(res.headers)};
  }
  throw Error(REDIRECT);
}

const positive = n => Number.isSafeInteger(+n) && +n > 0 ? +n : 0;
function choices(v) {
  const results = [];
  function add(urls, width, height, size, bitrate, codec) {
    const url = urls.find(isTikTokMedia);
    if (!url) return;
    results.push({url, width:positive(width), height:positive(height), size:positive(size),
      rate:positive(bitrate), avc:/^(?:h264|avc)/i.test(codec)});
  }
  const list = data => Array.isArray(data?.UrlList) ? data.UrlList : [];
  add([v.playAddr,...list(v.PlayAddrStruct)],v.width,v.height,v.size || v.PlayAddrStruct?.DataSize,v.bitrate,v.codecType);
  if (Array.isArray(v.bitrateInfo)) for (const version of v.bitrateInfo) {
    const addr = version?.PlayAddr;
    if (!addr || version.isDRM) continue;
    add(list(addr),addr.Width,addr.Height,addr.DataSize,version.Bitrate,version.CodecType);
  }
  results.sort((a,b) => b.width*b.height - a.width*a.height || b.rate-a.rate || b.size-a.size);
  if (!results.length && isTikTokMedia(v.downloadAddr))
    add([v.downloadAddr],v.width,v.height,0,0,"");
  return results;
}

export async function resolveTikTok(urlString,signal) {
  const start = pageURL(urlString);
  let page;
  try { page = await publicItem(start,signal) }
  catch (error) {
    signal?.throwIfAborted();
    if([BLOCKED,LATER,CHECK,HTTP_DENIED,REDIRECT,NOT_READY,NO_PAGE,UNREADABLE].includes(error?.message))throw error;
    throw Error(UNREADABLE);
  }
  signal?.throwIfAborted();
  const {item,referer,cookie} = page;
  const variants = choices(item.video);
  const available = variants.filter(o => o.size <= 1024 ** 3);
  const best = available[0];
  if (!best) throw Error(variants.length ? LIMIT : NO_FILE);
  const title = Array.from(String(item.desc || "").replace(/[\x00-\x1f\x7f\u202a-\u202e\u2066-\u2069]/g," ").trim())
    .slice(0,120).join("") || "TikTok " + item.id;
  function stream({url,width,height,size}) {
    const headers = {"User-Agent":UA,Referer:referer};
    if (cookie && new URL(url).hostname.endsWith(".tiktok.com")) headers.Cookie = cookie;
    return {url,headers,mime:"video/mp4",...(size ? {size} : {}),...(width && height ? {width,height} : {})};
  }
  const avc = !best.avc && available.find(o => o.avc && o.url !== best.url);
  return {title,streams:[stream(best)],...(avc ? {combined:stream(avc)} : {})};
}
