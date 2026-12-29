/* One public, user-requested transfer. No credentials, remote scripts or API
 * key. Queue handles and signed addresses never go into the project store. */
(() => {
  "use strict";
  const api="https://www.savevideokit.com/api/v1/";
  const options={credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",cache:"no-store"};
  const limit=1024**3;
  const unavailable=()=>Error("Le service vidéo ne répond pas. Réessaie dans un instant.");
  const expired=()=>Object.assign(Error("Le fichier temporaire a expiré. Relance le transfert."),{expired:true});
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
  // Keep the last few task IDs in this tab only. A reload, a cancel or a
  // second link must not consume another quota slot. Never persist URLs,
  // filenames, media or signed attachments. Nothing resumes without a click.
  const store="hime:video:tasks:v1",jobs=new Map(),validId=id=>typeof id==="string"&&/^[-a-zA-Z0-9_]{8,80}$/.test(id);
  const ttl=30*60000,maxJobs=6;
  function saveJobs(){
    for(const [key,job] of jobs)if(job.expires<=Date.now())jobs.delete(key);
    while(jobs.size>maxJobs)jobs.delete(jobs.keys().next().value);
    try{
      const data=Array.from(jobs,([key,{id,expires}])=>({key,id,expires}));
      if(data.length)sessionStorage.setItem(store,JSON.stringify(data));
      else sessionStorage.removeItem(store)
    }catch{} // In-memory reuse still works with storage disabled.
  }
  try{
    const raw=sessionStorage.getItem(store);
    if(raw&&raw.length<4096)for(const {key,id,expires} of JSON.parse(raw)){
      if(!/^[a-f0-9]{64}$/.test(key)||!validId(id)||!Number.isSafeInteger(expires)||
         expires<=Date.now()||expires>Date.now()+ttl)continue;
      jobs.set(key,{id,expires,url:api+"tasks/"+id})
    }
    saveJobs()
  }catch{}
  window.addEventListener("pagehide",()=>{
    for(const job of jobs.values())delete job.ready
  });
  // An import in a second editor tab can reuse a live job. Only share its
  // short-lived handle after an explicit request with the same source hash.
  // Never send the video address, signed file, project data or credentials.
  let channel;
  try{
    if(location.protocol==="https:"){
      channel=new BroadcastChannel("hime:video:v1:"+location.pathname);
      channel.onmessage=({data})=>{
        if(data?.ask!==true||typeof data.nonce!=="string"||data.nonce.length>64)return;
        const entry=jobs.get(data.key);
        if(entry?.expires>Date.now())channel.postMessage({nonce:data.nonce,id:entry.id,expires:entry.expires})
      }
    }
  }catch{}
  function otherTab(key,signal){
    if(!channel||!crypto.randomUUID)return;
    const nonce=crypto.randomUUID();
    return new Promise(resolve=>{
      function receive({data}){
        if(data?.nonce!==nonce||!validId(data.id)||!Number.isSafeInteger(data.expires)||
           data.expires<=Date.now()||data.expires>Date.now()+ttl)return;
        finish({id:data.id,expires:data.expires,url:api+"tasks/"+data.id})
      }
      function finish(value){
        clearTimeout(timer);
        channel.removeEventListener("message",receive);
        signal.removeEventListener("abort",stop);
        resolve(value)
      }
      const stop=()=>finish(),timer=setTimeout(stop,55);
      channel.addEventListener("message",receive);
      signal.addEventListener("abort",stop,{once:true});
      channel.postMessage({ask:true,key,nonce})
    })
  }
  async function prepare(body,site,signal,report,key){
    report("Envoi du lien · "+site+"…");
    const start=await request(api+"download",site,signal,{
      method:"POST",headers:{"Content-Type":"application/json"},
      body:JSON.stringify({url:body,format:"best",audio_only:false,delivery:"merge",option_id:""})
    });
    const id=start?.task_id;
    if(!validId(id))throw unavailable();
    const job={id,url:api+"tasks/"+id,expires:Date.now()+ttl};
    if(key){jobs.set(key,job);saveJobs()}
    return job
  }
  async function wait(job,site,signal,report){
    let misses=0,poll=0,stale=0,prior="";
    while(!job.ready){
      if(poll)await sleep(poll,signal);
      let result;
      const start=performance.now();
      try{result=await request(job.url,site,signal)}
      catch(e){
        signal.throwIfAborted();
        if(!transient(e)||++misses>2)throw e;
        poll=2000*misses;
        report("Reprise du suivi du transfert…");continue
      }
      signal.throwIfAborted();
      misses=0;
      if(result?.task_id&&job.id!==result.task_id)throw unavailable();
      const p=result?.progress;
      // Do not reject an early estimate (segmented streams often fluctuate).
      if(p?.downloaded_bytes>limit||result?.filesize>limit)
        throw Error("Vidéo de plus de 1 Gio. Importe le fichier depuis ton appareil.");
      const bytes=Number(p?.downloaded_bytes),total=Number(p?.total_bytes);
      // The service reports video, then audio, each starting from zero.
      // Keep the track's progress separate from the final local transfer.
      if(Number.isSafeInteger(bytes)&&bytes>0){
        if(job.bytes&&bytes<job.bytes&&total<job.total)job.track=2;
        job.bytes=bytes;job.total=total
      }
      const percent=total>=bytes&&bytes>0?Math.min(99,Math.floor(bytes*100/total))+" % · ":"";
      // ETA refers to one stream only. Muxing and the local transfer follow.
      const seconds=Math.round(p?.eta);
      const eta=seconds>0&&seconds<86400?" · piste ≈ "+(seconds>=60?Math.floor(seconds/60)+" min ":"")+seconds%60+" s":"";
      const suffix=job.bytes?" · "+percent+prettySize(job.bytes)+eta:"";
      const part=job.track===2?"Deuxième piste":"Préparation "+site;
      const progress=bytes>0&&total>=bytes&&Number.isFinite(total)?{bytes,total}:null;
      const current=result?.status+"/"+bytes;
      stale=current===prior?stale+1:0;prior=current;
      // Poll promptly at startup and near completion, back off on a long
      // transfer. Account for the request itself without overlapping polls.
      const close=p?.percent>=93||result?.status==="merging"||result?.status==="uploading";
      const delay=document.hidden?4500:stale>=5?3500:close||!bytes||bytes<8000000?1050:2800;
      poll=Math.max(300,delay-(performance.now()-start));
      switch(result?.status){
        case "success":
          job.ready={filename:result.filename,result_url:result.result_url};
          job.expires=Date.now()+15*60000;
          saveJobs();return;
        case "pending":case "queued":report("En attente chez SaveVideoKit…");break;
        case "downloading":case "processing":case "running":case "started":
          if(p?.percent===100)report("Assemblage et finalisation…");
          else if(bytes>0)report(part+suffix,progress);
          else report("Recherche des pistes sur "+site+"…");
          break;
        case "merging":case "uploading":case "converting":case "finalizing":
          report("Assemblage de l’image et du son…");break;
        case "expired":throw expired();
        case "failed":case "error":
          // A completed first track does not imply a usable file. Never
          // return a silent video or expose the provider's raw error/URLs.
          if(job.bytes){
            const detail=/\bHTTP Error 403\b/i.test(result.error||"")?" (accès refusé)":"";
            throw Error("Préparation interrompue après "+prettySize(job.bytes)+detail+". Le service n’a pas pu réunir la vidéo et le son. Réessaie plus tard.")
          }
          throw refused(site);
        case "canceled":case "cancelled":throw Error("Le service a annulé la préparation.");
        default:throw unavailable()
      }
    }
  }
  // The provider can return an attachment on a temporary CDN instead of
  // sending the MP4 through its API. Accept only this provider's exact
  // storage account and attachment layout. Never open a URL from a failed job.
  function attachment(job,site,body){
    try{
      const raw=job.ready.result_url;
      if(typeof raw!=="string"||raw.length>4096||/[\s\\]/.test(raw))return;
      const u=new URL(raw),q=u.searchParams;
      if(u.origin!=="https://0f81db1ab9990111730cf92d2bf8e174.r2.cloudflarestorage.com"||u.username||u.password||u.hash)return;
      const match=/^\/downvideo\/dl\/(\d{10})\/[a-f0-9]{32}\/([a-zA-Z0-9._-]{1,140}\.(?:mp4|webm|mkv|mov))$/i.exec(u.pathname);
      if(!match||q.get("response-content-disposition")!=='attachment; filename="'+match[2]+'"' ||
         q.get("X-Amz-Algorithm")!=="AWS4-HMAC-SHA256"||!/^[a-f0-9]{64}$/.test(q.get("X-Amz-Signature")||""))return;
      if(site==="YouTube"&&match[2].split(".")[0]!==new URL(body).searchParams.get("v"))return;
      return {url:u.href,name:match[2],expires:Math.min(job.expires,Number(match[1])*1000)}
    }catch{}
  }
  // The public studio and existing GitHub Pages projects share one
  // streaming endpoint. Do not send signed URLs there from copies.
  function bridge(){
    if(location.protocol==="https:"&&location.hostname.endsWith(".workers.dev"))return "/api/import";
    if(location.origin==="https://himehitmann.github.io"&&location.pathname.startsWith("/karaoke/"))
      return "https://hime-lyrics-studio.formaskills-examens.workers.dev/api/import";
    return ""
  }
  async function fetchPublic(body,site,signal,report,edit,key,retry=false){
    let job=key&&jobs.get(key);
    if(job?.expires<=Date.now()){jobs.delete(key);job=null}
    let reuse=!!job;
    try{
      if(!job){
        const launch=async()=>{
          signal.throwIfAborted();
          const shared=!retry&&key&&await otherTab(key,signal);
          signal.throwIfAborted();
          if(!shared)return prepare(body,site,signal,report,key);
          reuse=true;jobs.set(key,shared);saveJobs();return shared
        };
        // Serialize only job creation, not the minutes of polling or playback.
        job=key&&channel&&navigator.locks?
          await navigator.locks.request("hime:prepare:"+key,{signal},launch):await launch()
      }
      if(reuse)report("Reprise de la préparation "+site+"…");
      await wait(job,site,signal,report);
      signal.throwIfAborted();
      report("Réception de la vidéo "+site+"…");
      const native=attachment(job,site,body);
      if(native&&native.expires<=Date.now())throw expired();
      // The trusted attachment already is the destination. Avoid a redirect
      // and, for downloads, a duplicate cross-origin media request.
      if(native&&!edit)return {native};
      let media;
      try{
        if(native&&bridge()){
          media=await fetch(bridge(),{...options,method:"POST",signal,
            body:JSON.stringify({name:native.name,url:native.url})});
          if(!media.ok){
            await media.body?.cancel();
            if([404,410].includes(media.status))throw expired();
            if(media.status===413)throw Error("Vidéo de plus de 1 Gio.");
            return {native}
          }
        }else media=native?await fetch(native.url,{...options,signal}):
          await fetch(job.url+"/file",{...options,redirect:"manual",signal})
      }catch(e){
        signal.throwIfAborted();
        if(native&&e instanceof TypeError)return {native};
        throw e
      }
      if(!media.ok){
        await media.body?.cancel();
        if(media.status===429)throw quota();
        if([404,410].includes(media.status))throw expired();
        throw unavailable()
      }
      const filename=String(job.ready.filename||"").split(/[\\/]/).pop().slice(0,150)||site;
      const headers=new Headers({"X-Hime-Title":encodeURIComponent(filename.toWellFormed())});
      const length=media.headers.get("X-Hime-Total")||media.headers.get("content-length");
      if(length)headers.set("X-Hime-Total",length);
      return new Response(media.body,{headers,status:media.status})
    }catch(error){
      signal.throwIfAborted();
      if(transient(error))throw unavailable();
      if(job&&jobs.get(key)===job){
        jobs.delete(key);saveJobs();
        // Only a definitive expiry of a previous task can justify a new
        // request. Never repeat a refused, rate-limited or ambiguous POST.
        if(reuse&&error.expired)return fetchPublic(body,site,signal,report,edit,key,true)
      }
      throw error
    }
  }
  window.himePublicVideo=fetchPublic;
})();
