"use strict";
// Keep placements in local song time. A path is bound to the shot and the
// source that was on screen, never to the speed at which it was previewed.
const HimeStage=(()=>{
  let armed=null,job=null,owner=null,current=null,ink,low,matte,overlay,shown=null;
  let maskView=false,maskReady=null,undo=null,adjusting=null,shownCues=null,row=-1,clock=-1;
  const empty=[];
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
        path.push({t:p.t,x:p.x,y:p.y,confidence:unit(p.confidence)?p.confidence:1,...(p.fixed===true?{fixed:true}:{})});last=p.t
      }
      if(path.length)marks.push({start:item.start,end:item.end,cue:item.cue,path,
        across:bound(Number.isFinite(item.across)?item.across:0,-60,60),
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
    if(!m || t>=m.end || !tr.cues?.length)return null;
    const i=cueIndex(tr.cues,t),line=tr.cues[i];
    if(!line?.text || Math.abs(line.t-m.cue)>.002 || t>=wordRowEnd(tr,i))return null;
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
    const active=mark && Math.abs(win.current.t-mark.cue)<.002?mark:null;
    return {mark:active,anchor:active?HimeTrack.sample(active.path,t):null}
  }
  // Change the trajectory around a single frame, without moving the original
  // click or any other user correction. Keep motion continuous on either side.
  function correct(mark,t,x,y){
    if(!mark?.source || !mark.path?.length || !unit(x)||!unit(y)||!Number.isFinite(t)||t<mark.start||t>=mark.end)return null;
    const path=mark.path,here=HimeTrack.sample(path,t);
    let from=t-.65,to=t+.65;
    for(const p of path){
      if(!p.fixed || Math.abs(p.t-t)<.0001)continue;
      if(p.t<t)from=Math.max(from,p.t);else to=Math.min(to,p.t)
    }
    const next=[];
    for(const p of path){
      if(Math.abs(p.t-t)<.0001)continue;
      if(p.fixed||p.t<=from||p.t>=to){next.push(p);continue}
      const u=p.t<t?(p.t-from)/(t-from):(to-p.t)/(to-t);
      const k=u*u*(3-2*u);
      next.push({...p,x:bound(p.x+k*(x-here.x),0,1),y:bound(p.y+k*(y-here.y),0,1)})
    }
    if(next.length>=160){
      let index=-1;
      for(let i=1;i<next.length-1;i++){
        if(!next[i].fixed && (index<0 || Math.abs(next[i].t-t)<Math.abs(next[index].t-t)))index=i
      }
      if(index<0)return null;
      next.splice(index,1)
    }
    next.push({t,x,y,confidence:1,fixed:true});
    return {...mark,path:next.sort((a,b)=>a.t-b.t)}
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
    return HimeForeground.mask(c.getImageData(0,0,w,h),anchor)
  }
  function maskCanvas(mask,opacity){
    const {width:w,height:h}=low;
    matte=surface(matte,w,h);
    const mc=matte.getContext("2d");
    if(!overlay||overlay.width!==w||overlay.height!==h){
      overlay=mc.createImageData(w,h);
      for(let j=0;j<overlay.data.length;j+=4){
        overlay.data[j]=61;overlay.data[j+1]=238;overlay.data[j+2]=213
      }
    }
    // Bake intensity into alpha once. Canvas engines can handle globalAlpha
    // differently for destination-out when resampling a transparent image.
    for(let i=0,j=3;i<mask.data.length;i++,j+=4)overlay.data[j]=mask.data[i]*opacity;
    mc.putImageData(overlay,0,0);return matte
  }
  // Difference against a transparent tracking layer would produce white.
  // Sample the mapped scene lazily, once per visible phrase and frame. The
  // brush stays in scene coordinates as individual words move and scale.
  let inverted;
  function inverseBrush(canvas,dx,dy,dw,dh){
    let brush;
    return g=>{
      const w=canvas.width,h=canvas.height;
      if(!brush){
        const scale=Math.min(1,1280/Math.max(w,h));
        inverted=surface(inverted,Math.ceil(w*scale),Math.ceil(h*scale));
        const iw=inverted.width,ih=inverted.height;
        const p=inverted.getContext("2d");
        p.clearRect(0,0,iw,ih);
        p.globalCompositeOperation="source-over";
        p.drawImage(canvas,dx,dy,dw,dh,0,0,iw,ih);
        p.globalCompositeOperation="difference";p.fillStyle="#ffffff";p.fillRect(0,0,iw,ih);
        brush=g.createPattern(inverted,"no-repeat")
      }
      brush.setTransform(g.getTransform().inverse().scale(w/inverted.width,h/inverted.height));
      return brush
    }
  }
  function paint(c,canvas,tr,t,s,state,beat){
    const {mark,anchor}=state,w=canvas.width,h=canvas.height;
    const x=anchor?bound(anchor.x+(mark.across||0)/100,.14,.86):.5;
    const y=anchor?bound(anchor.y+mark.offset/100,.11,.89):.5;
    // Leave room for the phrase on either side of the tracked point.
    const k=anchor?Math.min(.88,2.1*Math.min(x,1-x),4*Math.min(y,1-y)):1;
    const dw=w*k,dh=h*k,dx=w*x-dw/2,dy=h*y-dh/2;
    const view=anchor?{...s,fxPlace:"center",capPlace:"middle"}:s;
    ink=surface(ink,w,h);
    const g=ink.getContext("2d");
    g.clearRect(0,0,w,h);
    if(lyricFxOn(view)){
      const backdrop=(view.lyricMotion==="negative" || view.lyricMotion==="negativeXL")?inverseBrush(canvas,dx,dy,dw,dh):null;
      drawLyricFx(g,ink,tr,t,view,beat,backdrop)
    }
    else{
      const scale=Math.min(w,h)/720,W=w/scale,H=h/scale;
      const scroll=s.lyricMotion==="scroll",mid=anchor?.5:s.capPlace==="high"?.21:s.capPlace==="middle"?.5:.72;
      const height=Math.min(H*.46,scroll?400:100*s.textSize/100);
      const family=s.font==="serif"?'"Instrument Serif",serif':s.font==="mono"?'"IBM Plex Mono",monospace':'"DM Sans",sans-serif';
      g.save();g.scale(scale,scale);
      drawLyrics(g,tr,t,view,family,W/2,mid*H-height/2,W*.84,mid*H+height/2,false);g.restore()
    }
    let mask=null;
    const opacity=Number.isFinite(s.subjectAmount)?bound(s.subjectAmount/100,0,1):1;
    const inspect=!exporting && !playing && maskView && canvas===$("previewCanvas");
    if(s.subjectBehind && (opacity || inspect)){
      // A fixed caption may be placed in empty sky. Only a tracked point
      // identifies which foreground object to prefer.
      try{mask=silhouette(canvas,mark?.source && anchor?.confidence>.2?anchor:null)}catch{low=null}
    }
    maskReady=inspect && mask?{t,tr,mask,opacity}:null;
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
    if(mask && opacity){
      g.globalAlpha=1;g.globalCompositeOperation="destination-out";
      g.imageSmoothingEnabled=true;g.imageSmoothingQuality="high";
      g.drawImage(maskCanvas(mask,opacity),left,top,iw,ih)
    }
    g.restore();
    c.save();c.drawImage(ink,dx,dy,dw,dh);c.restore();
    if(!exporting && $("sceneLyrics").open && !playing && tr===selected() && s.subjectBehind && !armed && !job){
      const label=!opacity&&!inspect?"Masquage à 0 %":mask?"Sujet détecté":"Sujet incertain";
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
  function step(tr,start,dir){
    if(!tr?.cues)return -1;
    for(let i=start;i>=0&&i<tr.cues.length;i+=dir){
      const cue=tr.cues[i];
      if(cue.text?.trim()&&wordRowEnd(tr,i)-cue.t>=.02)return i
    }
    return -1
  }
  function phrase(tr,t){
    if(!tr?.cues?.length)return -1;
    const i=cueIndex(tr.cues,t);
    if(i>=0 && tr.cues[i].text?.trim() && t<wordRowEnd(tr,i))return i;
    const upcoming=step(tr,i+1,1);
    return upcoming>=0?upcoming:step(tr,i,-1)
  }
  function actions(){
    $("screen").classList.toggle("stage-picking",!!armed);
    for(const id of ["stagePick","stagePlace","stageFix"]){
      $(id).disabled=!!job||row<0;
      $(id).setAttribute("aria-pressed",String(armed?.id===id))
    }
    $("stageUndo").hidden=!job&&!armed;
    $("stageRevert").hidden=!undo||!!job||!!armed;
    $("stageMarks").disabled=$("stageClear").disabled=$("stageOffset").disabled=$("stageAcross").disabled=!!job||!!armed;
    $("stageTime").disabled=!!job;
    $("stagePrev").disabled=!!job || row<0 || step(owner,row-1,-1)<0;
    $("stageNext").disabled=!!job || row<0 || step(owner,row+1,1)<0;
    $("stageNav").hidden=!owner?.sceneMarks?.length&&!undo;
    $("stageMarks").hidden=!owner?.sceneMarks?.length;
    $("stageMarks").value=current?String(owner.sceneMarks.indexOf(current)):"";
    $("stageClear").hidden=!current;
    $("stagePosition").hidden=!current;
    $("stageFollowTools").hidden=!current?.source;
    if(current){
      $("stageOffset").value=current.offset;
      $("stageShift").value=current.offset+" %";
      $("stageAcross").value=current.across||0;
      $("stageX").value=(current.across||0)+" %"
    }
  }
  function hint(){
    if(job||armed)return;
    status(row<0?"Ajoute des paroles calées pour placer une phrase.":
      current?.source?"Si le point décroche, avance jusqu’à l’image à corriger et choisis « Corriger ici ».":
      current?"Décale le texte avec les curseurs ou place-le à nouveau.":
      "Choisis une phrase, puis un point dans l’aperçu.")
  }
  function sync(t,force=false){
    if(!owner){row=-1;current=null;$("stagePhrase").hidden=true;actions();hint();return}
    const now=Math.floor(t*100);
    if(!force && now===clock)return;
    clock=now;
    const i=phrase(owner,t),active=locate(owner,t);
    if(force||i!==row||active!==current){
      if(current!==active)adjusting=null;
      row=i;current=active;
      $("stagePhrase").hidden=i<0;
      if(i>=0){
        const line=owner.cues[i];
        $("stageLine").textContent=line.text;
        $("stageLine").title=line.text;
        $("stageTime").max=String(Math.max(1,Math.ceil((wordRowEnd(owner,i)-line.t)*100)-1))
      }
      actions();hint()
    }
    if(i<0)return;
    const local=bound(Math.round((t-owner.cues[i].t)*100),0,Number($("stageTime").max));
    if(Number($("stageTime").value)!==local)$("stageTime").value=local;
    const stamp=timeLabel(local/100)+","+String(local%100).padStart(2,"0");
    $("stageClock").value=stamp;
    $("stageTime").setAttribute("aria-valuetext",stamp);
    if(active?.source){
      const sample=HimeTrack.sample(active.path,t);
      const lost=!sample||sample.confidence<=.2;
      const label=lost?"Point incertain":active.path.some(p=>p.fixed&&Math.abs(t-p.t)<.012)?"Point manuel":"Point suivi";
      if($("stageConfidence").textContent!==label){
        $("stageConfidence").textContent=label;$("stageConfidence").dataset.lost=String(lost)
      }
    }
  }
  function maskButton(value){
    maskView=!!value;maskReady=null;
    $("stageMask").setAttribute("aria-pressed",String(maskView));
    $("stageMask").textContent=maskView?"Voir la vidéo":"Voir le masque"
  }
  function refresh(){
    const tr=selected(),marks=tr?.sceneMarks||empty,s=project.settings;
    if(tr!==owner){
      owner=tr;current=null;shown=null;armed=null;undo=null;adjusting=null;
      job?.abort();job=null;maskButton(false)
    }
    if(shown!==marks||shownCues!==tr?.cues){
      shown=marks;shownCues=tr?.cues;
      const options=marks.map((m,i)=>{
        const index=cueIndex(tr.cues,m.cue+.002),line=tr.cues[index];
        const text=line&&Math.abs(line.t-m.cue)<.002?line.text:"Phrase déplacée";
        return new Option(timeLabel(m.start)+" · "+text.slice(0,42),String(i))
      });
      const first=new Option("Placements enregistrés ("+marks.length+")","");
      first.disabled=true;
      $("stageMarks").replaceChildren(first,...options)
    }
    $("sceneBadge").textContent=s.subjectBehind?"Derrière":marks.length?marks.length+" repère"+(marks.length>1?"s":""):s.sceneInk==="solid"?"Fixe":"Effet";
    $("stageDepth").hidden=$("stageMask").hidden=!s.subjectBehind;
    $("stageStrength").value=(s.subjectAmount??100)+" %";
    if(!s.subjectBehind)maskButton(false);
    sync(tr?localCursor(tr):0,true)
  }
  function cancel(){
    const reset=!!(armed||job||maskView);
    armed=null;job?.abort();job=null;maskButton(false);
    if(reset)refresh();
    if(reset || $("sceneLyrics").open)previewFrame()
  }
  function jump(tr,t){
    const part=lineup.parts.find(p=>p.track===tr);
    if(!part||job||exporting)return;
    stopPlay();armed=null;actions();
    const target=part.start+t;
    seekTo(target,false);
    sync(localCursor(tr),true)
  }
  function showLine(index){
    const cue=owner?.cues[index];
    if(cue)jump(owner,cue.t+Math.min(.18,(wordRowEnd(owner,index)-cue.t)*.45))
  }
  function arm(id){
    if(job||exporting)return;
    if(armed?.id===id)return cancel();
    stopPlay();armed=null;refresh();
    const tr=selected(),part=lineup.parts.find(p=>p.track===tr);
    if(!part||row<0)return;
    const follow=id==="stagePick",fix=id==="stageFix";
    let t=localCursor(tr),slot=range(tr,t,follow);
    if(!slot || atTime(position)?.now.track!==tr){
      if(fix)return status("Place la tête de lecture sur le suivi à corriger.");
      showLine(row);t=localCursor(tr);
      slot=range(tr,t,follow);
      if(!slot)return status("Choisis un passage chanté plus long.")
    }
    if(follow&&!slot.source)return status("Ajoute une vidéo ou un GIF, ou utilise « Placer le texte » pour une image fixe.");
    if(fix && !current?.source)return status("Choisis un repère de suivi.");
    maskButton(false);
    armed={id,follow,tr,t,slot,fix:fix?current:null};
    actions();previewFrame();
    status(fix?"Clique sur la position correcte du détail. Les autres points manuels restent en place.":
      follow?"Clique sur un détail contrasté qui bouge, par exemple un col ou le bord d’un objet.":"Clique à l’endroit où la phrase doit apparaître.")
  }
  function remember(tr,t){
    undo={tr,t,marks:tr.sceneMarks||empty};
    adjusting=null
  }
  function commit(tr,t,mark,replace){
    const others=(tr.sceneMarks||empty).filter(m=>replace?m!==replace:m.end<=mark.start||m.start>=mark.end);
    if(others.length>=500)throw Error("Retire un repère avant d’en ajouter un autre.");
    remember(tr,t);
    undo.enabledLyrics=!project.settings.lyricsOn;
    tr.sceneMarks=[...others,mark].sort((a,b)=>a.start-b.start);
    project.settings.lyricsOn=true;dirty();updateSettings();previewFrame()
  }
  async function pick(event){
    if(!armed||event.button!==0)return;
    event.preventDefault();event.stopPropagation();
    const canvas=$("previewCanvas"),pin=point(canvas.getBoundingClientRect(),canvas.width,canvas.height,event.clientX,event.clientY);
    if(!pin)return status("Choisis un point à l’intérieur de la vidéo.");
    const {follow,tr,t,slot,fix}=armed;
    if(playing||exporting||selected()!==tr||Math.abs(localCursor(tr)-t)>.02){
      cancel();return status("Le curseur a changé. Sélectionne à nouveau le point.")
    }
    const controller=new AbortController(),settings=project.settings;
    job=controller;armed=null;actions();
    let message;
    try{
      if(fix){
        if(fix!==locate(tr,t))throw Error("Le plan a changé. Vérifie ton repère.");
        const mark=correct(fix,t,pin.x,pin.y);
        if(!mark)throw Error("Ce suivi ne peut plus recevoir de correction. Relance le suivi du point.");
        commit(tr,t,mark,fix);message="Trajectoire corrigée à cet instant.";return
      }
      const progress=f=>{if(job===controller)status("Suivi du mouvement · "+Math.round(f*100)+" %")};
      progress(0);
      const path=follow?await HimeFollow.analyse(tr,t,slot.start,slot.end,pin.x,pin.y,controller.signal,progress):[{t,...pin,confidence:1}];
      if(controller.signal.aborted || selected()!==tr || settings!==project.settings || exporting)return;
      const next=range(tr,t,follow);
      if(!next || next.start!==slot.start || next.end!==slot.end || next.source!==slot.source || next.origin!==slot.origin)
        throw Error("Le plan a changé. Place de nouveau ton repère.");
      const mark=clean([{...slot,path}])[0];
      if(!mark)throw Error("Aucun point exploitable sur ce passage.");
      for(const p of mark.path)if(Math.abs(p.t-t)<.0001)p.fixed=true;
      commit(tr,t,mark);
      const ok=path.filter(p=>p.confidence>.2).length;
      message=!follow?"Phrase placée. Ajuste sa position avec les curseurs.":ok<2?"Détail peu distinct. Position fixe conservée. Essaie un contour plus net.":
        ok<.8*path.length?"Suivi partiel. Utilise « Corriger ici » sur les images imprécises.":"Suivi enregistré. Lance la lecture pour le vérifier."
    }catch(error){if(!controller.signal.aborted)message=error.message||"Impossible de suivre le point."}
    finally{if(job===controller){job=null;refresh();previewFrame();if(message)status(message)}}
  }
  function guide(canvas,t){
    if(exporting || !$("sceneLyrics").open || $("panel-lyrics").hidden || !owner)return;
    const part=atTime(t)?.now;
    if(!part || part.track!==owner)return;
    const local=t-part.start;
    if(playing && (armed || maskView)){armed=null;maskButton(false);actions();hint()}
    if(!playing || Math.abs(clock-local*100)>=8)sync(local);
    if(playing)return;
    const w=canvas.width,h=canvas.height,g=canvas.getContext("2d");
    if(maskView && maskReady?.tr===owner && maskReady.t===local){
      if(maskReady.opacity!==1)maskCanvas(maskReady.mask,1);
      g.save();g.globalAlpha=.54;g.drawImage(matte,0,0,w,h);g.restore()
    }
    const mark=current;
    if(!mark || (armed&&!armed.fix))return;
    const p=HimeTrack.sample(mark.path,local);
    if(!p)return;
    const r=Math.max(3,Math.min(w,h)*.012);
    g.save();
    if(armed?.fix){
      g.beginPath();
      for(const q of mark.path){
        if(Math.abs(q.t-local)>.65)continue;
        if(q.confidence<=.2)g.moveTo(q.x*w,q.y*h);else g.lineTo(q.x*w,q.y*h)
      }
      g.strokeStyle="#f1deffb8";g.lineWidth=r*.2;g.stroke()
    }
    g.lineWidth=r*.32;g.strokeStyle="#fff";g.shadowColor="#000";g.shadowBlur=r*.45;
    g.beginPath();g.arc(w*p.x,h*p.y,r,0,Math.PI*2);g.stroke();
    g.fillStyle=p.confidence>.2?"#c5adff":"#ffbd70";g.beginPath();g.arc(w*p.x,h*p.y,r*.43,0,Math.PI*2);g.fill();g.restore()
  }
  function bind(){
    for(const id of ["stagePick","stagePlace","stageFix"])$(id).onclick=()=>arm(id);
    $("previewCanvas").addEventListener("click",pick,true);
    $("stageUndo").onclick=cancel;
    $("sceneLyrics").ontoggle=()=>{
      if(!$("sceneLyrics").open)cancel();
      refresh();previewFrame()
    };
    document.addEventListener("keydown",event=>{if(event.key==="Escape"&&(armed||job||maskView))cancel()});
    $("stagePrev").onclick=()=>showLine(step(owner,row-1,-1));
    $("stageNext").onclick=()=>showLine(step(owner,row+1,1));
    $("stageTime").oninput=()=>{
      if(row<0 || !owner?.cues[row])return;
      jump(owner,owner.cues[row].t+Math.max(.000001,Number($("stageTime").value)/100))
    };
    $("stageMask").onclick=()=>{
      if(playing)stopPlay();
      if(armed)cancel();
      maskButton(!maskView);
      if(maskView)status("Le turquoise indique la zone qui recouvre le texte dans l’aperçu.");
      else hint();
      previewFrame()
    };
    $("stageMarks").onchange=()=>{
      const index=Number($("stageMarks").value);
      const mark=owner?.sceneMarks?.[index];
      if(!mark||job)return;
      jump(owner,mark.start+Math.min(.15,(mark.end-mark.start)/2));
      if(current!==mark){
        // A modified cut can invalidate a stored path. Keep it removable
        // without applying it to whatever has replaced the original shot.
        $("stageMarks").value=String(index);$("stageClear").hidden=false;
        status("Ce repère ne correspond plus au plan. Retire-le ou refais le suivi.")
      }
    };
    for(const [id,key,out] of [["stageOffset","offset","stageShift"],["stageAcross","across","stageX"]]){
      $(id).oninput=()=>{
        if(playing)stopPlay();
        if(!current||exporting||armed||job||current!==locate(owner,localCursor(owner)))return;
        if(adjusting!==id){remember(owner,localCursor(owner));adjusting=id}
        const before=current;
        current={...before,[key]:Number($(id).value)};
        owner.sceneMarks=owner.sceneMarks.map(m=>m===before?current:m);
        shown=owner.sceneMarks;
        $(out).value=current[key]+" %";$("stageRevert").hidden=false;
        dirty();previewFrame()
      };
      $(id).onchange=()=>{adjusting=null}
    }
    $("stageClear").onclick=()=>{
      if(job||armed||!owner||owner!==selected()||exporting)return;
      const index=$("stageMarks").value;
      if(index==="" || !owner.sceneMarks?.[Number(index)])return;
      const item=owner.sceneMarks[Number(index)];
      remember(owner,localCursor(owner));
      owner.sceneMarks=owner.sceneMarks.filter(m=>m!==item);
      dirty();refresh();previewFrame()
    };
    $("stageRevert").onclick=()=>{
      if(!undo||job||armed||undo.tr!==selected()||exporting)return;
      const prev=undo;undo=null;adjusting=null;
      prev.tr.sceneMarks=prev.marks;
      if(prev.enabledLyrics){project.settings.lyricsOn=false;updateSettings()}
      jump(prev.tr,prev.t);dirty();refresh();previewFrame();status("Dernière modification du placement annulée.")
    }
  }
  function hideInk(){return !!(armed?.follow||armed?.fix)}
  return {at,paint,range,clean,point,refresh,guide,cancel,bind,correct,phrase,hideInk}
})();
