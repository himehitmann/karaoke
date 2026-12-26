'use strict';
// Local, synthetic catalogue. Never call LRCLIB or transmit media in tests.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
const part=(first,last)=>src.slice(src.indexOf(first),src.indexOf(last,src.indexOf(first)+1));
const lib=[
  part('const clamp = (v,','const uid ='),part('function parseStamp(','function trackRecord('),
  part('const karaokeWord =','function karaokeReach('),part('const songVariant =','async function lookupOnlineLyrics(')
].join('\n');
const single={id:1,trackName:'Phare',artistName:'Marée',duration:200,
  syncedLyrics:'[00:10]<00:10>Faux <00:11>texte<00:12>\n[00:20]Autre phrase'};
function catalogue(list=()=>[single]){
  const calls=[];
  const request=async(url,params)=>{
    const {origin,searchParams}=new URL(url);
    assert.equal(origin,'https://lrclib.net');
    assert.equal(params.body,undefined);
    assert.equal(params.credentials,'omit');
    assert.equal(params.referrerPolicy,'no-referrer');
    assert.ok([...searchParams.keys()].every(k=>['artist_name','track_name','q'].includes(k)));
    calls.push(Object.fromEntries(searchParams));
    return {ok:true,status:200,json:async()=>list(calls.at(-1))}
  };
  const api=Function('fetch','setTimeout','onlineLyricsReachable',lib+
    '\nreturn {songQuery,findOnlineLyrics}')(request,fn=>queueMicrotask(fn),()=>true);
  const run=(track,options={},tags={})=>api.findOnlineLyrics(track,{...api.songQuery(track,tags),...options});
  return {...api,run,calls}
}
test('Nettoyage des crédits et des suffixes sans tronquer le titre après feat.',()=>{
  const a=catalogue();
  for(const title of [
    'yt1s.com - 01. Marée ft. Azur - Phare [Official Music Video] 320kbps.mp3',
    'Marée_ft._Azur_—_Phare_[1080p]_[abcdef12345].mp4',
    'Marée ft. Azur • Phare | Lyrics HD','Marée ft. Azur - Phare (Official Lyric Video)']){
    const q=a.songQuery({title});
    assert.deepEqual([q.artist,q.title],['Marée ft. Azur','Phare'],title)
  }
  const q=a.songQuery({title:'Track 01',artist:'Unknown Artist',fileName:'Phare - Marée.mp3'},{title:'Phare'});
  assert.deepEqual([q.artist,q.title],['Marée','Phare']);
  assert.equal(a.songQuery({title:'Track 01',artist:'Unknown Artist'}).title,'');
  assert.equal(a.songQuery({title:'AC/DC - Full Speed'}).title,'Full Speed')
});
test('Les invités doivent correspondre, même si le catalogue les range dans le titre',async()=>{
  const song={...single,trackName:'Phare (feat. Azur)'};
  for(const name of ['Marée / Azur','Marée/Azur','Azur × Marée','Marée feat. Azur','Marée ft.Azur','Marée & Azur','Marée, Azur','Marée x Azur']){
    const a=catalogue(()=>[song]);
    const result=await a.run({title:name+' - Phare',duration:200});
    assert.equal(result.ambiguous,false,name);assert.equal(result.trusted,true);assert.equal(a.calls.length,1)
  }
  const track={title:'Marée - Phare (feat. Azur)',duration:200};
  const a=catalogue(()=>[{...single,artistName:'Marée & Azur'}]);
  assert.equal((await a.run(track)).ambiguous,false);
  const b=catalogue(()=>[{...single,artistName:'Marée & Orage'}]);
  assert.equal(await b.run(track),null);
  assert.equal((await catalogue().run(track)).ambiguous,true)
});
test('Repli sur le premier artiste sans envoyer le fichier, l’album ou la durée',async()=>{
  const a=catalogue(q=>q.artist_name==='Marée'?[{...single,artistName:'Azur & Marée'}]:[]);
  const result=await a.run({title:'Marée et compagnie',fileName:'privé.mp3',duration:200},
    {},{title:'Phare',artist:'Marée & Azur',album:'Confidentiel'});
  assert.equal(result.ambiguous,false);
  assert.deepEqual(a.calls,[{track_name:'Phare',artist_name:'Marée & Azur'},{track_name:'Phare',artist_name:'Marée'}])
});
test('Versions accélérées et ralenties, repères proportionnels jusque dans les mots',async()=>{
  for(const [suffix,duration] of [['1.25x',160],['(x1,25)',160],[' - Version accélérée',160],
    ['[Night Core]',160],[' - Sped Up Version',160],['speed up + reverb',160],['(super slowed + reverb)',250],
    ['(0.8×)',250],[' - Ralentie',250],['(daycore)',250]]){
    const a=catalogue(),found=await a.run({title:'Marée - Phare '+suffix,duration});
    assert.deepEqual(a.calls,[{track_name:'Phare',artist_name:'Marée'}],suffix);
    assert.ok(found.scaled&&!found.trusted&&!found.ambiguous,suffix);
    assert.equal(found.cues[0].t,10*(duration/200));
    assert.equal(found.wordCues[0][1].t,11*(duration/200))
  }
});
test('Vitesse incompatible, effets de spatialisation et extrait court ne créent pas de repères',async()=>{
  for(const [suffix,duration] of [['(1.25x)',125],['(slowed)',160],['(sped up)',240],['(8D audio)',160],
    ['(reverb)',160],['(Nightcore)',68]]){
    const a=catalogue(),result=await a.run({title:'Marée - Phare '+suffix,duration},{manual:true});
    assert.ok(result.ambiguous&&!result.scaled&&!result.trusted,suffix);
    assert.deepEqual(result.cues,[])
  }
});
test('Maria sans artiste exige un choix même pour une seule fiche de même durée',async()=>{
  const a=catalogue(()=>[{...single,trackName:'Maria',artistName:'Interprète A',duration:68}]);
  for(const title of ['Maria','Unknown Artist - Maria','Maria - Artiste inconnu']){
    const result=await a.run({title,duration:68,fileName:title+'.mp3'});
    assert.ok(result.ambiguous);assert.equal(result.choices.length,1)
  }
  assert.deepEqual(a.calls,[{q:'Maria'}])
});
test('Maria 68 s, plusieurs interprètes visibles malgré les rééditions, aucun temps emprunté à la chanson de 248 s',async()=>{
  const copies=Array.from({length:8},(_,id)=>({...single,id,trackName:'Maria',artistName:'Justin Bieber',duration:248}));
  const a=catalogue(q=>q.q?copies:[{...single,id:12,trackName:'Maria',artistName:'Interprète B',duration:186},
    {...single,id:13,trackName:'Maria Maria',artistName:'Autre artiste',duration:68}]);
  const result=await a.run({title:'Maria',artist:'Justin Bieber',duration:68},{manual:true,unknownArtist:true});
  assert.deepEqual(a.calls,[{q:'Maria'},{track_name:'Maria'}]);
  assert.ok(result.ambiguous);assert.deepEqual(result.choices.map(c=>c.artist),['Justin Bieber','Interprète B']);
  assert.ok(result.choices.every(c=>!c.cues.length&&!c.trusted&&!c.scaled))
});
test('Les homonymes ne sont pas masqués par le premier résultat même à durée égale',async()=>{
  const a=catalogue(q=>q.q?[{...single,trackName:'Maria',artistName:'Interprète A',duration:68}]:
    [{...single,id:2,trackName:'Maria',artistName:'Interprète B',duration:240}]);
  const result=await a.run({title:'Maria',duration:68},{manual:true});
  assert.ok(result.ambiguous);
  assert.deepEqual(result.choices.map(c=>c.artist),['Interprète A','Interprète B'])
});
test('Le tiret ambigu reste à confirmer et les recherches de secours sont bornées et distinctes',async()=>{
  const a=catalogue(q=>q.q==='Marée Phare'?[single]:[]);
  const result=await a.run({title:'Marée-Phare',duration:200},{manual:true});
  assert.ok(result.ambiguous);assert.equal(result.id,1);
  const b=catalogue(()=>[]);
  assert.equal(await b.run({title:'Marée (海) - Phare (燈塔)',duration:200},{manual:true}),null);
  assert.equal(new Set(b.calls.map(c=>JSON.stringify(c))).size,b.calls.length);
  assert.ok(b.calls.length<=5)
});
