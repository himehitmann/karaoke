'use strict';
// node --test tools/*.test.cjs (Node 22 or later)
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);
  return src.slice(first,last)
}
function use(blocks,more={}){
  const ctx=vm.createContext({crypto:require('node:crypto').webcrypto,File,Blob,TextDecoder,TextEncoder,URLSearchParams,location:{search:''},setTimeout,clearTimeout,console,...more});
  const code=[part('const clamp =','const tick ='),...blocks].join('\n;\n');
  vm.runInContext(code,ctx);
  return ctx
}
const config=part('const themes =','const artURL'),express=part('// EXPRESS-BEGIN','// EXPRESS-END'),
 dims=part('function dimensions(','function cueIndex(');
test('Trois styles en une action, retour sans supprimer une retouche',()=>{
  const api=use([config,dims,express]);
  for(const [id,format] of [['short','1080,1920'],['list','1920,1080'],['sing','1920,1080']]){
    const s={format:'portrait',lyricsOn:true,textSize:80};
    const undo=api.applyPresentation(s,id);
    assert.equal(String(api.dimensions(s)),format);
    assert.equal(s.lyricsOn,id!=='list');
    s.textSize=117;
    api.restorePresentation(s,undo);
    assert.equal(s.textSize,117);assert.equal(s.format,'portrait');assert.ok(s.lyricsOn)
  }
});
test('Les marges sont bornées et les contrôles reviennent à leurs valeurs automatiques',()=>{
  const api=use([express]);
  assert.equal(api.himeBounds({},true).bottom,23);
  assert.equal(api.himeBounds({},false).right,6);
  assert.equal(api.himeBounds({subRight:36},true).right,24);
  assert.equal(api.himeBounds({subBottom:-10},false).bottom,6);
  assert.equal(api.himeBounds({subRight:12},true).right,12)
});
test('Trois titres, les deux fondus et la description courte réordonnée',()=>{
  const api=use([dims,express]);
  const tracks=[60,75,45].map((duration,i)=>({duration,title:['A','B','C'][i],artist:'H'}));
  const make=()=>api.makeTimeline(tracks,{transition:'fade',fade:5});
  const seq=make();
  assert.equal(seq.duration,170);
  assert.equal(api.himeDescription(seq,'youtube','').text,'Chapitres\n\n00:00 H — A\n00:55 H — B\n02:05 H — C');
  tracks.unshift(tracks.pop());
  assert.equal(api.himeDescription(make(),'youtube','').text,'Chapitres\n\n00:00 H — C\n00:40 H — A\n01:35 H — B');
  assert.equal(api.himeDescription(make(),'short','Concert').text,'Concert\nH — C  /  H — A  /  H — B');
  tracks[0].clips=[{name:'a.mov'},{name:'b.mp4'}];tracks[2].clips=[{name:'c.mp4'}];tracks[2].clipsOn=false;
  assert.equal(api.himeClipCredits(make()).join(' / '),'1. a.mov / 1. b.mp4')
});
test('Un fichier homonyme de taille différente ne déclenche pas l’alerte',()=>{
  const a=use([part('function himeRepeats','function drawMediaList')]);
  const tracks=[1,2,3].map(id=>({fileName:'Titre.wav',id,fileId:id,duration:12.123}));
  const flags=a.himeRepeats(tracks,new Map([[1,{size:800}],[2,{size:809}],[3,{size:800}]]));
  assert.deepEqual([...flags],[1,3]);assert.equal(tracks.length,3)
});
test('Import de dix fichiers, quatre décodages concurrents, un échec et deux pistes longues',async()=>{
  const input=Array.from({length:10},(_,i)=>new File([String(i)],(i===7?1:i)+'.wav',{type:'audio/wav'}));
  const noop=()=>{},ui={},files=new Map(),project={tracks:[],pendingLyrics:[]};
  const api=use([part('function trackRecord','function makeWavDemo'),part('async function importBatch','let dragged =')],{
    project,files,audioTags:async()=>({}),dirtyBlobs:new Set(),exporting:false,importing:false,acceptsFile:()=>true,lyricPattern:/\.txt$/,
    $:id=>ui[id]??={},readMedia:async f=>{let i=input.indexOf(f);await new Promise(r=>setTimeout(r,10-i));if(i===3)throw Error();return i>7?1850:30},
    decodeBlob:async()=>{throw Error()},dirty:noop,updateUI:noop,queueProjectLyrics:noop,matchLyricFiles:async()=>0,
    rebuildTimeline:noop,tick:()=>{if(project.tracks.length===3)project.tracks.reverse()}
  });
  assert.equal(await api.importBatch(input,'audio'),9);
  assert.deepEqual(project.tracks.map(t=>input.indexOf(files.get(t.fileId))),[2,1,0,4,5,6,7,8,9]);
  assert.equal(project.tracks[8].duration,1850);assert.match(ui.importStatus.textContent,/3\.wav/)
});
test('Une sauvegarde interrompue libère les seuls fragments provisoires et préserve le précédent projet',async()=>{
  const deleted=[],stored=new Set(['sain','nouveau/0','nouveau/1']);
  const media={delete:k=>{deleted.push(k);stored.delete(k)}};
  let message='';
  const api=use([part('function deepCopy','function makeWavDemo'),part('function flushSave()','async function loadStored()')],{
    currentProjectStore:{base:0},journalVersion:-1,saveTimer:0,queuedVersion:0,saveVersion:1,project:{},dirtyBlobs:new Set(['A','B']),files:new Map([['A',1],['B',2]]),
    neededIds:()=>['A','B'],saveQueue:Promise.resolve(),clearMediaOnSave:false,
    dbOpen:Promise.resolve({transaction:()=>({objectStore:()=>media})}),txDone:async()=>{},
    stageMedia:async(_,f)=>{if(f===2)throw Error('QuotaExceededError');return {prefix:'nouveau/',count:2}},
    discardParts:(store,r)=>{for(let i=0;i<r.count;i++)store.delete(r.prefix+i)},storageLabel:v=>{message=v}
  });
  await api.flushSave();assert.equal(api.queuedVersion,-1);assert.equal(deleted.length,2);
  assert.deepEqual([...stored],['sain']);assert.equal(api.dirtyBlobs.size,2);assert.match(message,/sauvegarde/)
});
test('Sauvegarde .hime, réouverture et contrôle des médias, titres, repères et définition',async()=>{
  const api=use([config,express,part('const studioLayouts=','function drawFilmForeground('),part('function normalize(p)','function downloadBlob('),
    part('function neededIds(','function releaseUnusedMedia('),part('async function readProject(','// Positions use playlist time'),
    'Object.assign(project,{title:"Essai",selected:"1",savedAt:1,tracks:[{id:"1",title:"Épreuve",duration:20,fileId:"F",lyrics:"Voilà",cues:[{text:"Voilà",t:1}]}]});project.settings.resolution=1080;delete project.settings.uhdDefault;files.set("F",new File(["abcdef"],"Exemple.mp3"));'],
    {particleKinds:['none'],particleColors:{},cleanMotion:()=>null,validMotionPoints:()=>[]});
  const buf=api.projectBlob(),result=await api.readProject(buf);
  assert.equal(result.p.settings.resolution,1080);
  assert.equal(result.p.tracks[0].cues[0].text,'Voilà');assert.equal(result.p.title,'Essai');
  assert.equal(await result.blobs.get('F').text(),'abcdef');
  await assert.rejects(api.readProject(buf.slice(0,buf.size-1)),/incomplet/);
  const p=result.p;
  Object.assign(p.settings,{motion:false,spinOn:true});
  delete p.settings.independentSpin;
  const legacy=api.normalize(p);
  assert.equal(legacy.settings.spinOn,false);
  legacy.settings.spinOn=true;
  const current=api.normalize(legacy);
  assert.equal(current.settings.motion,false);
  assert.equal(current.settings.spinOn,true)
});
test('Une demande d’export laisse le calage finir puis revérifie l’encodeur',async()=>{
  let calls=0; const syncQueue=new Map([['T',Date.now()]]);
  const api=use([part('function nextSync()','// Give the foreground')],{
    syncQueue,songListening:false,syncTimer:0,activeSync:null,exporting:false,project:{selected:'T',tracks:[{id:'T',fileId:'A',lyrics:'ligne'}]},
    files:new Map([['A',1]]),$:id=>({open:id==='exportDialog',hasAttribute:()=>false,hidden:false}),probeExport:()=>calls++,
    alignTrack:()=>api.nextSync()
  });
  api.nextSync(); await new Promise(r=>setTimeout(r,30));
  assert.equal(syncQueue.size,0);assert.equal(calls,1)
});
test('Fichier final relu et contrôlé, durée tronquée, taille incohérente et fichier vide signalés',async()=>{
  const api=use([part('function himeVideoReview','function resetReview()')]);
  const p={width:720,height:1280,mode:'fast',fps:30},f={size:55221},v={videoWidth:720,videoHeight:1280,duration:15.998};
  assert.ok(api.himeVideoReview(v,f,p,16).ok);
  for(const change of [{duration:14},{duration:Infinity},{videoWidth:800}])assert.equal(api.himeVideoReview({...v,...change},f,p,16).ok,false);
  assert.equal(api.himeVideoReview(v,{size:0},p,16).ok,false);
  const target=new EventTarget();
  await api.himeVideoWait(target,'loadeddata',()=>target.dispatchEvent(new Event('loadeddata')));
  await assert.rejects(api.himeVideoWait(target,'seeked',()=>target.dispatchEvent(new Event('error'))),/impossible/)
});
test('Une variation évite de répéter le clip du plan verrouillé sur ses deux côtés',()=>{
  const api=use([express]);
  const clips=[0,1,2,3].map(id=>({id:String(id),duration:2.5}));
  const cuts=[1,1,1,3].map((clip,t)=>({clip,t:t*2,duration:2,indexInClip:0}));
  const out=api.himeOverlay(cuts,[{t:2,id:'1',length:2,source:.25}],clips);
  assert.equal(out[1].clip,1);assert.equal(out[1].indexInClip,.25);
  for(let i=1;i<out.length;i++)assert.notEqual(out[i-1].clip,out[i].clip);
  const tiny=api.himeOverlay([{clip:0,duration:2,t:0},{clip:0,duration:2,t:2}],
    [{t:2,id:'0',length:2,source:.2}],[clips[0],{id:'1',duration:.17}]);
  assert.equal(tiny[0].clip,0)
});
test('Un décalage de 150 ms à 100 BPM ne produit pas de flash de 50 ms entre deux plans de 2,5 s',()=>{
  const api=use([part('function himePulse(','// EXPRESS-BEGIN')]);
  const map={origin:0,bpm:100,beats:Array.from({length:20},(_,i)=>({t:i*.6+.15,strong:true,strength:i%4?.8:1}))};
  const shots=api.himeMakeCuts(map,12,[2.5,2.5,2.5,2.5],'4');
  assert.ok(shots.every(s=>s.duration>.18));assert.equal(shots[1].t,1.275);
  assert.equal(api.himePulse(map,.75,false,true),0);assert.ok(api.himePulse(map,.75,true)>.7);assert.equal(api.himePulse(map,.15,false,true),1)
});
test('L’annulation conserve son message et libère la sortie sans relancer la sonde',async()=>{
  const ui={},noop=()=>{};let aborted=false,restarted=false;
  const api=use([part('async function startExport()','async function cleanOldExports()')],{
    exporting:false,exportPlan:{container:'mp4',mode:'fast'},project:{title:'Essai',settings:{lyricsOn:true},tracks:[]},
    $:id=>ui[id]??={},importing:false,himePending:false,syncQueue:new Map(),activeSync:null,syncTimer:0,AbortController,
    makeTimeline:()=>({parts:[],duration:12}),exportSettings:()=>({}),deepCopy:t=>t,safeName:t=>t,
    motionExact:false,controller:null,performance,window:{},studioTypefaceReady:Promise.resolve(),makeSink:async()=>({abort:async()=>{aborted=true}}),
    aborted(){throw new DOMException('Annulé','AbortError')},notify:noop,pauseMotion:noop,
    rebuildTimeline:noop,updateUI:noop,nextSync(){restarted=true}
  });
  await api.startExport();
  assert.ok(aborted);assert.equal(restarted,false);assert.equal(api.exporting,false);
  assert.match(ui.exportInfo.textContent,/annulé/);assert.equal(ui.startExport.disabled,false)
});
test('Le sélecteur reflète le modèle visible, la rotation et la vitesse nulle',()=>{
  const {himeRecordView:view}=use([express]);
  for(const layout of ['sleeve-player','vinyl','vinyl-airy','vinyl-crystal','cinema-disc']){
    const s={layout,discOn:true,discSpeed:25,spinOn:true,motion:false};
    assert.equal(view(s),'spin');
    assert.equal(view({...s,discSpeed:0}),'still');
    assert.equal(view({...s,spinOn:false}),'still');
    assert.equal(view({...s,discOn:false}),'hide')
  }
  for(const layout of ['caption-film','stream-player','type','full','lyric-notebook'])
    assert.equal(view({layout,discOn:true,spinOn:true}),'hide');
});
test('Le message du fond vidéo correspond à l’état de la case et au nombre de clips',()=>{
  const {himeClipNote:note}=use([express]);
  assert.match(note(null),/facultatifs/);
  const tr={clips:[{id:'paysage'}]};
  assert.match(note(tr),/muets/);
  tr.clipsOn=false;
  assert.match(note(tr),/Fond d’origine actif/);
  assert.doesNotMatch(note(tr),/Décoche/)
});
test('La préécoute recale la tête sur la sortie demandée et arrête le suivi à la fermeture',()=>{
  const clip={id:'a',duration:2.5,name:'Aurore'},tr={clips:[clip]},nodes={};
  const $=k=>nodes[k]??={replaceChildren(...children){this.children=children},
    style:{setProperty(key,value){this[key]=value}},get valueAsNumber(){return Number(this.value)}};
  const document={createElement:()=>({style:{}})};
  let id=0;const frames=new Map();
  const api=use([express],{$,document,selected:()=>tr,files:new Map([['a',{}]]),assetURL:()=>'a',stopPlay(){},
    requestAnimationFrame(fn){frames.set(++id,fn);return id},cancelAnimationFrame(id){frames.delete(id)}});
  Object.assign($('trimClip'),{showModal(){this.open=true},close(){this.open=false;this.onclose()},querySelectorAll:()=>[]});
  const v=Object.assign($('trimPreview'),{pause(){this.paused=true},play(){this.paused=false;this.onplaying();return Promise.resolve()},removeAttribute(){},load(){}});
  api.himeTrimOpen(tr,clip);
  assert.equal($('keptSpans').children[0].style.width,'100%');
  assert.equal($('trimRail').style['--from'],'0%');
  assert.equal($('trimRail').style['--to'],'100%');
  assert.equal($('removeTrim').hidden,true);
  $('trimOut').value='0.9';$('previewTrim').onclick();
  assert.equal(v.paused,false);assert.equal(frames.size,1);
  v.currentTime=1.0555;frames.get(id)();
  assert.equal(v.currentTime,.9);assert.equal(v.paused,true);
  $('setTrimOut').onclick();assert.equal($('trimOut').value,'0.9');
  $('previewTrim').onclick();v.currentTime=1.14;v.ontimeupdate();
  assert.equal(v.currentTime,.9);
  $('previewTrim').onclick();$('closeTrimClip').onclick();
  assert.equal(frames.size,0);assert.equal(v.paused,true);assert.equal(v.ontimeupdate,null);
  assert.equal(clip.end,undefined);
});
const sinkSource=part('async function makeSink(','function himeVideoReview('),MiB=1024**2;
test('Téléchargement court, sans OPFS, par fragments MP4 ou blobs MediaRecorder, avec remise à zéro',async()=>{
  let opened=0;
  const api=use([sinkSource],{navigator:{storage:{getDirectory(){opened++;throw new Error()}}}});
  const sink=await api.makeSink(null,'essai.mp4','video/mp4',64*MiB-1);
  assert.equal(opened,0);
  await sink.write(Uint8Array.of(7,8));await sink.reset();
  await sink.write(Uint8Array.of(65));await sink.write(new Blob(['B']));
  const {blob}=await sink.finish();
  assert.equal(blob.type,'video/mp4');assert.equal(await blob.text(),'AB');
  // Simule la taille d'un fragment sans réserver 80 Mio dans le banc de tests.
  await sink.write({byteLength:80*MiB});
  await assert.rejects(sink.write(new Blob(['C'])),{name:'QuotaExceededError'});
  await sink.abort();await sink.write(Uint8Array.of(68));assert.equal(await (await sink.finish()).blob.text(),'D')
});
test('À partir de 64 Mio, sortie OPFS et suppression du fichier temporaire si le flux ne peut pas être ouvert',async()=>{
  const keys=[],removed=[];
  const quota=new DOMException('Storage quota reached','QuotaExceededError');
  const dir={getFileHandle:async key=>{
    keys.push(key);
    return {createWritable:async()=>{if(keys.length===1)throw quota;return {abort:async()=>{}}}}
  },removeEntry:async k=>removed.push(k)};
  const api=use([sinkSource],{navigator:{storage:{getDirectory:async()=>({getDirectoryHandle:async()=>dir})}}});
  await assert.rejects(api.makeSink(null,'test.mp4','video/mp4',64*MiB),e=>e===quota);
  assert.match(keys[0],/\.part$/);assert.deepEqual(removed,[keys[0]]);
  const large=await api.makeSink(null,'grand.mp4','video/mp4',500*MiB);
  await large.abort();assert.equal(keys.length,2);assert.deepEqual(removed,keys)
});
test('Écriture directe prioritaire pour une courte vidéo, annulation du sélecteur conservée',async()=>{
  const calls=[];
  const api=use([sinkSource]);
  const handle={name:'court.mp4',createWritable:async()=>({write:async b=>calls.push(b),close:async()=>calls.push('fin')}),getFile:async()=>new Blob(['A'])};
  const sink=await api.makeSink(Promise.resolve(handle),handle.name,'video/mp4',100);
  await sink.write('A');const out=await sink.finish();
  assert.deepEqual(calls,['A','fin']);assert.ok(out.saved);assert.equal(out.name,handle.name);assert.equal(out.review.size,1);
  const cancel=new DOMException('Aborted','AbortError');
  await assert.rejects(api.makeSink(Promise.reject(cancel),handle.name,'video/mp4',100),e=>e===cancel)
});
test('Un quota dépassé pendant le rendu préserve la playlist et propose une destination adaptée sans relancer l’encodage',async()=>{
  for(const picker of [true,false]){
    let abortedSink=false,estimate=0;
    const ui={},noop=()=>{};
    const api=use([part('async function startExport()','async function cleanOldExports()')],{
      exporting:false,exportPlan:{container:'mp4',mode:'fast',bitrate:1800000,audio:{bitrate:320000}},
      project:{title:'Essai',settings:{lyricsOn:true},tracks:[]},$:id=>ui[id]??={},importing:false,himePending:false,
      syncQueue:new Map(),activeSync:null,syncTimer:0,AbortController,makeTimeline:()=>({parts:[],duration:20}),
      exportSettings:()=>({}),deepCopy:t=>t,safeName:t=>t,motionExact:false,controller:null,performance,
      window:picker?{showSaveFilePicker:noop}:{},studioTypefaceReady:Promise.resolve(),makeSink:async(_picker,_file,_type,n)=>{estimate=n;return {abort:async()=>{abortedSink=true}}},
      aborted:noop,notify:noop,pauseMotion:noop,rebuildTimeline:noop,updateUI:noop,prepareAssets:noop,usesRhythm:()=>false,dirty:noop,
      renderFast:async()=>{throw new DOMException('Encoder storage limit','QuotaExceededError')}
    });
    await api.startExport();
    assert.equal(estimate,5300000);assert.ok(abortedSink);assert.equal(api.exporting,false);
    assert.equal(ui.startExport.disabled,false);assert.equal(ui.exportOptions.hidden,false);
    assert.match(ui.exportInfo.textContent,/Espace insuffisant.*conservé.*définition/);
    assert.equal(ui.exportInfo.textContent.includes('Un fichier sur le disque'),picker)
  }
});
test('Sans OPFS, le plafond des petits téléchargements ne bloque pas une vidéo longue',async()=>{
  const api=use([sinkSource],{navigator:{}});
  const sink=await api.makeSink(null,'long.mp4','video/mp4',200*MiB);
  await sink.write({byteLength:110*MiB});
  await sink.reset();await sink.write(new Blob(['test']));
  assert.equal(await (await sink.finish()).blob.text(),'test')
});
test('Fichiers sans extension · un PNG, un WAV et un MP4 retrouvent leur type sans altérer leur nom ni leurs données',async()=>{
  const api=use([part('function himeHeaderType','async function directoryFiles')]);
  const headers=['89504e470d0a1a0a','524946462000000057415645','000000186674797069736f6d'];
  const files=headers.map((hex,i)=>new File([Buffer.from(hex,'hex')],'essai-'+i,{type:i?'':'application/octet-stream',lastModified:35}));
  const typed=await api.himeReadTypes(files);
  for(const [i,t] of ['image/png','audio/wav','video/mp4'].entries()){
    assert.equal(typed[i].type,t);
    assert.equal(typed[i].name,files[i].name);
    assert.equal(typed[i].lastModified,35);
    assert.deepEqual(await typed[i].arrayBuffer(),await files[i].arrayBuffer());
    assert.ok(api.acceptsFile(typed[i],i?'audio':'image'));
  }
});
test('Identification locale · ordre conservé, formats inconnus ignorés et aucun accès aux fichiers déjà nommés',async()=>{
  const api=use([part('function himeHeaderType','async function directoryFiles')]);
  let reads=0;
  const named={name:'chant.lrc',slice(){reads++;throw Error('refus')}};
  const unreadable={name:'sans-nom',slice(){reads++;throw Error('refus')}};
  const ignored=new File(['<html>texte</html>'],'inconnu');
  const audio=new File(['fLaC1234'],'audio');
  const typed=await api.himeReadTypes([named,unreadable,ignored,audio]);
  assert.equal(typed[0],named);assert.equal(typed[1],unreadable);assert.equal(typed[2],ignored);
  assert.equal(typed[3].type,'audio/flac');assert.equal(reads,1);
  const ctrl=new AbortController();ctrl.abort();
  assert.equal((await api.himeReadTypes([unreadable],ctrl.signal))[0],unreadable);
  assert.equal(reads,1);
});
test('Un changement de projet pendant la reconnaissance des fichiers annule le lot en attente',async()=>{
  let complete,loads=0;
  const api=use([part('let importChain =','async function importBatch')],{
    project:{},importBatch(){loads++},himeReadTypes:()=>new Promise(resolve=>{complete=resolve})
  });
  const queued=api.queueImport([new File(['test'],'son')],'audio','cover');
  await new Promise(resolve=>setImmediate(resolve));
  api.project={};complete([]);await queued;assert.equal(loads,0)
});
test('Glisser-déposer · bord final et espace entre deux lignes, sans détourner les fichiers ni la liste masquée',()=>{
  const moves=[],box={getBoundingClientRect:()=>({width:200,height:165,left:50,right:250,top:50,bottom:215}),
    children:[0,1,2].map(n=>({dataset:{id:String(n)},getBoundingClientRect:()=>({top:50+n*57,bottom:101+n*57})})),
    contains:()=>false,scrollTop:0,clientHeight:165,scrollHeight:165};
  const api=use([part('function himeListEdge','function drawMediaList')],{
    $:()=>box,dragged:{kind:'audio',id:'0'},exporting:false,moveItem:(...args)=>moves.push(args)
  });
  const evt=(y,type='drop')=>({clientX:104,clientY:y,target:box,type,dataTransfer:{types:['application/x-hime-item']},preventDefault(){this.prevented=true}});
  const hover=evt(219,'dragover');
  assert.equal(api.himeListEdge(hover),true);assert.ok(hover.prevented);assert.equal(moves.length,0);
  assert.equal(api.himeListEdge(evt(219)),true);assert.equal(api.dragged,null);
  api.dragged={kind:'image',id:'1'};
  assert.equal(api.himeListEdge(evt(104)),true);
  api.dragged={kind:'audio',id:'0'};
  assert.equal(api.himeListEdge(evt(105)),true);
  assert.deepEqual(moves,[['audio','0',2],['image','1',0],['audio','0',1]]);
  api.dragged={kind:'audio',id:'2'};
  const files=evt(104);files.dataTransfer.types.push('Files');
  assert.equal(api.himeListEdge(files),false);assert.equal(files.prevented,undefined);
  assert.equal(api.himeListEdge(evt(240)),false);
  box.scrollHeight=300;assert.equal(api.himeListEdge(evt(216)),false);
  box.getBoundingClientRect=()=>({width:0,height:0});assert.equal(api.himeListEdge(evt(104)),false);
  assert.equal(moves.length,3)
});
test('Fond animé · confirmation au singulier et copie indépendante pour les autres pistes',()=>{
  const tracks=[{}],m={start:3.2,end:28.8},button={},notes=[];
  const apply=use([part('$("motionAll").onclick =','$("coverCurrent").onclick =')],{
    $:()=>button,project:{tracks},selected:()=>tracks[0],motionOf:()=>m,dirty(){},notify:t=>notes.push(t)
  });
  button.onclick();tracks.push({});button.onclick();
  assert.deepEqual(notes,['Fond animé appliqué au morceau.','Fond animé appliqué aux 2 morceaux.']);
  tracks[1].motionBg.start=0;assert.equal(tracks[0].motionBg.start,3.2);assert.equal(m.start,3.2)
});
test('Poignées souris et tactiles · clic, déplacement, Échap, annulation et changement de projet',()=>{
  const moves=[],box={getBoundingClientRect:()=>({width:200,height:165,left:50,right:250,top:50,bottom:215}),
    children:[0,1,2].map(n=>({dataset:{id:String(n)},classList:{add(){},remove(){}},getBoundingClientRect:()=>({top:50+n*57,bottom:101+n*57})})),
    scrollTop:0,clientHeight:165,scrollHeight:165};
  const row=box.children[0];row.draggable=true;row.isConnected=true;
  let key,click,captured=false;
  const node={style:{},addEventListener:(k,fn)=>click=fn,setPointerCapture(){captured=true},hasPointerCapture(){return captured},releasePointerCapture(){captured=false}};
  const api=use([part('function himeListEdge','function drawMediaList')],{
    project:{},window:{addEventListener:(k,fn)=>key=fn,removeEventListener:()=>key=null},
    exporting:false,moveItem:(...args)=>moves.push(args)
  });
  const point=(type,clientY)=>({type,pointerId:22,button:0,isPrimary:true,clientX:104,clientY});
  api.himeBindGrip(node,row,box,'audio','0');
  function start(){node.onpointerdown(point('pointerdown',74));assert.ok(captured);assert.equal(row.draggable,false)}
  let blocked=0;const hit={detail:1,preventDefault(){blocked++},stopImmediatePropagation(){}};
  start();node.onpointerup(point('pointerup',76));click(hit);assert.equal(blocked,0);
  start();node.onpointermove(point('pointermove',207));node.onpointerup(point('pointerup',222));click(hit);
  assert.equal(blocked,1);assert.equal(captured,false);assert.equal(row.draggable,true);
  start();node.onpointermove(point('pointermove',150));key({key:'Escape'});assert.equal(key,null);
  start();node.onpointercancel(point('pointercancel',132));
  start();api.project={};node.onpointerup(point('pointerup',134));
  assert.deepEqual(moves,[['audio','0',2]]);assert.equal(row.draggable,true);
});
test('Styles · les huit cadences respectent les plans verrouillés et une retouche ultérieure',()=>{
  const api=use([config,express]);
  for(const name of ['eclipse','impact','panel','signal','velvet','candy','orbit','coast']){
    const s={format:'wide',filmTitles:true,cutPower:60,calmCuts:true},tr={clipMode:'2',manualCuts:[1,3],clipLocks:[{t:0,length:1}]};
    const second={clipMode:'8'},undo=api.applyPresentation(s,name);
    api.himeApplyPace(undo,name,[tr,second]);
    assert.ok(['line','flow','rise'].includes(tr.clipMode));
    assert.equal(s.calmCuts,true);assert.equal(s.filmTitles,false);
    assert.equal(s.format,'tall');assert.equal(s.cutPower,60);
    assert.deepEqual(tr.manualCuts,[1,3]);assert.equal(tr.clipLocks[0].length,1);
    second.clipMode='strong';const custom=s.grade==='raw'?'peach':'raw';s.grade=custom;api.himeRestorePace(undo);api.restorePresentation(s,undo);
    assert.equal(tr.clipMode,'2');assert.equal(second.clipMode,'strong');
    assert.equal(s.filmTitles,true);assert.equal(s.format,'wide');assert.equal(s.grade,custom);
  }
  const old={cutPower:891,cutFx:'wrong',grade:'constructor',calmCuts:'0'};
  api.himeStyleDefaults(old);
  assert.deepEqual(old,{cutPower:100,cutFx:'none',grade:'raw',calmCuts:false,filmTitles:true});
});
test('Sauvegarde .hime · la superposition reste réassociable, même à opacité nulle',async()=>{
  const api=use([config,express,part('const studioLayouts=','function drawFilmForeground('),part('function normalize(p)','function downloadBlob('),
    part('function mediaNames(','async function recoverStoredNames('),part('function neededIds(','function releaseUnusedMedia('),
    part('async function readProject(','// Positions use playlist time'),
    `const particleVideo={id:"P",name:"Nuit.mp4",kind:"video",start:7,end:14,mode:"stretch",opacity:0,sourceTime:3};
    project.tracks=[{id:"1",title:"Chant",duration:20,fileId:"F",particleVideo}];
    files.set("P",new File(["pixels"],particleVideo.name,{type:"video/mp4"}))`],
    {particleKinds:['none'],particleColors:{},cleanMotion:()=>null,validMotionPoints:()=>[]});
  const {p,blobs}=await api.readProject(api.projectBlob()),tr=p.tracks[0],m=tr.particleVideo;
  assert.equal(await blobs.get('P').text(),'pixels');
  assert.equal(api.mediaNames(p).get('P'),'Nuit.mp4');
  assert.deepEqual([m.start,m.end,m.mode,m.opacity,m.sourceTime],[0,null,'loop',0,undefined]);
  m.opacity=190;assert.equal(api.normalize(p).tracks[0].particleVideo.opacity,100);
  m.kind='gif';assert.equal(api.normalize(p).tracks[0].particleVideo,null);
  tr.particleVideo=null;assert.ok(!api.neededIds(p).includes('P'))
});
