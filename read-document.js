// Import local de texte pour Hime. Aucun document n'est envoyé.
// DOCX : partie principale OOXML. PDF : PDF.js (Mozilla, Apache-2.0),
// https://github.com/mozilla/pdf.js — seuls ses deux modules sont téléchargés.
(() => {
  "use strict";
  const MB = 1024 * 1024, MAX_TEXT = 500000;
  const PDF = "https://cdn.jsdelivr.net/npm/pdfjs-dist@6.5.438/build/";
  const MODULES = [
    ["pdf.min.mjs", "3a88402882cfa3e7e72c2c9b5149f52f0f88baf1c5b62aa11a41abdbc2072440", 474284],
    ["pdf.worker.min.mjs", "1e64c8240e54735ec5913b37acd5134747799cb8c6bb3777c70adbc01232d2aa", 1271915]
  ];
  const CACHE = "hime-document-pdf-v1";
  function check(signal) {
    if (signal?.aborted) throw new DOMException("Import annulé.", "AbortError");
  }
  function limit(size) {
    if (size > MAX_TEXT) throw Error("Plus de 500 000 caractères. Découpe le document en plusieurs parties.");
  }
  async function bounded(stream, max, signal) {
    const reader = stream.getReader(), data = new Uint8Array(max);
    let used = 0;
    const stop = () => reader.cancel().catch(() => {});
    signal?.addEventListener("abort", stop, {once:true});
    try {
      while (true) {
        check(signal);
        const {value, done} = await reader.read();
        if (done) break;
        if (used + value.length > max) throw Error("Contenu trop volumineux ou endommagé.");
        data.set(value, used);
        used += value.length;
      }
      check(signal);
      if (used !== max) throw Error("Contenu incomplet.");
      return data;
    } finally {
      signal?.removeEventListener("abort", stop);
      stop();
    }
  }

  // EOCD puis répertoire central ZIP. On décompresse uniquement word/document.xml,
  // sans charger les médias, les liens externes, les champs ou les macros.
  function findDocument(data) {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    const u16 = i => view.getUint16(i, true), u32 = i => view.getUint32(i, true);
    const invalid = () => { throw Error("DOCX endommagé, protégé ou non pris en charge."); };
    let end = data.length - 22;
    const min = Math.max(0, end - 65535);
    while (end >= min && (u32(end) !== 0x06054b50 || end + 22 + u16(end+20) !== data.length)) end--;
    if (end < min || u32(end+4) || u16(end+8) !== u16(end+10)) invalid();
    const count = u16(end+10);
    let offset = u32(end+16), result;
    if (count > 12000 || offset + u32(end+12) !== end) invalid();
    const name = "word/document.xml", decode = new TextDecoder();
    for (let i=0; i<count; i++) {
      if (offset+46 > end || u32(offset)!==0x02014b50) invalid();
      const p=offset, len=u16(p+28);
      offset += 46 + len + u16(p+30) + u16(p+32);
      if (offset > end) invalid();
      if (len !== name.length || decode.decode(data.subarray(p+46,p+46+len)) !== name) continue;
      const local=u32(p+42), method=u16(p+10), size=u32(p+24), compressed=u32(p+20);
      if (result || (u16(p+8)&1) || local+30 > p || u32(local)!==0x04034b50 ||
          u16(local+8)!==method || (u16(local+6)&1) || u16(local+26)!==len ||
          decode.decode(data.subarray(local+30,local+30+len))!==name ||
          (method!==0 && method!==8) || (!method && size!==compressed)) invalid();
      const start = local+30+len+u16(local+28);
      if (start + compressed > u32(end+16)) invalid();
      if (!size || size > 8*MB) throw Error("Cette partie Word dépasse la limite de lecture de 8 Mio.");
      result = {data:data.subarray(start,start+compressed),method,size,crc:u32(p+16)};
    }
    if (!result || offset!==end) invalid();
    return result;
  }

  function verifyCRC(data, expected) {
    let crc = -1;
    for (const byte of data) {
      crc ^= byte;
      for (let n=0;n<8;n++) crc = (crc>>>1) ^ ((crc&1) ? 0xedb88320 : 0);
    }
    if ((~crc>>>0)!==expected) throw Error("Le texte Word est incomplet ou endommagé.");
  }
  async function word(data,signal) {
    const part = findDocument(data);
    let xml = part.data;
    if (part.method === 8) {
      let inflater;
      try { inflater = new DecompressionStream("deflate-raw"); }
      catch { throw Error("Ce navigateur ne sait pas décompresser un DOCX. Colle le texte ou utilise une version récente."); }
      xml = await bounded(new Blob([part.data]).stream().pipeThrough(inflater),part.size,signal);
    }
    check(signal);
    verifyCRC(xml,part.crc);
    const source = new TextDecoder("utf-8",{fatal:true}).decode(xml);
    if (/<!DOCTYPE|<!ENTITY/i.test(source)) throw Error("Ce DOCX contient des déclarations XML non prises en charge.");
    const dom = new DOMParser().parseFromString(source,"application/xml");
    const ns = dom.documentElement.namespaceURI;
    if (!["http://schemas.openxmlformats.org/wordprocessingml/2006/main","http://purl.oclc.org/ooxml/wordprocessingml/main"].includes(ns) ||
        dom.documentElement.localName!=="document" || dom.getElementsByTagName("parsererror").length)
      throw Error("Le document Word ne peut pas être lu.");
    const body = dom.getElementsByTagNameNS(ns,"body")[0];
    if (!body) throw Error("Aucun corps de texte dans ce DOCX.");
    let text="";
    const walker=dom.createTreeWalker(body,NodeFilter.SHOW_ELEMENT,{
      acceptNode(el) {
        if (el.namespaceURI!==ns) return NodeFilter.FILTER_REJECT;
        if (["del","moveFrom","instrText","drawing","object","pict"].includes(el.localName))
          return NodeFilter.FILTER_REJECT;
        if (el.localName==="r" && el.getElementsByTagNameNS(ns,"vanish").length)
          return NodeFilter.FILTER_REJECT;
        return NodeFilter.FILTER_ACCEPT;
      }
    });
    let el;
    while ((el=walker.nextNode())) {
      switch (el.localName) {
        case "p": case "br": case "cr": text+="\n"; break;
        case "tab": text+="\t"; break;
        case "t": text+=el.textContent; break;
      }
      limit(text.length);
    }
    return text.trim();
  }

  async function loadModule([name, hash, size],signal,allowDownload,cache) {
    const url=PDF+name;
    const read=async response=>{
      if (!response?.ok || !response.body) return null;
      const data=await bounded(response.body,size,signal);
      const digest=new Uint8Array(await crypto.subtle.digest("SHA-256",data));
      return Array.from(digest,x=>x.toString(16).padStart(2,"0")).join("")===hash ? data : null;
    };
    if (cache) {
      let stored;
      try { stored=await read(await cache.match(url)); }
      catch { check(signal); }
      if (stored) return stored;
    }
    check(signal);
    if (!allowDownload) throw Error("Lecteur PDF absent du cache. Autorise son téléchargement (1,75 Mo) ou colle le texte.");
    let response;
    try {
      response=await fetch(url,{signal,credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store"});
      if (!response.ok) throw Error();
    } catch {
      check(signal);
      throw Error("Téléchargement du lecteur PDF impossible. Vérifie ta connexion ou colle le texte.");
    }
    const bytes=await read(response);
    if (!bytes) throw Error("Le contrôle d’intégrité du lecteur PDF a échoué.");
    check(signal);
    if (cache) await cache.put(url,new Response(bytes)).catch(()=>{});
    return bytes;
  }
  async function pdf(data,signal,allowDownload) {
    if (!new TextDecoder().decode(data.subarray(0,1024)).includes("%PDF-"))
      throw Error("Le fichier ne semble pas être un PDF.");
    if (!window.crypto?.subtle) throw Error("Le lecteur PDF nécessite HTTPS ou une origine locale sécurisée.");
    let cache;
    try { cache=await caches.open(CACHE); } catch { /* Stockage privé désactivé. */ }
    const modules=await Promise.all(MODULES.map(m=>loadModule(m,signal,allowDownload,cache)));
    check(signal);
    const urls=modules.map(m=>URL.createObjectURL(new Blob([m],{type:"text/javascript"})));
    let port,worker,task,timer,stop;
    try {
      const library=await import(urls[0]);
      check(signal);
      port=new Worker(urls[1],{type:"module"});
      worker=library.PDFWorker.create({port});
      const extract=async()=>{
        task=library.getDocument({
          data, worker, useWorkerFetch:false, useWasm:false, disableFontFace:true,
          useSystemFonts:false, enableXfa:false, isEvalSupported:false, verbosity:0
        });
        const doc=await task.promise;
        if (doc.numPages>200) throw Error("Importe au maximum 200 pages à la fois.");
        let text="";
        for (let n=1;n<=doc.numPages;n++) {
          check(signal);
          const page=await doc.getPage(n);
          const stream=page.streamTextContent().getReader();
          let previous;
          for (;;) {
            check(signal);
            const {done,value}=await stream.read();
            if (done) break;
            for (const item of value.items) {
              if (typeof item.str!=="string") continue;
              const y=item.transform[5];
              if (previous!==undefined && Math.abs(y-previous)>Math.max(3,item.height*.6) && !text.endsWith("\n")) text+="\n";
              text+=item.str;
              if (item.hasEOL) text+="\n";
              previous=y;
              limit(text.length);
            }
          }
          page.cleanup();
          text+="\n";
        }
        return text.trim();
      };
      const interrupt=new Promise((_,reject)=>{
        stop=()=>reject(new DOMException("Import annulé.","AbortError"));
        signal?.addEventListener("abort",stop,{once:true});
        timer=setTimeout(()=>reject(Error("PDF trop complexe. Importe moins de pages.")),45000);
        port.onerror=()=>reject(Error("Le lecteur PDF ne démarre pas dans ce navigateur."));
      });
      return await Promise.race([extract(),interrupt]);
    } catch (e) {
      if (e.name==="PasswordException") throw Error("Ce PDF est protégé par mot de passe.");
      if (e.name==="InvalidPDFException") throw Error("Le PDF est illisible ou endommagé.");
      throw e;
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener("abort",stop);
      task?.destroy().catch(()=>{});
      worker?.destroy();
      port?.terminate();
      for (const url of urls) URL.revokeObjectURL(url);
    }
  }

  async function readDocument(file,signal,allowDownload=false) {
    check(signal);
    if (!file?.size || file.size>20*MB) throw Error("Choisis un document non vide de 20 Mio maximum.");
    const type=file.name.split(".").pop().toLowerCase();
    if (!["pdf","docx"].includes(type)) throw Error("Utilise un fichier PDF ou DOCX.");
    const data=new Uint8Array(await file.arrayBuffer());
    check(signal);
    const text=type==="pdf" ? await pdf(data,signal,allowDownload===true) : await word(data,signal);
    check(signal);
    if (!text) throw Error("Aucun texte lisible. Pour un document scanné, utilise d’abord une reconnaissance de texte.");
    return text;
  }
  readDocument.clearCache=async()=>{if (window.caches) await caches.delete(CACHE);};
  window.HimeReadDocument=readDocument;
})();
