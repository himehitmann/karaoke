'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0&&b>a,first);return src.slice(a,b)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('function cueIndex(','function trackRecord('),
  part('function smoothStep(','const discLabels ='),
  part('const lyricLead =','function karaokePaint('),
  part('const fxStopWords =','function fxCapsuleRow('),
  part('const himeFiller =','function himeMoveWords('),
  part('function sungTokens(','let speechWorker,'),
  part('// Lines the decoder','function syncMessage('),
  part('function snapLineOnsets(','// Isolated lead vocal')
].join('\n');
const {snapLineOnsets,fitSungPhrases,lyricWindow,karaokeReach,fxState}=Function(core+
  '\nreturn {snapLineOnsets,fitSungPhrases,lyricWindow,karaokeReach,fxState}')();
const rate=16000;
function audio(duration,spans){
  const pcm=new Float32Array(Math.round(duration*rate));
  for(const [a,b,gain=.12,hz=220] of spans)
    for(let i=Math.round(a*rate);i<Math.round(b*rate);i++)pcm[i]+=gain*Math.sin(i*hz*2*Math.PI/rate);
  return pcm
}
const near=(a,b,tol=.03)=>assert.ok(Number.isFinite(a)&&Math.abs(b-a)<=tol,a+' ≈ '+b);
function song(...rows){
  return {duration:5,cueMode:'auto',cueKind:'recognized',
    cues:rows.map(([text,t,e])=>({text,t,e})),wordCues:rows.map(([text,t,e])=>[{text,t,e}])}
}

// Exercise the production orchestration without downloading a classifier.
// The PCM, transcript times and acoustic line times are deliberately separate.
const align=Function('tr','speech','vocal','transcript','activity',core+
  part('async function alignTrack(','function localCursor(')+`
  let activeSync=null,syncWorkerURL='acoustic-worker.js';
  const noop=()=>{},project={tracks:[tr],lightSync:!!activity},files=new Map([[tr.fileId,{}]]);
  const syncQueue=new Map(),isolatedVocals=new WeakMap(),attemptedSpeech=new WeakSet(),alignmentVersion=7;
  const refreshLyrics=noop,nextSync=noop,previewFrame=noop,drawMediaList=noop,notify=noop,$=()=>({}),dirty=noop,syncMessage=noop;
  const pcmFor=async()=>({pcm:speech.filter((_,k)=>k%2===0),speech}),isolateVocal16k=async()=>vocal;
  const recognizeWords=async()=>transcript;
  class Worker{
    postMessage({id}){this.onmessage({data:{...activity,id,type:'result'}})}
    terminate(){}
  }
  return alignTrack(tr)`);
function draft(lyrics=''){
  return {fileId:'chant',id:'s',duration:5,lyrics,cues:[],cueKind:'draft',cueMode:'auto',lang:'fr',onlineTried:true}
}
test('Transcription libre · deux attaques tardives sur une musique continue',async()=>{
  const tr=draft(),spans=[[.3,.7],[1.5,2.1]];
  const voice=audio(5,spans),music=audio(5,[...spans,[0,5,.035,110]]);
  await align(tr,music,voice,[['Soleil',.37,.7],['Lune',1.72,2.1]]);
  assert.equal(tr.cueKind,'transcribed',tr.speechError);
  for(const [i,[start,end]] of spans.entries()){
    near(tr.cues[i].t,start);
    near(tr.wordCues[i][0].t,start);
    near(tr.wordCues[i][0].e,end);
    assert.equal(fxState(tr,start+.04).i,i)
  }
  assert.equal(fxState(tr,1.1),null)
});
test('Mode léger · la basse ne prolonge ni le texte ni le surlignage au-delà du chant estimé',async()=>{
  const tr=draft('Soleil\nLune'),music=audio(5,[[.3,.7],[2.5,2.9],[0,4.7,.035,110]]);
  await align(tr,music,null,null,{method:'activity',confidence:'medium',times:[.3,2.5],ends:[.7,2.9]});
  assert.equal(tr.cueKind,'estimated',tr.speechError);
  for(const [i,end] of [.7,2.9].entries()){
    assert.ok(tr.cues[i].e<=end+.121);
    assert.ok(tr.wordCues[i][0].e<=tr.cues[i].e);
    assert.equal(fxState(tr,end+.5),null)
  }
});
test('Reprise · un chevauchement du décodeur ne cache pas la respiration entre deux phrases',()=>{
  const tr=song(['Soleil',.2,1.68],['Lune',1.68,2.1]);
  const voice=audio(5,[[.2,.6],[1.5,2.1]]);
  snapLineOnsets(tr,voice);
  fitSungPhrases(tr,voice);
  near(tr.cues[0].e,.6,.07);
  near(tr.wordCues[0][0].e,.6);
  near(tr.cues[1].t,1.5);
  near(tr.wordCues[1][0].t,1.5);
  assert.ok(lyricWindow(tr,1,{karaokeOn:true}).until<1);
  assert.equal(fxState(tr,1),null);
  assert.equal(fxState(tr,1.51).i,1)
});
test('Reprise · un repère fourni, une note continue et une courte coupure restent en place',()=>{
  for(const lock of ['manual','timed','mot','syllabe','guide','tenue','coupure']){
    const tr=song(['Soleil',.2,1.68],['Lune',1.68,2.1]);
    if(lock==='manual'||lock==='timed')tr.cueKind=lock;
    if(lock==='mot')tr.wordCues[0][0].manual=true;
    if(lock==='syllabe')tr.wordCues[1][0].syllables=[{chars:2,at:.35}];
    const before=structuredClone(tr),end=lock==='tenue'?1.5:lock==='coupure'?1.42:.6;
    snapLineOnsets(tr,audio(5,[[.2,end],[1.5,2.1]]),lock==='guide'?before.cues:null);
    assert.deepEqual(tr,before,lock)
  }
});
test('Aperçu · les effets reprennent les corrections de fin et de départ du karaoké',()=>{
  const tr=song(['Soleil Lune',.2,2.1]);
  const row=tr.wordCues[0]=[{text:'soleil',t:.2,e:1.6},{text:'lune',t:1.6,e:2.1}];
  const initial=fxState(tr,1).words;
  assert.equal(initial[0].e,1.6);
  row[0].e=.6;row[1].t=1.5;
  assert.equal(fxState(tr,1),null,"le blanc mesuré ne doit pas montrer le mot suivant");
  const updated=fxState(tr,1.5).words;
  near(updated[0].e,.6);near(updated[1].t,1.5);
  const c={measureText:text=>({width:text.length})};
  const edge=t=>karaokeReach(c,tr.cues[0].text,row,{n:0},t);
  assert.equal(edge(.65),edge(1.45));
  assert.ok(edge(1.55)>edge(1.45));
  assert.equal(fxState(tr,.6).words,updated)
});
