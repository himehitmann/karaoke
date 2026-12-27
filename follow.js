"use strict";
// Analyse only the active shot, without seeking, pausing or evicting preview
// media. Studio globals are looked up at call time (this file loads first).
const HimeFollow=(()=>{
  const {min,max,round,abs}=Math;
  const clamp=(n,lo,hi)=>max(lo,min(hi,n));
  const aborted=()=>new DOMException("Suivi annulé","AbortError");
  function check(signal){if(signal?.aborted)throw aborted()}

  function schedule(track,t,start,end){
    if(!track || ![t,start,end].every(Number.isFinite) || end<start)
      throw Error("Sélectionne un passage à suivre.");
    start=max(0,start);end=min(end,track.duration||end);
    if(end<start)throw Error("Ce passage est en dehors du morceau.");
    t=clamp(t,start,end);
    start=max(start,min(t-5,end-10));end=min(end,start+10);
    const source=himeSource(track,t);
    if(!source || !files.has(source.id))throw Error("Ajoute une vidéo ou un GIF à ce passage.");
    const items=[{t,local:t,source}],seed=items[0];
    for(const edge of [start,end]){
      const count=Math.ceil(abs(edge-t)*10-1e-8);
      for(let i=1;i<=count;i++){
        const time=i===count?edge:t+(edge-t)*i/count;
        // A cut boundary belongs to the next shot. Keep the final point
        // at its exact user time but decode from just inside this shot.
        const local=edge===end && i===count?max(t,time-.00001):time;
        const next=himeSource(track,local);
        if(!next || next.id!==source.id)break;
        items.push({t:time,local,source:next})
      }
    }
    items.sort((a,b)=>a.t-b.t);
    return {items,seed,source}
  }

  // Match drawMovingBackground's back-frame fit, focal point, camera
  // motion, shake and transition geometry. Omit text, grain and grading.
  function compositor(track){
    const s={...project.settings,grade:"raw"},backFrame=frameFor(track,"back");
    const [w,h]=dimensions(s),k=200/max(w,h);
    const canvas=document.createElement("canvas");
    const W=canvas.width=max(7,round(w*k)),H=canvas.height=max(7,round(h*k));
    const ctx=canvas.getContext("2d",{willReadFrequently:true});
    if(!ctx)throw Error("Lecture des images indisponible.");
    return (img,t,crop)=>{
      const iw=img.videoWidth||img.displayWidth||img.width,ih=img.videoHeight||img.displayHeight||img.height;
      const frame=crop||backFrame;
      const rect=crop?videoCropRect(crop,iw,ih):null;
      const drift=!crop && s.motion && frame.fit!=="contain",clock=max(0,t);
      const zoom=(drift?1.045+.032*Math.sin(clock/15):1)*himeZoom(track,t,s);
      let margin=0,sx=0,sy=0;
      if(s.shakeOn && s.shakeAmount>0){
        const angle=s.shakeAngle*Math.PI/180;
        const amount=s.shakeAmount*.00028*min(w,h)*(s.shakeBass?bassAt(track,t):1);
        const phase=2*Math.PI*clock*s.shakeSpeed,wave=.76*Math.sin(phase)+.24*Math.sin(phase*1.93);
        sx=amount*Math.cos(angle)*wave;sy=amount*Math.sin(angle)*wave;margin=amount*2
      }
      const width=w+2*margin,height=h+2*margin;
      const p=imagePlacement(rect?.width||iw,rect?.height||ih,width,height,frame,zoom);
      const x=-margin+(width-p.width)*(drift?.5+.10*Math.sin(clock/19):.5)+p.travelX*frame.x/100;
      const y=-margin+(height-p.height)*(drift?.5+.065*Math.sin(clock/23):.5)+p.travelY*frame.y/100;
      ctx.clearRect(0,0,W,H);ctx.save();
      try{
        ctx.scale(W/w,H/h);ctx.translate(sx,sy);
        ctx.imageSmoothingEnabled=true;ctx.imageSmoothingQuality="medium";
        const paint=()=>{
          ctx.save();ctx.beginPath();ctx.rect(-margin,-margin,width,height);ctx.clip();
          if(rect)ctx.drawImage(img,rect.x,rect.y,rect.width,rect.height,x,y,p.width,p.height);
          else ctx.drawImage(img,x,y,p.width,p.height);
          ctx.restore()
        };
        if(s.calmCuts || !s.cutPower || s.cutFx==="none")paint();
        else himeCutDraw(ctx,w,h,track,t,s,paint)
      }finally{ctx.restore()}
      return ctx.getImageData(0,0,W,H)
    }
  }

  function waitVideo(video,event,begin,signal){
    check(signal);
    return new Promise((resolve,reject)=>{
      const done=error=>{
        clearTimeout(timer);
        signal?.removeEventListener("abort",cancel);
        video.removeEventListener(event,ready);video.removeEventListener("error",failed);
        if(error)reject(error);else resolve()
      };
      const ready=()=>done(),cancel=()=>done(aborted());
      const failed=()=>done(Error("Impossible de décoder cette image vidéo."));
      const timer=setTimeout(failed,event==="loadeddata"?12000:6000);
      signal?.addEventListener("abort",cancel,{once:true});
      video.addEventListener(event,ready);video.addEventListener("error",failed);
      try{begin()}catch(error){done(error)}
    })
  }
  async function videoFrames(file,ordered,save,signal){
    const v=document.createElement("video"),url=URL.createObjectURL(file);
    try{
      v.muted=true;v.playsInline=true;v.preload="auto";
      await waitVideo(v,"loadeddata",()=>{v.src=url},signal);
      if(!(v.duration>0 && Number.isFinite(v.duration)))throw Error("Durée vidéo inconnue.");
      for(const item of ordered(v.duration)){
        check(signal);
        if(abs(v.currentTime-item.at)>.0005 || v.seeking)
          await waitVideo(v,"seeked",()=>{v.currentTime=item.at},signal);
        await save(item,v)
      }
    }finally{
      try{v.pause();v.removeAttribute("src");v.load()}finally{URL.revokeObjectURL(url)}
    }
  }

  // Index GIF delays without decoding and retaining hundreds of full-size
  // bitmaps. Skip compressed sub-blocks and local/global colour tables.
  function gifTimeline(bytes){
    const invalid=()=>Error("Ce GIF ne peut pas être lu.");
    if(bytes.length<13 || bytes[0]!==71 || bytes[1]!==73 || bytes[2]!==70)throw invalid();
    const palette=flags=>flags&128?3*(2<<(flags&7)):0;
    let i=13+palette(bytes[10]),delay=10,ticks=0;
    const starts=[];
    while(i<bytes.length && starts.length<1200){
      const code=bytes[i++];
      if(code===59)break;
      if(code===33){
        if(bytes[i++]===249 && bytes[i]===4)delay=bytes[i+2]+256*bytes[i+3]
      }else if(code===44){
        starts.push(ticks/100);ticks+=max(2,delay||10);delay=10;
        i+=10+palette(bytes[i+8])
      }else throw invalid();
      while(i<bytes.length && bytes[i])i+=bytes[i]+1;
      if(i++>=bytes.length)throw invalid()
    }
    if(!starts.length)throw invalid();
    return {type:"image/gif",starts,duration:max(.04,ticks/100)}
  }
  // The import panel also stores animated WebP and APNG as kind "gif".
  // Their frame durations are in ANMF (milliseconds) and fcTL (ratio).
  function animationIndex(data){
    const bytes=new Uint8Array(data),view=new DataView(data);
    const tag=i=>String.fromCharCode(bytes[i],bytes[i+1],bytes[i+2],bytes[i+3]);
    const webp=tag(0)==="RIFF" && tag(8)==="WEBP";
    if(!webp && tag(0)!=="\x89PNG")return gifTimeline(bytes);
    const starts=[];
    let duration=0;
    for(let i=webp?12:8;i+8<=bytes.length && starts.length<1200;){
      const length=view.getUint32(webp?i+4:i,webp),payload=i+8;
      if(payload+length>bytes.length)throw Error("Animation incomplète.");
      if(webp && tag(i)==="ANMF" && length>=16){
        starts.push(duration);
        const delay=view.getUint32(payload+12,true)&0xffffff;
        duration+=max(.02,(delay||100)/1000)
      }else if(!webp && tag(i+4)==="fcTL" && length>=26){
        starts.push(duration);
        const delay=view.getUint16(payload+20)/(view.getUint16(payload+22)||100);
        duration+=max(.02,delay||.1)
      }
      i=payload+length+(webp?length%2:4)
    }
    if(!starts.length)throw Error("Ce fichier ne contient pas d’animation.");
    return {type:webp?"image/webp":"image/png",starts,duration:max(.04,duration)}
  }
  function readAnimation(file,signal){
    check(signal);
    if(!signal || typeof FileReader!=="function")return file.arrayBuffer();
    return new Promise((resolve,reject)=>{
      const reader=new FileReader(),cancel=()=>reader.abort();
      reader.onload=()=>resolve(reader.result);
      reader.onerror=()=>reject(reader.error);
      reader.onabort=()=>reject(aborted());
      reader.onloadend=()=>signal.removeEventListener("abort",cancel);
      reader.readAsArrayBuffer(file);
      signal.addEventListener("abort",cancel,{once:true})
    })
  }
  async function gifFrames(file,ordered,save,signal){
    if(typeof ImageDecoder!=="function")throw Error("Le suivi des GIF nécessite un navigateur avec ImageDecoder.");
    const data=await readAnimation(file,signal);
    check(signal);
    const {starts,duration,type}=animationIndex(data);
    const decoder=new ImageDecoder({data,type});
    let image=null,previous=-1,index=0;
    const cancel=()=>decoder.close();
    signal?.addEventListener("abort",cancel,{once:true});
    try{
      await decoder.tracks.ready;
      for(const item of ordered(duration)){
        check(signal);
        while(index+1<starts.length && starts[index+1]<=item.at+1e-8)index++;
        if(previous!==index){
          image?.close();image=null;
          image=(await decoder.decode({frameIndex:index})).image;
          previous=index
        }
        await save(item,image)
      }
    }catch(error){check(signal);throw error}
    finally{
      image?.close();signal?.removeEventListener("abort",cancel);
      if(!signal?.aborted)decoder.close()
    }
  }

  // Only bridge a very short occlusion when BOTH shoulders of the trajectory
  // support the same motion. Keep the interpolated points below the reliable
  // threshold (.2), but allow the time interpolator to retain their tangent.
  function bridge(path,items){
    for(let i=2;i+2<path.length;i++){
      if(path[i].confidence!==0)continue;
      const start=i;
      while(i<path.length && path[i].confidence===0)i++;
      if(i-start>2 || i+1>=path.length)continue;
      const a=path[start-2],b=path[start-1],c=path[i],d=path[i+1];
      if(min(a.confidence,b.confidence,c.confidence,d.confidence)<.65)continue;
      const span=c.t-b.t;
      if(span>.301 || min(b.t-a.t,d.t-c.t)<.03)continue;
      let cut=false;
      for(let j=start-1;j<=i+1;j++){
        const dt=items[j].at-items[j-1].at;
        if(dt<0 || dt>.26){cut=true;break}
      }
      if(cut)continue;
      const dx=c.x-b.x,dy=c.y-b.y,distance=Math.hypot(dx,dy);
      if(distance>.18)continue;
      const tolerance=.012+.30*distance;
      const error=(p,q)=>Math.hypot((q.x-p.x)*span/(q.t-p.t)-dx,(q.y-p.y)*span/(q.t-p.t)-dy);
      if(error(a,b)>tolerance || error(c,d)>tolerance)continue;
      for(let k=start;k<i;k++){
        const u=(path[k].t-b.t)/span;
        path[k].x=b.x+dx*u;path[k].y=b.y+dy*u;path[k].confidence=.1
      }
    }
  }
  async function analyse(track,t,start,end,x,y,signal,progress){
    check(signal);
    const {items,seed,source}=schedule(track,t,start,end),file=files.get(source.id);
    const compose=compositor(track),n=items.length;
    // Sample in source order, including for retimed cuts and looped footage.
    // Keep only small composed frames (at most ~16 MB for a square shot).
    function ordered(duration){
      for(const item of items)item.at=motionClock(item.source,{duration},item.local,track.duration);
      return items.slice().sort((a,b)=>a.at-b.at)
    }
    let last=performance.now(),done=0;
    async function report(fraction){
      progress?.(fraction);check(signal);
      if(performance.now()-last>14){
        await new Promise(resolve=>setTimeout(resolve,0));last=performance.now();check(signal)
      }
    }
    await report(0);
    const read=source.kind==="gif"?gifFrames:videoFrames;
    await read(file,ordered,async(item,image)=>{
      check(signal);item.frame=compose(image,item.local,item.source.videoCrop);
      await report(.8*(++done/n))
    },signal);
    check(signal);
    const path=new Array(n),center=items.indexOf(seed);
    done=0;
    for(const direction of [1,-1]){
      const state=HimeTrack.create(seed.frame,x,y);
      path[center]={t:seed.t,x:state.x,y:state.y,confidence:state.confidence};
      for(let i=center+direction;i>=0 && i<n;i+=direction){
        const item=items[i];
        path[i]={t:item.t,...HimeTrack.follow(state,item.frame)};
        item.frame=null;
        await report(.8+.2*(++done/n))
      }
    }
    bridge(path,items);
    await report(1);
    return path
  }
  return {analyse}
})();
