/* Explicit, single-file imports. A pasted URL is never fetched in the background. */
(() => {
  "use strict";
  const form=$("videoLinkForm"), field=$("videoLink"), toggle=$("openVideoLink");
  const status=$("videoLinkStatus"), progress=$("videoLinkProgress");
  const local=location.hostname==="127.0.0.1" && location.protocol==="http:";
  const maxBytes=1024**3, sizeError="Vidéo de plus de 1 Gio. Importe le fichier depuis ton appareil.";
  const hub=$("homeHub");
  // The key stays in the owner's browser. Only accept service addresses
  // signed by this installation. Never accept arbitrary URLs or redirects.
  const keyName="hime:video:access",bindingName="hime:video:host";
  const installation="020cc585f0488e6455cacb3aca1b4382600ee2cf2f8bfb88af53ea4ae81fae6d";
  const encoder=new TextEncoder();
  const hex=buf=>Array.from(new Uint8Array(buf),n=>n.toString(16).padStart(2,"0")).join("");
  const digest=data=>crypto.subtle.digest("SHA-256",data);
  async function binding(key,spec){
    const match=/^([-a-z0-9]{1,63}\.(?:vercel\.app|tmp\.now))\.(0|\d{13})\.([\w-]{43})$/.exec(spec||"");
    if(!match||!key)return;
    const [,host,until,proof]=match;
    if(host.endsWith(".tmp.now")!==Boolean(Number(until)))return;
    const hash=await digest(encoder.encode(key));
    if(hex(await digest(hash))!==installation)return;
    const mac=await crypto.subtle.importKey("raw",encoder.encode(hex(hash)),{name:"HMAC",hash:"SHA-256"},false,["verify"]);
    const bytes=Uint8Array.from(atob(proof.replace(/-/g,"+").replace(/_/g,"/")+"="),c=>c.charCodeAt(0));
    if(await crypto.subtle.verify("HMAC",mac,bytes,encoder.encode("hime-video/"+host+"."+until)))
      return {url:"https://"+host+"/api/video",until:Number(until),key}
  }
  // The domain can be updated with the studio. A binding is not a credential:
  // the existing owner's key has to validate it before any outbound request.
  const provisioned="rapid-crater-zhzehyb.tmp.now.1798504385349.40juIMaNzRV5TrAPuysxXDC-QLy4eVSMMSFs4fkydgs";
  async function activate(){
    if(location.origin!=="https://himehitmann.github.io")return;
    const link=/^#(?:acces-video=([\w-]{43})&)?service-video=(.*)$/.exec(location.hash);
    if(link)history.replaceState(history.state,"",location.pathname+location.search);
    let access="",spec="";
    try{access=localStorage.getItem(keyName)||"";spec=localStorage.getItem(bindingName)||""}catch{}
    const proposedKey=link?.[1]||access;
    const [current,requested]=await Promise.all([
      binding(access,spec), link&&binding(proposedKey,link[2])
    ]);
    let selected=current,selectedSpec=spec;
    const newer=(candidate)=>candidate&&(!selected||!candidate.until||
      (selected.until&&candidate.until>selected.until));
    if(newer(requested)){selected=requested;selectedSpec=link[2]}
    if(selected?.until){
      const updated=await binding(selected.key,provisioned);
      if(newer(updated)){selected=updated;selectedSpec=provisioned}
    }
    let message=requested?"Liens vidéo activés sur ce navigateur. Colle ton premier lien.":
      proposedKey?"Lien d’activation invalide. Rouvre ton lien personnel depuis GitHub.":
      "Ouvre d’abord ton lien personnel d’activation dans ce navigateur.";
    if(requested&&selected?.until&&Date.now()>=selected.until)message="Accès enregistré. Connecte ton service vidéo permanent depuis GitHub.";
    if(selected&&(selectedSpec!==spec||selected.key!==access))try{
      localStorage.setItem(keyName,selected.key);
      localStorage.setItem(bindingName,selectedSpec)
    }catch{message="Liens vidéo activés pour cet onglet seulement."}
    if(link)studioReady.then(()=>requestAnimationFrame(()=>{if(!field.value&&!job)status.textContent=message}));
    return selected
  }
  let connection=activate().catch(()=>undefined);
  window.addEventListener("storage",e=>{
    if(!e.key||e.key===keyName||e.key===bindingName){
      forget();
      connection=activate().catch(()=>undefined)
    }
  });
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
    const path=url.pathname.replace(/\/$/,"");
    if(/(^|\.)tiktok\.com$/.test(url.hostname)){
      const short=/^(vm|vt)\./.test(url.hostname);
      if(short?/^\/[a-z0-9_-]{4,48}$/i.test(path):/^\/(?:@[a-z0-9._]{1,48}\/video\/[0-9]{10,24}|t\/[a-z0-9_-]{4,48})$/i.test(path))
        return short?url.origin+path:"https://www.tiktok.com"+path;
      throw Error("Colle le lien d’une vidéo TikTok, par exemple depuis Partager → Copier le lien.")
    }
    const ids=url.searchParams.getAll("v");
    const id=url.hostname.endsWith("youtu.be")?path.slice(1):
      path==="/watch"&&ids.length===1?ids[0]:/^\/(?:shorts|embed|live)\/([\w-]{11})$/.exec(path)?.[1];
    if(!id||!/^[-\w]{11}$/.test(id))throw Error("Colle le lien d’une vidéo YouTube ou d’un Short.");
    return "https://www.youtube.com/watch?v="+id
  }
  // An ID is stable across share tracking, mobile URLs and creator renames.
  // Never case-fold shortcodes or store the input URL in the project.
  async function sourceKey(body){
    if(!body||!globalThis.crypto?.subtle)return "";
    const id=/^https:\/\/www\.tiktok\.com\/@[^/]+\/video\/(\d+)$/.exec(body)?.[1];
    return hex(await digest(encoder.encode(id?"tiktok/"+id:body)))
  }
  function checkRemote(){
    if(navigator.onLine===false||document.documentElement.hasAttribute("data-hime-offline"))
      throw Error("Reconnecte-toi pour récupérer une vidéo en ligne.");
    if(!local&&navigator.serviceWorker?.controller&&document.documentElement.dataset.himeRemote!=="on")
      throw Error("Active les services en ligne dans Projet → Utiliser hors connexion.")
  }
  const browse=$("videoLinkBrowse"),picker=$("videoLinkFile");
  let attach="";
  function recovery(body=""){
    attach=body;browse.hidden=!body
  }
  function update(){
    recovery();
    status.textContent="";
    $("videoLinkHint").textContent="Vidéo publique autorisée · Meilleure qualité accessible · 1 Gio maximum";
    $("videoLinkHint").hidden=!hub.hidden&&!field.value;
    $("videoLinkActions").hidden=!hub.hidden&&!field.value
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
  async function toFile(response,url,server,online,signal,report){
    const size=Number(online&&response.headers.get("X-Hime-Total")||response.headers.get("Content-Length"))||0;
    const split=online?Number(response.headers.get("X-Hime-Split")):0;
    if(size>maxBytes){await response.body?.cancel();throw Error(sizeError)}
    if(!response.body)throw Error("Aucun fichier reçu.");
    let received=0;
    progress.removeAttribute("value");
    if(size>0){progress.max=size;progress.value=0}
    const stream=response.body.pipeThrough(new TransformStream({transform(chunk,controller){
      received+=chunk.length;
      if(received>maxBytes)throw Error(sizeError);
      if(size>0)progress.value=received;
      controller.enqueue(chunk)
    }}),{signal});
    const blob=await new Response(stream).blob();
    signal.throwIfAborted();
    if(size&&!response.headers.has("Content-Encoding")&&blob.size!==size)
      throw Error("Transfert incomplet. Réessaie.");
    const head=new Uint8Array(await blob.slice(0,12).arrayBuffer());
    const mp4=String.fromCharCode(...head.slice(4,8))==="ftyp";
    const webm=head[0]===0x1a && head[1]===0x45 && head[2]===0xdf && head[3]===0xa3;
    if(!mp4&&!webm)throw Error("Ce lien ne donne pas un fichier vidéo. Utilise un lien direct MP4, MOV ou WebM.");
    const mov=mp4&&String.fromCharCode(...head.slice(8,12))==="qt  ";
    const suffix=webm?"webm":mov?"mov":"mp4";
    let name=server?response.headers.get("X-Hime-Title"):url.pathname.split("/").pop();
    try{name=decodeURIComponent(name||"Video")}catch{name="Video"}
    name=safeName(name.replace(/\.(?:mp4|webm|mov|m4v)$/i,"").replace(/[\u202a-\u202e\u2066-\u2069]/g,""))+"."+suffix;
    if(split!==0){
      if(!mp4||!Number.isSafeInteger(split)||split<12||split>=blob.size)throw Error("Pistes vidéo et son incomplètes.");
      progress.removeAttribute("value");
      const video=new File([blob.slice(0,split)],name,{type:"video/mp4"});
      const audio=new File([blob.slice(split)],"audio.m4a",{type:"audio/mp4"});
      return window.himeJoinVideo(video,audio,signal,report)
    }
    return new File([blob],name,{type:mov?"video/quicktime":"video/"+suffix})
  }
  function localHeaders(edit){
    const headers={"X-Hime":"local"};
    if(edit){
      const player=document.createElement("video");
      headers["X-Hime-Edit"]=["hevc:hvc1.1.6.L123.B0","av1:av01.0.08M.08","vp9:vp09.00.41.08"]
        .filter(pair=>player.canPlayType('video/mp4; codecs="'+pair.split(":")[1]+'"'))
        .map(pair=>pair.split(":")[0]).concat("h264").join(",")
    }
    return headers
  }
  // A short-lived handoff for actions on the same original in this tab.
  // Never reuse a transcoded copy for download. Do not retain direct URLs.
  let recent=null,release;
  function forget(){clearTimeout(release);recent=null}
  window.addEventListener("pagehide",forget);
  async function receive(url,server,edit,task,report,body,key,combined=false){
    const signal=task.signal,online=server&&!local;
    const options={signal,credentials:"omit",cache:"no-store",referrerPolicy:"no-referrer",redirect:"error"};
    let relay;
    if(server){
      const headers=local?localHeaders(edit):{"X-Hime-Video":combined?"combined":"best"};
      if(online){
        if(!combined){
          const hit=recent&&recent.body===body&&recent.until>Date.now();
          if(hit&&!edit)return {file:recent.original,format:recent.format,combined:false,converted:false};
          if(key){
            report("Recherche dans tes projets…");
            const stored=await HimeProjects.findVideo(key,edit,signal);
            signal.throwIfAborted();
            if(stored)return {...stored,reused:true}
          }
          if(hit&&recent&&recent.body===body){
            const {original,format,alternative}=recent;
            // Decoding an unfamiliar codec may fetch the converter.
            checkRemote();
            try{
              const file=await window.himeCompatibleVideo(original,signal,report);
              return {file,original,format,combined:false,converted:file!==original}
            }catch(e){
              if(signal.aborted||!alternative)throw e;
              return receive(url,server,edit,task,report,body,key,true)
            }
          }
        }
        checkRemote();
        const active=await connection;
        if(!active)throw Error("Depuis ton GitHub privé, ouvre « Activer les liens vidéo » une fois dans ce navigateur.");
        if(active.until&&Date.now()>=active.until)throw Error("Essai terminé. Connecte ton service vidéo permanent depuis GitHub. Les vidéos de tes projets restent disponibles.");
        relay=active.url;
        headers.Authorization="Bearer "+active.key
      }else checkRemote();
      Object.assign(options,{method:"POST",headers,body});
      report(combined?"Recherche d’une version compatible avec le son…":"Recherche de la meilleure qualité disponible…")
    }else checkRemote();
    signal.throwIfAborted();
    let res=await fetch(server?(local?"/voice-api/video":relay):url.href,options);
    // Previous installations reported missing public metadata even for some
    // valid videos. One authenticated handover for this exact legacy response.
    // Never switch on a login, explicit refusal, invalid link or rate limit.
    if(online&&!combined&&res.status===422&&body.startsWith("https://www.tiktok.com/")&&
       res.headers.get("content-type")?.startsWith("text/plain")){
      const detail=(await res.text()).trim();
      const legacy="TikTok ne donne pas accès aux informations de cette vidéo. Vérifie sa disponibilité.";
      if(detail!==legacy)throw Error(detail.slice(0,250)||"Cette vidéo n’est pas disponible.");
      const owner=await connection;
      const alternate=await binding(owner?.key,provisioned);
      if(!alternate||alternate.url===relay||(alternate.until&&Date.now()>=alternate.until))throw Error(detail);
      signal.throwIfAborted();
      report("Vérification du lien avec le service mis à jour…");
      res=await fetch(alternate.url,options)
    }
    if(!res.ok){
      if(server&&local&&[404,405,501].includes(res.status))throw Error("Le service vidéo local est arrêté.");
      if(server&&[400,403,413,422,429,504].includes(res.status)&&res.headers.get("Content-Type")?.startsWith("text/plain"))
        throw Error((await res.text()).slice(0,250)||"Vidéo indisponible sur cette plateforme.");
      await res.body?.cancel();
      if(res.status===429||res.status===503)throw Error("Service vidéo occupé. Réessaie dans un instant.");
      throw Error("Ce site n’autorise pas le téléchargement ou le lien a expiré.")
    }
    const dimensions=online&&res.headers.get("X-Hime-Format");
    const format=dimensions&&/^\d+x\d+$/.test(dimensions)?" · "+dimensions.replace("x"," × "):"";
    report("Réception de la vidéo"+format+"…");
    try{
      const original=await toFile(res,url,server,online,signal,report);
      if(online&&!combined&&original.size<=256*1024**2){
        recent={original,body:options.body,format,edit,until:Date.now()+120000,
          alternative:res.headers.get("X-Hime-Alternative")==="1"};
        release=setTimeout(forget,120000)
      }
      let file=original;
      if(edit&&!local){
        progress.removeAttribute("value");
        file=await window.himeCompatibleVideo(original,signal,report)
      }
      return {file,original,format,combined,converted:file!==original||server&&res.headers.get("X-Hime-Converted")==="h264"}
    }catch(error){
      if(signal.aborted||combined||!online||res.headers.get("X-Hime-Alternative")!=="1")throw error;
      report("Recherche d’une version compatible avec le son…");
      return receive(url,server,edit,task,report,body,key,true)
    }
  }
  browse.onclick=()=>{picker.value="";picker.click()};
  picker.onchange=()=>{
    const file=picker.files?.[0];
    if(!file||!attach||job)return;
    try{if(attach!==canonical(link(field.value)))return}catch{return}
    transfer(true,file)
  };
  async function transfer(edit,supplied=null){
    if(job)return;
    let url;
    try{url=link(field.value)}catch{
      status.textContent="Colle le lien HTTPS d’une vidéo publique.";field.focus();return
    }
    const server=platform(url.hostname);
    let body;
    recovery();
    const owner=project, inEditor=$("homeHub").hidden, task=job=new AbortController();
    const timeout=setTimeout(()=>task.abort("timeout"),660000);
    field.disabled=$("videoLinkImport").disabled=$("videoLinkSave").disabled=true;
    $("videoLinkActions").hidden=true;$("videoLinkBusy").hidden=false;
    $("videoLinkCancel").hidden=false;progress.removeAttribute("value");
    status.textContent=server?"Recherche de la meilleure qualité disponible…":"Récupération de la vidéo…";
    try{
      const report=msg=>{if(!task.signal.aborted)status.textContent=msg};
      body=server?canonical(url):"";
      const key=!local?await sourceKey(body):"";
      let media;
      if(supplied){
        if(supplied.size>maxBytes)throw Error(sizeError);
        // Keep a manually matched file local. Never label it as the original
        // offered by the platform and never use it to answer Download.
        checkRemote();
        const file=await window.himeCompatibleVideo(supplied,task.signal,report);
        media={file,converted:file!==supplied,format:"",combined:true}
      }else media=await receive(url,server,edit,task,report,body,key);
      const {file,format,converted,combined,original,reused}=media;
      task.signal.throwIfAborted();
      if(owner!==project||inEditor!==hub.hidden)return;
      if(edit){
        $("videoLinkCancel").hidden=true;
        report("Ouverture dans l’éditeur…");
        await window.himeOpenVideoFile(file);
        const clipId=selected()?.clips?.[0]?.id;
        if(key&&clipId)await HimeProjects.rememberVideo(key,clipId,{format,converted,combined,original});
        const info=(reused?"Vidéo retrouvée sur cet appareil":supplied?"Fichier vidéo importé":converted?"Copie H.264 importée":combined?"Version compatible importée":"Vidéo importée")+format;
        report(info);
        if(form.hidden)notify(info)
      }else{
        downloadBlob(file,file.name);
        report("Téléchargement lancé"+format+" · "+prettySize(file.size)+" · Sans réencodage")
      }
    }catch(error){
      if(task.signal.aborted)forget();
      else if(body&&!local)recovery(body);
      status.textContent=task.signal.aborted?(task.signal.reason==="timeout"?"Délai dépassé. Réessaie.":"Transfert annulé."):
        error instanceof TypeError?(server?(local?"Vérifie que le serveur Hime local fonctionne.":"Service vidéo inaccessible. Réessaie ici ou dépose le fichier dans Hime."):"Le site bloque la lecture directe ou ne répond pas. Importe le fichier depuis ton appareil."):error.message;
      if(form.hidden)notify(status.textContent)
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
  if(location.hash.startsWith("#video="))studioReady.then(()=>{
    const value=new URLSearchParams(location.hash.slice(1)).get("video");
    history.replaceState(history.state,"",location.pathname+location.search);
    try{if(!platform(link(value).hostname))return}catch{return}
    requestAnimationFrame(()=>{if(!hub.hidden&&!field.value){field.value=value;update();field.focus()}})
  });
})();
