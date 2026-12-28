/* Only URLs already supplied in the public player response. No user cookies,
   player code execution, token generation, private API or third-party service. */
const MAX_BYTES = 1024 ** 3;
const MAX_PAIR = MAX_BYTES - 4 * 1024 ** 2;
const BAD_LINK = "Colle le lien HTTPS d’une vidéo publique YouTube.";
const BLOCKED = "YouTube ne donne pas accès à cette vidéo publique. Importe le fichier original.";
const NO_STREAM = "YouTube ne propose pas de fichier direct avec son pour cette vidéo. Importe le fichier original.";
const LIMIT = "Cette vidéo dépasse la limite de 1 Gio. Importe le fichier original.";
const FALLBACK = "YouTube ne répond pas. Réessaie dans un instant.";

function https(raw, limit) {
  if (typeof raw !== "string" || raw.length > limit || /[\s\\\x00-\x1f\x7f]/.test(raw)) return;
  let u;
  try { u = new URL(raw) } catch { return }
  if (u.protocol === "https:" && !u.username && !u.password && !u.port) return u;
}

function videoId(raw) {
  const u = https(raw, 4096);
  let id;
  if (u && /^(?:www\.)?youtu\.be$/.test(u.hostname)) {
    id = /^\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
  } else if (u && /^(?:(?:www|m|music)\.)?youtube\.com$/.test(u.hostname)) {
    if (/^\/watch\/?$/.test(u.pathname) && u.searchParams.getAll("v").length === 1)
      id = u.searchParams.get("v");
    else id = /^\/(?:shorts|embed|live)\/([\w-]{11})\/?$/.exec(u.pathname)?.[1];
  }
  if (!id || !/^[\w-]{11}$/.test(id)) throw Error(BAD_LINK);
  return id;
}

export function isYouTubeMedia(raw) {
  const u = https(raw, 16384);
  return !!u && /^[a-z0-9][a-z0-9-]{0,62}\.googlevideo\.com$/.test(u.hostname)
    && u.pathname === "/videoplayback" && !u.hash;
}

// Parse a single JSON object, never evaluate inline JavaScript. Braces and
// escaped quotes inside the description must not terminate the object.
function player(html) {
  const marker = /(?:\bytInitialPlayerResponse|window\[["']ytInitialPlayerResponse["']\])\s*=\s*(?=\{)/.exec(html);
  if (!marker) return;
  const start = marker.index + marker[0].length;
  let quoted = false, depth = 0;
  for (let i = start; i < html.length; i++) {
    const c = html[i];
    if (quoted && c === "\\") { i++; continue }
    if (c === '"') quoted = !quoted;
    else if (!quoted && c === "{") depth++;
    else if (!quoted && c === "}" && --depth === 0) {
      try { return JSON.parse(html.slice(start, i + 1)) } catch { return }
    }
  }
}

async function publicPlayer(id, signal) {
  const res = await fetch("https://www.youtube.com/watch?v=" + id, {
    signal, redirect: "manual", credentials: "omit", cache: "no-store",
    headers: {Accept: "text/html"}
  });
  if (!res.ok || !res.body || !/^text\/html\b/i.test(res.headers.get("content-type") || "")) {
    await res.body?.cancel();
    return;
  }
  const reader = res.body.getReader(), decoder = new TextDecoder();
  let total = 0, html = "", next = 256 * 1024;
  try {
    while (true) {
      const {value, done} = await reader.read();
      if (done) return player(html + decoder.decode());
      total += value.byteLength;
      if (total > 8 * 1024 ** 2) return;
      html += decoder.decode(value, {stream: true});
      if (total >= next) {
        const value = player(html);
        if (value) return value;
        next *= 2;
      }
    }
  } finally { await reader.cancel().catch(() => {}) }
}

function positive(n) {
  return Number.isSafeInteger(+n) && +n > 0 ? +n : 0;
}
function direct(f) {
  if (!f || f.signatureCipher || f.cipher || f.drmFamilies?.length || f.licenseInfos?.length ||
      f.isDrc || f.isSabr || f.type === "FORMAT_STREAM_TYPE_OTF" || f.targetDurationSec ||
      !isYouTubeMedia(f.url)) return false;
  const params = new URL(f.url).searchParams;
  const expiry = positive(params.get("expire"));
  return !params.has("s") && !params.has("range") && (!expiry || expiry > Date.now() / 1000 + 5);
}

const mime = f => String(f.mimeType || "").split(";")[0].trim().toLowerCase();
const size = f => positive(f.contentLength) || positive(new URL(f.url).searchParams.get("clen"));
const pixels = f => positive(f.width) * positive(f.height);
const rate = f => positive(f.bitrate) || positive(f.averageBitrate);
const compare = (a, b) => pixels(b) - pixels(a) || positive(b.fps) - positive(a.fps) || rate(b) - rate(a);
function stream(f) {
  const length = size(f);
  return {url:f.url, mime:mime(f), ...(length ? {size:length} : {}),
    ...(pixels(f) ? {width:+f.width, height:+f.height} : {})};
}

export async function resolveYouTube(urlString, signal) {
  const id = videoId(urlString);
  let p;
  try { p = await publicPlayer(id, signal) }
  catch {
    signal?.throwIfAborted();
    throw Error(FALLBACK);
  }
  signal?.throwIfAborted();
  if(p?.playabilityStatus?.status==="LOGIN_REQUIRED")
    throw Error("YouTube demande une connexion pour cette vidéo. Hime n’utilise pas ton compte. Dépose le fichier si tu le possèdes.");
  const details = p?.videoDetails, data = p?.streamingData;
  if (p?.playabilityStatus?.status !== "OK" || details?.videoId !== id ||
      details.isPrivate || details.isUnpluggedCorpus || p?.microformat?.playerMicroformatRenderer?.isUnlisted ||
      data?.licenseInfos?.length) throw Error(BLOCKED);
  if (details.isLive || details.isUpcoming || p?.microformat?.playerMicroformatRenderer?.liveBroadcastDetails?.isLiveNow)
    throw Error("Les directs en cours ne sont pas pris en charge.");
  const title = String(details.title || "YouTube").replace(/[\x00-\x1f\x7f]/g," ").trim().slice(0,120) || "YouTube";
  const list = arr => Array.isArray(arr) ? arr.filter(direct) : [];
  // The 'formats' collection is muxed. Adaptive formats must always be paired.
  const combined = list(data?.formats).filter(f => pixels(f) && ["video/mp4","video/webm"].includes(mime(f))).sort(compare);
  const single = combined.find(f => size(f) <= MAX_BYTES);
  const adaptive = list(data?.adaptiveFormats);
  const videos = adaptive.filter(f => pixels(f) && mime(f) === "video/mp4").sort(compare);
  const audio = adaptive.filter(f => mime(f) === "audio/mp4" && f.audioTrack?.audioIsDefault !== false)
    .sort((a,b) => rate(b) - rate(a));
  for (const v of videos) {
    if (single && compare(v,single) >= 0) break;
    const a = audio.find(a => size(v) + size(a) <= MAX_PAIR);
    if (a) return {title, streams:[stream(v),stream(a)], ...(single ? {combined:stream(single)} : {})};
  }
  if (single) return {title, streams:[stream(single)]};
  throw Error(combined.length || (videos.length && audio.length) ? LIMIT : NO_STREAM);
}
