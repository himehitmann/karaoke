'use strict';
// Node 22+, FFmpeg. Real demo loaders, voice search handlers, reference trimming,
// and serialization. Fixtures stand in for the DOM, project store and network.
// No remote page, account or third-party API is contacted by this test file.
const test=require('node:test'), assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const {createHash}=require('node:crypto');
const root=path.dirname(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'));
const src=fs.readFileSync(path.join(root,'studio.js'),'utf8'),html=fs.readFileSync(path.join(root,'index.html'),'utf8');
const base='https://hime-lyrics-studio.formaskills-examens.workers.dev/';
test('Publication · les guides et les quatre raccourcis du README ouvrent la version construite',()=>{
  const read=name=>fs.readFileSync(path.join(root,name));
  const sha=data=>createHash('sha256').update(data).digest('hex');
  const manifest=read('offline-assets.json'), release=sha(manifest);
  assert.ok(read('sw.js').includes('const RELEASE = "'+release+'";'));
  const files=new Map(JSON.parse(manifest).files.map(f=>[f.path,f]));
  for(const name of ['index.html','studio.js','studio.css','exemples/Les-heures-bleues.hime','exemples/sons-demo.json',
    'exemples/chant/soprano.wav','exemples/chant/alto.wav','exemples/chant/CREDITS.md','exemples/Afterglow.lrc',
    'exemples/Styles-Hime.mp4','exemples/Styles-Hime-2.mp4']){
    assert.equal(files.get(name)?.sha256,sha(read(name)),name+' · relancer python3 tools/build.py')
  }
  const links=markdown=>[...markdown.matchAll(/\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g)]
    .map(([,label,url])=>[label,new URL(url)]);
  const shortcuts=links(read('README.md').toString().split('\n').find(line=>line.includes('Ouvrir le studio'))||'')
    .map(([label,url])=>[label.replace(/^\*\*(.*)\*\*$/,'$1'),url]);
  assert.deepEqual(shortcuts.map(([label,location])=>{
    assert.equal(location.origin+location.pathname,base);
    const suffix=app([part('const himeExample =','function blankProject('),'return storageSuffix'],{location});
    return [label,suffix]
  }),[
    ['Ouvrir le studio',''],['Essayer le glisser-déposer','-practice-atelier'],
    ['Tester les paroles','-essai'],['Comparer deux voix chantées','-practice-chant']
  ]);
  for(const guide of fs.readdirSync(root).filter(name=>name.endsWith('.md'))){
    for(const [,url] of links(read(guide).toString())){
      if(url.href.startsWith(base)||url.href.startsWith("https://himehitmann.github.io/karaoke/"))assert.deepEqual(url.searchParams.getAll('v'),[release.slice(0,12)],guide+' · '+url);
    }
  }
});
const noop=()=>{};
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);return src.slice(first,last)
}
const line=a=>part(a,'\n');
function app(code,env){
  return Function(...Object.keys(env),'"use strict";\n'+code.join('\n'))(...Object.values(env))
}
function link(text){
  const candidates=[...html.matchAll(/<a\b[^>]*\bhref="([^"]+)"[^>]*>([^<]*)<\/a>/g)].filter(m=>m[2].trim()===text);
  assert.equal(candidates.length,1,text);return new URL(candidates[0][1],base)
}
async function boot(url,{saved=false,unavailable=false}={}){
  const req=[],imports=[],notes=[],document={body:{dataset:{}},getElementById:()=>null};
  const source={tracks:[],images:[],settings:{},savedAt:saved?1:0};
  const state=app([
    part('const himeExample =','function blankProject('),line('const magic ='),
    part('function makeWavDemo(', '// Store portable'),part('function unpackBytes(', 'function discardParts('),
    part('async function readProject(', '// Positions use playlist time'),
    'let loading,position,project=source,files=new Map();const dirtyBlobs=new Set(),currentProjectStore={};',
    part('async function initialise()','// Identification is optional.'),
    'return {initialise,storageSuffix,read:()=>({files,project,dirtyBlobs})}'
  ],{source,location:url,document,loadStored:noop,studioTypefaceReady:Promise.resolve(),importing:false,
    // Settings migrations and browser decoding are exercised in the dedicated suites.
    normalize:v=>v,rebuildTimeline:noop,lineup:{parts:[],duration:0},clamp:v=>v,updateUI:noop,
    storageLabel:m=>notes.push(m),notify:m=>notes.push(m),dirty:noop,queueProjectLyrics:noop,
    queueImport:async(items,kind)=>{imports.push({items,kind});source.tracks.push({})},
    fetch:async(relative,options)=>{
      const u=new URL(relative,url);req.push({u,options});
      if(unavailable)return {ok:false};
      if(u.href===base+'exemples/sons-demo.json')return new Response(fs.readFileSync(path.join(root,'exemples','sons-demo.json')));
      assert.equal(u.href,base+'exemples/Les-heures-bleues.hime');
      return new Response(fs.readFileSync(path.join(root,'exemples','Les-heures-bleues.hime')))
    }
  });
  await state.initialise();assert.equal(document.body.dataset.ready,'true');
  return {...state.read(),suffix:state.storageSuffix,req,imports,notes}
}
test('Aide · le lien unique ouvre le projet avec trois sons et quatre clips et respecte les projets existants',async()=>{
  assert.equal(html.match(/href="\?essai=clip"/g).length,1);
  const url=link('Montage avec quatre clips');
  const launched=await boot(url);
  assert.deepEqual(launched.notes,[]);
  assert.equal(launched.req.length,1);assert.equal(launched.req[0].options.credentials,'omit');
  assert.equal(launched.suffix,'-clip-1');assert.equal(launched.project.tracks.length,3);
  const media=[...launched.files.values()];
  const films=media.filter(f=>f.type.startsWith('video/')&&f.size>0);
  // Each track can own a separate ID for the same clip.
  const distinct=new Set(await Promise.all(films.map(async f=>require('node:crypto').createHash('sha256').update(new Uint8Array(await f.arrayBuffer())).digest('hex'))));
  assert.equal(distinct.size,4);
  for(const tr of launched.project.tracks){
    assert.ok(launched.files.has(tr.fileId));
    for(const clip of tr.clips)assert.ok(launched.files.has(clip.id))
  }
  assert.equal(media.filter(f=>f.type.startsWith('audio/')&&f.size>0).length,3);
  assert.deepEqual(new Set(launched.files.keys()),launched.dirtyBlobs);
  const resume=await boot(url,{saved:true});assert.equal(resume.req.length,0);
  assert.equal(resume.files.size,0);assert.equal(resume.project.savedAt,1)
  const interrupted=await boot(link('Montage avec quatre clips'),{unavailable:true});
  assert.equal(interrupted.project.tracks.length,0);assert.equal(interrupted.files.size,0);
  assert.match(interrupted.notes[0],/Exemple indisponible/)
});
test('a20 · l’exemple paroles et voix prépare localement deux MP3 avec TXT et LRC et respecte les sauvegardes',async()=>{
  const url=link('Paroles et voix'),state=await boot(url);
  assert.equal(state.suffix,'-essai');assert.equal(state.req.length,1);assert.equal(state.imports.length,1);
  assert.equal(state.req[0].u.href,base+'exemples/sons-demo.json');
  assert.equal(state.req[0].options.credentials,'omit');
  const {items,kind}=state.imports[0];
  assert.equal(kind,'audio');assert.deepEqual(items.map(f=>path.extname(f.name)),['.mp3','.txt','.mp3','.lrc']);
  for(const i of [0,2]){
    assert.equal(items[i].type,'audio/mpeg');assert.ok(items[i].size>1024);
    assert.equal(path.parse(items[i].name).name,path.parse(items[i+1].name).name)
  }
  assert.match(await items[3].text(),/^\[\d+:\d+\.\d+\]/);
  const saved=await boot(url,{saved:true});
  assert.equal(saved.imports.length+saved.req.length,0);
  const failed=await boot(url,{unavailable:true});
  assert.equal(failed.imports.length,0);assert.match(failed.notes[0],/Exemple indisponible/);
  const normal=await boot(new URL(base));assert.equal(normal.suffix,'');assert.equal(normal.req.length+normal.imports.length,0)
});
test('a16 · le lien ne transmet aucune donnée et le timbre grave fonctionne en local',()=>{
  const token=link('huggingface.co/settings/tokens');
  assert.equal(token.href,'https://huggingface.co/settings/tokens');
  assert.doesNotMatch(html,/Cartesia/i);assert.match(html,/data-voice-preset="deep"/);
  for(const u of [token])assert.equal(u.username+u.password+u.search+u.hash,'')
});
function catalogue(fetch){
  const ids=new Map();
  class Node {
    constructor(){this.children=[];this.value='';this.hidden=false}
    append(...items){this.children.push(...items)}
    replaceChildren(...items){this.children=items}
    getAttribute(k){return this[k]}
    removeAttribute(k){delete this[k]}
    click(){if(!this.disabled)return this.onclick()}
    setAttribute(k,v){this[k]=v}
    focus(){}scrollIntoView(){}pause(){}
  }
  function $(id){
    if(!ids.has(id)){
      const matches=[...html.matchAll(new RegExp('<[a-z]+\\b[^>]*\\bid="'+id+'"[^>]*>','gi'))];
      assert.equal(matches.length,1,id+' doit exister une seule fois dans index.html');
      const el=new Node();el.hidden=/\bhidden\b/.test(matches[0][0]);ids.set(id,el)
    }
    return ids.get(id)
  }
  const files=new Map(),project={settings:{}};
  const env={document:{createElement:()=>new Node(),documentElement:{dataset:{}}},
    location:new URL(base),navigator:{onLine:true,serviceWorker:{}},$,project,files,fetch,window:{addEventListener:noop},
    syncVoiceButtons:noop,stopVoiceAudition:noop,keepRef:{},refGuide:{},assetURL:key=>'blob:'+key,uid:()=>'sample',
    dirtyBlobs:new Set(),safeName:s=>s,dirty:noop,releaseUnusedMedia:noop,editVoiceSettings:noop,
    Option:class{constructor(title,id){this.value=id;this.text=title}},
    decodeBlob:async(file,rate)=>{
      const raw=execFileSync('ffmpeg',['-v','error','-i','pipe:0','-ac','1','-ar',String(rate),'-f','f32le','pipe:1'],{input:Buffer.from(await file.arrayBuffer())});
      const samples=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
      return {duration:samples.length/rate,length:samples.length,sampleRate:rate,numberOfChannels:1,getChannelData:()=>samples}
    }};
  const methods=app([
    line('const DEMO_REFERENCE='),line('const clamp ='),line('const maxReferenceSeconds='),
    'let refSearchController,refImportId=0,referenceBusy=false;',
    part('function el(tag,','const paths ='),part('function unpackBytes(', 'function discardParts('),
    part('function onlineLyricsReachable()', 'const songVariant ='),
    part('function voiceWavHeader(','async function encodeCleanWav('),
    part('function referenceItems()', 'function separateLayer('),
    part('$("refFind").onclick=searchReferences;', '$("removeRef").onclick='),
    part('function voiceSurvey(', "$('refTrimPlay').onclick=async"),
    part("$('refTrimSave').onclick=", "$('refTrimCancel').onclick="),
    'return {refreshReferences}'
  ],env);
  $('voiceDialog').open=true;return {...env,...methods}
}
test('refQuery, refFind, refSourceLink · narrateur décodé, découpé et sauvegardé en WAV sans requête réseau',async()=>{
  const requests=[];
  const {$,files,project,navigator}=catalogue(async url=>{requests.push(url);throw Error('interdit')});
  navigator.onLine=false;
  $('refQuery').value='  Le narrateur  ';$('refQuery').oninput();await $('refFind').click();
  assert.equal($('refBrowseLink').hidden,true);
  await $('refResults').children[0].children[1].click();
  assert.equal($('refTrim').hidden,false,$('refStatus').textContent);
  $('refStart').value='0,25';$('refEnd').value='2,50';$('refTrimSave').click();
  assert.deepEqual(requests,[]);assert.equal(project.settings.voiceRefs.length,1);
  const ref=project.settings.voiceRefs[0];assert.equal(ref.end-ref.start,2.25);assert.equal(ref.example,true);
  const wav=files.get(ref.id);assert.equal(wav.type,'audio/wav');assert.equal(wav.size,44+2*44100*2.25);
  const link=$('refSourceLink');assert.equal(link.hidden,false);assert.equal(link.href,'https://github.com/himehitmann/karaoke#le-narrateur');
  assert.match($('refCredit').textContent,/Exemple intégré/);
});
test('refFind, refBrowseLink · erreur du catalogue, indisponibilité, annulation lors de la saisie et protection de la nouvelle demande',async()=>{
  const calls=[];let respond;
  const {$,navigator}=catalogue((url,opts)=>{
    calls.push(opts.signal);
    if(calls.length===1)return Promise.resolve({ok:false,status:503});
    return new Promise(resolve=>{respond=resolve})
  });
  $('refQuery').value='interrompu';await $('refFind').click();
  assert.match($('refStatus').textContent,/indisponible/);assert.equal($('refBrowseLink').hidden,false);
  const delayed=$('refFind').click();assert.equal(calls.length,2);
  $('refQuery').value='narrateur';$('refQuery').oninput();
  assert.ok(calls[1].aborted);assert.equal($('refBrowseLink').hidden,true);
  await $('refFind').click();
  respond({ok:true,json:async()=>({results:[]})});await delayed;
  assert.equal($('refResults').children.length,1);assert.match($('refStatus').textContent,/intégré/);
  navigator.serviceWorker.controller={};
  $('refQuery').value='hors ligne';$('refQuery').oninput();await $('refFind').click();
  assert.equal(calls.length,2);assert.equal($('refBrowseLink').hidden,true);assert.match($('refStatus').textContent,/services web/)
});

test('Les liens des modèles ont chacun leur sauvegarde et une URL inconnue garde le studio habituel',async()=>{
  for(const [name,key] of Object.entries({etoiles:"sky",pasteque:"mint",minuit:"train",beaute:"bloom"})){
    const state=await boot(new URL("?essai="+name,base),{saved:true});
    assert.equal(state.suffix,"-modele-"+key);
    assert.equal(state.req.length+state.imports.length,0);
    assert.equal(state.project.savedAt,1)
  }
  for(const value of ["","inconnu","__proto__","toString"]){
    assert.equal((await boot(new URL("?essai="+value,base))).suffix,"")
  }
});
