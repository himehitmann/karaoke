/* Le build lie ce worker à un seul inventaire et à son périmètre d'installation. */
const RELEASE = "6eaaea4aef723cb975c1fbbf7e5008d0364d58a284322388fd3a5e69f9307108";
const ROOT = new URL(self.registration.scope);
const PREFIX = 'hime-assets|' + encodeURIComponent(ROOT.href) + '|';
const FAMILY = PREFIX + RELEASE + '|';
const META = FAMILY + 'meta';
const MANIFEST = new URL('offline-assets.json', ROOT).href;
const SCRIPT = new URL('sw.js', ROOT).href;
const urlFor = name => new URL(name.split('/').map(encodeURIComponent).join('/'), ROOT).href;
const netOptions = {cache:'no-store', credentials:'omit', redirect:'error'};
let job;

async function digest(bytes) {
  const value = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
  return Array.from(value, byte => byte.toString(16).padStart(2,'0')).join('');
}

async function parseManifest(bytes) {
  if (await digest(bytes) !== RELEASE) throw Error('Empreinte du manifeste incorrecte.');
  const m = JSON.parse(new TextDecoder().decode(bytes));
  if (m.format !== 1 || !Array.isArray(m.files) || !m.files.length) throw Error('Inventaire invalide.');
  const names = new Set();
  for (const f of m.files) {
    if (typeof f.path !== 'string' || f.path.split('/').some(s => !s || s.startsWith('.') || /[\\:#?%]/.test(s))
        || ['sw.js','offline-assets.json'].includes(f.path) || names.has(f.path)
        || !Number.isSafeInteger(f.bytes) || f.bytes < 0 || !/^[0-9a-f]{64}$/.test(f.sha256)) throw Error('Entrée invalide.');
    names.add(f.path);
  }
  if (!names.has('index.html') || m.bytes !== m.files.reduce((n,f) => n+f.bytes,0)) throw Error('Inventaire incomplet.');
  return m;
}

async function validateWorker(bytes, expected) {
  const text = new TextDecoder().decode(bytes);
  const line = 'const RELEASE = "' + RELEASE + '";';
  const original = 'const RELEASE = "__MANIFEST_' + 'SHA256__";';
  if (!text.includes(line) || await digest(new TextEncoder().encode(text.replace(line,original))) !== expected) {
    throw Error('Le script de service et le manifeste divergent.');
  }
}

async function download(url) {
  const r = await fetch(url,netOptions);
  if (r.status !== 200 || r.redirected || r.type === 'opaque') throw Error('Ressource indisponible : '+new URL(url).pathname);
  return r;
}

function assetResponse(bytes, mime) {
  return new Response(bytes,{headers:{
    'Content-Type':mime, 'Content-Length':String(bytes.byteLength), 'Accept-Ranges':'bytes',
    'X-Content-Type-Options':'nosniff', 'X-Robots-Tag':'noindex, nofollow', 'Cache-Control':'no-store'
  }});
}

async function activeSlot() {
  const pointer = await caches.match(MANIFEST, {cacheName:META});
  const slot = pointer && await pointer.text();
  return slot === 'a' || slot === 'b' || isLight(slot) ? slot : null;
}

async function notify(progress) {
  const pages = await self.clients.matchAll({type:'window', includeUncontrolled:true});
  for (const page of pages) if (page.url.startsWith(ROOT.href)) {
    try { page.postMessage({type:'HIME_PROGRESS', scope:ROOT.href, ...progress}); } catch {}
  }
}

async function verified(bytes, file) {
  return bytes.byteLength === file.bytes && await digest(bytes) === file.sha256;
}

// En dernier recours, compresser seulement les sources du studio dans le cache.
// Le navigateur reçoit les octets d’origine, y compris pour les plages HTTP.
async function packedResponse(data,file,pack) {
  if (pack && data.byteLength>8192 && typeof CompressionStream==='function' && typeof DecompressionStream==='function') {
    const compressed=await new Response(new Response(data).body.pipeThrough(new CompressionStream('gzip'))).arrayBuffer();
    if (compressed.byteLength<data.byteLength) {
      const res=assetResponse(compressed,file.mime);
      res.headers.set('X-Hime-Gzip',String(data.byteLength));
      return res;
    }
  }
  return assetResponse(data,file.mime);
}
function unpack(res) {
  const size=res?.headers.get('X-Hime-Gzip');
  if (!size) return res;
  const headers=new Headers(res.headers);
  headers.delete('X-Hime-Gzip');
  headers.set('Content-Length',size);
  return new Response(res.body.pipeThrough(new DecompressionStream('gzip')),{headers});
}

async function readAsset(cache,url,file,pack,source) {
  // A retry only reuses a complete, verified asset of this exact release.
  const part = await cache.match(url);
  if (part) {
    try { if (await verified(await unpack(part).arrayBuffer(),file)) return; } catch {}
  }
  let data;
  // A previous installation can supply unchanged bytes. Always verify them
  // against the NEW manifest, even when the path and size are unchanged.
  if (source) {
    try {
      const saved=await source.match(url);
      if (saved) {
        const bytes=await unpack(saved).arrayBuffer();
        if (await verified(bytes,file)) data=bytes;
      }
    } catch {} // Evicted or unreadable cache entry. Fetch the asset instead.
  }
  for (let attempt=0;!data && attempt<3;attempt++) {
    try {
      // The HTTP cache may already hold large models from the studio or ZIP.
      const res = await fetch(url,{...netOptions,cache:attempt?'no-store':'default',signal:AbortSignal.timeout(90000)});
      if (res.status!==200 || res.redirected || res.type==='opaque') throw Error('HTTP '+res.status);
      const bytes=await res.arrayBuffer();
      if (!await verified(bytes,file)) throw Error('empreinte incorrecte');
      data=bytes;
    } catch (error) {
      if (attempt===2 || self.navigator?.onLine===false || error.name==='TimeoutError') {
        throw Object.assign(Error('Téléchargement de '+file.path+' impossible ('+error.message+').'),{assetUnavailable:true});
      }
      await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
    }
  }
  try { await cache.put(url,await packedResponse(data,file,pack)); }
  catch (error) {
    if (error.name==='QuotaExceededError') throw error;
    throw Error('Stockage de '+file.path+' impossible ('+error.name+' · '+error.message+').');
  }
}

const modelFile=path=>path.startsWith('recognition/')||path.startsWith('voice-model/');
const isLight=slot=>slot==='compact'||slot==='core';
// Use the same selection when installing a smaller pack and fetching its omitted assets.
function deferredAsset(path,slot) {
  return modelFile(path) || (path.startsWith('exemples/') && path.endsWith('.mp4'))
    || (slot==='core' && (path==='Hime-Lyrics-Studio.html' || path.startsWith('exemples/') && !path.endsWith('.webp')));
}
const priority=f=>deferredAsset(f.path,'compact')?2:deferredAsset(f.path,'core')?1:0;
function contentFor(m,slot) {
  if (!isLight(slot)) return m;
  const files=m.files.filter(f=>!deferredAsset(f.path,slot));
  return {...m,files,bytes:files.reduce((sum,f)=>sum+f.bytes,0)};
}

async function clearAbandoned() {
  // A worker that never activated may have staged files but no pointer.
  // Never touch the active set, project databases or another application's cache.
  let previousFull=false,previousName;
  for (const name of await caches.keys()) {
    if (!name.startsWith(PREFIX)||name.startsWith(FAMILY)) continue;
    const suffix=name.slice(PREFIX.length);
    if (!/^[0-9a-f]{64}\|(a|b|compact|core)$/.test(suffix)) continue;
    const meta=name.slice(0,name.lastIndexOf('|')+1)+'meta';
    const pointer=await caches.match(MANIFEST,{cacheName:meta});
    if (!pointer) await caches.delete(name);
    else if (await pointer.text()===suffix.split('|')[1]) {
      const full=/\|(a|b)$/.test(suffix);
      if (full || !previousName) previousName=name;
      if (full) previousFull=true;
    }
  }
  return {previousFull,previousName};
}

// Group small assets to hide network latency. Never overlap large models,
// or start optional files before the entire lower tier has been verified.
function* batches(files) {
  let group=[],bytes=0;
  for (const file of [...files].sort((a,b)=>priority(a)-priority(b))) {
    if (group.length && (group.length===4 || bytes+file.bytes>2*1024*1024 ||
                         priority(file)!==priority(group[0]))) {
      yield group;
      group=[];bytes=0;
    }
    group.push(file);
    bytes+=file.bytes;
  }
  if (group.length) yield group;
}

async function populate(report) {
  const before=await activeSlot();
  const {previousFull,previousName}=await clearAbandoned();
  let previous;
  if (!before && previousName) {
    try { previous=await caches.open(previousName); } catch {}
  }
  const next=before==='a'?'b':'a';
  const bytes=await (await download(MANIFEST)).arrayBuffer();
  const m=await parseManifest(bytes);
  const worker=await (await download(SCRIPT)).arrayBuffer();
  await validateWorker(worker,m.workerTemplate);
  async function stage(slot,source) {
    const name=FAMILY+slot;
    if (before) await caches.delete(name);
    const cache=await caches.open(name),set=contentFor(m,slot);
    let loaded=0,count=0;
    try {
      for (const group of batches(set.files)) {
        // Drain all writes before a rollback, cleanup or smaller installation.
        const results=await Promise.allSettled(group.map(async f=>{
          await readAsset(cache,urlFor(f.path),f,slot==='core',source);
          loaded+=f.bytes;
          try { await report({count:++count,total:set.files.length,loaded,bytes:set.bytes}); } catch {}
        }));
        const failures=results.filter(r=>r.status==='rejected').map(r=>r.reason);
        if (!failures.length) continue;
        const tier=priority(group[0]);
        const error=failures.find(e=>!e.assetUnavailable) || failures[0];
        if (!error.assetUnavailable || before || previousFull || !tier) throw error;
        try { await stage(tier===2?'compact':'core',cache); }
        finally { await caches.delete(name); }
        return;
      }
      await cache.put(SCRIPT,assetResponse(worker,'text/javascript'));
      await cache.put(MANIFEST,assetResponse(bytes,'application/json'));
      await (await caches.open(META)).put(MANIFEST,new Response(slot));
    } catch (error) {
      // A network interruption can resume. A quota error must free space now.
      if (before||error.name==='QuotaExceededError') await caches.delete(name);
      throw error;
    }
  }
  let estimate;
  try { estimate=await self.navigator?.storage?.estimate(); } catch {}
  const low=estimate && estimate.quota-estimate.usage<m.bytes+16*1048576;
  try {
    if (low) {
      await caches.delete(FAMILY+next);
      throw Object.assign(Error('Espace insuffisant'),{name:'QuotaExceededError'});
    }
    await stage(next,isLight(before)?await caches.open(FAMILY+before):previous);
  } catch (error) {
    if (error.name!=='QuotaExceededError') throw error;
    // Do not replace a working installation by a smaller one on update.
    if (before||previousFull) throw Error('Espace insuffisant pour le pack complet. La version installée est conservée. Libère de la place ou utilise le ZIP.');
    try { await stage('compact',previous); }
    catch (e) {
      if (e.name!=='QuotaExceededError') throw e;
      try { await stage('core',previous); }
      catch (last) {
        if (last.name!=='QuotaExceededError') throw last;
        throw Error('Espace insuffisant même pour le studio seul. Les installations précédentes sont conservées. Libère de la place ou télécharge le ZIP.');
      }
    }
  }
  if (before) await caches.delete(FAMILY+before);
}

function installSet(report = notify) {
  if (!job) job = populate(report).finally(() => { job = undefined; });
  return job;
}

async function status(deep, report) {
  const slot = await activeSlot();
  if (!slot) return {state:'missing',release:RELEASE};
  const cache = await caches.open(FAMILY+slot);
  const entry = await cache.match(MANIFEST);
  if (!entry) throw Error('Manifeste absent du cache.');
  const m = contentFor(await parseManifest(await entry.arrayBuffer()),slot);
  const keys = new Set((await cache.keys()).map(k => k.url));
  if (keys.size !== m.files.length+2 || !keys.has(SCRIPT) || !m.files.every(f => keys.has(urlFor(f.path)))) {
    throw Error('Le cache est incomplet.');
  }
  if (deep) {
    await validateWorker(await (await cache.match(SCRIPT)).arrayBuffer(),m.workerTemplate);
    let loaded = 0, count = 0;
    for (const f of m.files) {
      const res = unpack(await cache.match(urlFor(f.path)));
      const data = await res.arrayBuffer();
      if (data.byteLength !== f.bytes || await digest(data) !== f.sha256) throw Error('Empreinte incorrecte : '+f.path);
      loaded += f.bytes;
      await report({count:++count,total:m.files.length,loaded,bytes:m.bytes});
    }
  }
  return {state:'ready',release:RELEASE,total:m.files.length,bytes:m.bytes,...(isLight(slot)?{compact:true}:{}),...(slot==='core'?{core:true}:{})};
}

self.addEventListener('install', event => {
  event.waitUntil(installSet().catch(async error=>{
    try { await notify({failure:error.message||String(error)}); } catch {}
    throw error;
  }));
});
self.addEventListener('activate', event => event.waitUntil((async () => {
  // Le cycle standard attend la fermeture des anciens onglets avant cette étape.
  for (const name of await caches.keys()) if (name.startsWith(PREFIX) && !name.startsWith(FAMILY)) await caches.delete(name);
  await self.clients.claim();
})()));

self.addEventListener('message', event => {
  const op = event.data && event.data.type;
  const port = event.ports[0];
  if (!port || !['HIME_STATUS','HIME_VERIFY','HIME_REPAIR'].includes(op)) return;
  event.waitUntil((async () => {
    const progress = p => port.postMessage({progress:p});
    try {
      if (op === 'HIME_REPAIR') await installSet(progress);
      port.postMessage({result:await status(op === 'HIME_VERIFY',progress)});
    } catch (error) { port.postMessage({error:String(error.message || error)}); }
  })());
});

function rangeBody(stream, start, end) {
  const reader = stream.getReader();
  let pos = 0;
  return new ReadableStream({
    async pull(controller) {
      try {
        while (pos <= end) {
          const {value,done} = await reader.read();
          if (done) throw Error('Flux incomplet.');
          const offset = pos;
          pos += value.byteLength;
          if (pos <= start) continue;
          controller.enqueue(value.subarray(Math.max(0,start-offset), Math.min(value.byteLength,end-offset+1)));
          if (pos > end) { controller.close(); await reader.cancel(); }
          return;
        }
      } catch (e) { controller.error(e); }
    },
    cancel: reason => reader.cancel(reason)
  });
}

async function cached(request, url) {
  url.search = ''; url.hash = '';
  if (url.href === ROOT.href) url = new URL('index.html',ROOT);
  let slot = await activeSlot();
  if (!slot) return fetch(request);
  let response = await caches.match(url,{cacheName:FAMILY+slot});
  if (!response) {
    const current = await activeSlot();
    if (current && current !== slot) response = await caches.match(url,{cacheName:FAMILY+current});
  }
  if (!response && isLight(slot)) {
    // When connected, retrieve only the pinned public assets, never user media.
    const path=url.pathname.slice(ROOT.pathname.length);
    if (deferredAsset(path,slot)) {
      const inventory=await caches.match(MANIFEST,{cacheName:FAMILY+slot});
      const m=inventory&&await parseManifest(await inventory.arrayBuffer());
      const file=m?.files.find(f=>f.path===path);
      if (file) {
        try {
          const data=await (await download(url.href)).arrayBuffer();
          if (await verified(data,file)) response=assetResponse(data,file.mime);
        } catch {}
        if (!response) return new Response(null,{status:503});
      }
    }
  }
  if (!response) {
    // Permit recovery online even if storage eviction removed the studio shell.
    // Avoid mixing a different release into an otherwise usable cached project.
    if (!await caches.match(new URL('index.html',ROOT).href,{cacheName:FAMILY+slot})) return fetch(request);
    return new Response(null,{status:404});
  }
  response=unpack(response);
  const headers = new Headers(response.headers);
  if (request.method === 'HEAD') return new Response(null,{headers});
  const value = request.headers.get('Range');
  if (value === null) return response;
  const n = Number(headers.get('Content-Length'));
  const match = /^bytes=([0-9]{0,18})-([0-9]{0,18})$/i.exec(value);
  let lo = n, hi = n-1;
  if (match && (match[1] || match[2])) {
    lo = match[1] ? Number(match[1]) : Math.max(0,n-Number(match[2]));
    if (match[1] && match[2]) hi = Math.min(hi,Number(match[2]));
  }
  if (lo > hi) return new Response(null,{status:416,headers:{'Content-Range':'bytes */'+n,'Content-Length':'0'}});
  headers.set('Content-Range','bytes '+lo+'-'+hi+'/'+n);
  headers.set('Content-Length',String(hi-lo+1));
  return new Response(rangeBody(response.body,lo,hi),{status:206,headers});
}

self.addEventListener('fetch', event => {
  const req = event.request, url = new URL(req.url);
  if (!['http:','https:'].includes(url.protocol)) return;
  // A remote request is never placed in the local cache. The application
  // enables online features only after an explicit choice in this tab.
  if (url.origin !== ROOT.origin || !url.pathname.startsWith(ROOT.pathname)) return;
  // Only the optional loopback service handles its own endpoints and models.
  if (ROOT.hostname==='127.0.0.1' && /^\/(voice-api|speech-model)\//.test(url.pathname)) return;
  if (!['GET','HEAD'].includes(req.method)) {
    event.respondWith(new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})); return;
  }
  event.respondWith(cached(req,url));
});
