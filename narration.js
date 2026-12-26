/* Studio vocal. The only persisted objects are the project draft, its explicit
   references and tracks. No user text or audio is sent to a web service. */
(()=>{
"use strict";
const voices = {
  ff_siwis:"Français · Siwis", af_heart:"English US · Heart", am_michael:"English US · Michael",
  bf_emma:"English UK · Emma", ef_dora:"Español · Dora", em_alex:"Español · Alex",
  if_sara:"Italiano · Sara", im_nicola:"Italiano · Nicola", pf_dora:"Português BR · Dora", pm_alex:"Português BR · Alex"
};
const dialog = el("dialog");
dialog.id="narrationDialog";
dialog.setAttribute("aria-labelledby","narrationTitle");
dialog.innerHTML=`
<div class="dialog-body">
  <div class="dialog-head"><h2 id="narrationTitle">Studio vocal</h2><button class="iconbtn" data-n="close" aria-label="Fermer le studio vocal">✕</button></div>
  <div class="talk-tabs" role="group" aria-label="Outils vocaux">
    <button data-tab="say" aria-pressed="true">Voix off</button><button data-tab="profiles">Mes voix</button><button data-tab="stems">Pistes audio</button>
  </div>
  <fieldset data-n="controls">
    <section data-view="say">
      <div class="talk-row"><label for="talkScript">Texte à lire</label><button class="textbtn" data-n="openDoc">Importer · TXT, PDF, Word</button>
        <input hidden data-n="document" type="file" accept=".txt,.srt,.vtt,.md,.docx,.pdf"></div>
      <textarea data-n="text" id="talkScript" rows="5" placeholder="Écris ou colle ton texte ici…"></textarea>
      <div class="talk-row"><label class="talk-check"><input type="checkbox" data-n="dialogue">Dialogue</label>
        <span class="hint" data-n="count"></span></div>
      <p class="hint" data-n="speakers" hidden>Commence une ligne par A: ou B: pour changer de voix. Les préfixes C: et D: ajoutent deux autres rôles.</p>
      <div class="talk-pair">
        <label>Langue et voix <select data-n="voice"></select></label>
        <label>Timbre <select data-n="profile"></select></label>
        <label data-n="speakerB" hidden>Deuxième voix <select data-n="voiceB"></select></label>
        <label data-n="timbreB" hidden>Deuxième timbre <select data-n="profileB"></select></label>
        <label data-n="speakerC" hidden>Voix C <select data-n="voiceC"></select></label>
        <label data-n="timbreC" hidden>Timbre C <select data-n="profileC"></select></label>
        <label data-n="speakerD" hidden>Voix D <select data-n="voiceD"></select></label>
        <label data-n="timbreD" hidden>Timbre D <select data-n="profileD"></select></label>
      </div>
      <label data-n="engineRow" hidden>Transfert du timbre<select data-n="transfer"><option value="auto">Automatique</option><option value="neural">OpenVoice · calcul approfondi</option><option value="quick">Couleur rapide · ajuster le spectre</option></select></label>
      <p class="hint" data-n="timbreInfo" hidden>Le timbre est une approximation. Écoute la version d’origine et la version transformée avant de publier.</p>
      <label data-n="permission" class="talk-check" hidden><input type="checkbox" data-n="authorized">J’ai l’autorisation explicite de reproduire chaque voix sélectionnée.</label>
      <details>
        <summary>Interprétation, débit et prononciation</summary>
        <label>Interprétation<select data-n="reading"><option value="neutral">Naturelle</option><option value="calm">Posée · lente et douce</option><option value="bright">Enjouée · plus vive</option><option value="story">Récit · pauses et accents</option></select></label>
        <p class="hint">Les interprétations modulent le débit, la hauteur, le niveau et les pauses selon la ponctuation.</p>
        <div class="talk-pair">
          <label>Débit <output data-n="speedValue"></output><input data-n="speed" type="range" min="70" max="140" step="5" value="100"></label>
          <label>Hauteur <output data-n="pitchValue"></output><input data-n="pitch" type="range" min="-5" max="5" value="0"></label>
          <label>Volume <output data-n="gainValue"></output><input data-n="gain" type="range" min="10" max="160" step="5" value="100"></label>
          <label>Pause entre les phrases <output data-n="pauseValue"></output><input data-n="pause" type="range" min="0" max="2000" step="50" value="150"></label>
        </div>
        <label>Prononciation · une règle par ligne<textarea rows="2" data-n="dictionary" placeholder="Hime = Himé"></textarea></label>
        <p class="hint">Insère [pause 800] dans le texte pour ajouter 800 ms de silence. La ponctuation influence l’intonation.</p>
        <label class="talk-check"><input type="checkbox" data-n="chapters">Proposer aussi un WAV par ligne pour les chapitres</label>
        <label data-n="useNative" class="talk-check" hidden><input type="checkbox" data-n="native" checked>Accélération sur cet ordinateur</label>
      </details>
      <button class="btn accent" data-n="speak">Générer la voix</button>
      <p class="hint" data-n="info"></p>
      <details><summary>Modèles et confidentialité</summary>
        <p class="hint">Lecture des PDF dans le navigateur avec PDF.js · environ 1,75 Mo depuis jsDelivr au premier import. Les documents restent locaux.</p>
        <p class="hint">Kokoro prononce le texte. Le mode auto choisit une correction spectrale pour les textes longs ou les appareils modestes et OpenVoice pour les autres transferts. Le résultat est synthétique. Le texte et les profils sont enregistrés avec ce projet sur cet appareil et dans tes sauvegardes .hime.</p>
        <button data-n="forget" class="textbtn">Effacer le cache vocal et PDF du navigateur</button>
      </details>
    </section>
    <section data-view="profiles" hidden>
      <label>Nom du profil<input data-n="name" type="text" maxlength="80" placeholder="Ma voix"></label>
      <div class="talk-pair"><button class="btn tint" data-n="pick">Audio ou vidéo</button><button class="btn" data-n="mic">Enregistrer au micro</button></div>
      <input type="file" data-n="files" multiple hidden accept="audio/*,video/*">
      <p class="hint" data-n="takes">Choisis une ou plusieurs prises du même locuteur. Vise au moins 5 secondes de voix sans musique.</p>
      <button class="textbtn" data-n="resetTakes" hidden>Retirer les prises en attente</button>
      <label class="talk-check"><input type="checkbox" data-n="isolate">Isoler la voix si une musique est présente</label>
      <label class="talk-check"><input type="checkbox" data-n="consent">C’est ma voix ou j’ai l’autorisation explicite de la reproduire.</label>
      <button class="btn accent" data-n="save">Analyser et créer le profil</button>
      <p class="hint">Un extrait nettoyé de 25 secondes maximum est conservé dans ce projet et ses sauvegardes. Aucun entraînement.</p>
      <div data-n="library"></div>
    </section>
    <section data-view="stems" hidden>
      <label>Son du projet<select data-n="source"></select></label>
      <p class="hint" data-n="stemHint"></p>
      <div class="talk-pair"><button class="btn accent" data-n="separate">Séparer voix et musique</button>
        <button class="btn" data-n="mix">Préparer le son entier</button></div>
      <button class="textbtn" data-n="sing">Remplacer la voix du morceau</button>
      <p class="hint" data-n="setup">Le <a href="https://github.com/himehitmann/karaoke/blob/claude/great-ride-bo764p/STUDIO-VOCAL.md" target="_blank" rel="noopener noreferrer">serveur vocal local</a> ajoute les formats audio compressés, le débruitage et les esquisses musicales.</p>
    </section>
  </fieldset>
  <div data-n="busy" hidden><progress max="1" value="0" aria-label="Progression"></progress><button class="textbtn" data-n="cancel">Annuler</button></div>
  <p data-n="notice" role="status" aria-live="polite"></p>
  <fieldset data-n="result" hidden>
    <div class="talk-row"><strong data-n="label"></strong><button class="textbtn" data-n="batch">Tout télécharger (.zip)</button></div>
    <select aria-label="Piste à écouter" data-n="choice"></select>
    <audio data-n="audio" controls preload="metadata"></audio>
    <button class="textbtn" data-n="compare" hidden>Écouter la voix d’origine</button>
    <details data-n="advanced" hidden><summary>Traitement et format d’export</summary>
      <div class="talk-pair"><label>Traitement<select data-n="effect"><option value="none">Aucun</option><option value="clear">Voix nette · bruit et dynamique</option><option value="master">Normaliser à −16 LUFS</option><option value="trim">Raccourcir les silences</option><option value="duo">Doubler à l’octave grave</option><option value="third">Tierce majeure (+4)</option><option value="fifth">Quinte (+7)</option><option value="choir">Chœur · octave et quinte</option></select></label>
        <label>Format<select data-n="format"><option value="wav">WAV</option></select></label>
        <label>Fréquence<select data-n="rate"><option>24000</option><option>44100</option><option>48000</option></select></label>
        <label data-n="quality">Qualité<select data-n="bitrate"><option value="96">Légère</option><option value="160" selected>Standard</option><option value="256">Haute</option></select></label>
      </div><p data-n="scoreHelp" class="hint" hidden>Utilise une voix isolée de 0,25 à 90 s. Les esquisses ajustent les notes et ajoutent un accompagnement original sur quatre mesures répétées.</p><button class="btn" data-n="process">Appliquer au son sélectionné</button>
    </details>
    <div class="talk-pair"><button class="btn" data-n="download">Télécharger</button><button class="btn accent" data-n="insert">Ajouter au projet</button></div>
  </fieldset>
  <details data-n="history" hidden><summary>Générations ajoutées au projet</summary><div data-n="saved"></div></details>
</div>`;
document.body.append(dialog);
const ui=Object.fromEntries(Array.from(dialog.querySelectorAll("[data-n]"),node=>[node.dataset.n,node]));
const rate=24000;
const labels={speed:" %",pitch:" demi-tons",gain:" %",pause:" ms"};
const roles=["","B","C","D"];
const fields=["text","dialogue","reading","chapters","transfer",...roles.flatMap(id=>["voice"+id,"profile"+id]),"dictionary",...Object.keys(labels)];
const read=node=>node.type==="checkbox"?node.checked:node.value;
const defaults={...Object.fromEntries(fields.map(f=>[f,read(ui[f])])),voice:"ff_siwis",voiceB:"am_michael",voiceC:"af_heart",voiceD:"bf_emma"};
let job, worker, recorder, owner, backend, last=[], takes=[], urls=[], reused=0, persistent=true, playbackURL;
const passages=new Map();
const local=location.hostname==="127.0.0.1";
const status=(text="",error=false)=>{ui.notice.textContent=text;ui.notice.classList.toggle("talk-error",error)};
const showError=e=>status(e.name==="AbortError"?"Annulé. Les passages déjà calculés restent disponibles dans cette fenêtre.":e.message||"Traitement impossible.",e.name!=="AbortError");
function cleanupWorker(){worker?.terminate();worker=null}
function url(blob){const value=URL.createObjectURL(blob);urls.push(value);return value}
function releaseMedia(){if(playbackURL)URL.revokeObjectURL(playbackURL);playbackURL=null;ui.audio.pause();ui.audio.removeAttribute("src");urls.forEach(v=>URL.revokeObjectURL(v));urls=[]}
dialog.addEventListener("play",event=>{for(const a of dialog.querySelectorAll("audio"))if(a!==event.target)a.pause()},true);
function selectTab(name){
  for(const tab of dialog.querySelectorAll("[data-tab]"))tab.setAttribute("aria-pressed",tab.dataset.tab===name);
  for(const view of dialog.querySelectorAll("[data-view]"))view.hidden=view.dataset.view!==name;
  dialog.scrollTop=0;
}
dialog.querySelectorAll("[data-tab]").forEach(b=>b.onclick=()=>selectTab(b.dataset.tab));
function options(node,entries,current){
  node.replaceChildren(...entries.map(([value,label])=>new Option(label,value)));
  if(entries.some(([key])=>key===current))node.value=current;
}
function useQuick(){
  if(ui.transfer.value!=="auto")return ui.transfer.value==="quick";
  return (navigator.deviceMemory||8)<=4 || (navigator.hardwareConcurrency||8)<=2 || ui.text.value.length>600;
}
function reflect(){
  ui.speakers.hidden=ui.timbreB.hidden=ui.speakerB.hidden=!ui.dialogue.checked;
  for(const id of ["C","D"]){
    ui["speaker"+id].hidden=ui["timbre"+id].hidden=!ui.dialogue.checked || !new RegExp("^\\s*"+id+"\\s*:","mi").test(ui.text.value);
  }
  ui.engineRow.hidden=ui.timbreInfo.hidden=ui.permission.hidden=!roles.some(id=>ui["profile"+id].value && (!id || !ui["speaker"+id].hidden));
  for (const [k,v] of Object.entries(labels))ui[k+"Value"].value=ui[k].value+v;
  if(!ui.timbreInfo.hidden)ui.timbreInfo.textContent=(useQuick()?"Couleur rapide · le spectre se rapproche de ta référence. ":"OpenVoice · le timbre est une approximation. ")+"Compare avec l’original avant de publier.";
  ui.count.textContent=ui.text.value.length.toLocaleString("fr-FR")+" caractères";
  ui.speak.disabled=location.protocol==="file:"||!ui.text.value.trim()||(!ui.permission.hidden&&!ui.authorized.checked);
  ui.resetTakes.hidden=!takes.length;
  ui.save.disabled=!!recorder||!takes.length||!ui.consent.checked;
  ui.takes.textContent=takes.length?takes.map(f=>f.name).join(" · "):"Choisis une ou plusieurs prises du même locuteur. Vise au moins 5 secondes de voix sans musique.";
}
function saveDraft(){
  if(!dialog.open || project!==owner)return;
  project.settings.narration=Object.fromEntries(fields.map(f=>[f,read(ui[f])]));
  reflect();dirty();
}
for(const f of fields)ui[f].oninput=()=>{
  if(f.startsWith("profile")||f==="dialogue")ui.authorized.checked=false;
  saveDraft();
};
ui.authorized.onchange=ui.consent.onchange=reflect;
function clearOutput(){
  releaseMedia();last=[];ui.result.hidden=true;ui.choice.replaceChildren();
}
function refresh(){
  releaseMedia();
  const refs=referenceItems().filter(r=>files.has(r.id));
  const entries=[["","Voix d’origine"],...refs.map(r=>[r.id,r.name])];
  for(const id of roles){const node=ui["profile"+id];options(node,entries,node.value)}
  ui.library.replaceChildren();
  for(const r of refs){
    const row=el("div","talk-profile"),input=el("input"),audio=el("audio");
    input.maxLength=80;input.value=r.name;input.setAttribute("aria-label","Renommer le profil");
    input.onchange=()=>{r.name=input.value.trim()||r.name;dirty();refresh()};
    audio.controls=true;audio.preload="none";audio.src=url(files.get(r.id));
    const use=el("button","textbtn","Utiliser"),remove=el("button","textbtn","Supprimer");
    use.onclick=()=>{ui.profile.value=r.id;ui.authorized.checked=false;saveDraft();selectTab("say");ui.text.focus()};
    remove.onclick=()=>{
      if(!confirm("Supprimer ce profil du projet ? Les pistes déjà générées et les copies exportées resteront disponibles."))return;
      releaseReferenceAnalysis(r.id);
      project.settings.voiceRefs=referenceItems().filter(item=>item.id!==r.id);
      if(project.settings.lastReference===r.id)delete project.settings.lastReference;
      ui.authorized.checked=false;passages.clear();clearOutput();releaseUnusedMedia();refresh();saveDraft();flushSave();
      status("Profil supprimé du projet.");
    };
    row.append(input,use,remove,audio);
    if(r.credit)row.append(el("small","hint",r.credit));
    ui.library.append(row);
  }
  const sources=project.tracks.filter(t=>files.has(t.fileId));
  options(ui.source,sources.map(t=>[t.id,t.title]),selected()?.id);
  ui.separate.disabled=ui.sing.disabled=ui.mix.disabled=!sources.length;
  ui.stemHint.textContent=sources.length?"Le séparateur local extrait le chant du mix d’origine. Pour des harmonies, traite ensuite la piste vocale seule.":"Ajoute un son dans la médiathèque ou génère une voix off.";
  ui.saved.replaceChildren();
  for(const t of sources.filter(t=>t.syntheticVoice).reverse()){
    const btn=el("button","textbtn",t.title+" · "+timeLabel(t.duration)+" · "+(t.syntheticVoice.engine||"Synthèse"));
    btn.onclick=()=>show([{name:t.title,blob:files.get(t.fileId),format:t.fileName.split(".").pop().toLowerCase(),synthetic:t.syntheticVoice,cues:t.cues,inserted:true}]);
    ui.saved.append(btn);
  }
  ui.history.hidden=!ui.saved.children.length;
  if(last.length)playable();
  reflect();
}
async function run(action){
  if(job||recorder)return;
  for(const a of dialog.querySelectorAll("audio"))a.pause();
  const controller=job=new AbortController(),signal=controller.signal;
  ui.controls.disabled=ui.result.disabled=true;
  ui.history.inert=true;ui.busy.hidden=false;
  const report=(message,progress=0)=>{voiceAborted(signal);status(message);ui.busy.querySelector("progress").value=progress};
  try{
    report("Préparation…");ui.busy.scrollIntoView({block:"nearest"});await action(signal,report);
  }catch(e){if(job===controller)showError(e)}
  finally{
    if(job===controller){
      ui.busy.hidden=true;ui.controls.disabled=ui.result.disabled=ui.history.inert=false;job=null;reflect();
    }
  }
}
function cancel(){
  job?.abort();cleanupWorker();
}
ui.cancel.onclick=cancel;
ui.close.onclick=()=>dialog.close();
dialog.onclose=()=>{
  cancel();stopRecording(true);passages.clear();clearOutput();ui.library.replaceChildren();
  takes=[];owner=null;ui.text.value=ui.dictionary.value=ui.name.value="";ui.saved.replaceChildren();
  releaseClonePool();clearSingerAnalysis();
};
function modelInfo(){
  ui.info.textContent=location.protocol==="file:"?"La synthèse nécessite Hime en HTTPS ou le serveur vocal local. Les profils et la séparation restent accessibles.":
    backend?.native?"Kokoro sur cet ordinateur · PDF, DOCX et TXT · traitement local":
    backend?.models?"Kokoro dans le navigateur · modèles sur cet ordinateur":
    onlineLyricsReachable()?"Première génération · environ 99 Mo depuis Hugging Face et jsDelivr. Ton texte reste sur ton appareil.":
    "Synthèse hors ligne avec les modèles déjà en cache. Pour les installer, utilise le serveur vocal local ou autorise les services en ligne.";
}
$("openNarration").onclick=async()=>{
  await studioReady;await importChain;
  if(exporting || job || dialog.open)return;
  stopPlay();owner=project;backend=null;persistent=true;
  ui.authorized.checked=ui.consent.checked=ui.isolate.checked=false;
  ui.setup.hidden=false;ui.native.checked=true;ui.advanced.hidden=ui.useNative.hidden=true;
  for(const id of roles)options(ui["voice"+id],Object.entries(voices));
  refresh();
  const draft=project.settings.narration||{};
  for(const f of fields){
    const node=ui[f],value=Object.hasOwn(draft,f)&&typeof draft[f]===typeof defaults[f]?draft[f]:defaults[f];
    if(node.type==="checkbox")node.checked=value;
    else{node.value=value;if(node.tagName==="SELECT"&&!node.value)node.value=defaults[f]}
  }
  selectTab("say");reflect();status();modelInfo();dialog.showModal();ui.text.focus();
  if(local){
    try{
      const data=await (await fetch("./voice-api/info",{redirect:"error",cache:"no-store"})).json();
      if(dialog.open && data.service==="hime-voice-1"){
        backend=data;ui.useNative.hidden=!data.native;
        ui.advanced.hidden=!data.formats?.includes("wav");ui.setup.hidden=!!data.score?.ballad;
        options(ui.format,data.formats.map(k=>[k,k==="mp4"?"MP4 audio":k.toUpperCase()]),"wav");
        ui.effect.querySelectorAll("[data-score]").forEach(node=>node.remove());
        for(const [id,label] of Object.entries(data.score||{})){
          const node=new Option(label,id);node.dataset.score="true";ui.effect.add(node);
        }
        ui.effect.onchange();ui.format.onchange();modelInfo();
      }
    }catch{/* Standalone kit or ordinary static web server. */}
  }
};

function speechQueue(draft){
  const words=draft.dictionary.split(/\r?\n/).map(line=>line.split("=").map(t=>t.trim())).filter(p=>p.length===2&&p[0]&&p[1]);
  const rules=words.map(([key,value])=>[new RegExp("(?<![\\p{L}\\p{N}])"+key.replace(/[.*+?^${}()|[\]\\]/g,"\\$&")+"(?![\\p{L}\\p{N}])","giu"),value]);
  const queue=[];
  let role="",chapter=0;
  for(let line of draft.text.split(/\r?\n/)){
    if(!line.trim())continue;
    chapter++;
    const label=draft.dialogue&&line.match(/^\s*([ABCD])\s*:\s*/i);
    if(label){role=label[1].toUpperCase()==="A"?"":label[1].toUpperCase();line=line.slice(label[0].length)}
    const voice=draft["voice"+role],ref=draft["profile"+role];
    for(const phrase of line.split(/(\[pause\s+\d+\])/gi)){
      const hold=phrase.match(/^\[pause\s+(\d+)\]$/i);
      if(hold){
        const ms=Number(hold[1]);
        if(ms>60000)throw Error("Chaque pause peut durer jusqu’à 60 000 ms.");
        queue.push({ms,chapter});continue
      }
      const sentences=typeof Intl.Segmenter==="function"
        ?Array.from(new Intl.Segmenter(({f:"fr",a:"en",b:"en",i:"it",p:"pt",e:"es"})[voice[0]],{granularity:"sentence"}).segment(phrase),s=>s.segment)
        :phrase.split(/(?<=[.!?…])\s+/);
      for(const sentence of sentences){
        const tokens=sentence.trim().split(/\s+/);
        let chunk="";
        function push(){
          if(!/[\p{L}\p{N}]/u.test(chunk))return;
          let text=chunk;
          for(const [re,v] of rules){
            text=text.replace(re,()=>v);
            if(text.length>Math.max(4096,chunk.length*4))throw Error("La prononciation crée une répétition trop longue.");
          }
          queue.push({caption:chunk,text,voice,ref,chapter});
        }
        for(const word of tokens){
          if(chunk && chunk.length+word.length>180){push();chunk=""}
          chunk+=(chunk?" ":"")+word;
        }
        push();
      }
    }
  }
  if(!queue.some(q=>q.text))throw Error("Écris au moins une phrase à lire.");
  return queue;
}
function infer(payload,signal,notify){
  voiceAborted(signal);
  worker ||= new Worker(new URL("./tts-worker.js",document.baseURI));
  return new Promise((resolve,reject)=>{
    const abort=()=>finish(new DOMException("Annulé","AbortError"));
    function finish(error,data){
      signal.removeEventListener("abort",abort);
      if(worker)worker.onerror=worker.onmessage=null;
      if(error){cleanupWorker();reject(error)}else resolve(data);
    }
    signal.addEventListener("abort",abort,{once:true});
    worker.onerror=e=>finish(Error(e.message||"Moteur vocal interrompu. Ferme les autres onglets puis réessaie."));
    worker.onmessage=({data})=>{
      if(data.status)return notify(data.status);
      if(data.persistent===false)persistent=false;
      finish(data.error?Error(data.error):null,data.pcm);
    };
    worker.postMessage(payload);
  });
}
function pcmBytes(samples,gain){
  const pcm=new Int16Array(samples.length);
  let peak=0;
  for(const s of samples)peak=Math.max(peak,Math.abs(s));
  const level=Math.min(gain,.98/(peak||1));
  for(let i=0;i<samples.length;i++){
    const ramp=Math.min(i,samples.length-i-1,120)/120;
    pcm[i]=Math.round(samples[i]*level*ramp*32767);
  }
  return pcm;
}
async function generate(signal,report){
  if(location.protocol==="file:")throw Error("Ouvre la version web ou le serveur vocal local pour utiliser la synthèse.");
  if(!ui.permission.hidden&&!ui.authorized.checked)throw Error("Confirme ton autorisation.");
  const draft=Object.fromEntries(fields.map(f=>[f,read(ui[f])]));
  const queue=speechQueue(draft),parts=[],cues=[];
  const dry=[],chapters=new Map(),hasRef=queue.some(q=>q.ref);
  if(hasRef&&!ui.authorized.checked)throw Error("Confirme ton autorisation.");
  function add(bytes,chapter,original=bytes){
    const block=new Blob([bytes]);
    parts.push(block);
    if(hasRef)dry.push(original===bytes?block:new Blob([original]));
    if(draft.chapters){
      if(!chapters.has(chapter))chapters.set(chapter,[]);
      chapters.get(chapter).push(block);
    }
    frames+=bytes.length;
  }
  const native=!!(backend?.native && ui.native.checked),quick=useQuick();
  const localMode=backend?true:onlineLyricsReachable()&&!document.documentElement.hasAttribute("data-hime-offline")?false:"cache";
  let frames=0;
  reused=0;
  const referenced=new Set(),engines=new Set();
  for(let i=0;i<queue.length;i++){
    voiceAborted(signal);
    const {ms,text,caption,voice,ref,chapter}=queue[i];
    if(ms!=null){add(new Int16Array(ms*24),chapter);continue}
    const accent=/[!?]$/.test(caption),ending=/[.!?…]$/.test(caption);
    const [pace,shift,level,rest]=({
      calm:[.89,-1,.86,140],bright:[1.08,accent?2:1,1.08,-60],
      story:accent?[1.03,1.4,1.08,90]:[.96,ending?-.45:0,.97,ending?130:0]
    })[draft.reading]||[1,0,1,0];
    const ratio=2**((Number(draft.pitch)+shift)/12);
    const speed=clamp(Number(draft.speed)*pace/100/ratio,.52,1.95),gain=Number(draft.gain)*level/100;
    const step="Passage "+(i+1)+" sur "+queue.length;
    report(step,i/queue.length);
    const key=JSON.stringify([voice,text,speed,ref,ref&&quick,ratio,native]);
    if(ref)referenced.add(ref);
    let sample=passages.get(key);
    if(!sample){
      let pcm=await infer({text,voice,speed,local:localMode,native},signal,msg=>report(step+" · "+msg,i/queue.length));
      voiceAborted(signal);
      const original=ref?pcm.slice():null;
      if(ref){
        const blob=files.get(ref);
        if(!blob || !referenceItems().some(r=>r.id===ref))throw Error("Réassocie cette voix au projet.");
        const update=(msg,p)=>report(step+" · "+msg,(i+.5+p*.45)/queue.length);
        if(quick){
          const profile=await singerReferenceProfile(blob,rate,"quick",signal,update);
          voiceAborted(signal);
          const channels=await runVoiceModel({engine:"quick",channels:[pcm],rate,profile},signal,update);
          pcm=channels[0];
        }else pcm=await cloneVocal(pcm,blob,rate,signal,update,{strength:100,pitch:0});
      }
      if(ratio!==1)pcm=await resampleVoice(pcm,Math.round(rate*ratio),rate);
      voiceAborted(signal);
      sample={wet:new Blob([pcm])};
      if(original)sample.dry=new Blob([ratio===1?original:await resampleVoice(original,Math.round(rate*ratio),rate)]);
      passages.set(key,sample);
      // Blobs allow the browser to spool long chapters to disk. Keep only
      // recent passages for editing, without bounding the generated length.
      if(passages.size>400)passages.delete(passages.keys().next().value);
    }else reused++;
    const audio=new Float32Array(await sample.wet.arrayBuffer());
    voiceAborted(signal);engines.add(voice);
    const pcm=pcmBytes(audio,gain);
    const before=sample.dry?pcmBytes(new Float32Array(await sample.dry.arrayBuffer()),gain):pcm;
    voiceAborted(signal);
    cues.push({t:frames/rate,e:(frames+pcm.length)/rate,text:caption});
    add(pcm,chapter,before);
    if(queue[i+1]?.text){
      const silence=Math.max(0,Number(draft.pause)+rest)*24;add(new Int16Array(silence),chapter);
    }
  }
  const wav=new Blob([voiceWavHeader(frames,1,rate),...parts],{type:"audio/wav"});
  let n=1;
  while(project.tracks.some(t=>t.title==="Voix synthétique "+n))n++;
  const name="Voix synthétique "+n;
  const synthetic={date:new Date().toISOString(),engine:referenced.size?(quick?"Kokoro + couleur spectrale":"Kokoro + OpenVoice V2"):"Kokoro",voices:[...engines],custom:!!referenced.size};
  const original=hasRef?new Blob([voiceWavHeader(frames,1,rate),...dry],{type:"audio/wav"}):null;
  const results=[{name,blob:wav,synthetic,cues,rate,frames,original}];
  let offset=0,cursor=0;
  if(chapters.size>1)for(const [chapter,blocks] of chapters){
    const length=blocks.reduce((sum,b)=>sum+b.size,0)/2;
    const blob=new Blob([voiceWavHeader(length,1,rate),...blocks],{type:"audio/wav"});
    const lines=[];
    while(cursor<cues.length && Math.round(cues[cursor].t*rate)<offset+length){
      const c=cues[cursor++];lines.push({...c,t:c.t-offset/rate,e:c.e-offset/rate});
    }
    if(lines.length)results.push({name:name+" · Chapitre "+chapter,blob,synthetic,cues:lines,rate,frames:length});
    offset+=length;
  }
  show(results);
  status("Voix prête · "+timeLabel(frames/rate)+(reused?" · "+reused+(reused===1?" passage réutilisé":" passages réutilisés"):"")+(persistent?"":" · cache indisponible"));
}
ui.speak.onclick=()=>run(generate);
ui.forget.onclick=async()=>{
  cleanupWorker();passages.clear();
  try{await window.HimeReadDocument.clearCache();await caches.delete("hime-speech|"+new URL("./",document.baseURI).href);status("Cache de synthèse du navigateur effacé. Les fichiers installés sur l’ordinateur sont conservés.")}
  catch{status("Stockage du navigateur indisponible.",true)}
};
async function request(path,body,signal){
  if(!local||!backend)throw Error("Cette fonction nécessite le serveur vocal local.");
  const res=await fetch("./voice-api/"+path,{method:"POST",headers:{"X-Hime":"local"},body,signal,credentials:"omit",redirect:"error"});
  if(!res.ok)throw Error(res.status===413?"Fichier trop volumineux. Découpe-le en plusieurs parties.":res.status===503?"Serveur occupé. Réessaie dans un instant.":(await res.text()).slice(0,200)||"Format ou réglages non pris en charge.");
  return res;
}
ui.openDoc.onclick=()=>ui.document.click();
ui.document.onchange=()=>{
  const file=ui.document.files[0];ui.document.value="";
  if(!file)return;
  run(async(signal,report)=>{
    report("Lecture du document…");
    const ext=file.name.split(".").pop().toLowerCase();
    let text;
    if(["pdf","docx"].includes(ext)){
      if(backend?.[ext])text=await (await request("document?format="+ext,file,signal)).text();
      else text=await window.HimeReadDocument(file,signal,onlineLyricsReachable()&&!document.documentElement.hasAttribute("data-hime-offline"));
    }else{
      if(!["txt","srt","vtt","md"].includes(ext))throw Error("Format inconnu. Choisis TXT, SRT, VTT, MD, PDF ou DOCX.");
      text=await file.text();
      if(["srt","vtt"].includes(ext))text=text.replace(/^WEBVTT.*$/gm,"").replace(/^\d+\s*\r?\n(?=[^\n]*-->)/gm,"").replace(/^.*-->.*$/gm,"").replace(/<[^>]*>/g,"").replace(/\n+/g,"\n");
    }
    voiceAborted(signal);
    ui.text.value=[ui.text.value.trim(),text.trim()].filter(Boolean).join("\n");saveDraft();status("Document ajouté au texte.");
  });
};

function stopRecording(discard=false){
  if(!recorder)return;
  recorder.discard=discard;
  if(recorder.state!=="inactive")recorder.stop();
  recorder.stream.getTracks().forEach(t=>t.stop());
  recorder=null;ui.mic.textContent="Enregistrer au micro";
  for(const node of [ui.pick,ui.save,...dialog.querySelectorAll("[data-tab]")])node.disabled=false;
  reflect();
}
ui.mic.onclick=async()=>{
  if(recorder){stopRecording();return}
  if(!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder)return status("Micro indisponible. Importe un enregistrement.",true);
  let stream;
  const current=owner;
  try{
    ui.mic.disabled=true;
    stream=await navigator.mediaDevices.getUserMedia({audio:{echoCancellation:true,noiseSuppression:true}});
    if(!dialog.open || current!==owner || job){stream.getTracks().forEach(t=>t.stop());return}
    const rec=recorder=new MediaRecorder(stream),pieces=[];
    rec.ondataavailable=ev=>{if(ev.data.size)pieces.push(ev.data)};
    rec.onstop=()=>{
      if(recorder===rec)stopRecording();
      if(!rec.discard && pieces.length && current===owner && dialog.open){
        takes.push(new File(pieces,"Micro "+(takes.length+1),{type:rec.mimeType}));reflect();status("Prise ajoutée.");
      }
    };
    rec.onerror=()=>{stopRecording(true);status("Enregistrement interrompu.",true)};
    rec.start();
    for(const node of [ui.pick,ui.save,...dialog.querySelectorAll("[data-tab]")])node.disabled=true;
    ui.mic.textContent="Arrêter la prise";status("Micro actif · parle à volume régulier.");
  }catch{stream?.getTracks().forEach(t=>t.stop());recorder=null;status("Micro inaccessible. Vérifie les permissions ou importe un fichier.",true)}
  finally{ui.mic.disabled=false}
};
ui.resetTakes.onclick=()=>{takes=[];ui.consent.checked=false;reflect();status()};
ui.pick.onclick=()=>ui.files.click();
ui.files.onchange=()=>{
  takes.push(...ui.files.files);ui.files.value="";reflect();
};
function cleanTake(samples,maxSeconds){
  const scan=voiceSurvey(samples,rate);
  const range=suggestedVoiceRange(scan)||{start:0,end:scan.duration};
  range.end=Math.min(range.end,range.start+maxSeconds);
  const stats=voiceSelectionStats(scan,range.start,range.end);
  if(stats.active<.35 || stats.peak<.001)throw Error("Trop peu de signal audible dans une prise. Choisis un extrait plus net.");
  const out=samples.slice(Math.round(range.start*rate),Math.round(range.end*rate));
  let prev=0,last=0,energy=0,peak=0;
  for(let i=0;i<out.length;i++){
    const x=out[i];last=x-prev+.984*last;prev=x;
    out[i]=last;energy+=last*last;peak=Math.max(peak,Math.abs(last));
  }
  const gain=Math.min(10,.14/Math.sqrt(energy/out.length),.95/(peak||1));
  for(let i=0;i<out.length;i++)out[i]*=gain*Math.min(1,i/180,(out.length-1-i)/180);
  return {out,stats};
}
ui.save.onclick=()=>run(async(signal,report)=>{
  if(!ui.consent.checked || !takes.length)return;
  const parts=[];
  let length=0,active=0,clipped=0,tonal=0;
  for(let i=0;i<takes.length;i++){
    const file=takes[i];report("Analyse · "+file.name,i/takes.length);
    const buffer=await decodeBlob(file,rate).catch(()=>{throw Error("Piste audio illisible · "+file.name+". Essaie un WAV ou MP3.")});
    voiceAborted(signal);
    let mono=monoSamples(buffer);
    if(ui.isolate.checked){
      const channels=await splitVocalStem(buffer,0,buffer.length,signal,(msg,p)=>report(msg,(i+p)/takes.length));
      mono=channels[0].map((v,n)=>(v+channels.at(-1)[n])/2);
    }
    const {out,stats}=cleanTake(mono,25/takes.length);
    length+=out.length;parts.push(out);active+=stats.active;tonal+=stats.tonal;clipped+=stats.clip;
  }
  if(length<rate*.5)throw Error("Enregistre une prise plus longue.");
  const joined=new Float32Array(length);
  let start=0;
  for(const part of parts){joined.set(part,start);start+=part.length}
  const id=uid(),name=ui.name.value.trim()||"Ma voix "+(referenceItems().length+1);
  const credit=parts.length+" prise(s) · "+(length/rate).toFixed(1)+" s · "+active.toFixed(1)+" s de signal actif"+(clipped?" · saturation détectée":"")+(tonal<active*.25?" · voix peu distincte":"")+(active<3?" · extrait court":"");
  voiceAborted(signal);
  files.set(id,sampleWav(joined,rate));dirtyBlobs.add(id);
  referenceItems().push({id,name,credit,start:0,end:length/rate,isolated:ui.isolate.checked});
  project.settings.lastReference=id;ui.name.value="";takes=[];ui.consent.checked=false;
  refresh();ui.profile.value=id;ui.authorized.checked=false;saveDraft();
  status("Profil ajouté · "+credit);
});

function playable(){
  const item=last[Number(ui.choice.value)||0];
  if(!item)return;
  ui.audio.pause();if(playbackURL)URL.revokeObjectURL(playbackURL);
  ui.audio.src=playbackURL=URL.createObjectURL(item.blob);
  ui.compare.hidden=!item.original;ui.compare.setAttribute("aria-pressed","false");
  ui.compare.textContent="Écouter la voix d’origine";
  ui.download.textContent="Télécharger "+(item.format||"wav").toUpperCase();
  ui.advanced.hidden=!backend?.formats?.includes("wav") || (item.format||"wav")!=="wav";
  ui.rate.value=String(item.rate||rate);
  ui.effect.value="none";ui.effect.onchange();
  ui.insert.disabled=!!item.inserted;
  ui.insert.textContent=item.inserted?"Ajouté au projet":"Ajouter au projet";
}
function show(list){
  last=list;
  options(ui.choice,list.map((t,i)=>[String(i),t.name]),"0");
  ui.choice.hidden=ui.batch.hidden=list.length===1;
  ui.label.textContent=list.length===1?list[0].name:"Pistes disponibles";
  ui.result.hidden=false;playable();
  ui.result.scrollIntoView({block:"nearest"});
}
ui.choice.onchange=playable;
ui.compare.onclick=async()=>{
  const item=last[Number(ui.choice.value)],original=ui.compare.getAttribute("aria-pressed")!=="true";
  const time=ui.audio.ended?0:ui.audio.currentTime;
  ui.audio.pause();URL.revokeObjectURL(playbackURL);
  ui.audio.src=playbackURL=URL.createObjectURL(original?item.original:item.blob);
  ui.audio.currentTime=time;
  ui.compare.setAttribute("aria-pressed",String(original));
  ui.compare.textContent=original?"Revenir au timbre transformé":"Écouter la voix d’origine";
  status(original?"Écoute de l’original · l’export conserve le timbre transformé":"Écoute du timbre transformé");
  try{await ui.audio.play()}catch{status("Relance le lecteur pour comparer les voix.")}
};
ui.effect.onchange=()=>ui.scoreHelp.hidden=!ui.effect.selectedOptions[0]?.dataset.score;
ui.format.onchange=()=>ui.quality.hidden=["wav","flac"].includes(ui.format.value);
ui.download.onclick=()=>{
  const item=last[Number(ui.choice.value)];
  downloadBlob(item.blob,safeName(item.name)+"."+(item.format||"wav"));
};
ui.batch.onclick=()=>run(async(signal,report)=>{
  const entries=[];
  if(last.reduce((sum,t)=>sum+t.blob.size,0)>512*1024*1024)throw Error("Télécharge ces pistes individuellement pour limiter la mémoire nécessaire.");
  for(const [i,t] of last.entries()){
    report("Préparation du ZIP…",i/last.length);
    entries.push({name:(i+1)+"-"+safeName(t.name)+"."+(t.format||"wav"),bytes:new Uint8Array(await t.blob.arrayBuffer())});
  }
  voiceAborted(signal);downloadBlob(zipKit(entries),"Hime-pistes.zip");status("Archive prête.");
});
ui.insert.onclick=()=>run(async(signal)=>{
  const item=last[Number(ui.choice.value)];
  if(item.inserted)return;
  const file=new File([item.blob],safeName(item.name)+"."+(item.format||"wav"),{type:item.blob.type});
  const duration=item.frames?item.frames/item.rate:(await decodeBlob(file,rate)).duration;
  voiceAborted(signal);
  const tr=trackRecord(file,duration);
  tr.autoLyricsOff=true;
  if(item.synthetic)tr.syntheticVoice=item.synthetic;
  if(item.cues?.length){
    tr.cues=deepCopy(item.cues);tr.lyrics=tr.cues.map(c=>c.text).join("\n");
    tr.cueKind="timed";tr.cueMode="manual";
  }
  files.set(tr.fileId,file);dirtyBlobs.add(tr.fileId);project.tracks.push(tr);
  item.inserted=true;rebuildTimeline(true);selectTrack(tr.id);dirty();refresh();status("Ajouté dans Sons · "+tr.title);
});
ui.process.onclick=()=>run(async(signal,report)=>{
  const t=last[Number(ui.choice.value)],effect=ui.effect.value,format=ui.format.value;
  report("Traitement sur ton ordinateur…",.15);
  const query=new URLSearchParams({effect,format,rate:ui.rate.value,bitrate:ui.bitrate.value});
  const blob=await (await request("encode?"+query,t.blob,signal)).blob();
  voiceAborted(signal);
  const suffix=effect==="none"?ui.rate.value+" Hz":ui.effect.selectedOptions[0].textContent;
  show([{...t,blob,original:null,format,rate:Number(ui.rate.value),frames:0,inserted:false,name:t.name+" · "+suffix,cues:effect==="trim"?[]:t.cues},...last]);
  status("Version prête · "+format.toUpperCase()+" · "+(blob.size<1e6?Math.ceil(blob.size/1000)+" ko":prettySize(blob.size)));
});
function source(separate){
  run(async(signal,report)=>{
    report("Décodage de la piste…");
    const tr=project.tracks.find(t=>t.id===ui.source.value),blob=files.get(tr.fileId);
    const buffer=await decodeBlob(blob,44100);
    voiceAborted(signal);
    const count=Math.min(2,buffer.numberOfChannels),frames=buffer.length;
    const vocals=separate?await splitVocalStem(buffer,0,frames,signal,(m,p)=>report(m,p*.85)):null;
    const results=[];
    for(const kind of separate?["Voix","Accompagnement","Mix original"]:["Mix original"]){
      const parts=[voiceWavHeader(frames,count,44100)];
      for(let start=0;start<frames;start+=65536){
        const n=Math.min(frames-start,65536),pcm=new Int16Array(n*count);
        for(let c=0;c<count;c++){
          const ch=buffer.getChannelData(c);
          for(let i=0;i<n;i++){
            const k=i+start,s=kind==="Voix"?vocals[c][k]:kind==="Accompagnement"?ch[k]-vocals[c][k]:ch[k];
            pcm[i*count+c]=Math.round(32767*clamp(s,-1,1));
          }
        }
        parts.push(new Blob([pcm]));
        if(start%1048576===0){await tick();voiceAborted(signal)}
      }
      results.push({name:kind+" · "+tr.title,blob:new Blob(parts,{type:"audio/wav"}),frames,rate:44100,synthetic:tr.syntheticVoice});
    }
    show(results);status(separate?"Pistes séparées. Vérifie le chant et l’accompagnement à l’écoute.":"Son entier prêt.");
  });
}
ui.separate.onclick=()=>source(true);ui.mix.onclick=()=>source(false);
ui.sing.onclick=()=>{selectTrack(ui.source.value);dialog.close();openVoiceEditor("clone")};
})();
