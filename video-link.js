/* Explicit, single-file imports. A pasted URL is never fetched in the background. */
(() => {
  "use strict";
  const form=$("videoLinkForm"), field=$("videoLink"), toggle=$("openVideoLink");
  const status=$("videoLinkStatus"), progress=$("videoLinkProgress");
  const local=location.hostname==="127.0.0.1" && location.protocol==="http:";
  const maxBytes=1024**3, sizeError="Vidéo de plus de 1 Gio. Importe le fichier depuis ton appareil.";
  const hub=$("homeHub"), studio="https://himehitmann.github.io";
  const privateStudio="https://hime-liens-video.saslor-2204.chatgpt.site";
  const hosted=location.origin===privateStudio;
  const handoff=!local && !hosted;
  const platform=host=>/^(?:(?:www\.|m\.|music\.)?youtube\.com|(?:www\.)?youtu\.be|(?:www\.|m\.|vm\.|vt\.)?tiktok\.com)$/.test(host);
  let job=null;

  function link(value){
    const url=new URL(value.trim());
    if(url.protocol!=="https:" || url.username || url.password || url.port || value.length>4096)
      throw Error("Colle un lien HTTPS public, sans identifiant ni mot de passe.");
    url.hash="";
    return url;
  }
  function canonical(url){
    const id=url.searchParams.get("v");
    url.search="";
    if(/^\/watch\/?$/.test(url.pathname) && id)url.searchParams.set("v",id);
    return url.href
  }
  function update(){
    let fromApp=false;
    try{fromApp=platform(link(field.value).hostname)}catch{}
    status.textContent="";
    $("videoLinkHint").textContent=fromApp&&handoff?
      "Ouvre le studio privé dans un nouvel onglet. Accès réservé au propriétaire.":
      "Vidéos publiques que tu peux télécharger · 1 Gio maximum.";
    $("videoLinkHint").hidden=!hub.hidden&&!field.value;
    $("videoLinkActions").hidden=!hub.hidden&&!field.value
  }
  // An explicit click on Pages starts the same action in the owner's tab.
  // Never send cookies or the contents of the current project across sites.
  function openPrivate(url,edit){
    const value=canonical(url);
    const child=window.open(privateStudio+"/#"+new URLSearchParams({video:value}),"_blank");
    if(!child){status.textContent="Autorise l’ouverture du studio privé dans ton navigateur.";return}
    status.textContent="Continue dans l’onglet du studio privé.";
    if(location.origin!==studio)return;
    const stop=()=>{clearTimeout(timer);window.removeEventListener("message",ready)};
    const ready=e=>{
      if(e.origin!==privateStudio||e.source!==child||e.data!=="hime-video-ready")return;
      stop();child.postMessage({type:"hime-video",value,edit},privateStudio)
    };
    const timer=setTimeout(stop,90000);
    window.addEventListener("message",ready)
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
    if(e.defaultPrevented || job || exporting || document.querySelector("dialog[open]") ||
       e.target.closest?.("input,textarea,select,[contenteditable=true]"))return;
    const value=e.clipboardData?.getData("text/plain")?.trim();
    if(!value)return;
    try{
      const url=link(value);
      if(!platform(url.hostname) && !/\.(?:mp4|mov|webm|m4v)$/i.test(url.pathname))return;
    }catch{return}
    e.preventDefault();
    if(hub.hidden){
      $("workspace").classList.remove("library-folded");
      if(compactStudio.matches)showMedia(true)
    }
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
    if(navigator.onLine===false || document.documentElement.hasAttribute("data-hime-offline")){
      status.textContent="Reconnecte-toi pour récupérer une vidéo en ligne.";return
    }
    if(!local && navigator.serviceWorker?.controller && document.documentElement.dataset.himeRemote!=="on"){
      status.textContent="Active les services en ligne dans Projet → Utiliser hors connexion.";return
    }
    if(server && handoff){openPrivate(url,edit);return}
    const owner=project, inEditor=$("homeHub").hidden, task=job=new AbortController();
    const timeout=setTimeout(()=>task.abort("timeout"),660000);
    field.disabled=$("videoLinkImport").disabled=$("videoLinkSave").disabled=true;
    $("videoLinkActions").hidden=true;$("videoLinkBusy").hidden=false;
    $("videoLinkCancel").hidden=false;progress.removeAttribute("value");
    status.textContent=server?"Recherche de la meilleure qualité disponible…":"Récupération de la vidéo…";
    try{
      const options={signal:task.signal,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",redirect:"error"};
      if(server && hosted){
        Object.assign(options,{method:"POST",body:canonical(url),credentials:"same-origin"})
      }else if(server){
        const headers={"X-Hime":"local"};
        if(edit){
          const player=document.createElement("video");
          headers["X-Hime-Edit"]=["hevc:hvc1.1.6.L123.B0","av1:av01.0.08M.08","vp9:vp09.00.41.08"]
            .filter(pair=>player.canPlayType('video/mp4; codecs="'+pair.split(":")[1]+'"'))
            .map(pair=>pair.split(":")[0]).concat("h264").join(",")
        }
        Object.assign(options,{method:"POST",headers,body:url.href})
      }
      const res=await fetch(server?(hosted?"/video":"/voice-api/video"):url.href,options);
      if(!res.ok){
        if(server && hosted && [401,403].includes(res.status))throw Error("Rouvre le studio privé pour te reconnecter.");
        if(server && local && [404,405,501].includes(res.status))throw Error("Le service vidéo local est arrêté.");
        if(server && [422,429].includes(res.status) && res.headers.get("Content-Type")?.startsWith("text/plain")){
          throw Error((await res.text()).slice(0,250)||"Vidéo indisponible sur cette plateforme.")
        }
        throw Error(res.status===503?"Serveur occupé. Réessaie dans un instant.":"Ce site n’autorise pas le téléchargement ou le lien a expiré.")
      }
      status.textContent="Réception de la vidéo…";
      let file=await toFile(res,url,server);
      if(task.signal.aborted || owner!==project || inEditor!==$("homeHub").hidden)return;
      if(edit){
        const original=file;
        if(!local){
          progress.removeAttribute("value");
          file=await window.himeCompatibleVideo(file,task.signal,msg=>{status.textContent=msg});
          if(task.signal.aborted || owner!==project || inEditor!==hub.hidden)return
        }
        $("videoLinkCancel").hidden=true;
        status.textContent="Ouverture dans l’éditeur…";
        await window.himeOpenVideoFile(file);
        status.textContent=original!==file || res.headers.get("X-Hime-Converted")==="h264"?"Copie H.264 importée pour ce navigateur.":"Vidéo importée."
      }else{
        downloadBlob(file,file.name);
        status.textContent="Téléchargement lancé · "+prettySize(file.size)
      }
    }catch(error){
      status.textContent=task.signal.aborted?(task.signal.reason==="timeout"?"Délai dépassé. Réessaie.":"Transfert annulé."):
        error instanceof TypeError?(server?(local?"Vérifie que le serveur Hime local fonctionne.":"Service indisponible. Rouvre le studio privé et réessaie."):"Le site bloque la lecture directe ou ne répond pas. Importe le fichier depuis ton appareil."):error.message
    }finally{
      clearTimeout(timeout);job=null;
      field.disabled=$("videoLinkImport").disabled=$("videoLinkSave").disabled=false;
      $("videoLinkBusy").hidden=true;$("videoLinkActions").hidden=false
    }
  }
  form.onsubmit=e=>{e.preventDefault();transfer(true)};
  $("videoLinkSave").onclick=()=>transfer(false);
  function place(){
    if(job && !$("videoLinkCancel").hidden)job.abort();
    toggle.setAttribute("aria-expanded","false");
    field.value="";update();
    if(hub.hidden){
      $("videoHelp").before(form);form.hidden=true
    }else{
      $("homeVideo").append(form);form.hidden=false
    }
  }
  new MutationObserver(place).observe(hub,{attributes:true,attributeFilter:["hidden"]});
  place();
  if((hosted||local) && location.hash.startsWith("#video="))studioReady.then(()=>{
    const value=new URLSearchParams(location.hash.slice(1)).get("video");
    history.replaceState(history.state,"",location.pathname+location.search);
    try{if(!platform(link(value).hostname))return}catch{return}
    requestAnimationFrame(()=>{
      if(hub.hidden)return;
      field.value=value;update();field.focus();
      // A pasted fragment by itself only prefills the form, never starts a fetch.
      if(!hosted || !window.opener)return;
      function receive(e){
        if(e.origin!==studio || e.source!==window.opener || e.data?.type!=="hime-video")return;
        window.removeEventListener("message",receive);
        if(!hub.hidden && !job && e.data.value===value && field.value===value && typeof e.data.edit==="boolean")
          transfer(e.data.edit)
      }
      window.addEventListener("message",receive);
      setTimeout(()=>window.removeEventListener("message",receive),10000);
      window.opener.postMessage("hime-video-ready",studio)
    })
  });
})();
