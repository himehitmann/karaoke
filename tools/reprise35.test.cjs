'use strict';
// Regression from a saved 2:59 project. The song and all its words are
// synthetic, with the same shape as LRCLIB's word-synced JSON response.
const fs=require("node:fs"),path=require("node:path"),test=require("node:test"),assert=require("node:assert/strict");
const read=file=>fs.readFileSync(path.join(__dirname,"..",file),"utf8"),src=read("studio.js");
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+a.length);
  assert(i>=0&&j>i,a);return src.slice(i,j)
}
const lib=[
  read("lyricsfile.js"),part("const clamp = (v,","const uid ="),part("function timeLabel(","function prettySize("),
  part("function parseStamp(","function trackRecord("),part("const karaokeWord =","function karaokeReach("),
  part("function himeUnreliableLyrics(","function combineVocalCues("),part("function himeRepairTranscript(","function queueProjectLyrics("),
  part("function statusFor(","function refreshLyrics("),part("const songVariant =","function storeText("),
  part("const himeDetection =","function himeBindDetection("),part("async function alignTrack(","function localCursor(")
].join("\n;\n");
function catalog(){
  const data=["version: '1.0'","metadata:","  duration_ms: 179062","  language: en","lines:"],lrc=[];
  for(let i=0;i<47;i++){
    const ms=14940+3400*i,ws=Array.from({length:i<11?10:9},(_,j)=>"word"+i+"x"+j);
    const line=ws.join(" "),stamp=new Date(ms).toISOString().slice(14,22);
    lrc.push("["+stamp+"]"+line);
    data.push("- text: "+line,"  start_ms: "+ms,"  end_ms: "+(ms+2700),"  words:");
    ws.forEach((w,k)=>data.push("  - text: '"+w+" '","    start_ms: "+(ms+k*230)));
  }
  return {id:40987531,trackName:"ADDICTED",artistName:"JISOO",albumName:"ADDICTED - Single",duration:179,
    syncedLyrics:lrc.join("\n"),lyricsfile:data.join("\n"),hasWordSync:true}
}
function track(){
  const cues=Array.from({length:14},(_,i)=>({t:i*8,text:"(믿는 소리) ".repeat(9).trim()}));
  return {id:"a",fileId:"audio",fileName:"JISOO (지수) Addicted.mp3",title:"JISOO (지수) Addicted",artist:"",
    lyrics:cues.map(c=>c.text).join("\n"),duration:179.062,cues,cueKind:"transcribed",cueMode:"auto",lang:"auto",
    speechWords:{words:["noise"]},onlineTried:true,wordCues:[[{text:"noise"}]]}
}
function studio(tr,online=true,enabled=true,record=catalog()){
  const requests=[];
  const fetch=async(url,params)=>{
    requests.push({url,params});return {status:200,ok:true,json:async()=>[record]}
  };
  const api=Function("tr","fetch","online","enabled",lib+`
    let tapIndex=0,activeSync=null,reads=0,dirtyCount=0;
    const project={tracks:[tr]},syncQueue=new Map(),files=new Map([["audio",new Blob(["stub"])]]),attemptedSpeech=new WeakSet();
    const onlineLyricsReachable=()=>online,onlineLyricsOn=()=>enabled,selected=()=>null,noop=()=>{},refreshLyrics=noop,
      notify=noop,previewFrame=noop,dirty=()=>dirtyCount++,drawMediaList=noop,drawSequence=noop,cancelSync=noop,
      queueLyricSync=t=>syncQueue.set(t.id,1),navigator={onLine:online},deepCopy=structuredClone,alignmentVersion=7,
      pcmFor=async()=>{reads++;throw Error("No sound expected")},nextSync=noop,$=()=>({}),syncMessage=noop;
    return {himeRepairProject,himeRepairTranscript,himeSyncHold,himeDetection,himeDetect,alignTrack,statusFor,syncQueue,
      stats:()=>({reads,dirtyCount,activeSync})}
  `)(tr,fetch,online,enabled);
  return {...api,requests}
}
test("Capture · réouverture, nouvelle recherche unique, 47 lignes et 434 mots sans décoder le son",async()=>{
  const tr=track(),old=tr.lyrics,s=studio(tr);
  s.himeRepairProject();s.himeRepairProject();
  assert.equal(tr.lyrics,"");assert.equal(tr.rejectedTranscript,old);assert.equal(tr.speechWords,undefined);
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(s.himeDetection.has(tr),false);
  assert.equal(s.requests.length,1);
  assert.deepEqual(Object.fromEntries(new URL(s.requests[0].url).searchParams),{track_name:"Addicted",artist_name:"JISOO"});
  assert.equal(s.requests[0].params.body,undefined);
  assert.equal(tr.title,"ADDICTED");assert.equal(tr.artist,"JISOO");assert.equal(tr.cueKind,"online");
  assert.equal(tr.lyricsSource.id,40987531);assert.equal(tr.lyricsSource.language,"en");assert.equal(tr.lang,"auto");
  assert.equal(tr.lyricsSource.words,434);assert.equal(tr.onlineCues.length,47);
  assert.equal(tr.cues[0].t,14.94);assert.equal(tr.cues[0].e,17.64);
  assert.equal(tr.wordCues[0][1].t,15.17);assert.equal(tr.wordCues.flat().length,434);
  assert.ok(s.syncQueue.has(tr.id));await s.alignTrack(tr);
  assert.equal(s.stats().reads,0);assert.equal(s.stats().activeSync,null);assert.equal(s.syncQueue.size,0);
  assert.match(s.statusFor(tr),/47 lignes.*434 repères/);
  assert.equal(tr.rejectedTranscript,old);assert.equal(tr.cueKind,"online");
  await s.alignTrack(tr,true);assert.equal(s.stats().reads,1);assert.equal(tr.wordCues.flat().length,434);
});
test("Reprise · ne rien envoyer hors ligne, si la recherche est désactivée, en pause ou jamais demandée",()=>{
  for(const mode of ["offline","disabled","optout","held","local"]){
    const tr=track(),old=tr.lyrics,s=studio(tr,mode!=="offline",mode!=="disabled");
    if(mode==="optout")tr.autoLyricsOff=true;
    if(mode==="held")s.himeSyncHold.add(tr);
    if(mode==="local")delete tr.onlineTried;
    s.himeRepairProject();s.himeRepairProject();
    assert.equal(s.requests.length,0);assert.equal(s.himeDetection.has(tr),false);assert.equal(s.stats().dirtyCount,1);
    assert.equal(tr.rejectedTranscript,old);assert.equal(tr.cueKind,"noWords");assert.equal(tr.lyrics,"");
    assert.equal(tr.alignVersion,7);assert.equal(tr.speechRetry,false);assert.equal(tr.wordCues,undefined);
  }
});
test("Reprise · conserver intégralement les textes saisis, importés, déjà corrigés et les vrais couplets",()=>{
  for(const changes of [{cueKind:"manual"},{cueKind:"timed"},{cueMode:"manual"},{lyricsSource:{site:"LRCLIB"}},
    {manualCues:[{}]},{manualWords:[[]]},{wordCues:[[{manual:true}]]},{lyrics:"A\nB"},
    {lyrics:"On entend une voix",cues:[{text:"On entend une voix",t:0}]}]){
    const tr=Object.assign(track(),changes),before=structuredClone(tr),s=studio(tr);
    s.himeRepairProject();assert.deepEqual(tr,before);assert.equal(s.stats().dirtyCount,0);assert.equal(s.himeDetection.has(tr),false)
  }
});
test("LRCLIB · horaires supplémentaires invalides, conserver le LRC seul et la langue choisie",async()=>{
  const tr=track();tr.lang="es";const s=studio(tr,true,true,{...catalog(),lyricsfile:"version: '1.0'\nlines: not a list"});
  s.himeRepairProject();await new Promise(resolve=>setImmediate(resolve));
  assert.equal(tr.cues.length,47);assert.equal(tr.wordCues,undefined);assert.equal(tr.lyricsSource.language,undefined);
  assert.equal(tr.lang,"es");assert.equal(tr.cueKind,"online")
});

test("Reprise · quelques mots isolés entre les annotations ne valident pas un ancien texte",()=>{
  const tr=track();
  tr.cues[3].text+=" you";tr.cues[8].text="I see "+tr.cues[8].text;
  tr.lyrics=tr.cues.map(c=>c.text).join("\n");
  const old=tr.lyrics,s=studio(tr,false);
  s.himeRepairProject();
  assert.equal(tr.rejectedTranscript,old);assert.equal(tr.lyrics,"");assert.equal(tr.cueKind,"noWords");
  const other=track();
  other.cues[2].text="On entend une voix au bout de la rue";
  other.cues[6].text="On reste encore un peu pour tout écouter";
  other.lyrics=other.cues.map(c=>c.text).join("\n");
  assert.equal(s.himeRepairTranscript(other),false)
});
