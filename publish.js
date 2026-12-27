// The exported file and the platform drafts only live for this export.
// Opening the publication panel never contacts a third party.
const HimePublish=(()=>{
  const sites={
    youtube:{name:"YouTube",id:"publishYT",url:"https://www.youtube.com/upload"},
    rednote:{name:"RedNote",id:"publishRed",url:"https://creator.xiaohongshu.com/publish/publish"},
    tiktok:{name:"TikTok",id:"publishTik",url:"https://www.tiktok.com/tiktokstudio/upload"},
    instagram:{name:"Instagram",id:"publishIG",url:"https://www.instagram.com/"}
  };
  let action=0,output=null,drafts={},site="youtube",prepared="",job=null,uploaded=false,custom=null;
  const message=text=>{$("publishStatus").textContent=text};
  const clean=value=>String(value||"").replace(/[<>\r\n]+/g," ").replace(/\s+/g," ").trim();
  const trim=(text,n)=>[...text].length<=n?text:[...text].slice(0,n-1).join("").trimEnd()+"…";
  const bytes=text=>new TextEncoder().encode(text).length;
  function fit(text,n){
    if(bytes(text)<=n)return text;
    let size=0,out="";
    for(const ch of text){
      size+=bytes(ch);
      if(size>n-3)break;
      out+=ch
    }
    return out.trimEnd()+"…"
  }
  function signature(seq){
    return JSON.stringify([seq.speed,seq.duration,...seq.parts.map(p=>[p.track.id,p.track.title,p.track.artist,p.track.musicCredit,p.start,p.end])])
  }
  function compose(data,platform){
    const {seq,range,settings}=data,parts=seq.parts,first=parts[0]?.track;
    const one=parts.length===1;
    const trackTitle=first?.directVideo?clean(first.title||first.clips?.[0]?.name).replace(/\.(mp4|mov|webm|m4v|mkv|avi)$/i,""):clean(first?.title);
    const song=[clean(first?.artist),trackTitle].filter(Boolean).join(" — ");
    const projectName=clean(data.title);
    const name=one&&song&&(range||!projectName||/^(ma playlist|projet \d+)$/i.test(projectName))?song:projectName;
    const title=trim(clean(range?.hook)||(name||song||"Ma vidéo")+(range?" · Extrait":""),platform==="rednote"?20:100);
    const vertical=["tall","square","portrait"].includes(settings.format);
    const short=vertical&&(seq.outputDuration??seq.duration)<=180;
    const captions=settings.lyricsOn&&parts.some(p=>p.track.cues?.some(c=>c.text));
    const social=platform==="rednote"||platform==="tiktok";
    const tags=[platform==="youtube"&&short?"#Shorts":platform==="instagram"?"#Reels":"",
      captions?(settings.karaokeOn?"#Karaoke":"#Lyrics"):social?(one?"#MontageVideo":"#Playlist"):""].filter(Boolean).join(" ");
    let text;
    if(custom&&custom.key===signature(seq)&&platform==="youtube")text=custom.text;
    else if(one)text=first.musicCredit?himeDescription(seq,"short","").text:song;
    else text=himeDescription(seq,platform==="youtube"?"youtube":"short","").text;
    const append=tags.split(" ").filter(tag=>tag&&!text.toLowerCase().includes(tag.toLowerCase())).join(" ");
    const body=platform==="rednote"?trim(text,1000-[...append].length-2):fit(text,platform==="youtube"?5000-bytes(append)-2:1800);
    return {title,description:[body,append].filter(Boolean).join("\n\n")}
  }
  function read(){
    return {title:$("publishName").value.trim(),description:$("publishText").value.trim()}
  }
  function caption(){
    const {title,description}=read();
    const combined=[title,description].filter(Boolean).join("\n\n");
    // A clipped RedNote title is already present in the full clip name.
    // Its separate title field also leaves all 1,000 characters for credits.
    if(description.startsWith(title.replace(/…$/,""))||site==="rednote"&&[...combined].length>1000)return description;
    return combined
  }
  function update(){
    const {title,description}=read(),youtube=site==="youtube",red=site==="rednote";
    const nameSize=[...title].length,bodySize=[...description].length;
    $("publishCount").textContent=red?"Titre "+nameSize+"/20 · Description "+bodySize+"/1 000":
      nameSize+(youtube?" / 100":"")+" caractères · "+(youtube?bytes(description)+" / 5 000 octets":bodySize+" caractères");
    const problem=youtube?HimeYouTube.validate({title,description,privacy:$("ytPrivacy").value}):red&&(nameSize>20||bodySize>1000);
    $("publishCount").dataset.invalid=String(!!problem);
    $("publishGo").disabled=!title||!!job;
    $("ytSend").textContent=({public:"Publier sur YouTube",unlisted:"Envoyer en non répertorié",private:"Envoyer en privé"})[$("ytPrivacy").value];
    $("ytSend").disabled=!!job||uploaded||!output?.file||!prepared;
    $("ytPrepare").disabled=!!job||!output?.file;
    $("ytSetup").hidden=!!prepared;$("ytSettings").hidden=!prepared;
    $("publishDirect").hidden=!youtube||!output?.file;
    $("publishShare").hidden=!output?.share;
    $("ytStop").hidden=$("ytProgress").hidden=!job;
    $("ytStop").textContent=job?.send?"Annuler l’envoi":"Annuler la connexion";
    for(const id of ["ytClient","ytPrivacy","ytAudience","ytSynthetic","ytForget","publishName","publishText",
        ...Object.values(sites).map(item=>item.id),"publishClose","publishShare","publishCopyName","publishCopyText","publishSave"])
      $(id).disabled=!!job
  }
  function switchSite(key){
    if(job||!output)return;
    if(drafts[site])drafts[site]=read();
    action++;$("publishManual").hidden=$("publishLink").hidden=true;site=key;
    for(const [k,item] of Object.entries(sites))$(item.id).setAttribute("aria-pressed",String(k===site));
    const draft=drafts[site]??=compose(output,site);
    $("publishName").value=draft.title;$("publishText").value=draft.description;
    $("publishGo").textContent="Copier et ouvrir "+sites[site].name;
    handoffHint();
    $("ytResult").hidden=!uploaded||site!=="youtube";
    message("");update()
  }
  function handoffHint(){
    const save=(site==="rednote"||site==="tiktok")&&needsDownload()?"Le fichier sera téléchargé. ":"";
    $("publishHint").textContent=save+(site==="youtube"?
      "Sélectionne la vidéo sur YouTube et colle la description. Le titre se copie séparément.":
      site==="rednote"?"Dans RedNote (Xiaohongshu), choisis la vidéo, colle la légende et confirme. Le titre se copie aussi séparément.":
      "Sur "+sites[site].name+", choisis la vidéo, colle le texte et confirme la publication.");
  }
  async function copy(text,id){
    const stamp=++action;
    $("publishManual").hidden=true;
    try{
      await navigator.clipboard.writeText(text);
      if(!job&&stamp===action)message("Texte copié.")
    }catch{
      if(job||stamp!==action)return;
      const field=$(id).value.trim()===text?$(id):$("publishManual");
      if(field.id==="publishManual"){field.value=text;field.hidden=false}
      field.focus();field.select();
      message("Copie automatique indisponible. Copie le texte sélectionné avec Ctrl+C ou ⌘C.")
    }
  }
  function handoff(){
    if(job||!output)return;
    const {title,description}=read();
    if(!title)return;
    const text=site==="youtube"?description:caption();
    // Start the clipboard operation and navigation within the same click.
    // No title, file path, description or credential is put into a URL.
    if(text)copy(text,"publishText");
    if((site==="rednote"||site==="tiktok")&&needsDownload())$("videoDownload").click();
    try{window.open(sites[site].url,"_blank","noopener,noreferrer")}
    catch{message("Autorise l’ouverture de la plateforme dans un nouvel onglet.")}
    $("publishLink").href=sites[site].url;
    $("publishLink").textContent="Ouvrir "+sites[site].name+" si l’onglet est bloqué";
    $("publishLink").hidden=false
  }
  async function share(){
    if(job||!output?.share)return;
    const stamp=++action;
    try{
      await navigator.share({files:[output.share],title:read().title,text:caption()});
      if(stamp!==action||job)return;
      message("Vidéo transmise à l’application choisie. Vérifie la légende avant publication.")
    }catch(error){
      if(stamp!==action||job)return;
      message(error.name==="AbortError"?"Partage annulé.":"Partage du fichier indisponible. Télécharge la vidéo et utilise le bouton de copie.")
    }
  }
  function connected(){
    return typeof onlineLyricsReachable!=="undefined"&&onlineLyricsReachable()
  }
  function stop(){
    if(job)job.controller.abort()
  }
  function connection(){
    if(job&&!connected())stop()
  }
  async function google(send){
    if(job||!output?.file||site!=="youtube"||uploaded)return;
    if(!connected()){message("Connexion indisponible. Vérifie les autorisations dans Projet puis Utiliser hors connexion.");return}
    const clientId=send?prepared:$("ytClient").value.trim();
    if(!HimeYouTube.validClientId(clientId)){message("Indique l’identifiant public de ton client Web Google.");return}
    const optional=id=>$(id).value?$(id).value==="yes":undefined;
    const meta={...read(),privacy:$("ytPrivacy").value,madeForKids:optional("ytAudience"),synthetic:optional("ytSynthetic")};
    const issue=HimeYouTube.validate(meta);
    if(issue&&send){message(issue);return}
    action++;
    const task=job={controller:new AbortController(),send};
    const {signal}=task.controller;
    const onProgress=(fraction,label)=>{
      if(job!==task||signal.aborted)return;
      $("ytProgress").value=fraction;
      message(label+(fraction>0?" · "+Math.round(100*fraction)+" %":""))
    };
    onProgress(0,send?"Connexion à YouTube…":"Chargement de la connexion Google…");update();
    try{
      if(!send){
        await HimeYouTube.prepare({clientId,signal});
        if(job===task&&!signal.aborted){
          prepared=clientId;message("Connexion disponible. Vérifie les options avant l’envoi.")
        }
        return
      }
      const result=await HimeYouTube.upload(output.file,{...meta,clientId,signal,onProgress});
      if(job!==task||signal.aborted)return;
      uploaded=true;
      $("ytResult").href=result.url;$("ytResult").hidden=false;
      const visibility=({private:"privée",public:"publique",unlisted:"non répertoriée"})[result.privacy];
      message(visibility?"Vidéo envoyée à YouTube · "+visibility+".":"Vidéo envoyée. Vérifie la visibilité dans YouTube Studio.")
    }catch(error){
      if(job!==task)return;
      message(signal.aborted?(send?"Envoi interrompu. Vérifie YouTube Studio avant de réessayer.":"Connexion annulée."):
        error.message||"Connexion impossible. Utilise la copie et l’ouverture de la plateforme.")
    }finally{
      if(job===task){job=null;update()}
    }
  }
  function reset(){
    action++;$("publishManual").hidden=true;$("publishManual").value="";
    stop();job=null;output=null;drafts={};site="youtube";uploaded=false;
    $("publishQuick").hidden=$("openPublish").hidden=$("shortNext").hidden=true;
    $("ytResult").hidden=$("publishLink").hidden=true;
    $("ytResult").removeAttribute("href");
    $("publishDirect").open=false;
    $("ytPrivacy").value="private";$("ytAudience").value=$("ytSynthetic").value="";
    $("publishText").value=$("publishName").value="";message("")
  }
  function ready(data){
    reset();
    output={...data};
    if(data.file&&typeof navigator.share==="function"&&navigator.canShare){
      try{
        const file=new File([data.file],data.filename,{type:data.file.type.split(";")[0]||"video/"+data.settings.container});
        if(navigator.canShare({files:[file]}))output.share=file
      }catch{}
    }
    $("shortNext").hidden=!data.range;
    $("publishQuick").hidden=$("openPublish").hidden=false;
    quickHint()
  }
  function needsDownload(){
    return output&&!output.downloaded&&!$("videoDownload").hidden&&$("videoDownload").href
  }
  function quickHint(){
    $("quickHint").textContent=output.share?
      "Choisis l’application dans le menu de partage pour lui transmettre la vidéo et sa légende.":
      (needsDownload()?"Télécharge la vidéo, copie":"Copie")+" la légende et ouvre l’éditeur. Tu y choisis ton fichier et confirmes la publication."
  }
  function openPanel(key){
    if(!output||job)return;
    $("checkVideo").pause();
    $("publishFile").textContent=output.filename+(output.file?" · "+prettySize(output.file.size):" · Fichier enregistré sur ton appareil");
    $("ytOrigin").textContent=location.origin;
    switchSite(key);$("publishDialog").showModal()
  }
  function quick(key){
    if(!output||job)return;
    openPanel(key);
    if(!read().title){$("publishName").focus();return}
    return output.share?share():handoff()
  }
  function bind(){
    // Reuse a hand-written description only for the timeline it belongs to.
    $("creditsText").addEventListener("input",()=>{
      const seq=himeExportSequence(typeof himeCreditsRange==="function"?himeCreditsRange():null);
      if(seq)custom={key:signature(seq),text:$("creditsText").value}
    });
    $("videoDownload").addEventListener("click",()=>{if(output){output.downloaded=true;quickHint();handoffHint()}});
    $("quickRed").onclick=()=>quick("rednote");
    $("quickTik").onclick=()=>quick("tiktok");
    $("openPublish").onclick=()=>openPanel(site);
    for(const [key,item] of Object.entries(sites))$(item.id).onclick=()=>switchSite(key);
    $("publishName").oninput=$("publishText").oninput=$("ytPrivacy").onchange=update;
    $("publishGo").onclick=handoff;
    $("publishCopyName").onclick=()=>copy(read().title,"publishName");
    $("publishCopyText").onclick=()=>copy(read().description,"publishText");
    $("publishSave").onclick=()=>downloadBlob(new Blob([[read().title,read().description].join("\n\n")],{type:"text/plain;charset=utf-8"}),safeName(read().title)+".txt");
    $("publishShare").onclick=share;
    $("publishClose").onclick=()=>{if(!job)$("publishDialog").close()};
    $("publishDialog").addEventListener("close",()=>{action++});
    $("publishDialog").addEventListener("cancel",e=>{if(job)e.preventDefault()});
    $("exportDialog").addEventListener("close",reset);
    $("ytPrepare").onclick=()=>google(false);$("ytSend").onclick=()=>google(true);
    $("ytStop").onclick=stop;
    $("ytForget").onclick=()=>{if(!job){prepared="";$("ytClient").value="";message("");update()}}
  }
  return {bind,ready,reset,connection,compose}
})();
