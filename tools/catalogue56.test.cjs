'use strict';
// Catalogue regression tests with synthetic words. No requests leave Node.
const fs=require('node:fs'),path=require('node:path');
const test=require('node:test'),assert=require('node:assert/strict');
const source=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
const part=(first,last)=>source.slice(source.indexOf(first),source.indexOf(last,source.indexOf(first)+1));
const lib=[
  part('const clamp = (v,','const uid ='),part('function parseStamp(','function trackRecord('),
  part('const karaokeWord =','function karaokeReach('),part('const songVariant =','async function lookupOnlineLyrics(')
].join('\n');
const title='Justin Bieber - Maria (Lyrics)';
const song={id:1,trackName:'Maria',artistName:'Justin Bieber',duration:248,
  syncedLyrics:'[00:02.30]Le ciel devient bleu\n[00:48.50]Les étoiles brillent\n[01:12]Le phare au loin\n[04:03.95]La mer se calme'};
function catalogue(rows){
  const calls=[];
  const request=async(url,params)=>{
    assert.equal(params.body,undefined);
    calls.push(Object.fromEntries(new URL(url).searchParams));
    return {ok:true,status:200,json:async()=>typeof rows==='function'?rows(calls.length):rows}
  };
  const api=Function('fetch','setTimeout','onlineLyricsReachable',lib+
    '\nreturn {songQuery,findOnlineLyrics}')(request,fn=>queueMicrotask(fn),()=>true);
  return {calls,run(duration,manual=true,album=''){
    const track={title,fileName:title+'.mp3',duration};
    return api.findOnlineLyrics(track,{...api.songQuery(track,{album}),manual})
  }}
}
test('Maria 1:08 · rejeter les copies de 4, 219, 220 et 229 secondes du même LRC de 4:03,95',async()=>{
  const bad=[4,219,220,229].map(duration=>({...song,id:duration,duration,albumName:'Believe'}));
  for(const manual of [true,false]){
    const result=await catalogue([...bad,song]).run(68,manual,'Believe');
    assert.equal(result.ambiguous,true);
    assert.deepEqual(result.choices.map(c=>c.id),[song.id]);
    assert.equal(result.duration,248);
    assert.deepEqual(result.cues,[]);
    const excerpt=result.retime(45);
    assert.deepEqual(excerpt.cues.map(c=>c.t),[3.5,27]);
    assert.equal(await catalogue(bad).run(68,manual),null)
  }
});
test('Une durée locale identique à la mauvaise fiche ne valide pas ses horaires tronqués',async()=>{
  const broken={...song,duration:4};
  const real={...song,id:2,duration:4,syncedLyrics:'[00:00.25]Phrase courte\n[00:03.80]'};
  const a=catalogue(n=>n===1?[broken]:[real]);
  const result=await a.run(4);
  assert.equal(a.calls.length,2);
  assert.equal(result.id,real.id);
  assert.equal(result.trusted,true);
  assert.deepEqual(result.lines,['Phrase courte'])
});
test('Durées courtes · filtrer le texte disproportionné et conserver les vraies phrases brèves',async()=>{
  const short={...song,duration:4,syncedLyrics:null,plainLyrics:'Le ciel devient bleu'};
  assert.equal(await catalogue([short]).run(68),null);
  assert.equal(await catalogue([{...short,plainLyrics:'Un mot\n'.repeat(80)}]).run(4),null);
  assert.equal(await catalogue([{...short,plainLyrics:'Une longue chanson '.repeat(30)}]).run(4),null);
  assert.deepEqual((await catalogue([short]).run(4)).lines,[short.plainLyrics])
});
test('Fiches sans durée · conserver leur texte incertain sans évincer la source complète',async()=>{
  const undated={...song,id:2,duration:null};
  const alone=await catalogue([undated]).run(68);
  assert.equal(alone.ambiguous,true);assert.equal(alone.trusted,false);
  const found=await catalogue([undated,song]).run(68);
  assert.deepEqual(found.choices.map(c=>c.id),[song.id])
});
test('Rééditions · regrouper les horloges équivalentes mais conserver les décalages et les paroles différentes',async()=>{
  const copies=Array.from({length:8},(_,k)=>({...song,id:k+10,albumName:'Album '+k,
    syncedLyrics:song.syncedLyrics.replace('02.30','02.3'+k)}));
  const shifted={...song,id:2,syncedLyrics:song.syncedLyrics.replace('02.30','12.30')};
  const other={...song,id:3,syncedLyrics:song.syncedLyrics.replace('Le ciel devient bleu','Autres paroles')};
  const result=await catalogue([song,...copies,shifted,other]).run(248);
  assert.equal(result.ambiguous,true);
  assert.deepEqual(result.choices.map(c=>c.id),[song.id,shifted.id,other.id])
});
test('Extrait · un même LRC sur des compilations de durées différentes ne compte pas comme un concurrent',async()=>{
  const rows=[248,263,385,422].map(duration=>({...song,id:duration,duration}));
  const found=await catalogue(rows).run(68);
  assert.deepEqual(found.choices.map(c=>c.id),[248]);
  assert.deepEqual(found.original().cues.map(c=>c.t),[2.3,48.5,72,243.95])
});
test('Respecter le décalage LRC et la marge de fin pour les horaires de la source',async()=>{
  const offset={...song,syncedLyrics:'[offset:4000]\n[00:05]Le soleil\n[04:10.90]La mer'};
  assert.deepEqual((await catalogue([offset]).run(248)).cues.map(c=>c.t),[1,246.9]);
  const rounded={...song,syncedLyrics:'[00:01]Le soleil\n[04:09.10]'};
  assert.equal((await catalogue([rounded]).run(248)).trusted,true)
});
