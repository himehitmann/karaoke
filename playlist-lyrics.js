/* Shared by the hosted studio and the self-contained build. A batch belongs
   to one open project. No job, consent or downloaded model is saved with it. */
const HimeBatch=(()=>{
  let owner,active=null,last=null,ready=false,tab="words",configured=false;
  const tabs={words:["lyricsWords","lyricsTextPanel"],timing:["lyricsTiming","lyricsTimingPanel"],look:["lyricsLook","lyricsLookPanel"]};
  const hasText=t=>!!t.lyrics?.trim()||t.cues?.some(c=>c.text?.trim());
  const intact=(tr,values)=>himeSubtitleKeys.every((key,i)=>tr[key]===values[i]);
  const editing=ui=>!!ui.job||Object.keys(ui.drafts).length>0;
  const known=code=>Object.hasOwn(himeLanguages,code)?code:"";
  const busy=()=>!!active;
  const needs=(detail,area="translation")=>({detail,area,review:true});
  const done=detail=>({detail,review:false});
  function options(open){
    $("batchOptions").hidden=!open;
    $("batchSettings").setAttribute("aria-expanded",String(open))
  }
  function config(){
    const mode=$("batchMode").value;
    return {find:mode!=="translate",translate:mode!=="find",engine:$("batchEngine").value,
      targets:[$("batchTo").value,$("batchExtra").value].filter(Boolean),replace:$("batchReplace").checked}
  }
  function controls(){
    const {find,translate,engine,targets,replace}=config(),net=onlineLyricsReachable();
    const online=translate&&engine==="mymemory",local=HimeTranslate.local();
    const same=targets.length===2&&targets[0]===targets[1];
    const unavailable=translate&&(online?!net:!local);
    $("batchCommand").hidden=!!active;
    $("batchActivity").hidden=!active;
    $("batchSettings").hidden=!!active;
    $("batchTo").hidden=!translate;
    for(const id of ["batchEngineRow","batchExtraRow","batchReplaceRow"])$(id).hidden=!translate;
    $("batchStart").disabled=$("batchRetry").disabled=translate&&same||unavailable||!translate&&!net;
    $("batchStart").textContent=online?"Envoyer et traduire":find&&translate?"Trouver et traduire":find?"Chercher dans la playlist":"Traduire la playlist";
    const note=[];
    if(find)note.push(net?"LRCLIB reçoit le titre et l’artiste des morceaux sans paroles.":"Recherche indisponible hors connexion.");
    if(online)note.push("MyMemory recevra les paroles et peut les conserver et les partager. Limite de 5 000 caractères par jour.");
    if(translate&&!online&&local)note.push("Traduction locale.");
    if(translate&&(active||targets.length>1))note.push("Original + "+targets.map(x=>himeLanguages[x]).join(" + ")+".");
    if(translate&&!online&&!local)note.push("Traduction locale indisponible. Choisis MyMemory dans Options pour traduire en ligne.");
    if(!translate&&!local&&net)note.push("Pour traduire en ligne, sélectionne l’action et MyMemory dans Options.");
    if(!net&&(online||find&&!translate))note.push("Vérifie la connexion et les autorisations dans Projet.");
    if(translate&&replace)note.push("Les autres traductions pourront être remplacées.");
    if(translate&&same)note.push("Choisis deux langues différentes.");
    $("batchInfo").textContent=note.join(" ");
    $("batchInfo").dataset.warning=String(online||translate&&(replace||same));
    $("batchRetry").textContent=online?"Renvoyer les titres à vérifier":"Réessayer les titres à vérifier"
  }
  function refresh(){
    if(!ready)return;
    if(owner!==project||(!project.tracks.length&&(configured||last||active))){reset();return}
    const present=last&&new Set(project.tracks);
    if(last&&last.results.some(r=>!present.has(r.tr))){
      last.results=last.results.filter(r=>present.has(r.tr));
      for(const tr of last.undo.keys())if(!present.has(tr))last.undo.delete(tr);
      if(last.results.length)report(last);else{clearReport();last=null}
    }
    const count=project.tracks.length,tr=selected();
    if(count>1&&!configured){
      const first=project.tracks.find(hasText);
      const from=first&&(known(first.lang)||HimeTranslate.suggest(himeTranslationRows(first)));
      $("batchTo").value=from==="fr"?"en":"fr";
      $("batchMode").value=HimeTranslate.local()?"both":"find";
      configured=true
    }
    $("batchLyrics").hidden=tab!=="words"&&!active||count<2&&!active&&!last;
    $("batchTitle").textContent=active?"Playlist en cours":"Toute la playlist · "+count+(count>1?" titres":" titre");
    $("lyricStatusBlock").hidden=tab==="look"||!tr;
    $("timingTools").hidden=!tr?.cues?.some(c=>c.text);
    $("timingEmpty").hidden=!$("timingTools").hidden;
    if(!$("batchLyrics").hidden)controls()
  }
  function show(next){
    if(tab==="timing"&&next!==tab){
      endWordLoop(true);$("wordEditor").open=false;$("cueDetails").open=false
    }
    if(tab==="look"&&next!==tab){
      if(!$("motionPicker").hidden)$("motionPicker").dispatchEvent(new Event("dismiss"));
      if($("sceneLyrics").open){
        $("sceneLyrics").open=false;
        if(typeof HimeStage!=="undefined")HimeStage.cancel();
        previewFrame()
      }
    }
    tab=next;
    for(const [key,[button,view]] of Object.entries(tabs)){
      $(button).setAttribute("aria-pressed",String(tab===key));$(view).hidden=tab!==key
    }
    refresh();
    $("inspectorScroll").scrollTop=0
  }
  function bind(){
    ready=true;
    for(const [key,[button]] of Object.entries(tabs))$(button).onclick=()=>show(key);
    $("batchSettings").onclick=()=>options($("batchOptions").hidden);
    for(const [code,label] of Object.entries(himeLanguages)){
      for(const id of ["batchTo","batchExtra"])$(id).add(new Option(label,code))
    }
    for(const id of ["batchMode","batchEngine","batchTo","batchExtra","batchReplace"])$(id).onchange=controls;
    $("batchStart").onclick=()=>start(false);
    $("batchRetry").onclick=()=>start(true);
    $("batchRestore").onclick=restore;
    $("batchStop").onclick=stop;
    $("batchContinue").onclick=()=>active?.resume?.(true);
    $("batchSkip").onclick=()=>active?.resume?.(false);
    reset()
  }
  function clearReport(){
    $("batchAfter").hidden=$("batchResults").hidden=$("batchResume").hidden=true;
    $("batchResults").open=false;
    $("batchStatus").textContent="";
    $("batchList").replaceChildren()
  }
  function stop(){
    if(!active)return;
    active.controller.abort();active.resume?.(false)
  }
  function reset(){
    stop();active=null;last=null;owner=project;configured=false;
    if(!ready)return;
    $("batchExtra").value="";$("batchEngine").value="local";$("batchReplace").checked=false;
    clearReport();options(false);show("words")
  }
  function connection(){
    if(!ready)return;
    if(active&&!onlineLyricsReachable()&&(active.settings.find||active.settings.engine==="mymemory"))stop();
    controls()
  }
  // Existing versions occupy their slots even when their language is unknown.
  // Reserve all requested languages first so a replacement cannot evict one.
  function plan(tr,source,{targets,replace}){
    const keep=new Set(),pending=[];
    for(const target of targets){
      if(source===target)continue;
      const slot=himeSubtitleKeys.find(key=>tr[key]?.target===target&&himeTranslationValid(tr,key));
      if(slot)keep.add(slot);else pending.push(target)
    }
    const free=himeSubtitleKeys.filter(k=>!tr[k]);
    if(replace)free.push(...himeSubtitleKeys.filter(k=>tr[k]&&!keep.has(k)));
    if(free.length<pending.length)return null;
    return pending.map(target=>{
      const match=free.findIndex(k=>tr[k]?.target===target);
      return {key:free.splice(Math.max(0,match),1)[0],target}
    })
  }
  function live(run,tr){
    return active===run&&!run.signal.aborted&&owner===project&&project.tracks.includes(tr)&&!exporting
  }
  function progress(run,message){
    if(active===run&&!run.signal.aborted&&$("batchStatus").textContent!==message)$("batchStatus").textContent=message
  }
  async function withActivation(run,action,valid){
    while(valid()){
      try{return await action()}
      catch(error){
        if(error.code!=="ACTIVATION_REQUIRED"||!valid())throw error;
        $("batchResume").hidden=false;
        progress(run,"Clique sur Continuer pour autoriser le modèle de langue dans ce navigateur.");
        const again=await new Promise(resolve=>run.resume=resolve);
        run.resume=null;
        if(active===run)$("batchResume").hidden=true;
        if(!again)throw Error("Traduction en attente.")
      }
    }
    throw Error("Morceau modifié. Relance la traduction.")
  }
  async function translate(run,tr){
    const ui=himeSubtitleState(tr),rows=himeTranslationRows(tr);
    if(!rows.length)return needs("Aucune ligne à traduire.","search");
    if(editing(ui))return needs("Modification en cours conservée.");
    const before=himeSubtitleSnapshot(tr,ui),file=tr.fileId,lang=tr.lang;
    const lyrics=tr.lyrics;
    const valid=()=>live(run,tr)&&file===tr.fileId&&lang===tr.lang&&ui.from===before.from&&lyrics===tr.lyrics&&
      tr.translationView===before.view&&tr.translationsHidden===before.hidden&&
      intact(tr,before.values)&&!editing(ui)&&himeSameRows(rows,himeTranslationRows(tr));
    const {engine,targets}=run.settings,{signal,session}=run;
    const onProgress=info=>progress(run,info.message||"Traduction en cours…");
    const source=known(ui.from)||known(tr.lang)||known(tr.lyricsSource?.language)||HimeTranslate.suggest(rows)||
      await withActivation(run,()=>HimeTranslate.detect(rows,{signal,engine,onProgress}),valid);
    if(!known(source))return needs("Précise la langue d’origine.");
    const jobs=plan(tr,source,run.settings);
    if(!jobs)return needs("Traductions conservées. Aucune place libre.");
    if(!jobs.length)return done(targets.every(x=>x===source)?"Déjà dans la langue choisie":"Traduction déjà présente");
    session.checkBudget(rows,{source,targets:jobs.map(j=>j.target),engine});
    const changes={};
    for(const {key,target} of jobs){
      if(engine==="mymemory"&&!onlineLyricsReachable())return needs("Traduction en ligne indisponible.");
      const lines=await withActivation(run,()=>session.translate(rows,{source,target,engine,signal,onProgress,valid}),valid);
      if(!Array.isArray(lines)||lines.length!==rows.length||lines.some(s=>typeof s!=="string"||!s.trim()))
        return needs("Traduction incomplète. Relance ce titre.");
      changes[key]={source:rows,lines,from:source,target}
    }
    // Both translations commit together. Moving the playhead is harmless.
    if(!valid())return needs("Morceau modifié. Relance la traduction.");
    ui.undo=before;Object.assign(tr,changes);
    himeSubtitleDisplay(tr,"both",before.hidden);
    ui.slot=jobs[0].key;ui.to=targets.find(t=>t!==source)||"";ui.extra=targets.filter(t=>t!==source)[1]||"";
    ui.feedback="";
    run.undo.set(tr,{before,after:himeSubtitleKeys.map(k=>tr[k])});
    dirty();
    if(selected()===tr){himeTranslationUI(tr);previewFrame()}
    return done(himeLanguages[source]+" → "+jobs.map(j=>himeLanguages[j.target]).join(" + "))
  }
  function capture(tr){
    const {title,artist,fileId,lang,lyrics}=tr,rows=himeTranslationRows(tr);
    const ui=himeSubtitleState(tr),from=ui.from,values=himeSubtitleKeys.map(key=>tr[key]);
    // Never submit a private correction made while earlier titles were running.
    // Timing corrections alone do not change the text or invalidate the job.
    return ()=>tr.fileId===fileId&&tr.lang===lang&&tr.lyrics===lyrics&&
      (rows.length||tr.title===title&&tr.artist===artist)&&ui.from===from&&
      intact(tr,values)&&himeSameRows(rows,himeTranslationRows(tr))
  }
  async function process(run,tr,unchanged){
    if(!live(run,tr))return needs("Morceau indisponible.");
    if(!unchanged())return needs("Morceau modifié depuis le lancement.",hasText(tr)?"translation":"search");
    let found=false;
    if(!hasText(tr)){
      if(!run.settings.find)return needs("Paroles manquantes.","search");
      if(run.limited)return needs("Limite LRCLIB atteinte. Réessaie plus tard.","search");
      progress(run,"Recherche des paroles…");
      const res=await himeDetect(tr,{batch:true,lookupOnly:true,signal:run.signal});
      if(res.reason==="limited")run.limited=true;
      if(res.status==="choice")return needs("Choisis la bonne version.","choice");
      if(!res.lyrics||!hasText(tr))return needs(res.message||"Aucune version fiable.","search");
      found=res.status==="ok";
      if(found)run.found++
    }
    if(!run.settings.translate)return done(found?"Paroles trouvées":"Paroles conservées");
    if(!live(run,tr))return needs("Traduction en attente.");
    progress(run,"Détection de la langue…");
    try{return await translate(run,tr)}
    catch(error){
      return needs(error.message||"Traduction interrompue.")
    }
  }
  async function start(retry){
    if(active||exporting||$("batchStart").disabled)return;
    const settings=config(),controller=new AbortController(),{signal}=controller;
    if(settings.translate&&settings.engine==="mymemory"&&!onlineLyricsReachable()){controls();return}
    const wanted=retry?last?.results.filter(r=>r.review).map(r=>r.tr):project.tracks;
    const present=new Set(project.tracks),tracks=(wanted||[]).filter(tr=>present.has(tr));
    if(!tracks.length){$("batchStatus").textContent="Aucun titre à traiter.";return}
    // Process available text first, while Chrome still sees the initial click.
    if(settings.translate)tracks.sort((a,b)=>Number(!!hasText(b))-Number(!!hasText(a)));
    const snapshots=tracks.map(capture);
    const run={controller,signal,settings,results:[],found:0,undo:retry?last.undo:new Map(),
      session:settings.translate?HimeTranslate.session({signal}):null};
    active=run;last=null;clearReport();options(false);refresh();himeTranslationUI(selected());
    $("batchProgress").max=tracks.length;$("batchProgress").value=0;
    try{
      for(const [i,tr] of tracks.entries()){
        if(signal.aborted||active!==run)break;
        $("batchCurrent").textContent=(i+1)+" / "+tracks.length+" · "+tr.title;
        let result;
        try{result=await process(run,tr,snapshots[i])}
        catch{result=needs("Traitement interrompu. Réessaie ce titre.",hasText(tr)?"translation":"search")}
        if(active!==run||signal.aborted)break;
        run.results.push({tr,...result});
        $("batchProgress").value=i+1;
        if(i%8===7)await new Promise(resolve=>setTimeout(resolve,0))
      }
    }finally{
      run.session?.close();
      if(active===run){
        for(const tr of tracks.slice(run.results.length))run.results.push({tr,...needs("En attente.",hasText(tr)?"translation":"search")});
        active=null;
        last={results:run.results,undo:run.undo,found:run.found,signal:run.signal};
        refresh();
        if(last)report(last);
        himeTranslationUI(selected());
        if($("exportDialog").open&&!exporting)probeExport()
      }
    }
  }
  function review({tr,area}){
    if(!project.tracks.includes(tr))return;
    selectTrack(tr.id);show("words");
    $("batchResults").open=false;
    const target=area==="choice"&&!$("himeOfferBox").hidden?"himeOfferList":area==="search"?"trackTitle":area==="translation"?"trFrom":"lyricsText";
    if(target==="trackTitle")$("searchOptions").open=true;
    if(target==="trFrom")$("himeTranslationDetails").open=true;
    $(target).focus({preventScroll:true});
    $(target).scrollIntoView({block:"nearest"})
  }
  function report(run){
    const present=new Set(project.tracks),results=run.results.filter(r=>present.has(r.tr));
    const issues=results.filter(r=>r.review).length,n=results.length-issues;
    const prefix=run.signal.aborted?"Arrêté · ":"";
    $("batchStatus").textContent=prefix+n+" / "+results.length+(n===1?" titre prêt":" titres prêts")+
      (issues?" · "+issues+" à vérifier":"")+(run.found?" · Paroles trouvées pour "+run.found+(run.found>1?" titres":" titre"):"");
    $("batchResults").hidden=!results.length;
    $("batchCount").textContent=issues?"Voir les titres à vérifier":"Détail par titre";
    const items=results.sort((a,b)=>Number(b.review)-Number(a.review)).map(r=>{
      const button=document.createElement("button"),title=document.createElement("strong"),label=document.createElement("span");
      button.type="button";button.dataset.review=String(r.review);button.onclick=()=>review(r);
      title.textContent=r.tr.title;label.textContent=r.detail;button.append(title,label);
      return button
    });
    $("batchList").replaceChildren(...items);
    $("batchRestore").hidden=!run.undo.size;
    $("batchRetry").hidden=!issues;
    $("batchAfter").hidden=!issues&&!run.undo.size
  }
  function restore(){
    if(active||exporting||!last)return;
    let n=0,skipped=0;
    for(const [tr,{before,after}] of last.undo){
      const ui=himeSubtitleState(tr);
      if(!project.tracks.includes(tr)||!intact(tr,after)||editing(ui)||ui.undo!==before){skipped++;continue}
      himeSubtitleKeys.forEach((key,i)=>{if(before.values[i])tr[key]=before.values[i];else delete tr[key]});
      himeSubtitleDisplay(tr,before.view,before.hidden);
      ui.undo=null;ui.feedback="";
      for(const key of ["slot","to","extra","from"])ui[key]=before[key];
      n++
    }
    if(n){dirty();himeTranslationUI(selected());previewFrame()}
    last=null;clearReport();refresh();
    $("batchStatus").textContent="Traductions annulées sur "+n+(n===1?" titre.":" titres.")+" Paroles conservées."+
      (skipped?" Les modifications suivantes sont conservées.":"")
  }
  return {bind,refresh,reset,show,busy,connection}
})();
