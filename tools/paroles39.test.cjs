'use strict';
// Local fixtures only. Keep real container decoding separate from song search.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),source=fs.readFileSync(path.join(root,'studio.js'),'utf8');
const part=(first,last)=>source.slice(source.indexOf(first),source.indexOf(last,source.indexOf(first)+1));
const core=[
  part('const clamp = (v,','const uid ='),part('function parseStamp(','function trackRecord('),
  part('const karaokeWord =','function karaokeReach('),part('const songVariant =','async function lookupOnlineLyrics(')
].join('\n');
function catalogue(rows=[]){
  const calls=[];
  const request=async(url,params)=>{
    assert.equal(params.body,undefined);
    calls.push(Object.fromEntries(new URL(url).searchParams));
    return {ok:true,status:200,json:async()=>typeof rows==='function'?rows(calls.at(-1)):rows}
  };
  return {...Function('fetch','setTimeout','onlineLyricsReachable',core+
    '\nreturn {audioTags,songQuery,findOnlineLyrics,lyricCandidate}')(request,fn=>queueMicrotask(fn),()=>true),calls}
}
const item={id:1,trackName:'Phare',artistName:'Marée',albumName:'Sable',duration:179,
  syncedLyrics:'[00:04]La mer gronde\n[00:12]Le phare éclaire'};
const tr={title:'Phare',artist:'Marée',duration:179};
test('Métadonnées de prises chantées · M4A, FLAC, Opus et Vorbis, sans transmettre le son ni l’album',async t=>{
  if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('FFmpeg indisponible');
  const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hime-tags-'));
  t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
  for(const [format,codec] of [['m4a','aac'],['flac','flac'],['opus','libopus'],['ogg','libvorbis']]){
    const target=path.join(dir,'01.'+format);
    const encoded=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-i',path.join(root,'exemples','chant','soprano.wav'),
      '-c:a',codec,'-metadata','title=Phare','-metadata','artist=Marée','-metadata','album=Sable',target]);
    if(encoded.status && /unknown encoder/i.test(String(encoded.stderr))){t.diagnostic('Codec absent · '+codec);continue}
    assert.equal(encoded.status,0,String(encoded.stderr));
    const a=catalogue([{...item,duration:8,syncedLyrics:'[00:01]Ligne fictive'}]);
    const file=new Blob([fs.readFileSync(target)]);
    const tags=await a.audioTags(file);
    assert.deepEqual(tags,{title:'Phare',artist:'Marée',album:'Sable'},format);
    const track={title:'01',artist:'',duration:8,fileName:'01.'+format};
    const found=await a.findOnlineLyrics(track,a.songQuery(track,tags),new AbortController().signal);
    assert.equal(found.id,1);assert.deepEqual(a.calls,[{track_name:'Phare',artist_name:'Marée'}])
  }
});
test('Métadonnées · ignorer les données musicales et les conteneurs incomplets',async()=>{
  const {audioTags}=catalogue();
  for(const bytes of ['fLaC\x84\xff\xff\xffTITLE=Inexact','OggSgarbageOpusTags','\0\0\0\x18ftypisom','\0\0\0\x08ftyp\0\0\0\x01moov']){
    assert.deepEqual(await audioTags(new Blob([Buffer.from(bytes,'latin1')])),{})
  }
  const header=Buffer.from('\0\0\0\x08ftyp\0\0\0\0mdat','latin1');
  let reads=0;
  const magic={size:2**30,slice(from,to){reads+=to-from;return new Blob([header.subarray(from,to)])}};
  assert.deepEqual(await audioTags(magic),{});assert.ok(reads<=256)
});
test('Extrait coupé au milieu de deux phrases · ne garder que les mots effectivement présents',()=>{
  const {lyricCandidate}=catalogue();
  const song={...item,syncedLyrics:'[00:10]<00:10>Avant <00:11>le <00:11.5>début !<00:12>\n[00:13]<00:13>Après <00:13.6>le <00:14>refrain<00:15>'};
  const cut=lyricCandidate({duration:2.7},song,false,false,11.1);
  assert.deepEqual(cut.lines,['le début !','Après le']);
  assert.ok(cut.excerpt&&!cut.trusted);
  assert.deepEqual(cut.wordCues.map(r=>r.map(w=>w.text)),[['le','début'],['Après','le']]);
  assert.equal(cut.cues[0].t,0);assert.equal(cut.cues[1].e,2.7);
  for(const row of cut.wordCues)for(const w of row)assert.ok(w.t>=0&&w.t<w.e&&w.e<=2.7);
  const silence=lyricCandidate({duration:.75},song,false,false,12.1);
  assert.equal(silence,null)
});
test('Extrait · un mot déjà commencé reste visible, sans inventer une tenue de 15 secondes',()=>{
  const {lyricCandidate}=catalogue();
  const song={...item,syncedLyrics:'[00:10]<00:10>Une <00:11>note<00:13>\n[00:19]<00:19>Deux <00:20>mots\n[00:39]Plus tard'};
  const cut=lyricCandidate({duration:.65},song,false,false,11.5);
  assert.deepEqual(cut.lines,['note']);assert.equal(cut.wordCues[0][0].t,0);
  assert.equal(lyricCandidate({duration:2},song,false,false,35),null)
});
test('Catalogue · les génériques, annonces et boucles de bruit ne sont pas des paroles',async()=>{
  const bad=[{...item,id:2,syncedLyrics:'[00:00]'+ '(믿는 소리) '.repeat(18)},
    {...item,id:3,syncedLyrics:'[00:00]Instrumental\n[00:02]♪'}];
  const a=catalogue(bad);
  assert.equal(await a.findOnlineLyrics(tr,a.songQuery(tr)),null);
  const b=catalogue([...bad,{...item,syncedLyrics:'[00:00]Marée — Phare Lyric\n'+item.syncedLyrics}]);
  const result=await b.findOnlineLyrics(tr,b.songQuery(tr));
  assert.deepEqual(result.lines,['La mer gronde','Le phare éclaire']);assert.equal(result.cues[0].t,4);
  assert.equal(result.ambiguous,false);
  const c=catalogue([{...item,syncedLyrics:'',plainLyrics:'Phare Lyrics\nOh oh oh oh oh oh oh oh\nLa nuit approchait'}]);
  assert.deepEqual((await c.findOnlineLyrics(tr,c.songQuery(tr))).lines,['Oh oh oh oh oh oh oh oh','La nuit approchait'])
});
test('Catalogue · le sixième résultat contradictoire reste visible même sans repères',async()=>{
  const same=Array.from({length:6},(_,i)=>({...item,id:10+i}));
  const conflict={...item,id:33,syncedLyrics:'',plainLyrics:'Un texte complètement différent'};
  const a=catalogue([...same,conflict]),found=await a.findOnlineLyrics(tr,a.songQuery(tr));
  assert.ok(found.ambiguous);assert.ok(found.choices.some(c=>c.id===33));assert.ok(found.choices.length<=5);
  const b=catalogue([...same,{...conflict,plainLyrics:'La mer gronde,\nLe phare éclaire !'}]);
  assert.equal((await b.findOnlineLyrics(tr,b.songQuery(tr))).ambiguous,false)
});
test('Catalogue · une fiche vide ne bloque pas la recherche, un vrai texte reste disponible sans les faux repères',async()=>{
  const broken={...item,id:95,syncedLyrics:'[00:00]Instrumental'};
  const a=catalogue(q=>q.artist_name?[broken]:[item]);
  const found=await a.findOnlineLyrics(tr,a.songQuery(tr));
  assert.equal(found.id,1);assert.equal(a.calls.length,2);
  const b=catalogue([{...broken,plainLyrics:'Le ciel\nAu dessus de nous'}]);
  const plain=await b.findOnlineLyrics(tr,b.songQuery(tr));
  assert.deepEqual(plain.lines,['Le ciel','Au dessus de nous']);assert.deepEqual(plain.cues,[]);
  assert.equal(plain.trusted,false)
});
test('Catalogue sans identifiants · même chanson et même durée, textes contradictoires',async()=>{
  const a=catalogue([{...item,id:undefined},{...item,id:undefined,syncedLyrics:'[00:01]Autre chanson'}]);
  const found=await a.findOnlineLyrics(tr,a.songQuery(tr));
  assert.equal(found.ambiguous,true);assert.equal(found.choices.length,2)
});
