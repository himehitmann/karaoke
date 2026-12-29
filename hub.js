/* Hime · local start screen, example projects and interactive sound mark. */
(()=>{
  "use strict";
  const hub=$("homeHub"),body=document.body,root=document.documentElement;
  const hasMedia=()=>!!(project.tracks.length||project.images.length);
  const busy=()=>loading||exporting||importing||himePending||preparing;
  let preparing=false;
  const store=(key,value)=>{try{localStorage.setItem("hime.ui."+key,value)}catch{}};
  const get=key=>{try{return localStorage.getItem("hime.ui."+key)}catch{return null}};
  const theme=dark=>{
    root.dataset.theme=dark?"night":"pearl";
    $("themeSwitch").setAttribute("aria-pressed",String(dark));
    $("themeSwitch").title=dark?"Passer au mode clair":"Passer au mode sombre";
    document.querySelector('meta[name="theme-color"]').content=dark?"#121524":"#f3f6fe";
    scheduleEnergy()
  };
  theme(get("theme")==="night");
  $("themeSwitch").onclick=()=>{theme(root.dataset.theme!=="night");store("theme",root.dataset.theme)};
  const motion=matchMedia("(prefers-reduced-motion: reduce)");
  const gaze=$("heroOnde").querySelector(".onde-face");
  const mini=$("homeButton").querySelector(".onde-face");
  let tick=0,x=0,y=0;
  function reset(){
    cancelAnimationFrame(tick);tick=0;
    for(const f of [gaze,mini])f.style.transform=""
  }
  function follow(e){
    if(e.pointerType==="touch"||document.hidden||playing||exporting)return;
    x=e.clientX;y=e.clientY;
    if(tick)return;
    tick=requestAnimationFrame(()=>{
      tick=0;
      const face=hub.hidden?mini:gaze;
      const r=face.parentElement.getBoundingClientRect();
      if(!r.width)return;
      const dx=x-(r.x+r.width*.5),dy=y-(r.y+r.height*.54);
      const amp=1/Math.max(r.width*.7,Math.hypot(dx,dy));
      face.style.transform="translate("+(dx*amp*29)+"%,"+(dy*amp*48)+"%) rotate("+(dx*amp*5)+"deg)"
    })
  }
  function animate(){
    const enabled=get("motion")!=="off"&&!motion.matches;
    body.classList.toggle("onde-live",enabled);
    $("hubMotion").setAttribute("aria-pressed",String(enabled));
    $("hubMotion").textContent=enabled?"Mettre Onde en pause":"Animer Onde";
    $("hubMotion").hidden=motion.matches;
    if(enabled)document.addEventListener("pointermove",follow,{passive:true});
    else{document.removeEventListener("pointermove",follow);reset()}
  }
  $("hubMotion").onclick=()=>{store("motion",body.classList.contains("onde-live")?"off":"on");animate()};
  document.documentElement.addEventListener("pointerleave",reset);
  motion.addEventListener?.("change",animate);animate();

  // The list is deliberately separate from the editing session. Visiting
  // home does not restore a song, initialise a player or write a new project.
  let listVersion=0,rows=[];
  const dates=new Intl.DateTimeFormat("fr-FR",{day:"numeric",month:"short",year:"numeric",hour:"2-digit",minute:"2-digit"});
  function warning(text=""){
    $("historyWarning").textContent=text;
    $("historyWarning").hidden=!text
  }
  function historyRow(row){
    const item=el("div","project-row"),open=el("button","project-open");
    open.dataset.openProject=row.id;
    open.title="Reprendre "+row.title;
    const art=el("span","project-art");
    if(/^data:image\/(webp|png|jpeg);base64,/.test(row.thumb||"")){
      const img=el("img");img.alt="";img.loading="lazy";img.decoding="async";img.src=row.thumb;art.append(img)
    }else art.append(icon(row.videos?"videoPlus":row.songs?"music":row.pictures?"image":"folder"));
    const text=el("span","project-text"),info=[];
    if(row.songs)info.push(row.songs+" morceau"+(row.songs>1?"x":""));
    if(row.videos)info.push(row.videos+" vidéo"+(row.videos>1?"s":""));
    if(row.pictures)info.push(row.pictures+" image"+(row.pictures>1?"s":""));
    if(!info.length)info.push("Projet vide");
    const ratio=({wide:"16:9",tall:"9:16",square:"1:1",portrait:"4:5"})[row.format]||"Sur mesure";
    const title=el("strong","",row.title);title.dir="auto";
    if(row.first&&/^Projet \d+$/.test(row.title))title.textContent+=" · "+row.first;
    text.append(title,el("span","project-info",info.join(" · ")+" · "+ratio));
    const date=el("time","project-date",row.savedAt?dates.format(row.savedAt):"");
    const resume=el("span","project-resume","Reprendre");
    resume.append(icon("next"));
    open.append(art,text,date,resume);
    open.onclick=()=>run(async()=>{
      const session=await HimeProjects.acquire(row.id);
      try{
        const result=await readStored(session);
        if(!result)throw Error("Ce projet n’est plus disponible sur cet appareil.");
        await installProject(result,session);
        enter()
      }catch(error){if(session!==currentProjectStore)session.close();throw error}
    });
    const del=iconButton("trash","Supprimer "+row.title,()=>{
      askDialog("Supprimer ce projet ?","« "+row.title+" » et ses médias seront retirés de cet appareil. Tes autres projets et tes fichiers d’origine resteront intacts.","Supprimer",null,()=>run(async()=>{
        await HimeProjects.remove(row);
        await refreshHistory()
      }));
      $("projectCancel").focus()
    });
    del.dataset.deleteProject=row.id;
    item.append(open,del);
    return item
  }
  async function refreshHistory(){
    const n=++listVersion;
    try{
      const data=await HimeProjects.list();
      if(n!==listVersion||hub.hidden)return;
      // Returning to this tab should keep unchanged thumbnails and focused
      // buttons alive. Replace changed rows, including their delete snapshot.
      const list=$("projectHistory"),old=new Map(rows.map((row,i)=>[row.id,{row,node:list.children[i]}]));
      const items=data.rows.map(row=>{
        const prev=old.get(row.id);
        const same=prev?.node&&["base","savedAt","title","first","songs","pictures","videos","format","thumb"]
          .every(key=>prev.row[key]===row[key]);
        if(same)old.delete(row.id);
        return same?prev.node:historyRow(row)
      });
      for(const {node} of old.values())node?.remove();
      items.forEach((item,i)=>{
        if(item!==list.children[i])list.insertBefore(item,list.children[i]||null)
      });
      rows=data.rows;
      $("historyState").hidden=!!rows.length;
      $("historyState").textContent="Tes prochains projets apparaîtront ici.";
      if(data.incomplete)warning("Certains projets n’ont pas pu être lus. Vérifie le stockage de ce navigateur.")
    }catch{
      if(n!==listVersion||hub.hidden)return;
      $("historyState").hidden=true;
      warning("Impossible de lire les projets sur cet appareil. Vérifie les autorisations de stockage.")
    }
  }
  function home(){
    reset();closeMenu();warning();
    window.leaveVoiceDock?.();window.leaveNarrationDock?.();
    body.setAttribute("data-hub","");hub.hidden=false;hub.scrollTop=0;
    $("toast").hidden=true;
    if(location.search.includes("essai=")){
      const url=new URL(location.href);url.searchParams.delete("essai");
      try{history.replaceState(null,"",url)}catch{}
    }
    return refreshHistory()
  }
  function enter(){
    reset();hub.hidden=true;body.removeAttribute("data-hub");
    window.refreshVoiceDock?.();window.refreshNarrationDock?.();
    $("toast").hidden=true;
    if(compactStudio.matches)showMedia(!selected());
    requestAnimationFrame(()=>{if(hub.hidden)previewFrame()})
  }
  async function run(action){
    if(busy()){notify("Une opération est en cours. Attends sa fin.");return}
    preparing=true;warning();hub.setAttribute("aria-busy","true");
    $("workspace").inert=true;
    try{await action()}
    catch(error){
      const msg=error.message||"Impossible d’ouvrir ce projet.";
      if(hub.hidden)notify(msg);else warning(msg)
    }finally{
      $("workspace").inert=false;
      preparing=false;hub.removeAttribute("aria-busy")
    }
  }
  let nextTitle=1;
  function freshTitle(){
    const titles=new Set(rows.map(row=>row.title));
    titles.add(project.title);
    while(titles.has("Projet "+nextTitle))nextTitle++;
    return "Projet "+nextTitle++
  }
  async function create(awaitingLink=false){
    const p=blankProject();p.title=freshTitle();
    await installProject({p,blobs:new Map(),awaitingLink});
    enter()
  }
  // Show the actual editor while a link is preparing. Do not write an empty
  // project to history on cancellation. Any real edit still saves normally.
  window.himeBeginVideo=async()=>{
    if(busy()||hub.hidden)throw Error("Un projet est déjà en cours d’ouverture.");
    preparing=true;
    try{
      await create(true);
      if(compactStudio.matches)showMedia(false);
      return project
    }finally{preparing=false}
  };
  $("startProject").onclick=$("newProject").onclick=()=>run(create);
  $("allProjects").onclick=$("homeButton").onclick=()=>run(async()=>{
    window.himeCancelLink?.();
    await closeProject();
    await home()
  });
  $("hubHelp").onclick=()=>$("help").click();
  $("startOpen").onclick=()=>$("projectFile").click();
  async function importProject(file){
    const payload=await readProject(file);
    await installProject(payload);enter();
    await window.himeIndexLocalVideo?.();
    if(payload.legacy)notify("Projet importé. Ajoute les sons d’origine pour les réassocier.")
  }
  // Opening one source from a montage is non-destructive. Flush and keep the
  // current project, then reuse the file and its crop in a separate project.
  window.himeOpenVideoFile=async(file,clip=null,forceNew=false)=>{
    if(busy())throw Error("Attends la fin du traitement en cours.");
    preparing=true;
    try{
      const preset=clip&&project.settings.signOn?await signaturePreset(project.settings,files).catch(()=>null):null;
      if(forceNew||hasMedia()||!hub.hidden)await create();
      await himeAddClips([file],false,clip||{});
      if(!selected()?.directVideo)throw Error("Cette vidéo est illisible dans ce navigateur.");
      if(preset)await loadSignaturePreset(preset,project)
    }finally{preparing=false}
  };
  window.importHimeProject=file=>run(()=>importProject(file));
  window.addEventListener("focus",()=>{if(!hub.hidden&&!preparing)refreshHistory()});
  document.addEventListener("keydown",event=>{
    if(hub.hidden||document.querySelector("dialog[open]"))return;
    if(event.code==="Space"&&!event.target.closest("button,a,input"))event.stopPropagation();
    if((event.metaKey||event.ctrlKey)&&event.key.toLowerCase()==="k"){
      event.stopPropagation();event.preventDefault()
    }
  },true);
  function sync(){
    window.himeLinkSync?.(hasMedia());
    const tr=selected();
    $("starterActions").hidden=!tr?.himeStarter;
    $("swapSong").hidden=!tr?.exampleSound;
    $("swapArt").textContent=tr?.coverId?"Changer la pochette":"Changer l’image"
  }
  window.syncHimeHub=sync;

  async function importFiles(list){
    if(!list.length)return;
    const packs=list.filter(f=>/\.hime$/i.test(f.name));
    if(packs.length){
      if(list.length!==1)throw Error("Ouvre un fichier .hime à la fois, sans autres médias.");
      return importProject(packs[0])
    }
    if(!hub.hidden)await create();
    // Release the editor while the normal import UI takes over.
    $("workspace").inert=false;
    await himeMixedDrop(list);
    if(list.length===1)await window.himeIndexLocalVideo?.();
    if(selected()?.clips?.length){
      if(compactStudio.matches&&!selected().directVideo)panel("clips")
    }else if(selected()?.lyrics)panel("lyrics")
  }
  nativeFile("emptyImport",list=>run(()=>importFiles(list)));
  hub.ondragover=e=>{
    if(himeFileDrop(e.dataTransfer)){e.preventDefault();$("startDrop").classList.add("over")}
  };
  hub.ondragleave=e=>{if(!hub.contains(e.relatedTarget))$("startDrop").classList.remove("over")};
  hub.ondrop=e=>{
    if(!himeFileDrop(e.dataTransfer))return;
    e.preventDefault();e.stopPropagation();$("startDrop").classList.remove("over");
    run(async()=>importFiles(await directoryFiles(e.dataTransfer)))
  };

  // Support previously shared example URLs. These files are never loaded
  // by a regular visit, or by the blank project action.
  const presets={
    sky:{title:"Sous les étoiles",type:"sing",motion:"starlit",panel:"lyrics",cell:0,
      lines:["Sous les étoiles","La ville s’endort","Il reste nos voix"]},
    mint:{title:"Pastèque givrée",type:"list",panel:"style",cell:1,lines:[]},
    train:{title:"Minuit",type:"short",motion:"poster",panel:"lyrics",cell:2,
      lines:["Minuit","Le dernier train","Paris s’éveille"]},
    bloom:{title:"Rose de brume",type:"short",motion:"verse",panel:"lyrics",cell:3,
      lines:["Rose de brume","Eau de parfum","La nouvelle collection"]}
  };
  async function collectionArt(spec){
    const sheet=new Image();
    sheet.src=$("legacyArt").content.querySelector("img").getAttribute("src");
    await sheet.decode();
    const side=sheet.naturalWidth/2,pic=document.createElement("canvas");
    pic.width=pic.height=side-6;
    pic.getContext("2d").drawImage(sheet,side*(spec.cell%2)+3,side*Math.floor(spec.cell/2)+3,pic.width,pic.height,0,0,pic.width,pic.height);
    const blob=await new Promise(resolve=>pic.toBlob(resolve,"image/png"));
    if(!blob)throw Error();
    return new File([blob],spec.title+".png",{type:"image/png"})
  }
  async function example(key){
    if(busy())return;
    const owner=project,spec=presets[key],p=blankProject(),blobs=new Map();
    preparing=true;hub.setAttribute("aria-busy","true");
    try{
      const [sounds,image]=await Promise.all([demoSounds(),collectionArt(spec)]);
      const art={id:uid(),kind:spec.type==="list"?"cover":"back",name:image.name};
      p.images.push(art);blobs.set(art.id,image);p.title=spec.title;
      Object.assign(p.settings,himePresets[spec.type],{filmTitles:false,transition:"cut",backBlur:0,backGrain:0,enhanceMode:"off"});
      if(spec.motion)Object.assign(p.settings,{lyricMotion:spec.motion,fxLineOn:false,fxHighlight:false,karaokeOn:false,backVeil:12});
      if(key==="bloom")Object.assign(p.settings,{fxPlace:"low",lyricFace:"bodoni",fxInk:"#fffaff",fxSize:143,backVeil:3,pulseMode:"off",motion:false,
        particleKind:"sparkle",particleOpacity:52,particleSize:108,particleDensity:10,particleSpeed:30});
      if(key==="sky")Object.assign(p.settings,{lyricFace:"caveat",fxSize:112,fxAccent:"#ffddaa",fxLineOn:false,fxLine:"#ffefb6",
        particleKind:"stars",particleOpacity:52,particleSize:90,particleDensity:19,particleSpeed:26});
      for(let i=0;i<(key==="mint"?2:1);i++){
        const song=makeWavDemo(sounds,i),duration=await readMedia(song,"audio");
        const tr=trackRecord(song,duration);
        tr.himeStarter=key;tr.exampleSound=true;tr.artist="Hime Studio";
        tr.title=i?"Marée basse":spec.title;tr[art.kind+"Id"]=art.id;
        tr.lyrics=spec.lines.map((line,j)=>"[00:"+(.12+j*duration/spec.lines.length).toFixed(2).padStart(5,"0")+"]"+line).join("\n");
        if(tr.lyrics){
          const parsed=parseLyrics(tr.lyrics,duration);tr.cues=parsed.cues;tr.cueKind=parsed.kind
        }
        p.tracks.push(tr);blobs.set(tr.fileId,song)
      }
      if(owner!==project||importing||hub.hidden)return;
      p.selected=p.tracks[0].id;p.playhead=.8;
      await installProject({p,blobs,repaired:blobs.keys(),recover:true},currentProjectStore);
      enter();
      panel(spec.panel);$("imageKind").value=art.kind;drawMediaList("image");
      if(spec.lines.length){
        $("lyricsWords").click();
        $("lyricsText").scrollIntoView({block:"nearest"})
      }
      $("toast").hidden=true
    }catch{notify("Modèle indisponible. Réessaie ou ouvre la version autonome.")}
    finally{preparing=false;hub.removeAttribute("aria-busy")}
  }
  $("swapArt").onclick=()=>$("swapArtFile").click();
  nativeFile("swapArtFile",async list=>{
    const owner=project,tr=selected();
    if(!tr?.himeStarter||busy())return;
    const kind=tr.coverId?"cover":"back";
    const count=await queueImport(list,"image",kind,tr.id);
    if(project!==owner||selected()!==tr)return;
    if(!count){notify("Image illisible. Essaie un fichier JPG, PNG ou WebP.");return}
    $("imageKind").value=kind;drawMediaList("image");
    notify(kind==="cover"?"Pochette remplacée.":"Image remplacée.")
  });
  // Keep the editable source clock consistent with the cue and word arrays.
  // LRC uses minutes, SRT/VTT hours; inline word tags are absolute times.
  function stretchText(text,scale){
    if(scale===1)return text;
    function stamp(raw,subtitles){
      const seconds=parseStamp(subtitles?raw:raw.replace(/^(\d+:\d+):(\d+)$/,"$1.$2"));
      if(!Number.isFinite(seconds))return raw;
      const ms=Math.round(seconds*scale*1000),mins=Math.floor(ms/60000);
      const two=n=>String(n).padStart(2,"0");
      return (subtitles?two(Math.floor(mins/60))+":"+two(mins%60):two(mins))+":"+
        two(Math.floor(ms/1000)%60)+(raw.includes(",")?",":".")+String(ms%1000).padStart(3,"0")
    }
    const words=text.replace(/<((?:\d{1,3}:)?\d{1,3}:[0-5]?\d(?:[.,]\d+)?)>/g,(_,raw)=>"<"+stamp(raw,true)+">");
    if(text.includes("-->"))return words.replace(/([\d:]+(?:[.,]\d+)?)(\s*-->\s*)([\d:]+(?:[.,]\d+)?)/g,
      (_,a,arrow,b)=>stamp(a,true)+arrow+stamp(b,true));
    return words.replace(/\[(\d{1,3}:[0-5]?\d(?:[.,:]\d{1,3})?)\]/g,(_,raw)=>"["+stamp(raw,false)+"]")
      .replace(/\[offset:\s*([+-]?\d+)\s*\]/gi,(_,ms)=>"[offset:"+Math.round(Number(ms)*scale)+"]")
  }
  function replaceSound(tr,file,duration){
    const scale=tr.duration>0?duration/tr.duration:1;
    const audio=trackRecord(file,duration),next={...tr,fileId:audio.fileId,fileName:file.name,duration,exampleSound:false};
    if(tr.title===presets[tr.himeStarter].title || (tr.himeStarter==="mint"&&tr.title==="Marée basse"))next.title=audio.title;
    if(tr.artist==="Hime Studio")next.artist="";
    for(const key of ["voice","speechWords","speechError","speechRetry","alignVersion","alignMode","recognitionCount","forceCount","onlineTried"])delete next[key];
    next.lyrics=stretchText(tr.lyrics,scale);
    const timed=parts=>parts.map(c=>({...c,t:c.t*scale,...(Number.isFinite(c.e)?{e:c.e*scale}:{})}));
    for(const key of ["cues","manualCues","onlineCues"])if(Array.isArray(tr[key]))next[key]=timed(tr[key]);
    for(const key of ["wordCues","manualWords","onlineWords"])if(Array.isArray(tr[key])){
      next[key]=tr[key].map(row=>Array.isArray(row)?timed(row):null)
    }
    if(next.cues.length && next.cueKind!=="timed")next.cueMode=next.cueKind="manual";
    if(tr.sceneMarks?.length)next.sceneMarks=tr.sceneMarks.map(m=>({...m,start:m.start*scale,end:m.end*scale,
      cue:m.cue*scale,path:timed(m.path),shot:m.shot>=0?m.shot*scale:-1}));
    // Clip source windows are on the original video clock. Only the edit
    // positions change. A longer locked shot holds its original source span.
    const edits=himeEditState(tr);
    next.manualCuts=edits.manualCuts.map(t=>t*scale);
    next.clipLocks=edits.clipLocks.map(c=>({...c,t:c.t*scale,length:c.length*scale,sourceSpan:c.sourceSpan??c.length}));
    next.cutBpm=next.cutShift=0;
    Object.assign(next,himeEditState(next));
    return next
  }
  let swapRequest=0;
  $("swapSong").onclick=()=>$("swapSongFile").click();
  nativeFile("swapSongFile",async list=>{
    const owner=project,tr=selected(),request=++swapRequest;
    const current=()=>request===swapRequest && owner===project && tr===selected() && tr?.exampleSound===true && !busy();
    if(!current())return;
    const [file]=await himeReadTypes(list);
    if(!current())return;
    let length;
    try{
      if(!acceptsFile(file,"audio"))throw Error();
      const video=file.type.startsWith("video/")||/\.(mp4|webm)$/i.test(file.name);
      if(!video)length=await readMedia(file,"audio").catch(()=>0);
      if(!length)length=(await decodeBlob(file,12000)).duration;
      if(!Number.isFinite(length)||length<=0)throw Error()
    }catch{if(current())notify("Son illisible. Choisis un fichier audio MP3 ou WAV.");return}
    if(!current())return;
    const swap=()=>{
      if(!current())return;
      const next=replaceSound(tr,file,length);
      stopPlay();cancelSync(tr.id);himeDetection.get(tr)?.abort();
      files.set(next.fileId,file);dirtyBlobs.add(next.fileId);
      project.tracks[project.tracks.indexOf(tr)]=next;
      releaseUnusedMedia();rebuildTimeline(false);selectTrack(next.id);
      notify(next.lyrics?"Son remplacé. Vérifie les repères adaptés à sa durée.":"Son remplacé.")
    };
    if(tr.voice||tr.clipLocks?.length||tr.manualCuts?.length||tr.cutBpm||tr.cutShift||tr.sceneMarks?.some(m=>m.source)){
      askDialog("Remplacer le morceau ?","Les vidéos et le texte restent. Les repères seront adaptés à la durée du son. La voix transformée et le tempo manuel seront retirés. Vérifie le suivi et les coupes après le changement.","Remplacer",null,swap)
    }else swap()
  });
  studioReady.then(()=>{
    if(!currentProjectStore){
      home();
      if(storageSuffix)warning("Espace d’essai indisponible. Ferme les autres onglets qui utilisent ce projet.")
    }else if(starterKey&&!hasMedia()&&!project.savedAt){
      hub.hidden=false;body.setAttribute("data-hub","");
      example(starterKey)
    }
    sync()
  })
})();
