'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
const part=(first,last)=>src.slice(src.indexOf(first),src.indexOf(last,src.indexOf(first)+1));
const lib=[
  part('const clamp = (v,','const uid ='),
  part('function sungTokens(','function lyricLanguage('),
  part('function matchSpokenLines(','function transcribedLines('),
  part('function compareSungLyrics(','function himeLoudPart(')
].join('\n');
const {compare,measure,plain}=Function(lib+
  '\nreturn {compare:compareSungLyrics,measure:measuredLyrics,plain:measuredPlainLyrics}')();
const lines=[
  'La montagne bleue domine les vallées',
  'Nous suivons les nuages au passage des jours',
  'Les étoiles dessinent une île sur la rivière',
  'La forêt scintille sous la lumière du matin',
  'Une fenêtre ouverte donne au jardin',
  'Une brise légère traverse les arbres',
  'Dehors le vent pousse les roseaux',
  'Les voiliers prennent la mer au petit jour'
];
const take=(rows,shift=0)=>({track:'La montagne',artist:'Les Brumes',duration:248,
  lines:rows,cues:[],original:()=>({cues:rows.map((text,i)=>({text,t:50+shift+i*4}))}),
  retime:start=>start});
const words=(rows,shift=1)=>rows.flatMap((line,i)=>line.split(' ').map((word,k)=>
  [word,shift+4*i+k*.35,shift+4*i+k*.35+.3]));
test('Un enregistrement réédité et transcrit deux fois ne concurrence pas son propre extrait',()=>{
  const a=take(lines),b=take(lines.map(l=>l.replace('traverse','frôle').replace('au jardin','aux jardins')),.5);
  const text=words(lines.slice(0,4)),hits=[];
  assert.equal(compare(text,[a,b],hits).index,0);
  assert.equal(hits.length,4);
  assert.equal(measure(a,68,hits),49);
  for(const other of [{...b,artist:'Autre interprète'},{...b,track:'Autre titre'},
    {...b,wrongVersion:true},take(lines,14),{...b,duration:271}]){
    assert.equal(compare(text,[a,other]),null)
  }
});
test('Les lignes horodatées restent la référence si le texte brut est découpé autrement',()=>{
  const base={...take(lines),lines:['Intro',lines.join(' ')]},hits=[];
  assert.equal(compare(words(lines.slice(3,6)),[base],hits).line,3);
  assert.deepEqual(hits,[{line:3,time:1},{line:4,time:5},{line:5,time:9}]);
  assert.equal(measure(base,68,hits),61)
});
test('Un refrain isolé reste ambigu mais son couplet voisin départage les occurrences',()=>{
  const rows=[lines[1],lines[2],lines[3],lines[4],lines[5],lines[1],lines[2]];
  const base=take(rows),hits=[];
  assert.equal(compare(words(rows.slice(5)),[base]),null);
  assert.equal(compare(words(rows.slice(3)),[base],hits).line,3);
  assert.deepEqual(hits.map(c=>c.line),[3,4,5,6]);
  assert.equal(measure(base,68,hits),61)
});
test('Un départ légèrement incertain ne supprime pas la première phrase de la vidéo',()=>{
  const base=take(lines,-49.35);
  const at=deltas=>deltas.map((lag,line)=>({time:base.original().cues[line].t-lag,line}));
  const cut=measure(base,68,at([.47,.69,1.32,1.46,.45,1.44,.34,.41]));
  assert.ok(cut>0 && cut<=base.original().cues[0].t);
  assert.equal(measure(base,68,at([.3,1.8,4,6,9])),null)
});
test('Texte sans repères, seuls les mots du passage entendu entrent dans la vidéo',()=>{
  const base={artist:'Les Brumes',track:'La montagne',lines,duration:248,cues:[]};
  const excerpt=['dessinent une île sur la rivière',lines[3],'Une fenêtre ouverte'];
  const result=plain(base,68,words(excerpt,4));
  assert.deepEqual(result.lines,excerpt);
  assert.deepEqual(result.cues.map(c=>c.t),[4,8,12]);
  assert.equal(result.wordCues[0][0].text,'dessinent');
  assert.ok(result.cues.at(-1).e<14);
  assert.equal(base.cues.length,0);
  assert.equal(plain(base,68,words([lines[1]])),null);
  assert.equal(plain(base,68,words([lines[1],lines[6]])),null);
  assert.equal(plain({...base,wrongVersion:true},68,words(excerpt)),null)
});

// Optional real catalogue replay. The API response stays outside the repo.
// HIME_MARIA_JSON points to LRCLIB /api/search?track_name=Maria&artist_name=Justin+Bieber
if(process.env.HIME_MARIA_JSON)test('Catalogue réel · extrait de 68 s, plusieurs éditions et durée invalide de 4 s',async()=>{
  const rows=JSON.parse(fs.readFileSync(process.env.HIME_MARIA_JSON,'utf8'));
  const api=Function('fetch','setTimeout','onlineLyricsReachable',lib+
    part('function parseStamp(','function trackRecord(')+
    part('const karaokeWord =','function karaokeReach(')+
    part('const songVariant =','async function lookupOnlineLyrics(')+
    '\nreturn {songQuery,findOnlineLyrics}')(async()=>({ok:true,status:200,json:async()=>rows}),f=>queueMicrotask(f),()=>true);
  const tr={title:'Justin Bieber - Maria (Lyrics)',fileName:'Justin Bieber - Maria (Lyrics).wav',duration:68,artist:''};
  const {choices}=await api.findOnlineLyrics(tr,{...api.songQuery(tr),manual:true});
  assert.ok(choices.length && choices.every(c=>c.duration>68));
  const source=choices[0].original().cues;
  for(const start of [0,5,45,110,172]){
    // Simulate timed words from the actual catalogue; this is not an ASR benchmark.
    const sample=source.filter(c=>c.t>=start && c.t<start+24).flatMap(c=>
      c.text.split(' ').map((w,k)=>[w,c.t-start+k*.06,c.t-start+k*.06+.05])).sort((a,b)=>a[1]-b[1]);
    const hits=[],match=compare(sample,choices,hits);
    assert.ok(match && match.count>=10);
    const cut=measure(choices[match.index],68,hits);
    assert.deepEqual(cut.lines,source.filter(c=>c.t>=start && c.t<start+68).map(c=>c.text))
  }
});
