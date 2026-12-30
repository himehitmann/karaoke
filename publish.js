// Keep only edited text in the project. Files, credentials, direct upload
// options and the destination account never go into the publication draft.
// Opening the publication panel never contacts a third party.
const HimePublish=(()=>{
  const sites={
    youtube:{name:"YouTube",id:"publishYT",tab:"planYT",quick:"quickYT",url:"https://www.youtube.com/upload"},
    rednote:{name:"RedNote",id:"publishRed",tab:"planRed",quick:"quickRed",url:"https://creator.xiaohongshu.com/publish/publish"},
    tiktok:{name:"TikTok",id:"publishTik",tab:"planTik",quick:"quickTik",url:"https://www.tiktok.com/tiktokstudio/upload"},
    instagram:{name:"Instagram",id:"publishIG",tab:"planIG",quick:"quickIG",url:"https://www.instagram.com/"}
  };
  let action=0,output=null,drafts={},site="youtube",prepared="",job=null,uploaded=false,custom=null;
  let owner=null,overrides={};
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
    if(custom&&custom.owner===(typeof project==="undefined"?null:project)&&custom.key===signature(seq)&&platform==="youtube")text=custom.text;
    else if(one)text=first.musicCredit?himeDescription(seq,"short","").text:song;
    else text=himeDescription(seq,platform==="youtube"?"youtube":"short","").text;
    const append=tags.split(" ").filter(tag=>tag&&!text.toLowerCase().includes(tag.toLowerCase())).join(" ");
    const body=platform==="rednote"?trim(text,1000-[...append].length-2):fit(text,platform==="youtube"?5000-bytes(append)-2:1800);
    return {title,description:[body,append].filter(Boolean).join("\n\n")}
  }
  // Persist only explicit changes, so generated chapter times and hashtags
  // can still follow the latest cut and aspect ratio. Excerpts stay separate.
  function cleanDrafts(raw){
    if(!raw||typeof raw!=="object")return;
    const edits={};
    for(const key of Object.keys(sites)){
      const d=raw.edits?.[key],values={};
      if(typeof d?.title==="string")values.title=d.title.slice(0,300).replace(/[\n\r]/g," ");
      if(typeof d?.description==="string")values.description=d.description.slice(0,10000);
      if(Object.keys(values).length)edits[key]=values
    }
    if(Object.keys(edits).length)return {site:typeof raw.site==="string"&&Object.hasOwn(sites,raw.site)?raw.site:"youtube",edits}
  }
  function persist(){
    if(!owner||output?.range||typeof project==="undefined"||project!==owner)return;
    const next=cleanDrafts({site,edits:overrides});
    if(!next&&!owner.publication)return;
    owner.publication=next;
    dirty()
  }
  function draftFor(key){
    return drafts[key]??={...compose(output,key),...overrides[key]}
  }
  function change(field,value){
    if(!output||job)return;
    (overrides[site]??={})[field]=value;
    draftFor(site)[field]=value;
    persist();
    update()
  }
  function plan(data,currentProject){
    if(job||output&&!output.pending||!data.seq.parts.length)return;
    if(!output){
      owner=currentProject;
      const saved=!data.range&&cleanDrafts(owner?.publication);
      site=saved?.site||"youtube";overrides=saved?.edits||{}
    }
    output={...data,pending:true};
    drafts={};
    switchSite(site);
    $("planPublication").hidden=false
  }
  function reflect(){
    if(!output)return;
    const pending=!!output.pending,d=draftFor(site),item=sites[site];
    // Skip value assignments while typing. Replacing the whole value loses
    // the selection and moves the caret to the end in mobile browsers.
    if(pending){
      for(const [key,platform] of Object.entries(sites))$(platform.tab).setAttribute("aria-pressed",String(key===site));
      if($("planName").value!==d.title)$("planName").value=d.title;
      if($("planText").value!==d.description)$("planText").value=d.description;
      $("planCount").textContent=$("publishCount").textContent;
      $("planCount").dataset.invalid=$("publishCount").dataset.invalid;
      $("planAuto").hidden=!overrides[site];
      $("planGoogle").hidden=site!=="youtube";
      $("planGoogle").textContent=prepared?"Envoi YouTube · "+({private:"privé",unlisted:"non répertorié",public:"public"})[$("ytPrivacy").value]+" · Modifier":"Configurer l’envoi direct sur YouTube";
      $("planHint").textContent=output.range?"Ce texte reste propre à cet extrait.":"Un brouillon par plateforme, enregistré avec le projet.";
      return
    }
    $("draftSite").textContent=item.name;
    $("draftTitle").textContent=d.title;
    $("draftDescription").textContent=d.description;
    for(const [key,platform] of Object.entries(sites)){
      const button=$(platform.quick),selected=key===site;
      button.dataset.preferred=String(selected);
      button.textContent=platform.name;
      if(selected){
        button.textContent=uploaded&&key==="youtube"?"Voir la vidéo envoyée":
          canSend()?$("ytSend").textContent+($("ytPrivacy").value==="public"?"":" · YouTube"):
          output.share?"Partager · "+platform.name:"Copier et ouvrir "+platform.name
      }
    }
    quickHint()
  }
  function canSend(){
    return !!(output?.file&&prepared&&!uploaded&&site==="youtube")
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
    $("publishEditors").hidden=$("ytSend").hidden=!!output?.pending;
    $("publishTitle").textContent=output?.pending?"Envoi direct sur YouTube":"Publier ou partager";
    $("ytSend").textContent=({public:"Publier sur YouTube",unlisted:"Envoyer en non répertorié",private:"Envoyer en privé"})[$("ytPrivacy").value];
    $("ytSend").disabled=!!job||uploaded||!output?.file||!prepared;
    $("ytPrepare").disabled=!!job||(!output?.file&&!output?.pending);
    $("ytSetup").hidden=!!prepared;$("ytSettings").hidden=!prepared;
    $("publishDirect").hidden=!youtube||(!output?.file&&!output?.pending);
    $("publishShare").hidden=!output?.share;
    $("ytStop").hidden=$("ytProgress").hidden=!job;
    $("ytStop").textContent=job?.send?"Annuler l’envoi":"Annuler la connexion";
    for(const id of ["ytClient","ytPrivacy","ytAudience","ytSynthetic","ytForget","publishName","publishText",
        ...Object.values(sites).map(item=>item.id),"publishClose","publishShare","publishCopyName","publishCopyText","publishSave"])
      $(id).disabled=!!job;
    reflect()
  }
  function switchSite(key){
    if(job||!output)return;
    if(!Object.hasOwn(sites,key))return;
    const changed=site!==key;
    action++;$("publishManual").hidden=$("publishLink").hidden=true;site=key;
    for(const [k,item] of Object.entries(sites))$(item.id).setAttribute("aria-pressed",String(k===site));
    const draft=draftFor(site);
    if(changed)persist();
    $("publishName").value=draft.title;$("publishText").value=draft.description;
    $("publishGo").textContent="Copier et ouvrir "+sites[site].name;
    handoffHint();
    $("ytResult").hidden=!uploaded||site!=="youtube";
    message("");update()
  }
  function handoffHint(){
    const save=needsDownload()?"Le fichier sera téléchargé. ":"";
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
    if(job||!output||output.pending)return;
    const {title,description}=read();
    if(!title)return;
    const text=site==="youtube"?description:caption();
    // Start the clipboard operation and navigation within the same click.
    // No title, file path, description or credential is put into a URL.
    if(text)copy(text,"publishText");
    if(needsDownload())$("videoDownload").click();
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
    if(job||!output||(!output.file&&(send||!output.pending))||site!=="youtube"||uploaded)return;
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
    stop();job=null;output=null;drafts={};site="youtube";uploaded=false;owner=null;overrides={};
    $("planPublication").hidden=true;
    $("planName").value=$("planText").value=$("draftTitle").textContent=$("draftDescription").textContent="";
    $("exportTitle").textContent="Exporter la vidéo";
    $("publishQuick").hidden=$("openPublish").hidden=$("shortNext").hidden=true;
    $("ytResult").hidden=$("publishLink").hidden=true;
    $("ytResult").removeAttribute("href");
    $("publishDirect").open=false;
    $("ytPrivacy").value="private";$("ytAudience").value=$("ytSynthetic").value="";
    $("publishText").value=$("publishName").value="";message("")
  }
  function ready(data){
    if(!output?.pending)reset();
    output={...data};drafts={};
    $("planPublication").hidden=true;
    $("exportTitle").textContent="Vidéo prête";
    if(data.file&&typeof navigator.share==="function"&&navigator.canShare){
      try{
        const file=new File([data.file],data.filename,{type:data.file.type.split(";")[0]||"video/"+data.settings.container});
        if(navigator.canShare({files:[file]}))output.share=file
      }catch{}
    }
    $("shortNext").hidden=!data.range;
    $("publishQuick").hidden=$("openPublish").hidden=false;
    switchSite(site);
    $("exportDialog").scrollTop=0
  }
  function needsDownload(){
    return output&&!output.downloaded&&!$("videoDownload").hidden&&$("videoDownload").href
  }
  function quickHint(){
    $("quickHint").textContent=uploaded&&site==="youtube"?"Vidéo envoyée à YouTube. Tu peux aussi la partager sur un autre réseau.":canSend()?
      "YouTube utilisera le titre, la description et la visibilité choisis. Les autres plateformes ouvrent leur propre brouillon.":
      output.share?
      "Choisis l’application dans le menu de partage pour lui transmettre la vidéo et sa légende.":
      (needsDownload()?"Télécharge la vidéo, copie":"Copie")+" la légende et ouvre l’éditeur. Tu y choisis ton fichier et confirmes la publication."
  }
  function openPanel(key){
    if(!output||job)return;
    $("checkVideo").pause();
    $("publishFile").textContent=output.pending?"Ferme cette fenêtre pour revenir à l’export. Seul ton clic après le rendu déclenche l’envoi.":output.filename+(output.file?" · "+prettySize(output.file.size):" · Fichier enregistré sur ton appareil");
    $("ytOrigin").textContent=location.origin;
    switchSite(key);$("publishDialog").showModal()
  }
  function quick(key){
    if(!output||job||output.pending)return;
    if(uploaded&&key==="youtube"){
      openPanel(key);$("ytResult").focus();return
    }
    const direct=key==="youtube"&&canSend();
    openPanel(key);
    if(!read().title){message("Ajoute un titre avant de partager.");$("publishName").focus();return}
    if(direct){
      $("publishDirect").open=true;
      return google(true)
    }
    return output.share?share():handoff()
  }
  function bind(){
    // Reuse a hand-written description only for the timeline it belongs to.
    $("creditsText").addEventListener("input",()=>{
      const seq=himeExportSequence(typeof himeCreditsRange==="function"?himeCreditsRange():null);
      if(seq)custom={owner:typeof project==="undefined"?null:project,key:signature(seq),text:$("creditsText").value}
    });
    $("videoDownload").addEventListener("click",()=>{if(output){output.downloaded=true;quickHint();handoffHint()}});
    $("credits").addEventListener("close",()=>{
      if(!output?.pending||job||overrides.youtube?.description!==undefined)return;
      delete drafts.youtube;
      if(site==="youtube")switchSite(site)
    });
    for(const [key,item] of Object.entries(sites)){
      $(item.quick).onclick=()=>quick(key);
      $(item.tab).onclick=()=>{if(output?.pending)switchSite(key)}
    }
    $("planName").oninput=()=>{ $("publishName").value=$("planName").value; change("title",$("planName").value) };
    $("planText").oninput=()=>{ $("publishText").value=$("planText").value; change("description",$("planText").value) };
    $("planAuto").onclick=()=>{
      if(job||!output?.pending)return;
      delete overrides[site];delete drafts[site];persist();switchSite(site)
    };
    $("planGoogle").onclick=()=>{
      if(job||!output?.pending||site!=="youtube"||typeof exporting!=="undefined"&&exporting)return;
      $("publishDirect").open=true;
      openPanel("youtube");
      $(prepared?"ytPrivacy":"ytClient").focus()
    };
    $("openPublish").onclick=()=>openPanel(site);
    for(const [key,item] of Object.entries(sites))$(item.id).onclick=()=>switchSite(key);
    $("publishName").oninput=()=>change("title",$("publishName").value);
    $("publishText").oninput=()=>change("description",$("publishText").value);
    $("ytPrivacy").onchange=update;
    $("publishGo").onclick=handoff;
    $("publishCopyName").onclick=()=>copy(read().title,"publishName");
    $("publishCopyText").onclick=()=>copy(read().description,"publishText");
    $("publishSave").onclick=()=>downloadBlob(new Blob([[read().title,read().description].join("\n\n")],{type:"text/plain;charset=utf-8"}),safeName(read().title)+".txt");
    $("publishShare").onclick=share;
    $("publishClose").onclick=()=>{if(!job)$("publishDialog").close()};
    $("publishDialog").addEventListener("close",()=>{action++});
    $("publishDialog").addEventListener("cancel",e=>{if(job)e.preventDefault()});
    $("exportDialog").addEventListener("close",()=>{if(!$("exportDialog").open)reset()});
    $("ytPrepare").onclick=()=>google(false);$("ytSend").onclick=()=>google(true);
    $("ytStop").onclick=stop;
    $("ytForget").onclick=()=>{if(!job){prepared="";$("ytClient").value="";message("");update()}}
  }
  return {bind,ready,reset,connection,compose,plan,cleanDrafts}
})();
