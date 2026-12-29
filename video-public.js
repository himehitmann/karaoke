/* One public, user-requested transfer. No credentials, remote scripts or API
 * key. Queue handles and signed addresses never go into the project store. */
(() => {
  "use strict";
  const api="https://www.savevideokit.com/api/v1/";
  const options={credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store"};
  const limit=1024**3;
  const unavailable=()=>Error("Le service vidéo ne répond pas. Réessaie dans un instant.");
  const expired=()=>Error("Le fichier temporaire a expiré. Relance le transfert.");
  const quota=()=>Error("Limite horaire du service vidéo atteinte. Réessaie plus tard ou importe ton fichier.");
  const refused=site=>Error(site+" ne fournit pas de fichier pour ce lien. Vérifie que cette vidéo est publique et téléchargeable.");
  function sleep(ms,signal){
    signal.throwIfAborted();
    return new Promise((resolve,reject)=>{
      function stop(){clearTimeout(id);reject(signal.reason)}
      const id=setTimeout(()=>{signal.removeEventListener("abort",stop);resolve()},ms);
      signal.addEventListener("abort",stop,{once:true})
    })
  }
  async function request(url,site,signal,init={}){
    const res=await fetch(url,{...options,...init,signal:AbortSignal.any?AbortSignal.any([signal,AbortSignal.timeout(45000)]):signal});
    if(!res.ok){
      await res.body?.cancel();
      if(res.status===429)throw quota();
      if(res.status>=500)throw new TypeError();
      if(res.status===404&&url.includes("/tasks/"))throw expired();
      throw refused(site)
    }
    if(!res.body||!/^application\/json\b/i.test(res.headers.get("content-type")||"")){
      await res.body?.cancel();throw unavailable()
    }
    const reader=res.body.getReader(),decoder=new TextDecoder();
    let text="";
    try{
      for(;;){
        const {value,done}=await reader.read();
        if(done)break;
        text+=decoder.decode(value,{stream:true});
        if(text.length>65536)throw unavailable()
      }
    }finally{await reader.cancel().catch(()=>{})}
    try{return JSON.parse(text+decoder.decode())}catch{throw unavailable()}
  }
  const transient=e=>e instanceof TypeError||e.name==="TimeoutError";
  // A second click while a file is ready should not consume another quota
  // slot. Only keep the last job in this tab, including after a network error.
  let last;
  window.addEventListener("pagehide",()=>{last=null});
  async function prepare(body,site,signal,report){
    if(last?.body===body&&last.expires>Date.now())return last;
    report("Préparation de la vidéo "+site+"…");
    const start=await request(api+"download",site,signal,{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({url:body,format:"best",audio_only:false,delivery:"merge",option_id:""})
    });
    const id=start?.task_id;
    if(typeof id!=="string"||!/^[-a-zA-Z0-9_]{8,80}$/.test(id))throw unavailable();
    return last={body,url:api+"tasks/"+id,expires:Date.now()+25*60000}
  }
  async function wait(job,site,signal,report){
    let misses=0;
    for(let n=0;!job.ready;n++){
      if(n)await sleep(misses?4500:n<8?1800:3500,signal);
      let result;
      try{result=await request(job.url,site,signal)}
      catch(e){
        signal.throwIfAborted();
        if(!transient(e)||++misses>2)throw e;
        report("Reprise du suivi du transfert…");continue
      }
      misses=0;
      if(result?.task_id&&job.url!==api+"tasks/"+result.task_id)throw unavailable();
      const p=result?.progress;
      // The total can be a moving estimate on segmented video.
      if(p?.downloaded_bytes>limit||result?.filesize>limit)
        throw Error("Vidéo de plus de 1 Gio. Importe le fichier depuis ton appareil.");
      // A playlist of separate audio/video streams restarts its percentage
      // for each stream. Count bytes instead of showing a backwards progress bar.
      const bytes=Number(p?.downloaded_bytes);
      if(Number.isSafeInteger(bytes)&&bytes>0){
        if(bytes<(job.bytes||0))job.before=(job.before||0)+job.bytes;
        job.bytes=bytes
      }
      const suffix=job.bytes?" · "+prettySize((job.before||0)+job.bytes):"";
      switch(result?.status){
        case "success":
          job.ready={filename:result.filename,result_url:result.result_url};
          job.expires=Date.now()+15*60000;
          return;
        case "pending":case "queued":report("Vidéo en attente de traitement…");break;
        case "downloading":case "processing":case "running":case "started":
          report((p?.percent===100?"Finalisation du fichier":"Préparation de la vidéo "+site)+suffix+"…");break;
        case "merging":case "uploading":case "converting":case "finalizing":
          report("Assemblage de l’image et du son…");break;
        case "expired":throw expired();
        case "failed":case "error":case "canceled":case "cancelled":throw refused(site);
        default:throw unavailable()
      }
    }
  }
  // The provider can return an attachment on a temporary CDN instead of
  // sending the MP4 through its API. Accept only this provider's exact
  // storage account and attachment layout. Never open a URL from a failed job.
  function attachment(job,site){
    try{
      const raw=job.ready.result_url;
      if(typeof raw!=="string"||raw.length>4096||/[\s\\]/.test(raw))return;
      const u=new URL(raw),q=u.searchParams;
      if(u.origin!=="https://0f81db1ab9990111730cf92d2bf8e174.r2.cloudflarestorage.com"||u.username||u.password||u.hash)return;
      const match=/^\/downvideo\/dl\/(\d{10})\/[a-f0-9]{32}\/([a-zA-Z0-9._-]{1,140}\.(?:mp4|webm|mkv|mov))$/i.exec(u.pathname);
      if(!match||q.get("response-content-disposition")!=='attachment; filename="'+match[2]+'"' ||
         q.get("X-Amz-Algorithm")!=="AWS4-HMAC-SHA256"||!/^[a-f0-9]{64}$/.test(q.get("X-Amz-Signature")||""))return;
      if(site==="YouTube"&&match[2].split(".")[0]!==new URL(job.body).searchParams.get("v"))return;
      return {url:u.href,name:match[2],expires:Math.min(job.expires,Number(match[1])*1000)}
    }catch{}
  }
  async function fetchPublic(body,site,signal,report,edit){
    let job;
    try{
      job=await prepare(body,site,signal,report);
      await wait(job,site,signal,report);
      signal.throwIfAborted();
      report("Réception de la vidéo "+site+"…");
      const native=attachment(job,site);
      if(native&&native.expires<=Date.now())throw expired();
      // /file either streams the video or redirects. Never follow unknown
      // hosts. A signed attachment may allow download but deny script access.
      let media=await fetch(job.url+"/file",{...options,redirect:"manual",signal});
      if(media.type==="opaqueredirect"&&native){
        if(!edit)return {native};
        try{
          media=await fetch(native.url,{...options,signal})
        }catch(e){
          signal.throwIfAborted();
          if(e instanceof TypeError)return {native};
          throw e
        }
      }
      if(!media.ok){
        await media.body?.cancel();
        if(media.status===429)throw quota();
        if([404,410].includes(media.status))throw expired();
        throw unavailable()
      }
      const filename=String(job.ready.filename||"").split(/[\\/]/).pop().slice(0,150)||site;
      const headers=new Headers({"X-Hime-Title":encodeURIComponent(filename.toWellFormed())});
      const length=media.headers.get("content-length");
      if(length)headers.set("X-Hime-Total",length);
      return new Response(media.body,{headers,status:media.status})
    }catch(error){
      signal.throwIfAborted();
      if(transient(error))throw unavailable();
      if(last===job)last=null;
      throw error
    }
  }
  window.himePublicVideo=fetchPublic;
})();
