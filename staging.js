"use strict";
// Keep placements in local song time. A path is bound to the shot and the
// source that was on screen, never to the speed at which it was previewed.
const HimeStage=(()=>{
  let armed=null,job=null,owner=null,current=null,ink,low,matte,overlay,shown=null;
  const bound=(x,a,b)=>Math.max(a,Math.min(x,b));
  const unit=x=>Number.isFinite(x)&&x>=0&&x<=1;
  function clean(items){
    if(!Array.isArray(items))return [];
    const marks=[];
    for(const item of items.slice(-500)){
      if(!item || !Number.isFinite(item.start) || !Number.isFinite(item.end) || item.start<0 ||
        item.end<=item.start || !Array.isArray(item.path) || !Number.isFinite(item.cue))continue;
      let last=-1;
      const path=[];
      for(const p of item.path.slice(0,160)){
        if(!p||!Number.isFinite(p.t)||p.t<=last||p.t<item.start-.002||p.t>item.end+.002||!unit(p.x)||!unit(p.y))continue;
        path.push({t:p.t,x:p.x,y:p.y,confidence:unit(p.confidence)?p.confidence:1});last=p.t
      }
      if(path.length)marks.push({start:item.start,end:item.end,cue:item.cue,path,
        offset:bound(Number.isFinite(item.offset)?item.offset:0,-40,40),
        source:typeof item.source==="string"?item.source.slice(0,256):"",
        shot:Number.isFinite(item.shot)?item.shot:-1,origin:Number.isFinite(item.origin)?item.origin:-1})
    }
    return marks.sort((a,b)=>a.start-b.start)
  }
  function locate(tr,t){
    const marks=tr?.sceneMarks;
    if(!marks?.length)return null;
    let lo=0,hi=marks.length;
    while(lo<hi){const mid=(lo+hi)>>1;if(marks[mid].start<=t)lo=mid+1;else hi=mid}
    const m=marks[lo-1];
    if(!m || t>=m.end || !tr.cues?.length || Math.abs((tr.cues[cueIndex(tr.cues,t)]?.t??-1)-m.cue)>.002)return null;
    if(m.source){
      const cut=himeHasEdit(tr)?himeFindCut(himePlan(tr),t):null;
      if((cut?.t??-1)!==m.shot || Math.abs((cut?.indexInClip??-1)-m.origin)>.002 ||
        himeSource(tr,t)?.id!==m.source)return null
    }
    return m
  }
  function at(tr,t,s){
    if(!s.lyricsOn || !tr?.cues?.length)return null;
    const mark=locate(tr,t);
    if(!mark && !s.subjectBehind && (!s.sceneInk || s.sceneInk==="solid"))return null;
    const win=lyricWindow(tr,t,s);
    if(!win?.current?.text || t>=win.until)return null;
    return {mark,anchor:mark?HimeTrack.sample(mark.path,t):null}
  }
  function surface(cv,w,h){
    cv??=document.createElement("canvas");
    if(cv.width!==w)cv.width=w;
    if(cv.height!==h)cv.height=h;
    return cv
  }
  // Estimate the silhouette on a small copy of the image before any text.
  // Never read full-size UHD pixels back to the CPU.
  function silhouette(canvas,anchor){
    const k=160/Math.max(canvas.width,canvas.height);
    const w=Math.max(16,Math.round(canvas.width*k)),h=Math.max(16,Math.round(canvas.height*k));
    low=surface(low,w,h);
    const c=low.getContext("2d",{willReadFrequently:true});
    c.drawImage(canvas,0,0,w,h);
    const mask=HimeForeground.mask(c.getImageData(0,0,w,h),anchor);
    if(!mask)return null;
    matte=surface(matte,w,h);
    const mc=matte.getContext("2d");
    if(!overlay||overlay.width!==w||overlay.height!==h)overlay=mc.createImageData(w,h);
    for(let i=0;i<mask.data.length;i++)overlay.data[i*4+3]=mask.data[i];
    mc.putImageData(overlay,0,0);return matte
  }
  function paint(c,canvas,tr,t,s,state,beat){
    const {mark,anchor}=state,w=canvas.width,h=canvas.height;
    const x=anchor?bound(anchor.x,.14,.86):.5;
    const y=anchor?bound(anchor.y+mark.offset/100,.11,.89):.5;
    // Leave room for the phrase on either side of the tracked point.
    const k=anchor?Math.min(.88,2.1*Math.min(x,1-x),4*Math.min(y,1-y)):1;
    const dw=w*k,dh=h*k,dx=w*x-dw/2,dy=h*y-dh/2;
    const view=anchor?{...s,fxPlace:"center",capPlace:"middle"}:s;
    ink=surface(ink,w,h);
    const g=ink.getContext("2d");
    g.clearRect(0,0,w,h);
    if(lyricFxOn(view))drawLyricFx(g,ink,tr,t,view,beat);
    else{
      const scale=Math.min(w,h)/720,W=w/scale,H=h/scale;
      const scroll=s.lyricMotion==="scroll",mid=anchor?.5:s.capPlace==="high"?.21:s.capPlace==="middle"?.5:.72;
      const height=Math.min(H*.46,scroll?400:100*s.textSize/100);
      const family=s.font==="serif"?'"Instrument Serif",serif':s.font==="mono"?'"IBM Plex Mono",monospace':'"DM Sans",sans-serif';
      g.save();g.scale(scale,scale);
      drawLyrics(g,tr,t,view,family,W/2,mid*H-height/2,W*.84,mid*H+height/2,false);g.restore()
    }
    let mask=null;
    if(s.subjectBehind)try{mask=silhouette(canvas,anchor)}catch{low=null}
    const iw=w/k,ih=h/k,left=-dx/k,top=-dy/k;
    g.save();
    if(s.sceneInk==="glass"){
      g.globalCompositeOperation="source-atop";g.globalAlpha=.54;
      g.drawImage(canvas,left,top,iw,ih)
    }
    if(s.sceneInk==="trail" && !s.calmCuts){
      g.globalCompositeOperation="destination-over";g.globalAlpha=.32;
      const delta=Math.min(w,h)*(.013+.02*beat);
      g.drawImage(ink,delta,delta*.48)
    }
    if(mask){
      g.globalAlpha=1;g.globalCompositeOperation="destination-out";
      g.imageSmoothingEnabled=true;g.imageSmoothingQuality="high";
      g.drawImage(mask,left,top,iw,ih)
    }
    g.restore();
    c.save();c.drawImage(ink,dx,dy,dw,dh);c.restore();
    if(!exporting && $("sceneLyrics").open && !playing && tr===selected() && s.subjectBehind && !armed && !job){
      const label=mask?"Sujet détecté":"Sujet incertain";
      if($("sceneBadge").textContent!==label)$("sceneBadge").textContent=label
    }
  }
  function point(rect,w,h,clientX,clientY){
    const fit=Math.min(rect.width/w,rect.height/h);
    const x=(clientX-rect.left-rect.width/2)/(w*fit)+.5;
    const y=(clientY-rect.top-rect.height/2)/(h*fit)+.5;
    return unit(x)&&unit(y)?{x,y}:null
  }
  function range(tr,t,follow){
    const i=cueIndex(tr.cues,t),line=tr.cues[i];
    if(!line?.text || t>=wordRowEnd(tr,i))return null;
    const cut=himeHasEdit(tr)?himeFindCut(himePlan(tr),t):null;
    let start=Math.max(line.t,cut?.t??0),end=Math.min(wordRowEnd(tr,i),cut?cut.t+cut.duration:Infinity);
    if(follow && end-start>10){start=bound(t-5,start,end-10);end=start+10}
    if(end-start<.02)return null;
    return {start,end,cue:line.t,shot:cut?.t??-1,origin:cut?.indexInClip??-1,
      source:follow?himeSource(tr,t)?.id||"":"",offset:follow?-10:0}
  }
  function status(message){if($("stageStatus").textContent!==message)$("stageStatus").textContent=message}
  function controls(){
    $("screen").classList.toggle("stage-picking",!!armed);
    for(const id of ["stagePick","stagePlace"]){
      $(id).disabled=!!job||!owner?.cues?.length;
      $(id).setAttribute("aria-pressed",String(armed?.id===id))
    }
    $("stageUndo").hidden=!job&&!armed;
    $("stageMarks").disabled=$("stageClear").disabled=$("stageOffset").disabled=!!job;
    $("stagePosition").hidden=!current;
    $("stageNav").hidden=!current;
    if(current){
      $("stageOffset").value=current.offset;
      $("stageShift").value=current.offset+" %";
      $("stageMarks").value=String(owner.sceneMarks.indexOf(current))
    }
  }
  function refresh(){
    const tr=selected(),marks=tr?.sceneMarks||[];
    if(tr!==owner){
      owner=tr;current=null;shown=null;armed=null;
      job?.abort();job=null
    }
    if(!marks.includes(current))current=locate(tr,tr?localCursor(tr):0)||marks[0]||null;
    if(shown!==marks){
      shown=marks;
      const options=marks.map((m,i)=>{
        const text=tr.cues?.find(c=>Math.abs(c.t-m.cue)<.002)?.text||"Phrase déplacée";
        return new Option(timeLabel(m.start)+" · "+text.slice(0,42),String(i))
      });
      $("stageMarks").replaceChildren(...options)
    }
    $("sceneBadge").textContent=project.settings.subjectBehind?"Derrière":marks.length?marks.length+" repère"+(marks.length>1?"s":""):project.settings.sceneInk==="solid"?"Fixe":"Effet";
    controls();
    if(!armed&&!job)status(!tr?.cues?.length?"Ajoute des paroles calées pour placer une phrase.":
      marks.length?"Sélectionne un repère pour le modifier. Le suivi s’arrête à la coupe ou à la fin de la phrase.":
      "Mets la vidéo en pause sur une phrase, puis choisis un point dans l’aperçu.")
  }
  function cancel(){
    if(!armed&&!job)return;
    armed=null;job?.abort();job=null;refresh();previewFrame()
  }
  function arm(id){
    if(job||exporting)return;
    if(armed?.id===id)return cancel();
    stopPlay();armed=null;refresh();
    const tr=selected(),part=lineup.parts.find(p=>p.track===tr);
    if(!part||!tr.cues?.length)return;
    const follow=id==="stagePick";
    let t=localCursor(tr),slot=range(tr,t,follow);
    if(!slot || atTime(position)?.now.track!==tr){
      const i=wordPreviewRow(tr),line=tr.cues[i];
      if(!line)return status("Place la tête de lecture sur une phrase chantée.");
      t=line.t+Math.min(.18,(wordRowEnd(tr,i)-line.t)*.45);
      slot=range(tr,t,follow);
      if(!slot)return status("Choisis un passage chanté plus long.");
      seekTo(part.start+t,false)
    }
    if(follow&&!slot.source)return status("Ajoute une vidéo ou un GIF, ou utilise « Placer le texte » pour une image fixe.");
    armed={id,follow,tr,t,slot};
    controls();previewFrame();
    status(follow?"Clique sur un détail contrasté qui bouge, par exemple un col ou le bord d’un objet.":"Clique à l’endroit où la phrase doit apparaître.")
  }
  async function pick(event){
    if(!armed || event.button!==0)return;
    event.preventDefault();event.stopPropagation();
    const canvas=$("previewCanvas"),pin=point(canvas.getBoundingClientRect(),canvas.width,canvas.height,event.clientX,event.clientY);
    if(!pin)return status("Choisis un point à l’intérieur de la vidéo.");
    const {follow,tr,t,slot}=armed;
    if(playing||exporting||selected()!==tr||Math.abs(localCursor(tr)-t)>.02){
      cancel();return status("Le curseur a changé. Sélectionne à nouveau le point.")
    }
    const controller=new AbortController(),settings=project.settings;
    job=controller;armed=null;controls();
    let message;
    try{
      const progress=f=>{if(job===controller)status("Suivi du mouvement · "+Math.round(f*100)+" %")};
      progress(0);
      const path=follow?await HimeFollow.analyse(tr,t,slot.start,slot.end,pin.x,pin.y,controller.signal,progress):[{t,...pin,confidence:1}];
      if(controller.signal.aborted || selected()!==tr || settings!==project.settings || exporting)return;
      const next=range(tr,t,follow);
      if(!next || next.start!==slot.start || next.end!==slot.end || next.source!==slot.source || next.origin!==slot.origin)
        throw Error("Le plan a changé. Place de nouveau ton repère.");
      const mark=clean([{...slot,path}])[0];
      if(!mark)throw Error("Aucun point exploitable sur ce passage.");
      const other=(tr.sceneMarks||[]).filter(m=>m.end<=slot.start||m.start>=slot.end);
      if(other.length>=500)throw Error("Retire un repère avant d’en ajouter un autre.");
      tr.sceneMarks=[...other,mark].sort((a,b)=>a.start-b.start);
      current=mark;
      settings.lyricsOn=true;
      dirty();updateSettings();previewFrame();
      const ok=path.filter(p=>p.confidence>.2).length;
      message=!follow?"Phrase placée. Ajuste sa hauteur avec le curseur.":ok<2?"Détail peu distinct. Position fixe conservée. Essaie un contour plus net.":
        ok<.8*path.length?"Suivi partiel. Le texte reste en place si le point est perdu.":"Suivi enregistré. Lance la lecture pour le vérifier."
    }catch(error){if(!controller.signal.aborted)message=error.message||"Impossible de suivre le point."}
    finally{if(job===controller){job=null;refresh();if(message)status(message)}}
  }
  function guide(canvas,t){
    if(playing||exporting||!$("sceneLyrics").open||$("panel-lyrics").hidden)return;
    const part=atTime(t)?.now;
    if(!part || part.track!==owner)return;
    const local=t-part.start,mark=locate(owner,local);
    if(!mark)return;
    const p=HimeTrack.sample(mark.path,local);
    if(!p)return;
    const w=canvas.width,h=canvas.height,g=canvas.getContext("2d"),r=Math.max(3,Math.min(w,h)*.012);
    g.save();g.lineWidth=r*.32;g.strokeStyle="#fff";g.shadowColor="#000";g.shadowBlur=r*.45;
    g.beginPath();g.arc(w*p.x,h*p.y,r,0,Math.PI*2);g.stroke();
    g.fillStyle=p.confidence>.2?"#c5adff":"#ffbd70";g.beginPath();g.arc(w*p.x,h*p.y,r*.43,0,Math.PI*2);g.fill();g.restore()
  }
  function bind(){
    for(const id of ["stagePick","stagePlace"])$(id).onclick=()=>arm(id);
    $("previewCanvas").addEventListener("click",pick,true);
    $("stageUndo").onclick=cancel;
    $("sceneLyrics").ontoggle=()=>{
      if(!$("sceneLyrics").open)cancel();
      refresh();previewFrame()
    };
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&(armed||job))cancel()});
    $("stageMarks").onchange=()=>{
      cancel();stopPlay();
      current=owner?.sceneMarks?.[Number($("stageMarks").value)];
      const part=lineup.parts.find(p=>p.track===owner);
      if(current && part)seekTo(part.start+current.start+Math.min(.15,(current.end-current.start)/2),false);
      controls()
    };
    $("stageOffset").oninput=()=>{
      if(!current||!owner?.sceneMarks?.includes(current)||exporting)return;
      current.offset=Number($("stageOffset").value);$("stageShift").value=current.offset+" %";
      dirty();previewFrame()
    };
    $("stageClear").onclick=()=>{
      if(!current||job||!owner||owner!==selected()||exporting)return;
      cancel();owner.sceneMarks=owner.sceneMarks.filter(m=>m!==current);
      current=null;dirty();refresh();previewFrame()
    }
  }
  return {at,paint,range,clean,point,refresh,guide,cancel,bind}
})();
