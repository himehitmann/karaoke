'use strict';
// Synthetic Lyricsfile records. No catalog text, network or YAML interpreter.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const source=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const {read}=Function(source("lyricsfile.js")+"\nreturn HimeLyricsfile")();
const studio=source("studio.js");
const section=(first,stop)=>studio.slice(studio.indexOf(first),studio.indexOf(stop,studio.indexOf(first)+1));
const {parseLyrics,wordRow}=Function(section("const clamp =","const uid =")+
  section("const karaokeWord =","const karaokeInterpolations=")+
  section("function parseStamp(","function trackRecord(")+
  section("function wordRowEnd(","function wordBounds(")+
  "\nreturn {parseLyrics,wordRow}")();
const header=`version: '1.0'
metadata:
  title: DEMO
  artist: SAMPLE
  album: DEMO - Single
  duration_ms: 179062
  language: en
  instrumental: false
lines:
`;
const first=`- text: You and me
  start_ms: 14940
  end_ms: 18310
  words:
  - text: 'You '
    start_ms: 14940
  - text: 'and '
    start_ms: 14979
  - text: me
    start_ms: 15000
`;
const second=`- text: 'New day (new day)'
  start_ms: 19260
  end_ms: 21060
  words:
  - text: 'New '
    start_ms: 19260
  - text: 'day '
    start_ms: 19580
  - text: '(new '
    start_ms: 19720
  - text: day)
    start_ms: 20400
`;
const sample=header+first+second+"plain: |-\n  You and me\n  New day (new day)";
const lrc="[00:14.94]You and me\n[00:18.60]\n[00:19.26]New day (new day)";
const {cues}=parseLyrics(lrc,179.062);
const cue=[cues[0]];
test("Horaires absolus très rapprochés, pause LRC et parenthèses sur la même ligne",()=>{
  const before=structuredClone(cues),r=read(sample,cues,179.062);
  assert.deepEqual(cues,before);
  assert.deepEqual(r,{language:"en",ends:[18.31,null,21.06],wordCues:[
    [{text:"You",t:14.94,e:14.979},{text:"and",t:14.979,e:15},{text:"me",t:15,e:18.31}],
    null,[{text:"New",t:19.26,e:19.58},{text:"day",t:19.58,e:19.72},
      {text:"(new",t:19.72,e:20.4},{text:"day)",t:20.4,e:21.06}]]});
  const tr={...r,cues:cues.map((c,i)=>({...c,e:r.ends[i]})),duration:179.062};
  for(const i of [0,2])assert.deepEqual(wordRow(tr,i).map(w=>[w.t,w.e]),r.wordCues[i].map(w=>[w.t,w.e]))
});
test("Respecter les fins explicites et le silence avant le mot ou la phrase suivante",()=>{
  const file=header+first.replace("start_ms: 14940\n  - text","start_ms: 14940\n    end_ms: 14957\n  - text")+"    end_ms: 18001\n";
  const r=read(file,cue,180);
  assert.equal(r.ends[0],18.31);assert.equal(r.wordCues[0][0].e,14.957);assert.equal(r.wordCues[0][2].e,18.001);
  assert.equal(read(file.replace("  end_ms: 18310\n",""),cue,180).ends[0],18.001)
});
test("Contractions réparties sur deux fragments et ponctuation imprimée du LRC",()=>{
  const file=header+`- text: 'Don''t go, I''m here!'
  start_ms: 1000
  end_ms: 4400
  words:
  - text: Don
    start_ms: 1000
  - text: '''t '
    start_ms: 1050
  - text: 'go, '
    start_ms: 1300
  - text: "I'm "
    start_ms: 2400
  - text: here!
    start_ms: 3333
`;
  const c=[{text:"Don’t go, I’m here!",t:1}];
  const r=read(file,c,5);
  assert.deepEqual(r.wordCues[0],[{text:"Don’t",t:1,e:1.3},{text:"go,",t:1.3,e:2.4},
    {text:"I’m",t:2.4,e:3.333},{text:"here!",t:3.333,e:4.4}]);
  assert.equal(wordRow({cues:c,duration:5,...r},0).length,4)
});
test("Indentation, retours Windows, accents, valeurs citées et pliage des scalaires",()=>{
  const file="\uFEFF"+header.replace("DEMO - Single","Mon album\n    en deux lignes").replace("en\n","'FR-fr'\n")+`  - text: 'À la
      mer'
    start_ms: 2000
    end_ms: 2600
    words:
      - text: "\\u00c0 "
        start_ms: 2000
      - text: la
        start_ms: 2150
      - text: mer
        start_ms: 2300
`;
  const r=read(file.replaceAll("\n","\r\n"),[{t:2,text:"À la mer"}],4);
  assert.equal(r.language,"fr");assert.deepEqual(r.wordCues[0].map(w=>w.t),[2,2.15,2.3])
});
test("Ne pas déplacer les horaires d’une pause écrite dans les deux formats",()=>{
  const pause="- text: ''\n  start_ms: 18600\n  words: []\n";
  const r=read(header+first+pause+second,cues,179.062);
  assert.deepEqual(r,read(sample,cues,179.062))
});
test("Les horaires du catalogue restent absolus près d’un arrondi au centième du LRC",()=>{
  const c=[{...cue[0],t:14.943,e:18.308}];
  assert.deepEqual(read(header+first,c,180).wordCues[0].map(w=>[w.t,w.e]),[[14.943,14.979],[14.979,15],[15,18.308]]);
  assert.equal(read(header+first,[{...cue[0],t:14.99}],180),null)
});
test("Si un texte ou un horaire de mot diverge, revenir au LRC seulement pour la ligne concernée",()=>{
  for(const altered of [
    first.replace("You and me","You with me"),first.replace("'and '","'or '"),
    first.replace("14979","14940"),first.replace("14979","14939"),first.replace("14979","14979.5"),
    first.replace("14979","Infinity"),first.replace("14979","-40"),first.replace("14979","1e4"),
    first.replace("14979","14979\n    end_ms: 15001"),first.replace("14979","14979\n    end_ms: 14978"),
    first.replace("14979","14979\n    start_ms: 14980"),first.replace("18310","18999"),
    first.replace("15000","18499"),first.replace("  end_ms: 18310\n",""),
    first.replace(/  - text: me[\s\S]*$/,""),first.replace("'and '","'and me '")
  ]){
    const r=read(header+altered+second,cues,179.062);
    assert.ok(r);assert.equal(r.wordCues[0],null);assert.equal(r.ends[0],null);
    assert.equal(r.wordCues[2][0].t,19.26)
  }
});
test("Rejeter les versions, structures ou ordres douteux au lieu d’attribuer un autre refrain",()=>{
  const file=header+first;
  for(const bad of [null,undefined,{},[],true,"",first,sample,header+second,file+first,
    file.replace("1.0","2.0"),file.replace("false","true"),file.replace("14979","*alias"),
    file.replace("14979","!!int 14979"),file.replace("'You '","!custom You"),
    file.replace("lines:","metadata:\nlines:"),file.replace("14979","14979\n    <<: *copy"),
    file.replace("'and '","'malformed"),file.replace("'and '","[a,b]"),file+"__proto__:\n  polluted: true\n"]){
    assert.equal(read(bad,cue,180),null)
  }
  assert.equal({}.polluted,undefined);
  assert.equal(read(file,cue,17),null);assert.equal(read(file,cue,NaN),null);
  assert.equal(read(file,[null],180),null);
  assert.equal(read(file,[{...cue[0],t:NaN}],180),null);
  assert.equal(read(sample,[cues[2],cues[0]],180),null)
});
test("Le bloc de texte brut ne crée aucune seconde série de mots",()=>{
  const suffix="plain: |-\n  lines:\n  - text: Test\n    start_ms: 99\n    words: []\n";
  const file=header+first;
  assert.deepEqual(read(file+suffix,cue,180),read(file,cue,180))
});
test("Bornes de taille avant interprétation et nombre limité de mots par ligne",()=>{
  const file=header+first;
  for(const suffix of ["plain: |-\n  "+"x".repeat(4097),"\n".repeat(60002),"x".repeat(1000001),
    "  - text: X\n    start_ms: 18309\n".repeat(257)])assert.equal(read(file+suffix,cue,180),null)
});
test("Fiche synthétique de 47 lignes et 434 mots, y compris les six premières attaques en une demi-seconde",()=>{
  let file=header;const data=[];
  for(let n=0;n<47;n++){
    const terms=Array.from({length:n<11?10:9},(_,i)=>"Mot"+(i+1)),ms=500+n*3000;
    data.push({t:ms/1000,text:terms.join(" ")});
    file+="- text: "+terms.join(" ")+"\n  start_ms: "+ms+"\n  end_ms: "+(ms+2300)+"\n  words:\n";
    for(const [i,t] of terms.entries())file+="  - text: '"+t+" '\n    start_ms: "+(ms+i*80)+"\n"
  }
  const r=read(file,data,179.062);
  assert.equal(r.wordCues.flat().length,434);assert.equal(r.ends.length,47);
  assert.deepEqual(r.wordCues[0].slice(0,6).map(w=>w.t),[.5,.58,.66,.74,.82,.9])
});
test("Intégration au studio, repères du morceau complet, d’un ralenti et d’un extrait",()=>{
  const candidate=Function("HimeLyricsfile","parseLyrics",section("function lyricCandidate(","function applyOnlineLyrics(")+
    "\nreturn lyricCandidate")({read},parseLyrics);
  const item={duration:179.062,trackName:"DEMO",artistName:"EXEMPLE",syncedLyrics:lrc,lyricsfile:sample};
  const song=candidate({duration:179.062},item,false,false);
  assert.equal(song.language,"en");assert.equal(song.cues.length,2);
  assert.deepEqual(song.wordCues.map(c=>c[0].t),[14.94,19.26]);assert.equal(song.cues[1].e,21.06);
  const slow=candidate({duration:item.duration*1.25},item,true,false);
  assert.equal(slow.scaled,true);
  assert.ok(Math.abs(slow.wordCues[0][1].t-14.979*1.25)<1e-8);
  const clip=candidate({duration:9},item,false,false,18.75);
  assert.equal(clip.excerpt,true);assert.equal(clip.cues.length,1);
  assert.ok(Math.abs(clip.wordCues[0][0].t-.51)<1e-8);
  assert.ok(Math.abs(clip.cues[0].e-2.31)<1e-8);
  const fallback=candidate({duration:item.duration},{...item,lyricsfile:"??"},false,false);
  assert.equal(fallback.wordCues,undefined);assert.deepEqual(fallback.lines,song.lines)
});
