/* Le build lie ce worker à un seul inventaire et à son périmètre d'installation. */
const RELEASE = "8dd29c850458e136b32515b71f189454071d03dd88ec0ca8c1b48783f07e05ae";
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
  return slot === 'a' || slot === 'b' ? slot : null;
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

async function readAsset(cache,url,file) {
  // A retry only reuses a complete, verified asset of this exact release.
  const part = await cache.match(url);
  if (part) {
    try { if (await verified(await part.arrayBuffer(),file)) return; } catch {}
  }
  let data;
  for (let attempt=0;attempt<3;attempt++) {
    try {
      // The HTTP cache may already hold large models from the studio or ZIP.
      const res = await fetch(url,{...netOptions,cache:attempt?'no-store':'default',signal:AbortSignal.timeout(90000)});
      if (res.status!==200 || res.redirected || res.type==='opaque') throw Error('HTTP '+res.status);
      data=await res.arrayBuffer();
      if (!await verified(data,file)) throw Error('empreinte incorrecte');
      break;
    } catch (error) {
      if (attempt===2) throw Error('Téléchargement de '+file.path+' impossible après 3 essais ('+error.message+').');
      await new Promise(resolve=>setTimeout(resolve,300*(attempt+1)));
    }
  }
  try { await cache.put(url,assetResponse(data,file.mime)); }
  catch (error) {
    if (error.name==='QuotaExceededError') throw Error('Espace insuffisant pour '+file.path+'. Libère de la place ou télécharge le ZIP.');
    throw Error('Stockage de '+file.path+' impossible ('+error.name+' · '+error.message+').');
  }
}

async function populate(report) {
  const before = await activeSlot();
  const next = before === 'a' ? 'b' : 'a';
  const name = FAMILY+next;
  // Never publish a partial set. Resume a first installation in the inactive slot.
  if (before) await caches.delete(name);
  const cache = await caches.open(name);
  try {
    const bytes = await (await download(MANIFEST)).arrayBuffer();
    const m = await parseManifest(bytes);
    const worker = await (await download(SCRIPT)).arrayBuffer();
    await validateWorker(worker,m.workerTemplate);
    let loaded = 0, count = 0;
    for (const f of m.files) {
      await readAsset(cache,urlFor(f.path),f);
      loaded += f.bytes;
      try { await report({count:++count,total:m.files.length,loaded,bytes:m.bytes}); } catch {}
    }
    await cache.put(SCRIPT,assetResponse(worker,'text/javascript'));
    await cache.put(MANIFEST,assetResponse(bytes,'application/json'));
    await (await caches.open(META)).put(MANIFEST,new Response(next));
  } catch (error) {
    if (before) await caches.delete(name);
    throw error;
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
  const m = await parseManifest(await entry.arrayBuffer());
  const keys = new Set((await cache.keys()).map(k => k.url));
  if (keys.size !== m.files.length+2 || !keys.has(SCRIPT) || !m.files.every(f => keys.has(urlFor(f.path)))) {
    throw Error('Le cache est incomplet.');
  }
  if (deep) {
    await validateWorker(await (await cache.match(SCRIPT)).arrayBuffer(),m.workerTemplate);
    let loaded = 0, count = 0;
    for (const f of m.files) {
      const res = await cache.match(urlFor(f.path));
      const data = await res.arrayBuffer();
      if (data.byteLength !== f.bytes || await digest(data) !== f.sha256) throw Error('Empreinte incorrecte : '+f.path);
      loaded += f.bytes;
      await report({count:++count,total:m.files.length,loaded,bytes:m.bytes});
    }
  }
  return {state:'ready',release:RELEASE,total:m.files.length,bytes:m.bytes};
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
  if (!response) {
    // Permit recovery online even if storage eviction removed the studio shell.
    // Avoid mixing a different release into an otherwise usable cached project.
    if (!await caches.match(new URL('index.html',ROOT).href,{cacheName:FAMILY+slot})) return fetch(request);
    return new Response(null,{status:404});
  }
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
  if (!['GET','HEAD'].includes(req.method)) {
    event.respondWith(new Response(null,{status:405,headers:{Allow:'GET, HEAD'}})); return;
  }
  event.respondWith(cached(req,url));
});
