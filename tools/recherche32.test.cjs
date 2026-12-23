'use strict';
// Run the real search handlers against local fixtures. Never send audio, text
// or even metadata over the network during the tests.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const src=read('studio.js');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a);return src.slice(first,last)
}
const lib=[
  part('const clamp = (v,','const uid ='),
  part('function timeLabel(','function prettySize('),
  part('function parseStamp(','function trackRecord('),
  part('const karaokeWord =','function karaokeReach('),
  part('const songVariant =','async function lookupOnlineLyrics('),
  part('const himeDetection =','himeBindDetection();')+'himeBindDetection();'
].join('\n;\n');
const song={id:1,trackName:'Phare',artistName:'Marée',duration:60,albumName:'Sable',
  syncedLyrics:'[00:02.30]<00:02.30>Le <00:02.65>phare<00:03.70>\n[00:03.80]Cette lumière'};
const ok=data=>({ok:true,status:200,json:async()=>data});
function studio(fetch=async()=>ok([song]),online=true,limit=12000){
  const tr={id:'a',fileId:'audio',fileName:'Marée - Phare.mp3',title:'Marée - Phare',artist:'',lyrics:'',duration:60,cues:[],cueKind:'empty'};
  const dom=new Map(),$=key=>{
    if(!dom.has(key))dom.set(key,{
      value:'',listeners:{},replaceChildren(...args){this.options=args},focus(){},after(){},append(){},prepend(){},
      addEventListener(type,fn){this.listeners[type]=fn},click(){if(!this.disabled)return this.onclick?.()}
    });
    return dom.get(key)
  };
  const setTimer=(fn,ms)=>setTimeout(fn,ms===12000?limit:ms<1000?0:ms);
  const api=Function('fetch','tr','$','online','setTimeout',`
    let tapIndex=0,activeSync=null;
    const project={tracks:[tr]},syncQueue=new Map(),files=new Map([['audio',new Blob(['audio'])]]),attemptedSpeech=new WeakSet();
    const onlineLyricsReachable=()=>online,selected=()=>project.tracks[0],noop=()=>{},refreshLyrics=()=>himeDetectionUI(tr),
      previewFrame=noop,dirty=noop,drawMediaList=noop,drawSequence=noop,cancelSync=id=>syncQueue.delete(id),
      queueLyricSync=t=>syncQueue.set(t.id,1),el=()=>({}),document={createElement:el},navigator={onLine:online};
    class Option{constructor(label,value){this.label=label;this.value=value}}
    ${lib}
    return {project,files,syncQueue,himeDetect,himeDetection,himeDetectionUI,himeOffers,himeMessages,himePrevious,
      songQuery,findOnlineLyrics,searchLyricsSite,lyricCandidate}
  `)(fetch,tr,$,online,setTimer);
  api.himeDetectionUI(tr);
  return {...api,tr,$,search:()=>$('findLyrics').click()}
}
test('Recherche et import visibles dès le début du panneau Paroles, hors options repliées',()=>{
  const html=read('index.html');
  const ids=['panel-lyrics','lyricSelection','songLookup','findLyrics','pickLyrics','searchOptions','trackTitle','trackArtist','openMotions'];
  const offsets=ids.map(id=>html.indexOf('id="'+id+'"'));
  assert.ok(offsets[0]>=0 && offsets.every((n,i)=>!i || n>offsets[i-1]));
  const a=studio();a.himeDetectionUI(null);assert.equal(a.$('songLookup').hidden,true)
});
test('Un clic récupère le texte, les mots et les temps sans audio puis permet d’annuler',async()=>{
  const calls=[];
  const a=studio(async(url,init)=>{calls.push({url,init});return ok([song])});
  const result=await a.search();
  assert.equal(result.status,'ok');assert.equal(calls.length,1);
  assert.equal(calls[0].init.credentials,'omit');assert.equal(calls[0].init.referrerPolicy,'no-referrer');
  assert.equal(calls[0].init.body,undefined);
  assert.deepEqual(Object.fromEntries(new URL(calls[0].url).searchParams),{track_name:'Phare',artist_name:'Marée'});
  assert.equal(a.tr.lyrics,'Le phare\nCette lumière');
  assert.equal(a.tr.wordCues[0][1].t,2.65);assert.equal(a.tr.cues[1].t,3.8);
  assert.ok(a.syncQueue.has(a.tr.id));assert.equal(a.tr.lyricsSource.id,song.id);
  assert.equal(a.$('himeUndoLookup').hidden,false);assert.equal(a.$('himeUndoText').hidden,true);
  a.$('himeUndoLookup').click();
  assert.equal(a.tr.title,'Marée - Phare');assert.equal(a.tr.artist,'');assert.equal(a.tr.lyrics,'');
  assert.equal(a.syncQueue.size,0);assert.equal(a.$('himeUndoLookup').hidden,true);
  await a.search();assert.equal(calls.length,1,'Résultats réutilisés pour la même recherche');
  a.tr.title='Mon titre';a.$('himeUndoLookup').click();assert.equal(a.tr.title,'Mon titre')
});
test('Un texte et des mots déjà calés restent intacts avant le choix et reviennent après annulation',async()=>{
  const a=studio();
  Object.assign(a.tr,{lyrics:'Mes vers',cues:[{t:.1,e:2,text:'Mes vers'}],cueMode:'manual',
    wordCues:[[{text:'Mes',t:.1,e:1},{text:'vers',t:1,e:2}]]});
  const original=structuredClone(a.tr);
  assert.equal((await a.search()).status,'choice');assert.deepEqual(a.tr,original);
  assert.equal(a.$('himeApplyTimes').hidden,true);
  assert.equal(a.$('himeApplyText').textContent,'Remplacer les paroles');
  a.$('himeApplyText').click();assert.equal(a.tr.title,'Phare');assert.equal(a.tr.cues[0].t,2.3);
  a.$('himeUndoLookup').click();assert.deepEqual(JSON.parse(JSON.stringify(a.tr)),original)
});
test('Sans artiste, deux homonymes de même durée demandent un choix même si un seul est horodaté',async()=>{
  const a=studio(async()=>ok([song,{...song,id:2,artistName:'Rive',syncedLyrics:null,plainLyrics:'Le ciel'}]));
  a.tr.title='Phare';a.tr.fileName='Phare.mp3';
  assert.equal((await a.search()).status,'choice');
  const list=a.$('himeOfferList');
  assert.equal(list.options.length,2);assert.match(list.options[1].label,/Rive/);
  list.onchange({target:{selectedIndex:1}});
  assert.equal(a.$('himeSample').textContent,'Le ciel');
  a.$('himeApplyText').click();assert.equal(a.tr.lyrics,'Le ciel');assert.equal(a.tr.artist,'Rive');
  assert.equal(a.tr.cueKind,'draft');assert.ok(a.syncQueue.has(a.tr.id))
});
test('Sur un extrait, le texte du titre complet est proposé sans étirer les repères',async()=>{
  const a=studio();a.tr.duration=8;
  assert.equal((await a.search()).status,'choice');
  const option=a.himeOffers.get(a.tr).choices[0];
  assert.deepEqual(option.cues,[]);assert.equal(option.lines[0],'Le phare');
  assert.match(a.$('himeChoiceHint').textContent,/Durée différente/);
  assert.equal(a.tr.lyrics,'');assert.equal(a.syncQueue.size,0)
});
test('Titre et artiste inversés dans le fichier, artiste explicite, noms numériques et titres courts',async()=>{
  const a=studio(async url=>ok(new URL(url).searchParams.has('q')?[song]:[]));
  a.tr.fileName='Phare - Marée.mp3';a.tr.title='Phare - Marée';
  assert.equal((await a.search()).status,'ok');assert.equal(a.tr.artist,'Marée');assert.equal(a.tr.title,'Phare');
  const query=a.songQuery({title:'01 - 21 Mers - 7 lettres',artist:'21 Mers'});
  assert.equal(query.title,'7 lettres');assert.equal(query.artist,'21 Mers');
  const b=studio(async()=>ok([{...song,trackName:'雨'}]));
  b.tr.title='雨';b.tr.artist='Marée';assert.equal((await b.search()).status,'ok')
});
test('Des paroles sans balises fournies comme synchronisées ne reçoivent pas de faux repères',()=>{
  const a=studio();
  const choice=a.lyricCandidate(a.tr,{...song,syncedLyrics:'Une ligne\nUne autre'},false,false);
  assert.deepEqual(choice.cues,[]);assert.equal(choice.trusted,false);
  assert.deepEqual(choice.lines,['Une ligne','Une autre'])
});
test('Panne, réponse illisible et mode hors connexion conservent le texte sans lancer de transcription',async()=>{
  for(const send of [async()=>{throw Error('network')},async()=>ok({error:'invalid'}),async()=>({ok:false,status:500})]){
    const a=studio(send);a.tr.lyrics='Mon texte';
    assert.equal((await a.search()).status,'error');assert.equal(a.tr.lyrics,'Mon texte');
    assert.match(a.himeMessages.get(a.tr),/indisponible/);assert.equal(a.syncQueue.size,0)
  }
  let calls=0;
  const b=studio(async()=>{calls++},false);
  assert.equal((await b.search()).status,'error');assert.equal(calls,0);
  assert.match(b.himeMessages.get(b.tr),/hors connexion/)
});
test('Un délai expiré libère la commande même pour une réponse qui ignore le signal',async()=>{
  let read=0;const a=studio(async()=>++read===1?new Promise(()=>{}):ok([song]),true,50);
  assert.equal((await a.search()).status,'error');assert.match(a.himeMessages.get(a.tr),/trop longue/);
  assert.equal(a.$('findLyrics').disabled,false);assert.equal(a.$('himeStopDetect').hidden,true);
  assert.equal((await a.search()).status,'ok');assert.equal(read,2)
});
test('Annulation immédiate en file et protection après remplacement du son pendant la recherche',async()=>{
  let release,started;
  const pending=new Promise(resolve=>started=resolve),a=studio(async()=>{started();return new Promise(resolve=>release=resolve)});
  const first=a.search();await pending;
  const c=new AbortController(),second=a.searchLyricsSite({q:'autre'},c.signal);c.abort();
  await assert.rejects(second,{name:'AbortError'});
  assert.equal(a.$('findLyrics').disabled,true);assert.equal(a.$('himeStopDetect').hidden,false);
  a.tr.duration=120;release(ok([song]));
  assert.equal((await first).status,'cancelled');assert.equal(a.tr.lyrics,'');
  const b=studio(async()=>new Promise(()=>{}));
  const other=b.search();b.$('himeStopDetect').click();
  assert.equal((await other).status,'cancelled');assert.equal(b.tr.lyrics,'')
});
test('Une version proposée ne peut pas être appliquée après changement du fichier',async()=>{
  const a=studio();a.tr.lyrics='Mon texte';
  assert.equal((await a.search()).status,'choice');assert.equal(a.$('himeOfferBox').hidden,false);
  a.tr.fileId='nouveau';a.$('himeApplyText').click();a.himeDetectionUI(a.tr);
  assert.equal(a.tr.lyrics,'Mon texte');assert.equal(a.$('himeOfferBox').hidden,true)
});
