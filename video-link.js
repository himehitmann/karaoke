/* Explicit, single-file imports. A pasted URL is never fetched in the background. */
(() => {
  "use strict";
  const form=$("videoLinkForm"), field=$("videoLink"), toggle=$("openVideoLink");
  const status=$("videoLinkStatus"), guide=$("videoLinkGuide"), progress=$("videoLinkProgress");
  const local=location.hostname==="127.0.0.1" && location.protocol==="http:";
  const maxBytes=1024**3, sizeError="Vidéo de plus de 1 Gio. Importe le fichier depuis ton appareil.";
  const help="Pour YouTube et TikTok, colle ce lien dans Hime local. Ici, utilise un lien direct vers un fichier vidéo.";
  const platform=host=>/^(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtu\.be|(?:www\.|m\.|vm\.|vt\.)?tiktok\.com)$/.test(host);
  let job=null;

  function link(value){
    const url=new URL(value.trim());
    if(url.protocol!=="https:" || url.username || url.password || url.port || value.length>4096)
      throw Error("Colle un lien HTTPS public, sans identifiant ni mot de passe.");
    url.hash="";
    return url;
  }
  function update(){
    let needsServer=false;
    try{needsServer=!local && platform(link(field.value).hostname)}catch{}
    // A fragment never travels to the HTTP server. Keep only the video ID
    // and the handle, stripping tracking parameters before the local hand-off.
    if(needsServer){
      const url=link(field.value), video=url.searchParams.get("v");
      url.search="";
      if(url.pathname==="/watch" && video)url.searchParams.set("v",video);
      $("openLocalVideo").hash=new URLSearchParams({video:url.href}).toString()
    }
    status.textContent=needsServer?help:"";
    guide.hidden=!needsServer;
    $("videoLinkActions").hidden=needsServer;
  }
  function open(on){
    form.hidden=!on;
    toggle.setAttribute("aria-expanded",String(on));
    if(on)field.focus();
    else toggle.focus();
  }
  toggle.onclick=()=>open(form.hidden);
  field.oninput=update;
  field.onkeydown=e=>{
    if(e.key==="Escape" && $("homeHub").hidden){e.preventDefault();open(false)}
  };
  $("videoLinkCancel").onclick=()=>job?.abort();
  document.addEventListener("paste",e=>{
    if(e.defaultPrevented || job || !$("homeHub").hidden || exporting || document.querySelector("dialog[open]") ||
       e.target.closest?.("input,textarea,select,[contenteditable=true]"))return;
    const value=e.clipboardData?.getData("text/plain")?.trim();
    if(!value)return;
    try{
      const url=link(value);
      if(!platform(url.hostname) && !/\.(?:mp4|mov|webm|m4v)$/i.test(url.pathname))return;
    }catch{return}
    e.preventDefault();
    $("workspace").classList.remove("library-folded");
    if(compactStudio.matches)showMedia(true);
    field.value=value;
    update();open(true);
  });

  // Stream to the browser's blob storage without keeping a second full copy in memory.
  async function toFile(response,url,server){
    const size=Number(response.headers.get("Content-Length"));
    if(size>maxBytes){await response.body?.cancel();throw Error(sizeError)}
    if(!response.body)throw Error("Aucun fichier reçu.");
    let received=0;
    if(size>0){progress.max=size;progress.value=0}
    const stream=response.body.pipeThrough(new TransformStream({transform(chunk,controller){
      received+=chunk.length;
      if(received>maxBytes)throw Error(sizeError);
      if(size>0)progress.value=received;
      controller.enqueue(chunk)
    }}));
    const blob=await new Response(stream).blob();
    const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    const mp4=String.fromCharCode(...head.slice(4,8))==="ftyp";
    const webm=head[0]===0x1a && head[1]===0x45 && head[2]===0xdf && head[3]===0xa3;
    if(!mp4 && !webm)throw Error("Ce lien ne donne pas un fichier vidéo. Utilise un lien direct MP4, MOV ou WebM.");
    const mov=mp4 && String.fromCharCode(...head.slice(8,12))==="qt  ";
    const suffix=webm?"webm":mov?"mov":"mp4";
    let name=server?response.headers.get("X-Hime-Title"):url.pathname.split("/").pop();
    try{name=decodeURIComponent(name||"Video")}catch{name="Video"}
    return new File([blob],safeName(name.replace(/\.(?:mp4|webm|mov|m4v)$/i,"").replace(/[\u202a-\u202e\u2066-\u2069]/g,""))+"."+suffix,
      {type:mov?"video/quicktime":"video/"+suffix})
  }
  async function transfer(edit){
    if(job)return;
    let url;
    try{url=link(field.value)}catch{
      status.textContent="Colle le lien HTTPS d’une vidéo publique.";field.focus();return
    }
    const server=platform(url.hostname);
    if(server && !local){update();return}
    if(navigator.onLine===false || document.documentElement.hasAttribute("data-hime-offline")){
      status.textContent="Reconnecte-toi pour récupérer une vidéo en ligne.";return
    }
    if(!local && navigator.serviceWorker?.controller && document.documentElement.dataset.himeRemote!=="on"){
      status.textContent="Active les services en ligne dans Projet → Utiliser hors connexion.";return
    }
    const owner=project, inEditor=$("homeHub").hidden, task=job=new AbortController();
    const timeout=setTimeout(()=>task.abort("timeout"),660000);
    field.disabled=$("videoLinkImport").disabled=$("videoLinkSave").disabled=true;guide.hidden=true;
    $("videoLinkActions").hidden=true;$("videoLinkBusy").hidden=false;
    $("videoLinkCancel").hidden=false;progress.removeAttribute("value");
    status.textContent=server?"Recherche de la meilleure qualité disponible…":"Récupération de la vidéo…";
    try{
      const options={signal:task.signal,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",redirect:"error"};
      if(server){
        const headers={"X-Hime":"local"};
        if(edit){
          const player=document.createElement("video");
          headers["X-Hime-Edit"]=["hevc:hvc1.1.6.L123.B0","av1:av01.0.08M.08","vp9:vp09.00.41.08"]
            .filter(pair=>player.canPlayType('video/mp4; codecs="'+pair.split(":")[1]+'"'))
            .map(pair=>pair.split(":")[0]).concat("h264").join(",")
        }
        Object.assign(options,{method:"POST",headers,body:url.href})
      }
      const res=await fetch(server?"/voice-api/video":url.href,options);
      if(!res.ok){
        if(server && [404,405,501].includes(res.status)){guide.hidden=false;throw Error("Lance le serveur Hime avec yt-dlp et FFmpeg.")}
        if(server && res.status===422){
          const msg=(await res.text()).slice(0,250);
          guide.hidden=!msg.includes("Installe");
          throw Error(msg||"Vidéo indisponible sur cette plateforme.")
        }
        throw Error(res.status===503?"Serveur occupé. Réessaie dans un instant.":"Ce site n’autorise pas le téléchargement ou le lien a expiré.")
      }
      status.textContent="Réception de la vidéo…";
      const file=await toFile(res,url,server);
      if(task.signal.aborted || owner!==project || inEditor!==$("homeHub").hidden)return;
      if(edit){
        $("videoLinkCancel").hidden=true;
        status.textContent="Ouverture dans l’éditeur…";
        await window.himeOpenVideoFile(file);
        status.textContent=res.headers.get("X-Hime-Converted")==="h264"?"Copie H.264 importée pour ce navigateur.":"Vidéo importée."
      }else{
        downloadBlob(file,file.name);
        status.textContent="Téléchargement lancé · "+prettySize(file.size)
      }
    }catch(error){
      status.textContent=task.signal.aborted?(task.signal.reason==="timeout"?"Délai dépassé. Réessaie.":"Transfert annulé."):
        error instanceof TypeError?(server?"Vérifie que le serveur Hime local fonctionne.":"Le site bloque la lecture directe ou ne répond pas. Importe le fichier depuis ton appareil."):error.message
    }finally{
      clearTimeout(timeout);job=null;
      field.disabled=$("videoLinkImport").disabled=$("videoLinkSave").disabled=false;
      $("videoLinkBusy").hidden=true;$("videoLinkActions").hidden=false
    }
  }
  form.onsubmit=e=>{e.preventDefault();transfer(true)};
  $("videoLinkSave").onclick=()=>transfer(false);
  // A local hand-off is only a prefilled field. No request or project write
  // happens unless the user chooses one of the two actions.
  const hub=$("homeHub");
  new MutationObserver(()=>{
    if(hub.contains(form)){
      $("videoHelp").before(form);
      form.hidden=true;
      if(job && !$("videoLinkCancel").hidden)job.abort()
    }
    if(!hub.hidden){
      job?.abort();field.value="";update();form.hidden=true;toggle.setAttribute("aria-expanded","false")
    }
  }).observe(hub,{attributes:true,attributeFilter:["hidden"]});
  if(local && location.hash.startsWith("#video="))studioReady.then(()=>{
    const value=new URLSearchParams(location.hash.slice(1)).get("video");
    history.replaceState(history.state,"",location.pathname+location.search);
    try{if(!platform(link(value).hostname))return}catch{return}
    // Wait until the initial navigation has finished resetting the library.
    requestAnimationFrame(()=>{
      if(hub.hidden)return;
      field.value=value;update();
      hub.querySelector(".hub-wrap").prepend(form);
      form.hidden=false;field.focus()
    })
  });
})();
