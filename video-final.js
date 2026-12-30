// Reuse a source fade with the original frames. Extend the timeline only on explicit request.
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
  // Map the visible endpoint back to the original file. Never let a signature
  // leak into the preceding shot when a cut keeps only part of the last clip.
  function sourceWindow(tr,range){
    if(!tr?.directVideo||!himeHasEdit(tr)||tr.clips.length!==1||tr.clipMode!=="continuous")return null;
    const c=tr.clips[0],file=files.get(c.id);
    if(c.id!==tr.fileId||!file)return null;
    const start=range?.start||0,end=range?.end??tr.duration;
    const ranges=tr.videoRanges?.length&&!range?.original?tr.videoRanges:null;
    const fallback=range?.original?{start:0,end:c.duration}:himeWindow(c);
    // Continuous playback can loop a trimmed clip, and the AAC track may
    // outlast its video by one frame. Do not invent a slate in either case.
    const length=fallback.end-fallback.start;
    let pos=!ranges&&length>0?Math.max(0,Math.ceil((end-.05)/length)-1)*length:0;
    for(const segment of ranges||[fallback]){
      const length=segment.end-segment.start;
      if(end<=pos+length+(ranges?1e-6:.05)){
        const tail=Math.min(segment.end,segment.start+end-pos);
        const span=Math.min(end-start,tail-segment.start);
        if(span>0)return {file,tail,span,crop:c.videoCrop};
        break
      }
      pos+=length
    }
    return null
  }
  const isSource=tr=>!!sourceWindow(tr);
  // A hard, unmarked black hold may still be reused by an explicitly
  // extended slate. Fading footage must never be replaced by a solid fill.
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
  // Maximum channel distance catches saturated blue/red scenes that look
  // almost black to luma alone. Trim a little of the frame to ignore mattes.
  function levels(pixels){
    let dark=0,light=0,lights=0,shadows=0;
    for(let i=0;i<pixels.length;i+=4){
      const hi=Math.max(pixels[i],pixels[i+1],pixels[i+2]);
      const low=Math.min(pixels[i],pixels[i+1],pixels[i+2]);
      dark+=hi;light+=255-low;
      if(hi>48)lights++;
      if(low<207)shadows++
    }
    const n=pixels.length/4;
    return {black:dark/n,white:light/n,lights:lights/n,shadows:shadows/n}
  }
  // Sample backwards from the last visible frame. A fade is a sustained
  // progression toward a neutral endpoint, not just a few all-black pixels.
  async function detect(tail,limit,sample){
    const first=await sample(Math.max(0,tail-Math.min(limit,.014)));
    const shade=first.white<first.black?"white":"black";
    const low=first[shade],marks=shade==="white"?"shadows":"lights";
    if(low>58)return null;
    let hold=0,peak=low,steps=0,span=0,widest=0,stale=0;
    const times=[.014,.055,.10,.155,.225,.31,.41,.53,.67,.83,1,1.20,1.45,1.75,2.1,2.5,3,3.6,4.3,5.1,6,7,8,10,12,15,20,25,30,40,60];
    for(const t of times){
      const dt=Math.min(limit,t),frame=t===times[0]?first:await sample(Math.max(0,tail-dt));
      const d=frame[shade];
      if(d<9 && frame[marks]<.02 && !steps)hold=dt;
      const rise=d-peak;
      if(rise < -Math.max(9,peak*.16))break;
      if(rise>2.5){
        // A cut after a nearly uniform tail ends the hold immediately.
        if(rise>Math.max(66,(peak-low)*1.5) && steps<2)break;
        widest=Math.max(widest,rise);
        peak=d;span=dt;steps++;stale=0
      }else if(++stale>1 && (steps || dt>hold+.34))break;
      if(dt===limit||d>248)break
    }
    const contrast=peak-low;
    if(steps>=2 && contrast>=Math.max(12,low*.66) && widest<contrast*.86){
      return {shade,span,fade:true}
    }
    return hold>=Math.min(.10,limit)?{shade,span:hold,fade:false}:null
  }
  async function scan({file,tail,limit,crop,append}){
    const v=document.createElement("video"),url=URL.createObjectURL(file);
    const grid=document.createElement("canvas");
    grid.width=96;grid.height=54;
    const ctx=grid.getContext("2d",{willReadFrequently:true});
    v.playsInline=true;v.muted=true;v.preload="auto";
    try{
      await himeVideoWait(v,"loadeddata",()=>{v.src=url});
      const deadline=performance.now()+8000;
      const area=crop?videoCropRect(crop,v.videoWidth,v.videoHeight):
        {x:0,y:0,width:v.videoWidth,height:v.videoHeight};
      async function sample(time){
        if(performance.now()>deadline)throw Error("Lecture trop lente");
        if(Math.abs(time-v.currentTime)>.001){
          // A seeked event may arrive one presentation frame before drawImage
          // sees the new image. A stale first frame can hide a white fade.
          await himeVideoWait(v,"seeked",()=>{v.currentTime=time});
          await new Promise(done=>{
            const timer=setTimeout(done,45);
            requestAnimationFrame(()=>{clearTimeout(timer);done()})
          })
        }
        ctx.drawImage(v,area.x,area.y,area.width,area.height,0,0,96,54);
        return levels(append?ctx.getImageData(0,0,96,54).data:ctx.getImageData(9,8,78,38).data)
      }
      const end=Math.min(tail,v.duration);
      if(!append)return await detect(end,Math.min(end,limit),sample);
      const black=await measure(end,limit,async time=>{
        const f=await sample(time);
        return f.black<=6&&f.lights<.001
      });
      return {shade:"black",span:black}
    }finally{v.removeAttribute("src");v.load();URL.revokeObjectURL(url)}
  }
  function signaturePlan(tracks,s,speed,range){
    const last=tracks.at(-1);
    if(!last||range?.clean)return null;
    const style=s.songLooks?songAppearance(s,last):s;
    const finish=style.signWindow==="finish";
    if(!style.signOn||(!finish&&style.signWindow!=="card"))return null;
    if(!(style.signKind!=="image"&&style.signText?.trim())&&
       !(style.signKind!=="text"&&files.has(style.signImageId)))return null;
    const source=sourceWindow(last,range);
    if(!source&&(finish||range))return null;
    if(finish&&style.endStyle==="sleeve")return null;
    const span=(finish&&style.endStyle!=="off"?style.endDuration:style.signSpan)||3;
    const append=!range&&!finish&&style.signAppend===true;
    const limit=Math.min(source?.span??last.duration,span*speed);
    if(!append&&!(limit>0))return null;
    const key=source&&JSON.stringify([source.tail,limit,source.crop,append]);
    const read=source&&cache.get(source.file)?.get(key);
    const result=read?.result;
    const reuse=append?Math.min(limit,result?.span||0)/speed:0;
    const extra=append?Math.max(0,span-reuse):0;
    const duration=append?span:Math.min(limit,result?.span||limit)/speed;
    const shade=result?.shade||(!append&&style.endStyle==="white"?"white":"black");
    return {...source,read,append,key,limit,extra,duration,shade,finish,native:!!result}
  }
  function extend(seq,tracks,s,range){
    const card=signaturePlan(tracks,s,seq.speed,range);
    if(!card)return seq;
    const duration=seq.duration+card.extra*seq.speed;
    const start=Math.max(0,duration-card.duration*seq.speed);
    return {...seq,duration,outputDuration:duration/seq.speed,card:{start,duration:card.duration,
      overlay:!card.append,native:card.native,shade:card.shade,finish:card.finish}}
  }
  function draw(c,canvas,s,seq,track,t){
    const {card}=seq,age=(t-card.start)/seq.speed;
    const white=card.shade==="white";
    if(!card.overlay||!card.native){
      c.save();c.setTransform(1,0,0,1,0,0);
      if(card.overlay)c.globalAlpha=smoothStep(age/card.duration);
      c.fillStyle=white?"#fff":"#000";
      c.fillRect(0,0,canvas.width,canvas.height);c.restore()
    }
    const rgb=parseInt(s.signColor.slice(1),16);
    const light=(rgb>>16)*.2126+((rgb>>8)&255)*.7152+(rgb&255)*.0722;
    const color=white&&light>200?"#171821":!white&&light<50?"#ffffff":s.signColor;
    const pos=card.finish&&!["disc","sleeve"].includes(s.signPos)?s.signPos:"center";
    drawSignature(c,canvas,{...s,signPos:pos,signColor:color,signAge:age,signDuration:card.duration},age,track)
  }
  function inspect(card){
    if(!card?.file||card.read)return card?.read;
    const {file,key}=card;
    let entries=cache.get(file);
    if(!entries){entries=new Map();cache.set(file,entries)}
    const read={pending:true};
    entries.set(key,read);
    for(const [id,entry] of entries){
      if(entries.size<=12)break;
      if(!entry.pending)entries.delete(id)
    }
    scan(card).then(result=>{read.result=result},()=>{read.failed=true}).finally(()=>{
      read.pending=false;
      if(!exporting && project.tracks.some(tr=>files.get(tr.fileId)===file)){
        refresh();
        if($("exportDialog").open)probeExport()
      }
    });
    return read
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
    const card=signaturePlan(project.tracks,s,playbackFactor(s));
    if($("cardAppendRow"))$("cardAppendRow").hidden=!project.tracks.length;
    if($("cardAppend"))$("cardAppend").checked=s.signAppend===true;
    if(card||lineup.card){
      const next=makeTimeline();
      if(lineup.duration!==next.duration || JSON.stringify(lineup.card)!==JSON.stringify(next.card)){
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
    const read=inspect(card);
    $("cardPlay").disabled=!!read?.pending;
    const previewRequest=requests.get(s);
    if(previewRequest && !read?.pending){
      if(previewRequest.owner===project && previewRequest.time===position && !playing && lineup.card && !$("panel-signature").hidden){
        seekTo(lineup.card.start+lineup.speed*card.duration*.57)
      }
      requests.delete(s)
    }
    const shade=card.shade==="white"?"blanc":"noir";
    const what=card.native?(read.result.fade?"Fondu ":"Écran ")+shade+" détecté":
      read?.failed?"Lecture impossible · fondu "+shade:"Fondu "+shade+" sur la vidéo";
    message.textContent=read?.pending?"Vérification des dernières images…":
      card.append?(card.extra>.001?seconds(card.extra)+" de noir ajoutées.":"Noir existant · durée inchangée."):
      what+" · "+seconds(card.duration)+" sans prolonger."
  }
  function pending(range=null,settings=project.settings){
    const tracks=range?project.tracks.filter(t=>t.id===range.trackId):project.tracks;
    return !!inspect(signaturePlan(tracks,settings,playbackFactor(settings),range))?.pending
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
    if($("cardAppend"))$("cardAppend").onchange=e=>{
      project.settings.signAppend=e.target.checked;
      dirty();updateSettings();previewFrame()
    };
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
        beforeCard.set(s,{time:position});
        Object.assign(s,{signWindow:"card",signSpan:3})
      }
      s.signOn=true;
      dirty();updateSettings();previewFrame();
      if(!lineup.card)focus()
    }
  }
  return {direct,extend,draw,refresh,pending,bind,action,measure,dimensionsFor,detect,levels,sourceWindow}
})();
