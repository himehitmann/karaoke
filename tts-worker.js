/* One request at a time. Only public, pinned dependencies ever leave this worker.
   The caller can terminate a long ONNX run without blocking the editor. */
"use strict";
const base = new URL("./", self.location.href);
const cacheName = "hime-speech|" + base.href;
const voices = {ff_siwis:"fr", af_heart:"en-us", am_michael:"en-us", bf_emma:"en-gb-x-rp",
  ef_dora:"es", em_alex:"es", if_sara:"it", im_nicola:"it", pf_dora:"pt-br", pm_alex:"pt-br"};
let manifest, runtime, session, vocab, engine, cache, persistent = true;
const styles = new Map();
const notify = status => postMessage({status});
async function valid(buffer, entry) {
  if (buffer.byteLength !== entry.bytes) return false;
  const bytes = new Uint8Array(await crypto.subtle.digest("SHA-256", buffer));
  return Array.from(bytes, b=>b.toString(16).padStart(2,"0")).join("") === entry.sha256;
}
async function load(name, local) {
  const entry = manifest[name];
  if (!entry || !entry.sha256) throw Error("Fichier vocal inconnu.");
  const key = new URL("speech-cache/"+entry.sha256, base).href;
  const found = await cache?.match(key);
  if (found) {
    const bytes = await found.arrayBuffer();
    if (await valid(bytes, entry)) return bytes;
    await cache.delete(key);
  }
  if (local==="cache") throw Error("Fichier absent du cache · "+name+". Utilise le serveur vocal local ou autorise le téléchargement dans Projet.");
  const url = local ? new URL("speech-model/"+name,base).href : entry.url;
  if (entry.bytes > 1e6) notify("Chargement de "+name+" · "+Math.ceil(entry.bytes/1e6)+" Mo");
  let bytes;
  try {
    const r = await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",cache:"no-store"});
    if (!r.ok) throw Error(String(r.status));
    bytes = await r.arrayBuffer();
  } catch {
    throw Error("Impossible de charger "+name+". "+(local?"Relance le serveur avec --install.":"Vérifie ta connexion ou utilise le serveur vocal local."));
  }
  if (!(await valid(bytes,entry))) throw Error("Fichier vocal endommagé ou modifié · "+name);
  try { await cache?.put(key, new Response(bytes)); } catch { persistent = false; }
  return bytes;
}
async function phonemizer(local) {
  // Resolve only the three static imports of this pinned release. No external
  // programme runs until every JS, WASM and dictionary hash has been checked.
  const paths = ["espeak.mjs","constants.mjs","version.mjs","espeak-ng.mjs","espeak-ng.wasm","manifest.json","data.data"];
  const [main,constants,version,module,wasm,metadata,data] = await Promise.all(paths.map(p=>load(p,local)));
  const urls = [];
  function source(bytes) {
    const url = URL.createObjectURL(new Blob([bytes],{type:"text/javascript"}));
    urls.push(url);
    return url;
  }
  try {
    const code = new TextDecoder().decode(main).replace("../dist/wasm/espeak-ng.mjs",source(module))
      .replace("./constants.mjs",source(constants)).replace("./version.mjs",source(version));
    const api = await import(source(code));
    await api.initialize({wasm:new Blob([wasm],{type:"application/wasm"}),manifest:new Blob([metadata]),data:new Blob([data])});
    return api;
  } finally { urls.forEach(url=>URL.revokeObjectURL(url)); }
}
async function prepare(voice, local, native) {
  if (!Object.hasOwn(voices,voice)) throw Error("Voix inconnue.");
  if (!engine) {
    if (!crypto.subtle) throw Error("Ouvre Hime en HTTPS ou avec le serveur local.");
    notify("Vérification du moteur vocal…");
    manifest = await (await fetch(new URL("tts-assets.json",base))).json();
    try { cache = await caches.open(cacheName); } catch { persistent = false; }
    engine = await phonemizer(local);
    vocab = JSON.parse(new TextDecoder().decode(await load("tokenizer.json",local))).model.vocab;
  }
  await engine.setVoice(voices[voice]);
  if (native) return;
  if (!session) {
    const directory = new URL("recognition/",base).href;
    runtime = await import(directory+"ort.bundle.min.mjs");
    runtime.env.wasm.numThreads = 1;
    runtime.env.wasm.wasmPaths = {mjs:directory+"ort-wasm-simd-threaded.jsep.mjs",wasm:directory+"ort-wasm-simd-threaded.jsep.wasm"};
    const model = await load("model_quantized.onnx",local);
    notify("Préparation de Kokoro · processeur local");
    session = await runtime.InferenceSession.create(new Uint8Array(model),{executionProviders:["wasm"]});
  }
  if (!styles.has(voice)) styles.set(voice,new Float32Array(await load(voice+".bin",local)));
}
function tokenize(text,lang) {
  let ipa = engine.getPhonemes(text.normalize("NFC")).map(c=>c.phonemes+(c.terminator||"")).join(" ")
    .replace(/\([a-z-]+\)/g,"").replace(/g/g,"ɡ").replace(/dʒ/g,"ʤ").replace(/tʃ/g,"ʧ")
    .replace(/r/g,"ɾ").replace(/\s+/g," ").trim();
  if (lang.startsWith("en")) ipa=ipa.replace(/eɪ/g,"A").replace(/aɪ/g,"I").replace(/ɔɪ/g,"Y")
    .replace(/oʊ/g,"O").replace(/əʊ/g,"Q").replace(/aʊ/g,"W").replace(/ɜːɹ/g,"ɚ");
  const ids = Array.from(ipa,ch=>vocab[ch]).filter(Number.isInteger);
  if (!ids.some(i=>i>16)) throw Error("Passage illisible. Vérifie la langue et la ponctuation.");
  return ids;
}
async function speak(ids,voice,speed) {
  const start = (ids.length-1)*256;
  const {Tensor} = runtime;
  const result = await session.run({
    input_ids:new Tensor("int64",BigInt64Array.from([0,...ids,0],BigInt),[1,ids.length+2]),
    style:new Tensor("float32",styles.get(voice).slice(start,start+256),[1,256]),
    speed:new Tensor("float32",Float32Array.of(speed),[1])
  });
  const samples = result[session.outputNames[0]].data;
  if (!samples.length || !samples.every(Number.isFinite) || !samples.some(s=>Math.abs(s)>.001)) throw Error("La synthèse n’a produit aucun son exploitable.");
  return samples;
}
async function synthesize({text,voice,speed,local,native}) {
  await prepare(voice,local,native);
  const ids = tokenize(text,voices[voice]), parts = [];
  // Stay below the context window even for very long numbers and abbreviations.
  // Never discard the tail or split a word if there is a nearby word boundary.
  let length=0;
  while (ids.length) {
    let count = Math.min(360,ids.length);
    if (ids.length>count) {
      const stop=ids.lastIndexOf(vocab[" "],count-1);
      if (stop>170) count=stop+1;
    }
    const slice=ids.splice(0,count);
    let audio;
    if (native) {
      try {
        const response = await fetch(new URL("voice-api/speak",base),{
          method:"POST",headers:{"X-Hime":"local"},body:JSON.stringify({ids:slice,voice,speed}),
          credentials:"omit",redirect:"error"
        });
        if (!response.ok) throw Error();
        audio = new Float32Array(await response.arrayBuffer());
        if (!audio.length || !audio.every(Number.isFinite)) throw Error();
      } catch {
        notify("Le moteur local ne répond pas. Reprise dans le navigateur…");
        native=false;
        await prepare(voice,local,false);
      }
    }
    if (!native) audio=await speak(slice,voice,speed);
    parts.push(audio); length+=audio.length;
  }
  const pcm = new Float32Array(length);
  let offset=0;
  for (const part of parts) { pcm.set(part,offset); offset+=part.length; }
  postMessage({pcm,persistent},[pcm.buffer]);
}
onmessage = event => synthesize(event.data).catch(e=>postMessage({error:String(e.message||e).slice(0,320)}));
