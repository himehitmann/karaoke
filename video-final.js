// One continuous source, optionally followed by a silent signature card.
// Never stretch the soundtrack, rewrite a clip's duration or seek past its end.
const HimeFinal=(()=>{
  "use strict";
  const cache=new WeakMap(),beforeCard=new WeakMap();
  const requests=new WeakMap();
  function dimensionsFor(w,h,hd=false){
    const scale=Math.min(4096/Math.max(w,h),Math.max(1,(hd?1080:64)/Math.min(w,h)));
    const even=n=>Math.min(4096,Math.max(64,2*Math.round(n*scale/2)));
    return {format:"custom",customW:even(w),customH:even(h)}
  }
  function direct(tr,first,s){
    tr.directVideo=true;tr.autoLyricsOff=true;
    tr.videoWidth=first.width;tr.videoHeight=first.height;
    const frame=first.videoCrop?videoCropRect(first.videoCrop,first.width,first.height):first;
    Object.assign(s,dimensionsFor(frame.width,frame.height),{
      videoOnly:true,videoTitle:false,videoArtist:false,lyricsOn:!!tr.lyrics,
      endStyle:"off",motion:false,grade:"raw",barsOn:false,particleKind:"none",
      quality:"max",enhanceMode:"auto",playbackSpeed:1,spatialMode:"off"
    })
  }
  function isSource(tr){
    if(!tr?.directVideo||!himeHasEdit(tr)||tr.clips.length!==1||tr.clipMode!=="continuous")return false;
    const c=tr.clips[0],{start,end}=himeWindow(c);
    return c.id===tr.fileId && start===0 && Math.abs(end-tr.duration)<.01
  }
  // Inspect the actual last frames, not a histogram of the whole clip. The
  // source is sampled independently of playback, preview seeks and cropping.
  async function measure(duration,limit,black){
    const end=Math.min(duration,limit);
    let known=0;
    for(let i=0;known<end;i++){
      const delta=Math.min(end,i===0?.025:i*.125);
      if(!await black(Math.max(0,duration-delta))){
        if(known<.125)return 0;
        let hi=delta;
        while(hi-known>.02){
          const mid=(known+hi)/2;
          if(await black(duration-mid))known=mid;
          else hi=mid
        }
        break
      }
      known=delta
    }
    return known
  }
  async function scan(file,limit){
    const v=document.createElement("video"),url=URL.createObjectURL(file);
    const grid=document.createElement("canvas");
    grid.width=96;grid.height=54;
    const ctx=grid.getContext("2d",{willReadFrequently:true});
    v.playsInline=true;v.muted=true;v.preload="auto";
    try{
      await himeVideoWait(v,"loadeddata",()=>{v.src=url});
      const deadline=performance.now()+8000;
      return await measure(v.duration,limit,async time=>{
        if(performance.now()>deadline)throw Error("Lecture trop lente");
        if(Math.abs(time-v.currentTime)>.001)await himeVideoWait(v,"seeked",()=>{v.currentTime=time});
        ctx.drawImage(v,0,0,96,54);
        const pixels=ctx.getImageData(0,0,96,54).data;
        const stats=himeFrameStats(pixels,null);
        if(!stats.black || stats.luma>6)return false;
        // Don't erase isolated white credits or an existing watermark.
        let lights=0;
        for(let i=0;i<pixels.length;i+=4){
          if(Math.max(pixels[i],pixels[i+1],pixels[i+2])>48 && ++lights>4)return false
        }
        return true
      })
    }finally{v.removeAttribute("src");v.load();URL.revokeObjectURL(url)}
  }
  function plan(tracks,s,speed){
    const last=tracks.at(-1);
    if(!last)return null;
    const style=s.songLooks?songAppearance(s,last):s;
    if(!style.signOn||style.signWindow!=="card")return null;
    if(!(style.signKind!=="image"&&style.signText?.trim())&&
       !(style.signKind!=="text"&&files.has(style.signImageId)))return null;
    const file=isSource(last)?files.get(last.fileId):null;
    const duration=style.signSpan||3,limit=Math.min(last.duration,duration*speed);
    const read=file&&cache.get(file);
    const reuse=Math.min(limit,read?.black||0)/speed;
    return {duration,reuse,extra:duration-reuse,file,limit}
  }
  function extend(seq,tracks,s){
    const card=plan(tracks,s,seq.speed);
    if(!card)return seq;
    const start=seq.duration-card.reuse*seq.speed;
    const duration=seq.duration+card.extra*seq.speed;
    return {...seq,duration,outputDuration:duration/seq.speed,card:{start,duration:card.duration}}
  }
  function draw(c,canvas,s,seq,track,t){
    const age=(t-seq.card.start)/seq.speed;
    c.save();c.setTransform(1,0,0,1,0,0);c.fillStyle="#000";c.fillRect(0,0,canvas.width,canvas.height);c.restore();
    const ink=["glass","clear"].includes(s.signStyle)?"glow":s.signStyle;
    drawSignature(c,canvas,{...s,signPos:"center",signStyle:ink,signAge:age,
      signDuration:seq.card.duration},age,track)
  }
  const seconds=n=>Number(n.toFixed(2)).toLocaleString("fr-FR")+" s";
  function refresh(){
    const s=project.settings,tr=selected(),plain=isSource(tr);
    const enabled=s.signWindow==="card";
    $("directInfo").hidden=!plain;
    if(plain){
      const size=dimensions(s);
      const screen=tr.silentVideo?"Sans son lisible":tr.voice?"Voix modifiée":"Son d’origine";
      $("directSize").textContent=size.join(" × ")+" · "+screen;
      $("directHD").hidden=!(Math.min(...size)<1080 && Math.max(...size)<4096);
    }
    $("signAcross").setAttribute("aria-pressed",s.signWindow==="all"&&s.signOn);
    $("signCard").setAttribute("aria-pressed",enabled);
    $("cardControls").hidden=!enabled;
    $("cardSeconds").value=String(s.signSpan);
    $("signPos").disabled=enabled;
    const card=plan(project.tracks,s,playbackFactor(s));
    if(card||lineup.card){
      const next=makeTimeline();
      if(lineup.duration!==next.duration || lineup.card?.start!==next.card?.start ||
        lineup.card?.duration!==next.card?.duration){
        rebuildTimeline(true);drawSequence();
        $("totalDuration").textContent=timeLabel(lineup.outputDuration);
        previewFrame()
      }
    }
    const message=$("cardStatus");
    if(!card){
      message.textContent=s.signOn?"Ajoute ton texte ou ton logo.":"Active la signature pour ajouter le final.";
      $("cardPlay").disabled=true;
      return
    }
    const {file,limit,reuse,extra}=card;
    let read=file&&cache.get(file);
    if(file && (!read || (!read.pending && !read.failed && read.limit<limit && read.black>=read.limit-.001))){
      read={limit,pending:true,black:read?.black||0};cache.set(file,read);
      scan(file,limit).then(black=>{read.black=black},()=>{read.failed=true}).finally(()=>{
        read.pending=false;
        if(!exporting && files.get(project.tracks.at(-1)?.fileId)===file){
          refresh();
          if($("exportDialog").open)probeExport()
        }
      })
    }
    $("cardPlay").disabled=!!read?.pending;
    const previewRequest=requests.get(s);
    if(previewRequest && !read?.pending){
      if(previewRequest.owner===project && previewRequest.time===position && !playing && lineup.card && !$("panel-signature").hidden){
        seekTo(lineup.card.start+lineup.speed*card.duration*.57)
      }
      requests.delete(s)
    }
    message.textContent=read?.pending?"Vérification des dernières images…":
      (read?.failed?"Lecture du noir impossible. ":"")+
      (reuse>0?"Noir réutilisé · "+seconds(reuse)+". ":"")+
      (extra>.001?seconds(extra)+" ajoutées sans couper la vidéo.":"Durée inchangée.")
  }
  function pending(){
    const card=plan(project.tracks,project.settings,lineup.speed);
    return !!(card?.file&&cache.get(card.file)?.pending)
  }
  function focus(){
    const s=project.settings;
    panel("signature");
    if(s.signKind!=="image"){
      $("signText").focus({preventScroll:true});$("signText").select()
    }
  }
  function action(tr,clip){
    const file=files.get(clip.id);
    const b=el("button","btn small","Signer");
    b.type="button";b.disabled=himePending||!file;
    b.title="Signer cette vidéo avec son audio d’origine";
    b.onclick=async()=>{
      if(exporting||himePending||selected()!==tr)return;
      try{
        if(!isSource(tr)||project.tracks.length!==1||!project.settings.videoOnly){
          await window.himeOpenVideoFile(file,clip)
        }
        project.settings.signOn=true;
        dirty();updateSettings();previewFrame();focus()
      }catch(e){notify(e.message)}
    };
    return b
  }
  function bind(){
    $("cardSeconds").replaceChildren(...Array.from($("signSpan").options,o=>new Option(o.textContent,o.value)));
    $("cardSeconds").onchange=e=>{
      $("signSpan").value=e.target.value;
      $("signSpan").dispatchEvent(new Event("change",{bubbles:true}))
    };
    $("directCrop").onclick=()=>openVideoCrop(selected(),selected()?.clips?.[0]);
    $("directHD").onclick=()=>{
      const s=project.settings;
      Object.assign(s,dimensionsFor(...dimensions(s),true),{quality:"max",enhanceMode:"auto"});
      dirty();updateSettings();previewFrame()
    };
    $("cardPlay").onclick=()=>$("watchEnding").click();
    $("signAcross").onclick=()=>{
      const s=project.settings;
      requests.delete(s);
      const previous=beforeCard.get(s),inFinal=lineup.card && position>=lineup.card.start;
      if(s.signWindow==="card"&&s.signMotion==="focusStar"){
        Object.assign(s,previous?.effect||{signMotion:"still",signOnce:false})
      }
      s.signOn=true;s.signWindow="all";
      dirty();updateSettings();
      if(inFinal)seekTo(previous?.time||0);
      previewFrame();
      if(!s.signText.trim()&&s.signKind!=="image")focus()
    };
    $("signCard").onclick=()=>{
      const last=project.tracks.at(-1);
      if(last&&project.settings.songLooks?.sign&&last!==selected())selectTrack(last.id);
      const s=project.settings;
      requests.set(s,{owner:project,time:position});
      if(s.signWindow!=="card"){
        const {signMotion,signPeriod,signEdge,signOnce,signSpan}=s;
        beforeCard.set(s,{time:position,effect:{signMotion,signPeriod,signEdge,signOnce,signSpan}});
        Object.assign(s,{signWindow:"card",signSpan:3,signMotion:"focusStar",signEdge:"fade",signPeriod:3,signOnce:true})
      }
      s.signOn=true;
      dirty();updateSettings();previewFrame();
      if(!lineup.card)focus()
    }
  }
  return {direct,extend,draw,refresh,pending,bind,action,measure,dimensionsFor}
})();
