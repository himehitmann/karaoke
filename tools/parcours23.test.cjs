'use strict';
// Node 22+. Real UI handlers with a small DOM fixture. No browser, device storage,
// paid service or network is touched. Rendering, codecs and OS dialogs are mocked.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);return src.slice(first,last)
}
const line=a=>part(a,'\n');
function app(extra,body){
  const nodes=new Map(),notes=[],project={tracks:[],images:[],settings:{},title:'Ma playlist'};
  class Element{
    constructor(tag,klass='',text=''){
      this.tag=tag;this.textContent=text;this.className=klass;this.children=[];
      this.dataset={};this.handlers={};this.value='';this.clicks=0;this.style={};
      const classes=new Set();
      this.classList={add:k=>classes.add(k),remove:k=>classes.delete(k),contains:k=>classes.has(k)};
    }
    get firstChild(){return this.children[0]}
    get lastChild(){return this.children.at(-1)}
    append(...items){this.children.push(...items);for(const n of items)n.parent=this}
    prepend(...items){this.children.unshift(...items)}
    replaceChildren(...items){this.children=[];this.append(...items)}
    setAttribute(k,v){this[k]=String(v)}
    getAttribute(k){return this[k]}
    removeAttribute(k){delete this[k]}
    closest(){return {lastChild:{textContent:''}}}
    remove(){this.removed=true}
    after(n){this.following=n}
    click(){if(!this.disabled){this.clicks++;return this.onclick?.({target:this})}}
    focus(){this.focused=true}
    addEventListener(name,fn){(this.handlers[name]??=[]).push(fn)}
    async dispatchEvent(e){
      if(this['on'+e.type])await this['on'+e.type](e);
      for(const fn of this.handlers[e.type]||[])await fn(e)
    }
  }
  const $=id=>{if(!nodes.has(id))nodes.set(id,new Element(id));return nodes.get(id)};
  const el=(...args)=>new Element(...args);
  const files=new Map(),dirtyBlobs=new Set(),noop=()=>{};
  const selected=()=>project.tracks.find(t=>t.id===project.selected)||project.tracks[0];
  const base={$,el,project,files,dirtyBlobs,selected,notify:m=>notes.push(m),dirty:noop,previewFrame:noop,updateUI:noop,
    rebuildTimeline:noop,queueProjectLyrics:noop,refreshLyrics:noop,cancelSync:noop,queueLyricSync:noop,
    drawMediaList:noop,drawSequence:noop,document:{createElement:el,
      getElementById:id=>id==='demoSounds'?{textContent:fs.readFileSync(path.join(__dirname,'..','exemples','sons-demo.json'),'utf8')}:null},Option:class extends Element{
      constructor(label,value){super('option','',label);this.value=value}
    },fetch:async()=>{throw Error('Network disabled for this test')},...extra};
  const api=Function(...Object.keys(base),'"use strict";\n'+part('const clamp =','const tick =')+'\n'+body)(...Object.values(base));
  return {...base,...api,notes}
}
const lyrics=[
  'let activeSync=null,tapIndex=0;const attemptedSpeech=new WeakSet(),syncQueue=new Map();',
  line('const karaokeWord ='),part('const songVariant =','let himeRetryLyrics ='),
  part('function parseStamp(','function makeWavDemo('),
  part('const himeOffers =','function himeWaitMessage('),
  part('function applyOnlineLyrics(','async function lookupOnlineLyrics('),
  part('function storeText(','// Lines the decoder'),
  part('const himeDetection =','function himeLoudPart('),
  part('function himeBindDetection()', 'himeBindDetection();')+'himeBindDetection();',
  part('$("useManualCues").onclick=', '$("tap").onclick')
].join('\n');
function lyricsApp(){
  const engine=app({},lyrics+'\nreturn {offerLyrics,himePrevious,himeOffers}');
  const tr={id:'a',fileId:'mix',duration:16,title:'Phare',artist:'Test',lyrics:'Marée !\nLe jour',
    cues:[{t:0,text:'Marée !'},{t:2,text:'Le jour'}],cueKind:'draft'};
  engine.project.tracks.push(tr);return {...engine,tr}
}
const proposal={name:'Test',id:7,lines:['marée','Le jour'],cues:[{t:.75,text:'marée'},{t:4.5,text:'Le jour'}],
  wordCues:[[{text:'marée',t:.75,e:1.75}],[{text:'Le',t:4.5,e:5},{text:'jour',t:5,e:6}]]};
test('Recherche · afficher la paire proposée sans réécrire le titre avant confirmation',()=>{
  const {tr,offerLyrics,$}=lyricsApp();
  tr.title="JISOO (지수) Addicted";tr.artist="";
  offerLyrics(tr,[proposal]);
  assert.equal($("searchPair").textContent,"Recherche · JISOO — Addicted");
  assert.equal(tr.artist,"");assert.equal(tr.title,"JISOO (지수) Addicted")
});
test('useManualCues · rappeler les lignes et les mots de la copie manuelle sans écraser sa sauvegarde',()=>{
  const {$,tr}=lyricsApp();Object.assign(tr,{manualCues:proposal.cues,manualWords:proposal.wordCues});
  $('useManualCues').click();
  assert.equal(tr.cueMode,'manual');assert.deepEqual(tr.cues,proposal.cues);
  assert.deepEqual(tr.wordCues,proposal.wordCues);tr.wordCues[0][0].t=5;
  assert.equal(tr.manualWords[0][0].t,.75);
  $('himeUndoText').click();assert.equal(tr.cues[1].t,2);
});
test('himeApplyTimes · appliquer les temps à texte égal, conserver ponctuation et accents, refuser une autre version',()=>{
  const {$,tr,offerLyrics}=lyricsApp(),before=tr.lyrics;
  offerLyrics(tr,[{...proposal,cues:[{t:2,text:'Autre ligne'}]}]);
  assert.equal($('himeApplyTimes').disabled,true);$('himeApplyTimes').click();assert.equal(tr.cues[1].t,2);
  offerLyrics(tr,[proposal]);assert.equal($('himeApplyTimes').disabled,false);
  $('himeApplyTimes').click();assert.equal(tr.cueKind,'manual');
  assert.equal(tr.lyrics,before);assert.equal(tr.cues[0].text,'Marée !');
  assert.deepEqual(tr.cues.map(c=>c.t),[.75,4.5]);assert.deepEqual(tr.wordCues,proposal.wordCues);
  assert.ok($('lyricsText').focused);
});
test('himeApplyText · proposition périmée ignorée, version sélectionnée appliquée puis annulée',()=>{
  const {$,tr,offerLyrics}=lyricsApp(),before=tr.lyrics;
  offerLyrics(tr,[proposal]);tr.title='Nouveau';$('himeApplyText').click();assert.equal(tr.lyrics,before);
  offerLyrics(tr,[proposal]);$('himeApplyText').click();
  assert.equal(tr.lyrics,'marée\nLe jour');assert.equal(tr.cueKind,'online');assert.equal(tr.lyricsSource.id,7);
  $('himeUndoText').click();assert.equal(tr.lyrics,before);assert.equal(tr.cueKind,'draft')
});
test('layout · les boutons de la galerie transmettent leur modèle au sélecteur et déclenchent un aperçu',t=>{
  let renders=0;
  const {$,project,layouts,refreshGallery}=app({updateSettings(){},previewFrame(){renders++}},
    [part('const studioLayouts=', 'const visualRanges='),part('let galleryKey=', 'function paintGallery('),
     part('const particleRanges =','for (const [key, th] of Object.entries(themes))'),
     'return {layouts:studioLayouts,refreshGallery}'].join('\n'));
  $('panel-style').hidden=true;refreshGallery(project.settings);
  const tiles=$('layoutGallery').children;assert.ok(tiles.length>=10);
  assert.equal(tiles.length,layouts.length);
  for(const [i,tile] of tiles.entries()){
    tile.click();refreshGallery(project.settings);
    assert.equal($('layout').value,layouts[i][0]);
    assert.equal(project.settings.layout,layouts[i][0]);
    assert.deepEqual(tiles.filter(b=>b['aria-pressed']==='true'),[tile]);
  }
  assert.equal(renders,tiles.length);t.diagnostic(tiles.length+' boutons et événements change. Dessin testé dans studio.test.cjs.')
});
test('repairPick · sélecteur puis réassociation des seuls fichiers manquants de même nom',async()=>{
  const {$,project,files,dirtyBlobs,notes}=app({},[
    part('function mediaNames(', 'async function recoverStoredNames('),
    part('function himeClips(', 'function himeCutMode('),
    part('function nativeFile(', 'function bindDrops(')
  ].join('\n'));
  project.tracks.push({fileId:'a',fileName:'mix.mp3',clips:[{id:'b',name:'mer.mp4'}]});
  project.images.push({id:'c',name:'soleil.png'});
  const mix=new File(['existant'],'mix.mp3'),mer=new File(['clip'],'mer.mp4');
  files.set('a',mix);$('repairPick').click();assert.equal($('repairFiles').clicks,1);
  const target={files:[mer,new File(['autre'],'mix.mp3'),new File(['test'],'autre.png')],value:'lot'};
  await $('repairFiles').onchange({target});
  assert.equal(target.value,'');assert.equal(files.get('a'),mix);assert.equal(files.get('b'),mer);
  assert.ok(!files.has('c'));assert.deepEqual([...dirtyBlobs],['b']);assert.match(notes.at(-1),/1 média réassocié/);
});
function transfer(list,items=[]){
  return {type:'drop',dataTransfer:{items,files:list,types:['Files']},preventDefault(){this.prevented=true},stopPropagation(){this.stopped=true}}
}
function importApp(probe=async()=>({ready:true,duration:3})){
  const engine=app({readMedia:async(f,k)=>k==='audio'?12:true,himeProbeClip:probe,
    himePanel(){},stopPlay(){},himeRefresh(){},himeScan(){},dropMotion(){},releaseUnusedMedia(){},himeRemember(){}},
  [lyrics,'let importing=false,exporting=false,himePending=false,himeClipImport=null;const himeControl=$;',
    part('function makeWavDemo(', '// Store portable'),part('function unpackBytes(', 'function discardParts('),
    line('const tick ='),part('const audioPattern =','function readMedia('),
    part('let importChain =','let dragged ='),part('function bindDrops(','const decodeContexts'),
    part('bindDrops("audioDrop",','document.addEventListener("dragover"'),
    part('function himeClips(', 'function himeCutMode('),
    part('async function himeMixedDrop(','async function himeScan('),
    part('  for(const node of [$("screen"),$("clipDrop"),$("videoDrop"),$("editSources"),$("quickBar")]){','\n}\n// EXPRESS-END'),
    part('async function importPracticeSounds()','$("play").onclick ='),
    line('$("cancelClips").onclick='),
    'return {himeAddClips,importPracticeSounds,busy:()=>himePending}'
  ].join('\n;\n'));
  engine.$('imageKind').value='cover';return engine
}
test('demo · import des deux fichiers intégrés, repères du morceau, protection du montage déjà chargé',async()=>{
  const {importPracticeSounds,project,files}=importApp();await importPracticeSounds();
  assert.equal(project.title,'Après le crépuscule');assert.equal(project.tracks.length,2);
  assert.ok(project.tracks.every(t=>files.get(t.fileId)?.size>1000&&t.cueKind==='timed'&&t.artist==='Hime Studio'));
  assert.deepEqual(project.tracks.map(t=>t.cues.map(c=>c.t)),[[.55,4],[.55,3.8]]);
  await importPracticeSounds();assert.equal(project.tracks.length,2)
});
test('dropAudio · dépôt d’un dossier, ordre numérique des pistes et association du LRC',async()=>{
  const {$,project}=importApp(),zone=$('audioDrop');
  const batch=['piste10.mp3','piste2.mp3','piste2.lrc'].map(name=>({isFile:true,name,file:ok=>ok(new File(['[00:02.30]Le port'],name))}));
  const folder={isDirectory:true,createReader(){const parts=[batch,[]];return {readEntries:ok=>ok(parts.shift())}}};
  const e=transfer([],[{webkitGetAsEntry:()=>folder}]);
  zone.ondragenter(e);assert.ok(zone.classList.contains('over'));await zone.ondrop(e);
  assert.equal(e.prevented,true);assert.ok(!zone.classList.contains('over'));
  assert.deepEqual(project.tracks.map(t=>t.fileName),['piste2.mp3','piste10.mp3']);
  assert.equal(project.tracks[0].cues[0].t,2.3);assert.equal(project.pendingLyrics.length,0)
});
test('dropImage · seul le PNG est retenu, dans la catégorie choisie, même sans extension',async()=>{
  const {$,project,files}=importApp();$('imageKind').value='back';
  const picture=new File([Uint8Array.of(137,80,78,71,13,10,26,10)],'image');
  const e=transfer([picture,new File(['son'],'test.mp3')]);await $('imageDrop').ondrop(e);
  assert.equal(project.images.length,1);const [image]=project.images;
  assert.equal(image.kind,'back');assert.equal(files.get(image.id).type,'image/png');
  assert.equal(project.tracks.length,0)
});
test('dropMixed · vidéo, piste, image et paroles déposées ensemble sur chacun des cinq points d’entrée',async()=>{
  for(const id of ['screen','quickBar','clipDrop','videoDrop','editSources']){
    const {$,project,files}=importApp();
    const e=transfer([new File(['video'],'c.mp4'),new File(['piste'],'a.mp3'),new File(['[00:01.20]Bonjour'],'a.lrc'),new File(['img'],'b.jpg')]);
    await $(id).dispatchEvent(e);assert.equal(e.stopped,true);
    const [tr]=project.tracks;assert.equal(project.tracks.length,1);assert.equal(tr.cues[0].t,1.2);
    assert.equal(tr.clips.length,1);assert.equal(tr.clips[0].name,'c.mp4');assert.equal(tr.backId,project.images[0].id);
    assert.equal(files.size,3)
  }
});
test('cancelClips · annulation pendant le second décodage, aucune des deux sources ajoutée',async()=>{
  let begin;
  const started=new Promise(resolve=>begin=resolve);
  const {$,project,himeAddClips,busy,files,notes}=importApp(async(f,signal)=>{
    if(f.name==='a.mp4')return {ready:true,duration:3};
    begin();return new Promise(ok=>signal.addEventListener('abort',()=>ok({ready:false})))
  });
  const clips=[{id:'before',duration:2}];project.tracks.push({id:'t',clips});
  const pending=himeAddClips([new File(['a'],'a.mp4'),new File(['b'],'b.mp4')]);
  await started;assert.ok(busy());$('cancelClips').click();await pending;
  assert.equal(busy(),false);assert.equal(project.tracks[0].clips,clips);
  assert.equal(files.size,0);assert.match(notes.at(-1),/Import annulé/)
});
test('dragVoice · déplacer une sélection et ses deux bords, ignorer un autre pointeur, relâcher la capture',()=>{
  const trimDraft={start:4,end:10,duration:20},bounds=[];
  const {$}=app({trimDraft,showTrimBounds:()=>bounds.push([trimDraft.start,trimDraft.end]),stopTrimPlayback(){}},
    ['let trimDrag=null;',line('const maxReferenceSeconds='),part('function trimEdge(', 'const trimFields=')].join('\n'));
  const wave=$('refWave');let capture;
  Object.assign(wave,{clientWidth:400,getBoundingClientRect:()=>({left:10,width:400}),setPointerCapture:id=>capture=id});
  const pointer=(t,pointerId=7)=>({clientX:10+t*20,pointerId,button:0,preventDefault(){this.cancelled=true}});
  const first=pointer(7);wave.onpointerdown(first);assert.ok(first.cancelled);assert.equal(capture,7);
  wave.onpointermove(pointer(11,99));assert.deepEqual(bounds.at(-1),[4,10]);
  wave.onpointermove(pointer(11));assert.deepEqual(bounds.at(-1),[8,14]);
  wave.onlostpointercapture();wave.onpointermove(pointer(18));assert.deepEqual(bounds.at(-1),[8,14]);
  wave.onpointerdown(pointer(8));wave.onpointermove(pointer(9));assert.deepEqual(bounds.at(-1),[9,14]);wave.onlostpointercapture();
  wave.onpointerdown(pointer(14));wave.onpointermove(pointer(22));assert.deepEqual(bounds.at(-1),[9,20]);
});
test('revokeLegacy · retirer uniquement l’ancienne valeur fictive dans un stockage simulé',()=>{
  const members=new Map([['hime.hfToken','valeur-factice'],['autre','conservée']]);
  const localStorage={getItem:k=>members.get(k)??null,removeItem:k=>members.delete(k)};
  const code='const tokenHint=$("fixture"),himeExample="";\n'+part('const legacyKey=himeExample===','$("hfToken").oninput=');
  const {$}=app({localStorage},code);
  const button=$('fixture').following;assert.ok(button);assert.match(button.textContent,/Supprimer/);
  button.click();assert.equal(button.removed,true);assert.deepEqual([...members],[['autre','conservée']]);
  assert.equal(app({localStorage},code).$('fixture').following,undefined)
});
function references(){
  const received=[],calls=[];
  const audio=new Blob(['échantillon simulé'],{type:'audio/wav'});
  const srcURL='https://source.example/chant',fileURL='https://source.example/chant.wav';
  const fetch=async(url,params)=>{
    calls.push({url,params});
    if(url===fileURL)return {ok:true,blob:async()=>audio};
    if(new URL(url).hostname!=='api.openverse.org')throw Error('Destination inattendue');
    return {ok:true,json:async()=>({results:[
      {title:'Invalide',url:'http://source.example/chant.wav',foreign_landing_url:srcURL},
      {title:'Voix témoin',url:fileURL,foreign_landing_url:srcURL,creator:'Atelier',license:'cc0',license_version:'1.0'}
    ]})}
  };
  const helper=src.includes('const narratorSource=')?
    [line('const DEMO_REFERENCE='),part('function unpackBytes(', 'function discardParts('),part('const narratorSource=','async function searchReferences(')].join('\n'):'';
  const api=app({fetch,assetURL:id=>'blob:fixture-'+id,onlineLyricsReachable:()=>true,
    addReference:async(file,meta)=>received.push({file,meta})},
    ['let refSearchController;',part('function referenceItems()','function monoSamples('),helper,
      part('async function searchReferences(','function separateLayer('),
      part('$("refFind").onclick=searchReferences;', '$("removeRef").onclick='),
      'return {refreshReferences}'].join('\n'));
  api.$('voiceDialog').open=true;return {...api,calls,received,srcURL,fileURL}
}
test('refQuery, refFind, refBrowseLink · requête encodée, licence filtrée, lien de recherche et activation clavier',async()=>{
  const {$,calls}=references(),query='voix & été';
  $('refQuery').value='  '+query+'  ';await $('refFind').click();
  assert.equal(calls.length,1);const url=new URL(calls[0].url);
  assert.equal(url.searchParams.get('q'),query);
  assert.equal(url.searchParams.get('license'),'cc0,by,by-sa,pdm');
  const link=$('refBrowseLink');assert.equal(link.hidden,false);
  const open=new URL(link.href);assert.equal(open.origin,'https://openverse.org');assert.equal(open.searchParams.get('q'),query);
  $('refQuery').value='voix lente';
  const event={key:'Enter',preventDefault(){this.prevented=true}};
  $('refQuery').onkeydown(event);assert.ok(event.prevented);
  assert.equal(new URL(calls[1].url).searchParams.get('q'),'voix lente')
});
test('useSample et refSourceLink · accepter un résultat HTTPS simulé et associer crédit et lien à la référence',async()=>{
  const {$,calls,received,srcURL,fileURL,project,files,refreshReferences}=references();
  $('refQuery').value='voix';await $('refFind').click();
  const results=$('refResults').children;assert.equal(results.length,1);
  const use=results[0].lastChild;assert.equal(use.textContent,'Utiliser');await use.click();
  assert.equal(use.disabled,false);assert.equal(calls[1].url,fileURL);
  assert.equal(received.length,1);
  const {file,meta}=received[0];assert.equal(await file.text(),'échantillon simulé');
  assert.equal(meta.source,srcURL);assert.match(meta.credit,/Atelier · CC0 · 1.0/);
  project.settings.voiceRefs=[{id:'ref',...meta}];files.set('ref',file);
  refreshReferences('ref');assert.equal($('refSourceLink').hidden,false);assert.equal($('refSourceLink').href,srcURL);
  assert.equal($('refCredit').textContent,meta.credit)
});
test('a3, a16, a19, a20, a21 · adresses et isolation des cinq liens statiques, sans appel externe',()=>{
  const index=path.join(path.dirname(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js')),'index.html');
  const html=fs.readFileSync(index,'utf8');
  const links=[...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>/g)].map(([tag,href])=>({tag,href}));
  const route=href=>links.filter(l=>l.href===href);
  assert.equal(route('?essai=clip').length,1);
  assert.equal(route('?essai=1').length,1);
  assert.equal(route('https://huggingface.co/settings/tokens').length,1);
  assert.equal(links.filter(l=>/^https:\/\/(?:www\.)?cartesia\.ai\//.test(l.href)).length,0);
  for(const {tag,href} of links.filter(l=>l.href.startsWith('?essai=')||/cartesia\.ai|huggingface\.co/.test(l.href))){
    assert.match(tag,/target="_blank"/);assert.match(tag,/rel="[^"]*noopener/);
    const parsed=new URL(href,'https://himehitmann.github.io/karaoke/');
    assert.equal(parsed.protocol,'https:');
    if(href.startsWith('?'))assert.equal(parsed.pathname,'/karaoke/')
  }
});
