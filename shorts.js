// Excerpts have a separate preview clock. The main playhead, track selection,
// crop and automatic cut plan are left untouched when trying out a suggestion.
const HimeShorts=(()=>{
  let state=null,frame=0,drawing=false,loading=null;
  const envelopes=new WeakMap();
  const status=text=>{$("shortStatus").textContent=text};
  function stamp(seconds){
    const t=Math.max(0,Math.round(seconds*100)),frac=t%100;
    return timeLabel(Math.floor(t/100))+(frac?"."+String(frac).padStart(2,"0"):"")
  }
  function parse(text){
    const s=String(text).trim().replace(",",".");
    if(!/^\d+(?::\d{1,2}){0,2}(?:\.\d{1,3})?$/.test(s))return NaN;
    const parts=s.split(":").map(Number);
    return parts.slice(1).some(n=>n>=60)?NaN:parts.reduce((t,n)=>t*60+n,0)
  }
  function settings(base,range){
    const intro=range?.hook?{shortHook:range.hook}:{};
    return range?.clean?{...base,...intro,layout:"caption-film",filmTitles:false,discOn:false,motion:true,
      backBlur:0,backGrain:0,backVeil:0,tintAmount:0,grade:"raw",particleKind:"none",barsOn:false,
      pulseMode:"off",shakeOn:false,cutFx:"none"}:{...base,...intro}
  }
  function drawHook(c,canvas,text,time,length,calm){
    const duration=Math.min(2.5,length);
    if(!text||time<0||time>=duration)return;
    const {width:w,height:h}=canvas,size=Math.min(w*.065,h*.071);
    const fade=Math.min(.25,duration*.18),arrival=Math.min(1,time/.24);
    c.save();
    c.font='800 '+size+'px "DM Sans",sans-serif';
    c.textAlign="center";c.textBaseline="middle";
    const lines=wrapped(c,text,w*.76,3),leading=size*1.14;
    const travel=calm?0:size*.35*(1-arrival)**3;
    const x=w*.48,y=h*.15+travel;
    c.globalAlpha*=Math.min(1,(duration-time)/fade);
    c.lineJoin="round";c.lineWidth=size*.135;
    c.strokeStyle="rgba(13,11,22,.95)";c.fillStyle="#fff";
    c.shadowColor="rgba(0,0,0,.8)";c.shadowBlur=size*.19;c.shadowOffsetY=size*.08;
    lines.forEach((line,i)=>{
      const base=y+leading*i;
      c.strokeText(line,x,base,w*.78);c.fillText(line,x,base,w*.78)
    });
    c.restore()
  }
  function phrase(s){
    const cues=s.tr.cues||[],{start,end}=s.range;
    return cues.find((c,i)=>c.text?.trim()&&c.t<end&&(c.e??cues[i+1]?.t??s.tr.duration)>start)?.text?.trim()
  }
  const inView=()=>!!state&&$("shortsDialog").open;
  const advancing=()=>drawing&&!!state?.play;
  function paint(){
    frame=0;
    const s=state;
    if(!inView()||!s.seq||exporting)return;
    const {audio,seq,range}=s;
    if(s.play){
      const t=audio.currentTime-range.start-(s.audioOffset||0);
      if(t>=seq.duration||audio.ended){
        seekAudio(s,0);s.time=0;
        if(audio.paused)audio.play().catch(()=>{if(s===state)pause()})
      }else if(!audio.seeking){
        s.time=Math.max(0,t);
        if(s.tr.videoRanges?.length&&Math.abs(himeVideoTime(s.tr,range.start+s.time)-audio.currentTime)>.01)seekAudio(s,s.time)
      }
      if(performance.now()-s.last<31){queue();return}
    }
    s.last=performance.now();
    if(s.play&&s.space)s.space.update(HimeSpatial.seconds(seq,s.time),s.view);
    const canvas=$("shortCanvas");
    drawing=true;
    try{renderFrame(canvas,Math.min(s.time,Math.max(0,seq.duration-.001)),seq,s.view)}
    finally{drawing=false}
    $("shortScrub").value=s.time;
    const clock=timeLabel(s.time/seq.speed)+" / "+timeLabel(seq.outputDuration);
    if($("shortClock").value!==clock)$("shortClock").value=clock;
    if(s.play)queue()
  }
  function queue(){
    if(!frame&&inView())frame=requestAnimationFrame(paint)
  }
  function pause(){
    if(!state)return;
    state.play=false;state.audio?.pause();pauseMotion();$("shortPlay").textContent="Lire en boucle"
  }
  function releaseSpace(s){
    s.sourceNode?.disconnect();s.space?.dispose();s.context?.close().catch(()=>{});
    s.sourceNode=s.space=s.context=null
  }
  function dispose(){
    if(!state)return;
    const {audio,job}=state;
    pause();job?.abort();state.job=null;
    cancelAnimationFrame(frame);frame=0;
    releaseSpace(state);
    if(audio){audio.onended=audio.onerror=null;audio.removeAttribute("src");audio.load()}
    state=null
  }
  function seekAudio(s,time){
    const t=s.range.start+time;
    const at=s.tr?.videoRanges?.length?himeVideoTime(s.tr,t):t;
    s.audioOffset=at-t;
    s.audio.currentTime=at
  }
  async function play(){
    const s=state;
    if(!s?.seq||!s.audio)return;
    if(s.play){pause();queue();return}
    const a=s.audio;
    let preparingSpace=false;
    try{
      if(s.time>=s.seq.duration-.03)s.time=0;
      seekAudio(s,s.time);
      a.volume=previewMuted?0:previewLevel/100;
      a.preservesPitch=false;a.playbackRate=s.seq.speed;
      if(typeof HimeSpatial!=="undefined"&&HimeSpatial.enabled(s.view)){
        preparingSpace=true;
        if(!s.context){
          const AC=window.AudioContext||window.webkitAudioContext;
          s.context=new AC();
          s.space=HimeSpatial.live(s.context,s.context.destination);
          s.sourceNode=s.context.createMediaElementSource(a);
          s.sourceNode.connect(s.space.input)
        }
        s.space.update(HimeSpatial.seconds(s.seq,s.time),s.view,true);
        preparingSpace=false
      }
      s.play=true;$("shortPlay").textContent="Pause";queue();
      await Promise.all([s.context?.resume(),a.play()]);
      if(state===s&&s.play&&s.spaceError){s.spaceError=false;status(s.note||"")}
    }catch(error){
      if(state!==s)return;
      if(preparingSpace){
        // A media element can only be bound to one source node, even after
        // closing its context. Retry with a fresh element if it was bound.
        if(s.sourceNode){
          s.audio=a.cloneNode(false);s.audio.onerror=a.onerror;
          a.onerror=null;a.removeAttribute("src");a.load()
        }
        releaseSpace(s);s.spaceError=true;
        status("Son 3D / 8D indisponible pour cet aperçu. Réessaie ou choisis « Original » dans le lecteur.")
      }else if(s.play&&error.name!=="AbortError"){
        pause();status("Lecture impossible. Vérifie que cette vidéo contient une piste audio lisible.")
      }
    }
  }
  function wave(){
    const {tr,range,map}=state;
    const canvas=$("shortWave"),ctx=canvas.getContext("2d"),w=canvas.width,h=canvas.height;
    const scale=w/tr.duration,left=scale*range.start,right=scale*range.end;
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle="#43385e";ctx.fillRect(left,0,right-left,h);
    const levels=map.levels;
    if(levels?.length){
      for(let x=0;x<w;x+=4){
        const a=Math.floor(x*levels.length/w),b=Math.max(a+1,Math.floor((x+4)*levels.length/w));
        let v=0;
        for(let i=a;i<b;i++)v=Math.max(v,levels[i]||0);
        const bar=Math.min(h-6,Math.max(3,Math.sqrt(v)*h*1.6));
        ctx.fillStyle=x>=left&&x<=right?"#e1d6ff":"#656579";ctx.fillRect(x,(h-bar)/2,2,bar)
      }
    }else{
      ctx.fillStyle="#8b859e";
      for(const row of tr.cues||[])if(row.text)ctx.fillRect(row.t*scale,h*.37,Math.max(2,((row.e||row.t)-row.t)*scale-2),h*.26);
      for(const point of map.sceneMarks||[])ctx.fillRect(point*scale,8,2,h-16)
    }
    ctx.fillStyle="#d0bcff";
    for(const x of [left,right])ctx.fillRect(Math.min(w-3,x),0,3,h)
  }
  function updateView(){
    const s=state,r=s.range;
    const hook=$("shortHook").value.trim();
    if(hook)r.hook=hook;else delete r.hook;
    r.format=$("shortFormat").value;r.clean=$("shortLook").value==="clean";
    s.view=settings({...project.settings,format:r.format},r);
    const [w,h]=dimensions(s.view,432),canvas=$("shortCanvas");
    if(canvas.width!==w||canvas.height!==h){canvas.width=w;canvas.height=h}
    s.seq=himeExportSequence(r,s.view);$("shortExport").disabled=!s.seq;
    queue()
  }
  function choose(start,end,index=-1){
    const s=state,{tr}=s;
    if(!Number.isFinite(start)||!Number.isFinite(end)||start<0||end>tr.duration+.0051||Math.min(end,tr.duration)-start<.1-1e-8){
      status("Vérifie les temps de début et de fin. La vidéo dure "+stamp(tr.duration)+".");
      $("shortExport").disabled=true;return false
    }
    pause();s.time=0;s.index=index;
    s.range={trackId:tr.id,title:tr.title,start,end:Math.min(end,tr.duration),original:s.original};
    $("shortSuggest").hidden=!phrase(s);
    const duration=s.range.end-start;
    $("shortFrom").value=stamp(start);$("shortTo").value=stamp(s.range.end);
    $("shortScrub").max=duration;
    $("shortPosition").max=Math.max(0,tr.duration-duration);$("shortPosition").value=start;
    $("shortPosition").disabled=duration>=tr.duration-.001;
    $("shortWhy").textContent=s.items[index]?.reason||"Ajustement manuel. Les paroles gardent leurs repères.";
    [...$("shortList").children].forEach((el,i)=>el.setAttribute("aria-pressed",String(index===i)));
    $("shortDuration").value=stamp(duration/s.speed);
    updateView();wave();status(s.note);return true
  }
  function select(index){
    const item=state.items[index];
    if(item)choose(item.start,item.end,index)
  }
  function manual(){
    const s=state;
    const from=$("shortFrom").value,to=$("shortTo").value;
    if(from===stamp(s.range.start)&&to===stamp(s.range.end)){
      status(s.note);$("shortExport").disabled=!s.seq;return !!s.seq
    }
    s.adjusted=true;
    return choose(from===stamp(s.range.start)?s.range.start:parse(from),to===stamp(s.range.end)?s.range.end:parse(to))
  }
  function rank(s,keep=false){
    s.items=HimeHighlights.pick(s.scanTrack,{seconds:Number($("shortLength").value),speed:s.speed,
      limit:5,style:$("shortStyle").value,map:s.map});
    const rows=s.items.map((row,i)=>{
      const b=el("button","short-row");b.type="button";
      b.append(el("span","",String(i+1).padStart(2,"0")),el("strong","",row.label),el("small","",stamp(row.start)+" – "+stamp(row.end)));
      b.title=row.reason;b.onclick=()=>{s.adjusted=true;select(i)};
      return b
    });
    $("shortList").replaceChildren(...rows);
    if(keep){
      s.index=-1;
      for(const b of rows)b.setAttribute("aria-pressed","false");
      wave()
    }else if(rows.length)select(0);
    else choose(0,Math.min(s.tr.duration,Number($("shortLength").value)*s.speed))
  }
  function envelope(curve){
    const {frames,spectrum,bands,fps}=curve;
    const levels=new Float32Array(frames);
    for(let i=0;i<frames;i++){
      let total=0;
      for(let j=0;j<bands;j++)total+=spectrum[i*bands+j];
      levels[i]=Math.pow(total/(255*bands),2)
    }
    return {levels,step:1/fps}
  }
  async function analyse(keep=false){
    const s=state;
    if(!s)return;
    if(s.job){s.job.abort();s.job=null;$("shortFind").textContent="Analyser";status("Analyse arrêtée. Tu peux conserver le passage affiché.");return}
    const {tr}=s,file=files.get(playbackFileId(tr));
    const job=new AbortController(),{signal}=job;
    const current=()=>state===s&&s.job===job&&!signal.aborted;
    s.job=job;s.adjusted=keep===true;s.note="";$("shortFind").textContent="Arrêter";
    status("Analyse des sons et des phrases…");
    const sources=s.original?[s.source]:himeHasEdit(tr)?himeClips(tr):s.source?[s.source]:[];
    const edits=!s.original&&himeHasEdit(tr);
    try{
      const cached=rhythmFiles.get(file);
      if(cached?.ready)await cached.ready;
      if(!current())return;
      let energy=envelopes.get(file),map=cached?.map;
      if(!energy&&cached?.curve)energy=envelope(cached.curve);
      if(!energy&&!himeStreamSource(tr)&&file){
        try{
          const decoded=await decodeBlob(file,12000);
          if(!current())return;
          energy=await HimeHighlights.analyse(decoded,{signal});
          if(!current())return;
          map=map||himeBeatMap(decoded);
          energy.map=map
        }catch{ /* Scene and caption scoring can still run. */ }
      }
      if(!current())return;
      if(energy&&file)envelopes.set(file,energy);
      s.map={...energy,beats:himeGrid(tr,map||energy?.map)?.beats||[],sceneMarks:[]};
      if(tr.videoRanges?.length){
        if(energy?.levels)s.map.levels=himeVideoSamples(tr.videoRanges,energy.levels,1/energy.step);
        if(!tr.cutBpm){
          const spans=himeVideoSpans(tr);
          let index=0;
          s.map.beats=s.map.beats.flatMap(beat=>{
            while(index<spans.length&&beat.t>=spans[index].source+spans[index].duration)index++;
            const span=spans[index];
            return span&&beat.t>=span.source?[{...beat,t:beat.t-span.offset}]:[]
          })
        }
      }
      const scanned=new Map();
      for(const [i,c] of sources.entries()){
        if(!c||!files.has(c.id))continue;
        let scenes=c.scenes||scanned.get(c.id);
        if(!scenes?.length){
          try{
            scenes=await himeInspectClip(c,signal,(n,total)=>{
              if(current())status("Mouvement · vidéo "+(i+1)+" / "+sources.length+" · "+Math.round(100*n/total)+" %")
            })
          }catch{}
        }
        if(!current())return;
        if(scenes?.length)scanned.set(c.id,scenes)
      }
      const clips=sources.filter(Boolean).map(c=>({...c,scenes:scanned.get(c.id)||c.scenes}));
      s.scanTrack={...tr,clips};
      if(edits)s.map.cuts=himePlan(tr);
      else s.map.sceneMarks=clips.flatMap(c=>(c.scenes||[]).map(row=>row.peak??row.start));
      const info=[];
      if(energy)info.push("énergie du son");
      if(s.map.beats.length)info.push("rythme");
      if(tr.cues?.some(c=>c.text))info.push("phrases");
      if(scanned.size)info.push("mouvement");
      s.note=info.length?"Analyse locale · "+info.join(", ")+".":"Peu de repères disponibles. Les passages sont répartis sur la durée.";
      if(!energy&&himeStreamSource(tr))s.note+=" Vidéo longue analysée sans décoder toute la piste audio.";
      rank(s,s.adjusted||s.play);status(s.note)
    }catch{
      if(current())status("Analyse incomplète. Tu peux choisir le début et la fin à la main.")
    }finally{
      if(current()){s.job=null;$("shortFind").textContent="Analyser à nouveau"}
    }
  }
  function loadTrack(tr,resume=null){
    dispose();
    $("shortHook").value="";
    $("shortTrack").hidden=!project.tracks.length;
    $("shortTrack").replaceChildren(...project.tracks.map((t,i)=>new Option((i+1)+" · "+t.title,t.id)));
    $("shortIntro").hidden=!!tr;$("shortWorkspace").hidden=!tr;status("");
    if(!tr)return;
    $("shortTrack").value=tr.id;
    const file=files.get(playbackFileId(tr));
    if(!file||tr.duration<.1){
      $("shortWorkspace").hidden=true;status("Réassocie le fichier source ou choisis un autre titre.");return
    }
    const original=m=>m&&m.id===tr.fileId&&m.kind==="video";
    const source=himeClips(tr).find(original)||(original(tr.motionBg)?{...tr.motionBg,duration:tr.duration}:null);
    const audio=new Audio();
    const s=state={tr,source,audio,items:[],index:-1,time:0,speed:playbackFactor(project.settings),
      map:{},note:"",scanTrack:tr,original:!!source,last:0,play:false};
    audio.preload="metadata";
    audio.onerror=()=>{if(s===state)status("Vérifie la piste audio de ce fichier.")};
    audio.src=assetURL(playbackFileId(tr));
    $("shortOriginalRow").hidden=!source||!himeHasEdit(tr);
    $("shortOriginal").checked=s.original;
    $("shortLook").value=source?"clean":"project";
    $("shortFull").textContent=stamp(tr.duration);
    $("shortList").replaceChildren();
    if(resume){
      s.map=resume.map;s.scanTrack=resume.scanTrack;s.note=resume.note;s.original=resume.original;
      $("shortOriginal").checked=s.original;$("shortLook").value=resume.clean?"clean":"project";
      rank(s);select(Math.min(resume.index,s.items.length-1));return
    }
    choose(0,Math.min(tr.duration,Number($("shortLength").value)*s.speed));
    analyse()
  }
  function open(resume=null){
    if(exporting||himePending||importing){notify("Termine l’import ou l’export avant de choisir un extrait.");return}
    stopPlay();$("shortsDialog").showModal();
    loadTrack(resume?.tr||selected()||project.tracks[0],resume)
  }
  async function add(file){
    if(!file||loading)return;
    const owner=project,job=new AbortController();
    loading=job;pause();$("shortAdd").disabled=$("shortTrack").disabled=true;
    status("Lecture de la vidéo…");
    try{
      const probe=await himeProbeClip(file,job.signal);
      if(job.signal.aborted||project!==owner)return;
      if(!probe.ready||!Number.isFinite(probe.duration)||probe.duration<.12)throw Error();
      const tr=trackRecord(file,probe.duration);
      tr.motionBg={id:tr.fileId,kind:"video",name:file.name,start:0,end:null,mode:"loop"};
      tr.autoLyricsOff=true;
      files.set(tr.fileId,file);dirtyBlobs.add(tr.fileId);project.tracks.push(tr);
      if(!project.selected)project.selected=tr.id;
      rebuildTimeline();dirty();updateUI();loadTrack(tr)
    }catch{if(!job.signal.aborted)status("Vidéo non reconnue. Essaie un MP4 ou WebM avec du son.")}
    finally{
      if(loading===job){loading=null;$("shortAdd").disabled=$("shortTrack").disabled=false}
    }
  }
  function close(){
    loading?.abort();dispose();previewFrame()
  }
  let following=null;
  function bind(){
    $("openShorts").onclick=()=>open();
    $("shortClose").onclick=()=>$("shortsDialog").close();
    $("shortsDialog").addEventListener("close",close);
    $("shortAdd").onclick=()=>$("shortFile").click();
    $("shortFile").onchange=e=>{add(e.target.files[0]);e.target.value=""};
    $("shortTrack").onchange=e=>loadTrack(project.tracks.find(t=>t.id===e.target.value));
    $("shortHook").oninput=()=>{
      pause();state.adjusted=true;state.time=0;updateView()
    };
    $("shortSuggest").onclick=()=>{
      const text=phrase(state);if(!text)return;
      $("shortHook").value=[...text].slice(0,70).join("");
      $("shortHook").oninput()
    };
    $("shortPlay").onclick=()=>{state.adjusted=true;play()};
    $("shortFind").onclick=analyse;
    $("shortFormat").onchange=$("shortLook").onchange=updateView;
    $("shortOriginal").onchange=()=>{
      if(state.job)state.job.abort();
      state.job=null;state.original=$("shortOriginal").checked;
      state.map={};state.scanTrack=state.tr;state.items=[];$("shortList").replaceChildren();
      choose(state.range.start,state.range.end);analyse(true)
    };
    $("shortLength").onchange=$("shortStyle").onchange=()=>{state.adjusted=false;rank(state)};
    $("shortScrub").oninput=e=>{
      pause();state.adjusted=true;state.time=Number(e.target.value);queue()
    };
    $("shortPosition").oninput=e=>{
      const t=Number(e.target.value),len=state.range.end-state.range.start;
      state.adjusted=true;choose(t,Math.min(t+len,state.tr.duration))
    };
    for(const id of ["shortFrom","shortTo"]){
      $(id).onchange=manual;
      $(id).oninput=()=>{state.adjusted=true;$("shortExport").disabled=false}
    }
    $("shortExport").onclick=()=>{
      if(loading||!manual())return;
      const s=state;
      following={tr:s.tr,index:(s.index+1)%Math.max(1,s.items.length),map:s.map,scanTrack:s.scanTrack,
        original:s.original,note:s.note,clean:s.range.clean};
      const range={...s.range};
      dispose();$("shortsDialog").close();openExport(range)
    };
    $("shortNext").onclick=()=>{
      if(exporting||!following)return;
      const resume=following;
      $("exportDialog").close();open(resume)
    };
    $("exportDialog").addEventListener("close",()=>{following=null;$("shortNext").hidden=true})
  }
  return {bind,settings,advancing,inView,queue,parse,stamp,drawHook}
})();
