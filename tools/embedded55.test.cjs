'use strict';
// Local fixtures only. No song or lyric is submitted to a search service.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {spawnSync}=require('node:child_process');
const root=path.join(__dirname,'..'),src=fs.readFileSync(path.join(root,'studio.js'),'utf8');
const section=(a,b)=>src.slice(src.indexOf(a),src.indexOf(b,src.indexOf(a)+1));
const {audioTags,embeddedLyricChoice}=Function(
  section('function parseStamp(','function trackRecord(')+
  section('const karaokeWord =','function karaokeReach(')+
  section('function cleanSongTitle(','// Accept bilingual names')+
  section('function lyricCandidate(','function applyOnlineLyrics(')+
  'return {audioTags,embeddedLyricChoice}')();
const track={duration:8},choose=tags=>embeddedLyricChoice(track,tags);
const bytes=(...items)=>Buffer.concat(items.map(item=>Buffer.isBuffer(item)?item:Buffer.from(item)));
const word=n=>{const b=Buffer.alloc(4);b.writeUInt32BE(n);return b};
const sync=n=>Buffer.from([n>>21&127,n>>14&127,n>>7&127,n&127]);
const frame=(name,payload,v=4)=>bytes(name,v===4?sync(payload.length):word(payload.length),[0,0],payload);
const id3=(v,...frames)=>{
  const body=bytes(...frames);return new Blob(['ID3',Buffer.from([v,0,0]),sync(body.length),body])
};
const uslt=(lyric,v=4)=>frame('USLT',bytes([3],'fra','chant',[0],lyric),v);
const sylt=(events,format=2)=>frame('SYLT',bytes([3],'fra',[format,1,0],
  ...events.map(([text,time])=>bytes(text,[0],word(time)))));
test('USLT après les trois tags du morceau · texte seul, repères améliorés et TXXX',async()=>{
  const lyric='Une mer\r\nDes étoiles';
  const tags=await audioTags(id3(4,frame('TIT2',bytes([3],'Écume')),frame('TPE1',bytes([3],'Marie')),
    frame('TALB',bytes([3],'Bleu')),uslt(lyric)));
  assert.equal(tags.title,'Écume');assert.equal(tags.artist,'Marie');assert.equal(tags.album,'Bleu');
  const choice=choose(tags);assert.deepEqual(choice.lines,['Une mer','Des étoiles']);
  assert.deepEqual(choice.cues,[]);assert.equal(choice.trusted,false);assert.equal(choice.site,'Fichier');
  assert.equal(choice.id,'USLT');assert.equal(choice.embedded,true);
  const timed='[00:00.32]<00:00.32>Une <00:01.24>mer\n[00:03.50]Des étoiles';
  const syncTag=frame('TXXX',bytes([3],'LYRICS',[0],timed));
  for(const order of [[uslt(lyric),syncTag],[syncTag,uslt(lyric)]]){
    const c=choose(await audioTags(id3(4,...order)));
    assert.ok(c.trusted);assert.equal(c.cues[1].t,3.5);
    assert.deepEqual(c.wordCues[0].map(w=>w.t),[.32,1.24])
  }
});
test('ID3v2.3 · BOM big-endian, caractères accentués et pochette de 5 Mio ignorée',async()=>{
  const be=text=>Buffer.from(text,'utf16le').swap16();
  const raw=id3(3,frame('APIC',Buffer.alloc(5*1024*1024),3),
    frame('USLT',bytes([1],'fra',be('\uFEFFdescription\0Océan\nÀ demain\0')),3));
  let spent=0;
  const file={size:raw.size,slice(start,end){spent+=end-start;return raw.slice(start,end)}};
  assert.deepEqual(choose(await audioTags(file)).lines,['Océan','À demain']);
  assert.ok(spent<256,'la couverture n’est pas lue');
});
test('SYLT · priorité aux vrais repères en millisecondes et aux syllabes, avec deux lignes et une pause',async()=>{
  const syncTag=sylt([['Bon',300],['jour',700],[' toi',1100],['',1800],['\nÀ',3450],[' de',4010],['main',6100]]);
  const choice=choose(await audioTags(id3(4,uslt('Paroles brutes'),syncTag)));
  assert.equal(choice.id,'SYLT');assert.ok(choice.trusted);
  assert.deepEqual(choice.lines,['Bonjour toi','À demain']);
  assert.equal(choice.cues[0].e,1.8);
  assert.deepEqual(choice.wordCues.map(row=>row.map(w=>w.t)),[[.3,1.1],[3.45,4.01]]);
  assert.equal(choice.wordCues[0][0].syllables[0].chars,3);
  const end=choice.wordCues[1][1];
  assert.equal(end.e,8);assert.ok(Math.abs(end.t+end.syllables[0].at*(end.e-end.t)-6.1)<1e-8);
  assert.deepEqual(choose(await audioTags(id3(4,sylt([['Une ligne',900],['Une autre',4300]])))).lines,
    ['Une ligne','Une autre'])
});
test('Unité MPEG, SYLT tronqué, repères hors morceau ou incomplets · aucun calage inventé',async()=>{
  for(const bad of [sylt([['Fin',500]],1),sylt([['A',200],['B',100]]),frame('SYLT',bytes([3],'fra',[2,1,0],'Fin',[0,0,9]))]){
    const tags=await audioTags(id3(4,bad,uslt('Paroles préservées')));
    assert.equal(tags.lyricsTag,'USLT');assert.equal(choose(tags).trusted,false)
  }
  for(const raw of ['[00:03]Une\n[00:09]Deux','[00:01]Une\nDeux','[00:01]Une\n[00:01]Deux']){
    const c=choose(await audioTags(id3(4,uslt(raw))));
    assert.deepEqual(c.lines,['Une','Deux']);assert.deepEqual(c.cues,[]);assert.equal(c.trusted,false)
  }
  assert.equal(choose({}),null);
  assert.equal(choose({lyrics:'[00:01]'.repeat(5000)+'Non'}),null);
  assert.equal(choose({lyrics:'Instrumental'}),null)
});
test('Conteneurs réels · MP3, M4A, FLAC, Opus et Vorbis avec paroles multilignes',async t=>{
  if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('FFmpeg indisponible');
    const dir=fs.mkdtempSync(path.join(require('node:os').tmpdir(),'hime-embedded-'));
    t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));
    for(const [format,codec] of [['mp3','libmp3lame'],['m4a','aac'],['flac','flac'],['opus','libopus'],['ogg','libvorbis']]){
      const target=path.join(dir,'extrait.'+format);
      const lyric='[00:00.15]Un été\n[00:00.80]À la plage';
      const encoded=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-i',path.join(root,'exemples','chant','soprano.wav'),
        '-t','1','-c:a',codec,'-metadata','title=Écume','-metadata','artist=Marie','-metadata','album=Bleu','-metadata','lyrics='+lyric,target]);
      if(encoded.status && /unknown encoder/i.test(String(encoded.stderr))){t.diagnostic('Codec absent · '+codec);continue}
      assert.equal(encoded.status,0,String(encoded.stderr));
      const tags=await audioTags(new Blob([fs.readFileSync(target)]));
      assert.equal(tags.title,'Écume',format);assert.equal(tags.lyrics,lyric,format);
      const c=embeddedLyricChoice({duration:1},tags);
      assert.ok(c.trusted,format);assert.deepEqual(c.cues.map(cue=>cue.t),[.15,.8]);
      assert.deepEqual(c.lines,['Un été','À la plage'])
    }
});
