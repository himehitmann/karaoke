// Optional browser upload. Merely opening the studio never loads Google code.
// https://developers.google.com/identity/oauth2/web/guides/use-token-model
// https://developers.google.com/youtube/v3/guides/using_resumable_upload_protocol
const HimeYouTube=(()=>{
  const scope="https://www.googleapis.com/auth/youtube.upload";
  const path="/upload/youtube/v3/videos";
  const endpoint="https://youtube.googleapis.com"+path+"?uploadType=resumable&part=snippet,status&notifySubscribers=false";
  const chunkSize=4*1024*1024;
  const visibility=["private","unlisted","public"];
  const badClient="Indique l’identifiant public du client OAuth Web Google.";
  const uncertain="Envoi non confirmé. Vérifie YouTube Studio avant de réessayer.";
  const oauth=()=>globalThis.google?.accounts?.oauth2;
  let prepared="",loading=false,sending=false;
  function validClientId(id){
    return typeof id==="string"&&id.length<=256&&/^\d+(?:-[a-zA-Z0-9_-]+)?\.apps\.googleusercontent\.com$/.test(id.trim())
  }
  function validate({title,description="",privacy,madeForKids,synthetic}={}){
    if(typeof title!=="string"||!title.trim()||[...title].length>100)
      return "Choisis un titre de 1 à 100 caractères.";
    if(typeof description!=="string"||new TextEncoder().encode(description).byteLength>5000)
      return "Raccourcis la description à 5 000 octets UTF-8 maximum.";
    if(/[<>]/.test(title+description))return "Retire les signes < et > du titre et de la description.";
    if(!visibility.includes(privacy))return "Choisis la visibilité de la vidéo.";
    if(madeForKids!==undefined&&typeof madeForKids!=="boolean")return "Vérifie le public de la vidéo.";
    if(synthetic!==undefined&&typeof synthetic!=="boolean")return "Vérifie la déclaration de contenu modifié.";
    return ""
  }
  function stopped(){return new DOMException("Envoi interrompu.","AbortError")}
  function check(signal){if(signal?.aborted)throw stopped()}
  // Abort before consent or during a wait. Late GIS callbacks cannot start a transfer.
  function pending(signal,ms,timeout,start){
    return new Promise((resolve,reject)=>{
      check(signal);
      let cleanup,done=false;
      const cancel=()=>finish(stopped());
      const timer=setTimeout(()=>finish(timeout),ms);
      function finish(error,value){
        if(done)return;
        done=true;
        clearTimeout(timer);
        signal?.removeEventListener("abort",cancel);
        cleanup?.();
        if(error)reject(error);else resolve(value)
      }
      signal?.addEventListener("abort",cancel,{once:true});
      try{cleanup=start?.(finish)}catch{finish(Error("Connexion à Google impossible. Vérifie le client OAuth et les fenêtres de connexion."))}
    })
  }
  async function prepare({clientId,signal}={}){
    check(signal);
    if(!validClientId(clientId))throw Error(badClient);
    if(loading||sending)throw Error("Une connexion à YouTube est déjà en cours.");
    loading=true;prepared="";
    try{
      if(!oauth()?.initTokenClient){
        const failure=Error("Google ne répond pas. Vérifie la connexion ou ouvre YouTube Studio.");
        await pending(signal,20000,failure,finish=>{
          const script=document.createElement("script");
          script.src="https://accounts.google.com/gsi/client";
          script.async=true;
          script.onload=()=>finish(oauth()?.initTokenClient?null:failure);
          script.onerror=()=>finish(failure);
          document.head.append(script);
          return ()=>{script.onload=script.onerror=null;script.remove()}
        })
      }
      check(signal);
      prepared=clientId.trim();
      return true
    }finally{loading=false}
  }
  function authorize(clientId,signal){
    return pending(signal,180000,Error("La demande de connexion a expiré. Réessaie."),finish=>{
      const api=oauth();
      const client=api.initTokenClient({
        client_id:clientId,scope,include_granted_scopes:false,prompt:"select_account",
        error_callback:err=>finish(Error(err?.type==="popup_failed_to_open"?
          "Autorise la fenêtre de connexion Google pour continuer.":"Connexion à Google interrompue.")),
        callback:response=>{
          if(response?.error||typeof response?.access_token!=="string"||!response.access_token||
            typeof response.scope!=="string"||!response.scope.split(/\s+/).includes(scope))
            return finish(Error("Google n’a pas autorisé l’envoi à YouTube."));
          finish(null,response.access_token)
        }
      });
      // Keep this in the synchronous part of the button's click handler.
      client.requestAccessToken()
    })
  }
  function sessionUrl(location){
    let u;
    try{u=new URL(location)}catch{}
    // Never let an arbitrary Location or a redirect receive a bearer token or media.
    if(!u||!["https://youtube.googleapis.com","https://www.googleapis.com"].includes(u.origin)||
       u.username||u.password||u.hash||u.pathname!==path||!u.searchParams.get("upload_id"))
      throw Error("Adresse de transfert YouTube invalide. Ouvre YouTube Studio.");
    return u.href
  }
  function failure(status){
    if(status===401)return Error("Connexion expirée. Vérifie YouTube Studio puis reconnecte-toi.");
    if(status===403)return Error("Envoi refusé. Vérifie les droits de ta chaîne, l’activation de YouTube Data API et le quota.");
    if(status===404||status===410)return Error("Session de transfert expirée. Vérifie YouTube Studio avant de relancer.");
    if(status===429)return Error("Limite de YouTube atteinte. Réessaie plus tard.");
    if(status===400)return Error("YouTube a refusé la vidéo ou ses informations. Vérifie le fichier, le titre et la description.");
    return Error(uncertain)
  }
  async function request(url,method,headers,body,token,signal){
    check(signal);
    const cancel=new AbortController(),abort=()=>cancel.abort();
    signal?.addEventListener("abort",abort,{once:true});
    const timer=setTimeout(abort,120000);
    try{
      // The browser supplies Content-Length for each Blob, including the empty status probe.
      const res=await fetch(url,{method,headers:{Authorization:"Bearer "+token,...headers},body,
        signal:cancel.signal,redirect:"error",credentials:"omit",mode:"cors",cache:"no-store"});
      check(signal);
      let status=res.status;
      if(status===200&&res.headers.get("X-Http-Status-Code-Override")==="308")status=308;
      const range=res.headers.get("Range");
      let data=null;
      if(method==="PUT"&&(status===200||status===201)){
        try{data=await res.json()}
        catch(error){
          // A CORS response may expose Range but not the override or body length.
          if(status===200&&range)status=308;else throw error
        }
      }
      check(signal);
      return {status,range,data,location:res.headers.get("Location"),retry:res.headers.get("Retry-After")}
    }catch{
      check(signal);
      // A dropped final response may mask success. Probe the same session, never POST twice.
      return {status:0}
    }finally{
      clearTimeout(timer);signal?.removeEventListener("abort",abort)
    }
  }
  async function wait(signal,retry,delay){
    const ms=retry?(/^\d+$/.test(retry)?Number(retry)*1000:Date.parse(retry)-Date.now()):0;
    if(ms>60000)throw Error("YouTube demande une pause. Vérifie YouTube Studio avant de relancer plus tard.");
    const duration=Math.max(ms||0,delay);
    if(duration>0)await pending(signal,duration,null)
  }
  async function transfer(file,type,token,url,signal,progress){
    const size=file.size;
    let offset=0,attempt=0,probe=false,override=true;
    for(;;){
      check(signal);
      const end=Math.min(offset+chunkSize,size);
      const range=probe?"bytes */"+size:"bytes "+offset+"-"+(end-1)+"/"+size;
      const chunk=probe?new Blob([]):file.slice(offset,end,type);
      // Ask Google's upload server to surface "resume incomplete" as 200 + override.
      // Browsers can treat a literal 308 as a redirect. Never follow one.
      const headers={"Content-Type":type,"Content-Range":range};
      if(override&&(probe||end<size))headers["X-GUploader-No-308"]="yes";
      const res=await request(url,"PUT",headers,chunk,token,signal);
      if(res.status===200||res.status===201){
        const id=res.data?.id,privacy=res.data?.status?.privacyStatus;
        if(typeof id!=="string"||!/^[-_A-Za-z0-9]{1,128}$/.test(id))throw Error(uncertain);
        progress(1,"Vidéo reçue par YouTube.");
        return {id,url:"https://www.youtube.com/watch?v="+id,privacy:visibility.includes(privacy)?privacy:""}
      }
      if(res.status===308){
        const match=res.range?.match(/^bytes=0-(\d+)$/i);
        if(res.range&&!match)throw Error(uncertain);
        const next=match?Number(match[1])+1:0;
        if(next<offset||next>end)throw Error(uncertain);
        if(next>offset){
          offset=next;attempt=0;
          progress(Math.min(.99,offset/size),"Envoi à YouTube…")
        }else if(++attempt>3)throw Error(uncertain);
        await wait(signal,res.retry,attempt?1000*2**(attempt-1):0);
        probe=offset===size;
        continue
      }
      if(![0,500,502,503,504].includes(res.status)||++attempt>3)throw failure(res.status);
      // Some CORS preflights reject the optional override header. Probe with
      // standard resumable headers before resending any part of the media.
      if(!res.status&&headers["X-GUploader-No-308"])override=false;
      progress(Math.min(.99,offset/size),"Vérification du dernier envoi avant reprise…");
      await wait(signal,res.retry,1000*2**(attempt-1));
      probe=true
    }
  }
  async function upload(file,{clientId,title,description="",privacy,madeForKids,synthetic,signal,onProgress}={}){
    check(signal);
    if(sending)throw Error("Un envoi est déjà en cours.");
    if(!validClientId(clientId))throw Error(badClient);
    if(prepared!==clientId.trim()||!oauth()?.initTokenClient)throw Error("Active d’abord la connexion à Google.");
    const problem=validate({title,description,privacy,madeForKids,synthetic});
    if(problem)throw Error(problem);
    if(!(file instanceof Blob)||!file.size||file.size>256*1024**3)throw Error("Vérifie le fichier vidéo et sa taille.");
    const type=file.type.split(";")[0].toLowerCase()||(/\.webm$/i.test(file.name)?"video/webm":/\.mp4$/i.test(file.name)?"video/mp4":"");
    if(!["video/mp4","video/webm"].includes(type))throw Error("Exporte d’abord une vidéo MP4 ou WebM.");
    const metadata={snippet:{title,description},status:{privacyStatus:privacy,
      selfDeclaredMadeForKids:madeForKids,containsSyntheticMedia:synthetic}};
    const progress=(value,message)=>{try{onProgress?.(value,message)}catch{}};
    sending=true;
    try{
      progress(0,"Choisis le compte Google de ta chaîne.");
      const token=await authorize(prepared,signal);
      progress(0,"Préparation de l’envoi à YouTube…");
      const res=await request(endpoint,"POST",{"Content-Type":"application/json; charset=UTF-8",
        "X-Upload-Content-Length":String(file.size),"X-Upload-Content-Type":type},
        JSON.stringify(metadata),token,signal);
      if(res.status!==200&&res.status!==201)throw failure(res.status);
      return await transfer(file,type,token,sessionUrl(res.location),signal,progress)
    }finally{sending=false}
  }
  return {validClientId,validate,prepare,upload}
})();
