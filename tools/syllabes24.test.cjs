'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const root=path.join(__dirname,'..'),src=fs.readFileSync(path.join(root,'studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);
  return src.slice(first,last)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('function sungTokens','function lyricLanguage'),
  part('function parseStamp(','function trackRecord('),
  part('const karaokeWord =','function karaokeColor('),
  part('const vocalExampleCues=','async function singingProject(')
].join('\n');
const {parseLyrics,karaokeReach,vocalExampleCues}=Function(core+'\nreturn {parseLyrics,karaokeReach,vocalExampleCues}')();
const near=(x,ref,eps=1e-5)=>assert.ok(Number.isFinite(x) && Math.abs(x-ref)<eps,x+' ~ '+ref);
const c={measureText:s=>({width:s.length})};
const reach=(row,words,t)=>karaokeReach(c,row,words,{n:0},t);
test('LRC · syllabes inégales, apostrophe, ponctuation, refrain et décalage global',()=>{
  const p=parseLyrics('[offset:+250]\n[00:04.25][00:14.25]<00:04.25>L’<00:04.75>é<00:06.25>toile, <00:07.25>ici !<00:08.25>',20);
  assert.deepEqual(p.cues.map(c=>[c.t,c.e,c.text]),[[4,8,'L’étoile, ici !'],[14,18,'L’étoile, ici !']]);
  for(let i=0;i<2;i++){
    const row=p.cues[i].text,words=p.wordCues[i],d=i*10;
    assert.deepEqual(words.map(w=>[w.text,w.t,w.e,w.estimated]),[['L’étoile',4+d,7+d,false],['ici',7+d,8+d,false]]);
    near(reach(row,words,4.5+d),2);
    near(reach(row,words,5.25+d),2.5);
    near(reach(row,words,6+d),3);
    near(reach(row,words,7.5+d),12.5)
  }
});
test('VTT · classes et accents, deux rangées, largeur proportionnelle, correction de vitesse',()=>{
  const p=parseLyrics('WEBVTT\n\n00:01.000 --> 00:05.000\n<c.a>Rê</c><00:03.250>ve <00:04.000>en<00:04.250>core',8);
  const words=p.wordCues[0].map(w=>({...w,t:w.t*2+1,e:w.e*2+1})),cursor={n:0};
  const ctx={measureText:s=>({width:s.replaceAll('e','eee').length})};
  near(karaokeReach(ctx,'Rêve',words,cursor,9.5),6);
  near(karaokeReach(ctx,'encore',words,cursor,9.5),4);
  assert.equal(cursor.n,2);
  near(karaokeReach(ctx,'Rêve',words,{n:0},7.5),2)
});
test('LRC · marqueurs inversés rejetés sans toucher à la ligne suivante',()=>{
  const p=parseLyrics('[00:01.00]Lo<00:02.30>cus <00:01.60>iste\n[00:04.00]Plus <00:05.00>loin',6);
  assert.equal(p.cues[0].estimated,true);
  assert.equal(p.wordCues[0],null);
  assert.deepEqual(p.wordCues[1].map(w=>[w.text,w.t,w.e]),[['Plus',4,5],['loin',5,6]])
});
// These are editorial cues on the actual recordings, not a test of speech recognition.
// Check each consonant/vowel pickup against the sound energy recorded in the WAV.
for(const [file,markers] of Object.entries(vocalExampleCues))test('Locus iste · syllabes importées et attaques de '+file,t=>{
  const wav=fs.readFileSync(path.join(process.env.HIME_CHANT_DIR || path.join(root,'exemples/chant'),file));
  const rate=wav.readUInt32LE(24),start=wav.indexOf('data')+8;
  assert.equal(wav.readUInt16LE(22),1);assert.equal(wav.readUInt16LE(34),16);
  const length=(wav.length-start)/(rate*2);near(length,8);
  function rms(at){
    const from=Math.round(at*rate),n=Math.round(.020*rate);
    let sum=0;
    for(let i=0;i<n;i++)sum+=wav.readInt16LE(start+2*(from+i))**2;
    return Math.sqrt(sum/n)
  }
  const p=parseLyrics(markers,length),row=p.cues[0].text,words=p.wordCues[0];
  assert.equal(row,'Locus iste');assert.deepEqual(words.map(w=>w.text),['Locus','iste']);
  for(const [i,w] of words.entries()){
    assert.equal(w.estimated,false);assert.equal(w.syllables.length,1);
    const at=w.t+w.syllables[0].at*(w.e-w.t);
    const window=i?4.85:2.46;
    let onset=0,best=-Infinity;
    for(let k=0;k<200;k++){
      const time=window+k/1000,diff=rms(time)-rms(time-.020);
      if(diff>best){best=diff;onset=time}
    }
    t.diagnostic(w.text+' · syllabe à '+at.toFixed(3)+' s, remontée RMS à '+onset.toFixed(3)+' s');
    near(at,onset,.030);
    near(reach(row,words,at),i?8:2);
    near(reach(row,words,(at+w.e)/2),i?9:4)
  }
});
