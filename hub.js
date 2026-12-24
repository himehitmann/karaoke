/* Hime · local start screen, example projects and interactive sound mark. */
(()=>{
  "use strict";
  const hub=$("homeHub"),body=document.body,root=document.documentElement;
  const hasMedia=()=>!!(project.tracks.length||project.images.length);
  const busy=()=>loading||exporting||importing||himePending||preparing;
  let preparing=false,returning=null;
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

  const demo=$("demo"),slot=$("startDemo"),demoParent=demo.parentNode,after=demo.nextSibling;
  const arts=document.querySelectorAll(".cover img");
  for(const image of arts)if(!image.getAttribute("src"))image.src=$("albumArt").src;
  function enter(){
    if(hub.hidden)return;
    reset();hub.hidden=true;body.removeAttribute("data-hub");
    demoParent.insertBefore(demo,after);
    requestAnimationFrame(()=>{if(hub.hidden)previewFrame()})
  }
  function home(){
    if(busy()){notify("Attends la fin de l’opération en cours.");return}
    const resume=hasMedia();
    stopPlay();closeMenu();reset();
    returning=project;
    $("hubTitle").textContent=resume?project.title:"Crée ton clip musical";
    if(resume){
      $("hubLead").textContent="Reprends ton montage ou ajoute de nouveaux fichiers à ce projet.";
    }else{
      $("hubLead").replaceChildren("Dépose tes sons, vidéos, images ou paroles ici. ",document.createElement("br"),"Hime cale le montage sur ta musique.")
    }
    $("startImport").lastChild.textContent=resume?"Ajouter des fichiers":"Importer des fichiers";
    $("enterStudio").firstChild.textContent=resume?"Reprendre le projet ":"Studio vide ";
    $("startOpen").lastChild.textContent=resume?"Ouvrir un autre projet":"Ouvrir un projet";
    slot.hidden=resume;
    if(!resume)slot.append(demo);
    $("hubBackup").hidden=!resume;
    body.setAttribute("data-hub","");hub.hidden=false;hub.scrollTop=0;
  }
  $("homeButton").onclick=()=>{home();if(!hub.hidden)$("enterStudio").focus({preventScroll:true})};
  $("hubBackup").onclick=()=>$("backup").click();
  $("enterStudio").onclick=()=>{
    enter();$("homeButton").focus({preventScroll:true})
  };
  $("hubHelp").onclick=()=>$("help").click();
  $("startOpen").onclick=()=>$("projectFile").click();
  $("startImport").onclick=()=>$("startFiles").click();
  document.addEventListener("keydown",e=>{
    if(hub.hidden||document.querySelector("dialog[open]"))return;
    if(e.key==="Escape"||((e.ctrlKey||e.metaKey)&&e.key.toLowerCase()==="k"))enter();
    else if(e.code==="Space"&&!e.target.closest("button,a,input"))e.stopPropagation()
  },true);
  // Keep the home screen separate from the editor, including keyboard focus.
  // Restoring media through the native file chooser follows the same path.
  function sync(){
    if(!hub.hidden && (project!==returning||(!slot.hidden&&hasMedia())))enter();
    const tr=selected();
    $("starterActions").hidden=!tr?.himeStarter;
    $("swapSong").hidden=!tr?.exampleSound;
    $("swapArt").textContent=tr?.coverId?"Changer la pochette":"Changer l’image";
  }
  window.syncHimeHub=sync;
  function confirmNew(action){
    if(!hasMedia())return action();
    askDialog("Ouvrir un autre projet ?", "Ce projet remplacera « "+project.title+" » sur cet appareil. Pour garder une copie, sauvegarde-le d’abord.","Remplacer le projet",null,action)
  }
  async function importFiles(list){
    if(!list.length||busy())return;
    const packs=list.filter(f=>/\.hime$/i.test(f.name));
    if(packs.length){
      if(list.length!==1){notify("Ouvre un fichier .hime à la fois, sans autres médias.");return}
      const owner=project;
      const payload=await readProject(packs[0]);
      if(project===owner&&!busy())confirmNew(()=>installProject(payload));
      return
    }
    enter();
    await himeMixedDrop(list);
    if(project.images.length&&!project.tracks.length)document.querySelector('[data-library="images"]').click();
    if(selected()?.clips?.length){
      document.querySelector('[data-library="videos"]').click();
      if(compactStudio.matches)panel("clips")
    }else if(selected()?.lyrics)panel("lyrics")
  }
  nativeFile("startFiles",importFiles);
  hub.ondragover=e=>{
    if(himeFileDrop(e.dataTransfer)){e.preventDefault();$("startDrop").classList.add("over")}
  };
  hub.ondragleave=e=>{if(!hub.contains(e.relatedTarget))$("startDrop").classList.remove("over")};
  hub.ondrop=async e=>{
    if(!himeFileDrop(e.dataTransfer))return;
    e.preventDefault();e.stopPropagation();$("startDrop").classList.remove("over");
    const owner=project;
    try{const items=await directoryFiles(e.dataTransfer);if(project===owner)await importFiles(items)}
    catch{notify("Ouverture impossible. Vérifie les fichiers déposés.")}
  };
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
    const sheet=$("albumArt");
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
      if(key==="sky")Object.assign(p.settings,{lyricFace:"caveat",fxSize:112,fxAccent:"#ffddaa",fxLineOn:true,fxLine:"#ffefb6",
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
      await installProject({p,blobs});
      panel(spec.panel);$("imageKind").value=art.kind;drawMediaList("image");
      if(spec.lines.length){
        $("lyricsWords").click();
        $("lyricsText").scrollIntoView({block:"nearest"})
      }
      $("toast").hidden=true
    }catch{notify("Modèle indisponible. Réessaie ou ouvre la version autonome.")}
    finally{preparing=false;hub.removeAttribute("aria-busy")}
  }
  for(const button of hub.querySelectorAll("[data-starter]")){
    button.onclick=()=>{if(!busy())confirmNew(()=>example(button.dataset.starter))}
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
    if(!hasMedia()&&!practiceMode&&!studioDemo&&!clipExample&&!project.savedAt){
      home();
      if(starterKey)example(starterKey)
    }
    sync()
  })
})();
