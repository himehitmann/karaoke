'use strict';
// Exercise the real LRCLIB queue and lookup code locally. These fixtures never
// request external resources and keep the preview on a different song.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a);
  return src.slice(first,last)
}
const lib=[
  part('const clamp = (v,','const uid ='),
  part('function timeLabel(','function prettySize('),
  part('function parseStamp(','function trackRecord('),
  part('const karaokeWord =','function karaokeReach('),
  part('const songVariant =','function storeText('),
  part('const himeDetection =','function himeBindDetection(')
].join('\n;\n');
const song={id:1,trackName:'Phare',artistName:'Marée',duration:60,albumName:'Sable',
  syncedLyrics:'[00:02.30]<00:02.30>Le <00:02.65>phare<00:03.70>\n[00:03.80]Cette lumière'};
const ok=data=>({ok:true,status:200,json:async()=>data});
function studio(fetch=async()=>ok([song]),online=true,limit=12000){
  const tr={id:'a',fileId:'audio',fileName:'Marée - Phare.mp3',title:'Marée - Phare',artist:'',lyrics:'',duration:60,cues:[],cueKind:'empty'};
  const dom=new Map(),$=key=>{
    if(!dom.has(key))dom.set(key,{open:false});
    return dom.get(key)
  };
  const setTimer=(fn,ms)=>setTimeout(fn,ms>=9000?limit:0);
  const api=Function('fetch','tr','$','online','setTimeout',`
    let tapIndex=6,activeSync=null,cancels=0,frames=0;
    const project={tracks:[{id:'playing'},tr]},syncQueue=new Map(),files=new Map([['audio',new Blob(['audio'])]]),attemptedSpeech=new WeakSet();
    const onlineLyricsReachable=()=>online,onlineLyricsOn=()=>true,selected=()=>project.tracks[0],noop=()=>{},refreshLyrics=noop,
      previewFrame=()=>frames++,dirty=noop,drawMediaList=noop,drawSequence=noop,cancelSync=id=>{cancels++;syncQueue.delete(id);activeSync=null},
      queueLyricSync=t=>syncQueue.set(t.id,1),navigator={onLine:online};
    ${lib}
    return {project,files,syncQueue,himeDetect,himeDetection,himeOffers,himePrevious,himeSyncHold,
      setActive:()=>activeSync={id:tr.id},stats:()=>({tapIndex,frames,cancels}),offline:()=>online=false,
      lookupOnlineLyrics}
  `)(fetch,tr,$,online,setTimer);
  const run=options=>api.himeDetect(tr,{batch:true,lookupOnly:true,...options});
  return {...api,tr,$,run}
}
test('Lot · recherche par métadonnées uniquement, import avec repères, sans déplacer l’aperçu',async()=>{
  const requests=[];
  const a=studio(async(url,params)=>{requests.push({url,params});return ok([song])});
  a.setActive();
  const result=await a.run({token:'ignoré',replace:true});
  assert.equal(result.status,'ok');assert.equal(result.source,'LRCLIB');assert(result.queued && result.message);
  assert.equal(requests.length,1);
  const {url,params}=requests[0];
  assert.equal(new URL(url).origin,'https://lrclib.net');
  assert.equal(new URL(url).searchParams.get('artist_name'),song.artistName);
  assert.equal(new URL(url).searchParams.get('track_name'),song.trackName);
  assert.equal(params.body,undefined);assert.equal(params.credentials,'omit');
  assert.equal(a.tr.lyrics,'Le phare\nCette lumière');assert.equal(a.tr.wordCues[0][1].t,2.65);
  assert.equal(a.tr.cues[1].t,3.8);assert.ok(a.syncQueue.has(a.tr.id));
  assert.deepEqual(a.stats(),{tapIndex:6,frames:0,cancels:1});
  assert.ok(a.himePrevious.get(a.tr).lookup);assert.equal(a.himePrevious.get(a.tr).tap,0);
  assert.equal(a.project.tracks[0].id,'playing')
});
test('Lot · un texte ou des repères seuls sont conservés sans requête, même hors connexion',async()=>{
  let requests=0;
  for(const online of [true,false]){
    for(const text of [{lyrics:'Brouillon'},{cues:[{text:'Chant',t:3,e:4}],cueMode:'manual'}]){
      const a=studio(async()=>{requests++;return ok([song])},online);
      Object.assign(a.tr,text);a.syncQueue.set(a.tr.id,7);
      const before=structuredClone(a.tr);
      assert.equal((await a.run({replace:true})).status,'existing');
      assert.deepEqual(a.tr,before);assert.equal(a.syncQueue.get(a.tr.id),7)
    }
  }
  assert.equal(requests,0)
});
test('Lot · une pause de calage explicite reste en vigueur après import',async()=>{
  const a=studio();
  a.himeSyncHold.add(a.tr);
  const result=await a.run();
  assert.equal(result.status,'ok');assert.equal(result.queued,false);assert(a.himeSyncHold.has(a.tr));
  assert.equal(a.syncQueue.size,0)
});
test('Lot · extrait proposé une seule fois, choix manuel conservé sans ouvrir de panneau',async()=>{
  let requests=0;
  const a=studio(async()=>{requests++;return ok([{...song,duration:185}])});
  a.project.tracks.shift();
  assert.equal((await a.run()).status,'choice');assert.equal(a.tr.lyrics,'');
  const offer=a.himeOffers.get(a.tr),before=requests;
  assert.equal(offer.choices[0].duration,185);
  assert.equal((await a.run()).status,'choice');assert.equal(requests,before);
  assert.equal(a.himeOffers.get(a.tr),offer);assert.equal(a.$('searchOptions').open,false)
});
test('Lot · une détection manuelle en cours reste prioritaire',async()=>{
  const a=studio();
  const manual=a.himeDetect(a.tr,{lookupOnly:true});
  assert.equal((await a.run()).status,'busy');assert.equal((await manual).status,'ok')
});
test('Lot · annulation pendant la réponse même si le serveur ne répond plus, reprise possible',async()=>{
  const controller=new AbortController();
  let requests=0;
  const a=studio(async()=>++requests===1?{ok:true,status:200,json:()=>{controller.abort();return new Promise(()=>{})}}:ok([song]));
  a.syncQueue.set(a.tr.id,7);
  assert.equal((await a.run({signal:controller.signal})).status,'cancelled');
  assert.equal(a.tr.lyrics,'');assert.equal(a.syncQueue.get(a.tr.id),7);
  assert(!a.himeDetection.has(a.tr));
  assert.equal((await a.run({signal:controller.signal})).status,'cancelled');assert.equal(requests,1);
  assert.equal((await a.run()).status,'ok')
});
test('Lot · modification, retrait ou changement du fichier pendant la requête',async()=>{
  for(const change of [a=>a.tr.title='Un autre titre',a=>a.project.tracks.pop(),a=>a.files.set('audio',new Blob(['nouveau']))]){
    const a=studio(async()=>{change(a);return ok([song])});
    assert.equal((await a.run()).status,'cancelled');
    assert.equal(a.tr.lyrics,'');assert.equal(a.syncQueue.size,0)
  }
});
test('Lot · repères obtenus entre-temps conservés sans traduction implicite',async()=>{
  const a=studio(async()=>{a.tr.cues.push({text:'Déjà calé',t:2,e:3});return ok([song])});
  a.setActive();
  assert.equal((await a.run()).status,'cancelled');assert.equal(a.tr.cues[0].text,'Déjà calé');
  assert.equal(a.stats().cancels,0)
});
test('Lot · des paroles saisies pendant la requête restent exclues de la traduction',async()=>{
  const a=studio(async()=>{a.tr.lyrics='Saisie récente';return ok([song])});
  const result=await a.run();
  assert.equal(result.status,'cancelled');assert(!result.lyrics);assert.equal(a.tr.lyrics,'Saisie récente');
  assert.equal(a.syncQueue.size,0);assert(!a.himePrevious.has(a.tr))
});
test('Lot · respecte la pause LRCLIB sur plusieurs morceaux',async()=>{
  let requests=0;
  const a=studio(async()=>{requests++;return {status:429,headers:{get:()=> '12'}}});
  for(const title of ['Phare','Voile']){
    a.tr.title=title;
    const result=await a.run();assert.equal(result.reason,'limited');assert(result.retryAfterMs>10000)
  }
  assert.equal(requests,1)
});
test('Lot · les échecs restent explicites sans interrompre le calage ni ouvrir les options',async()=>{
  const cases=[
    [studio(async()=>ok([])),'missing'],
    [studio(async()=>{throw Error('Network')}),'network'],
    [studio(()=>new Promise(()=>{}),true,20),'timeout'],
    [studio(),'metadata']
  ];
  for(const [a,reason] of cases){
    a.project.tracks.shift();a.setActive();
    if(reason==='metadata')a.tr.title=a.tr.fileName='';
    const result=await a.run();
    assert.equal(result.status,'error');assert.equal(result.reason,reason);assert(result.message);
    assert.equal(a.$('searchOptions').open,false);assert.equal(a.stats().cancels,0);assert.equal(a.tr.lyrics,'')
  }
});
test('Lot · mode local initial ou rétabli pendant la recherche',async()=>{
  let count=0;
  const a=studio(async()=>{count++;return ok([song])},false);
  assert.equal((await a.run()).status,'offline');assert.equal(count,0);
  const b=studio(async()=>{b.offline();return ok([song])});
  assert.equal((await b.run()).status,'offline');assert.equal(b.tr.lyrics,'')
});

test('Lot · lecture ID3 simultanée avec la recherche automatique, une seule requête',async()=>{
  let requests=0;
  const a=studio(async()=>{requests++;return ok([song])});
  const data=[];
  for(const [id,value] of [['TIT2',song.trackName],['TPE1',song.artistName]]){
    const text=Buffer.from(value,'utf8');
    data.push(...Buffer.from(id),0,0,0,text.length+1,0,0,3,...text)
  }
  a.files.set('audio',new Blob([Uint8Array.of(...Buffer.from('ID3'),3,0,0,0,0,0,data.length,...data)]));
  a.tr.fileName='001.mp3';a.tr.title='001';
  const automatic=a.lookupOnlineLyrics(a.tr,new AbortController().signal);
  const result=await a.run();await automatic;
  assert.equal(result.status,'ok');assert.equal(a.tr.title,song.trackName);assert.equal(a.tr.artist,song.artistName);
  assert.equal(requests,1)
});
test('Lot · le calage automatique ne remplace ni une offre en attente ni des repères seuls',async()=>{
  let requests=0;
  const a=studio(async()=>{requests++;return ok([{...song,duration:185}])});
  assert.equal((await a.run()).status,'choice');
  const before=requests;
  assert.equal(await a.lookupOnlineLyrics(a.tr,new AbortController().signal),null);
  a.himeOffers.delete(a.tr);a.tr.cues.push({text:'Chant',t:3,e:4});
  assert.equal(await a.lookupOnlineLyrics(a.tr,new AbortController().signal),null);
  assert.equal(requests,before)
});
