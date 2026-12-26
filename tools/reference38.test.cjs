'use strict';
const test=require("node:test"),assert=require("node:assert/strict");
const src=require("node:fs").readFileSync(process.env.HIME_STUDIO||require("node:path").join(__dirname,"..","studio.js"),"utf8");
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+a.length);
  assert(i>=0&&j>i,a);return src.slice(i,j)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('const defaults =','const himeExample ='),
  part('function neededIds(','function storageLabel('),
  part('function normalize(p)','function downloadBlob('),
  part('async function readProject(','// Positions use playlist time'),
  part('function voiceWavHeader(','async function encodeCleanWav('),
  part('function referenceItems()','const narratorSource='),
  part('$("refChoice").onchange=','$("refFind").onclick='),
  part('$("removeRef").onclick=','function voiceCheck('),
  part('function voiceSurvey(', "$('refFromTrack').onclick="),
  part('function sameVoice(','function voiceAborted(')
].join('\n');
const rate=44100;
const noop=()=>{};
function editor(){
  const nodes={},$=id=>nodes[id]??={
    value:"",replaceChildren(...args){this.options=args;this.value=args[0]?.value||""},
    pause:noop,setAttribute:noop,scrollIntoView:noop,focus:noop,getAttribute:noop,removeAttribute:noop
  };
  const Option=class{constructor(text,value){this.text=text;this.value=value}};
  const project={tracks:[{id:"track",voice:{mode:"clone",referenceId:"b",fileId:"render"}}],images:[],
    settings:{lastReference:"a",voiceRefs:[{id:"a",name:"Autre"},{id:"b",name:"Prise",sourceId:"mix",isolated:true,start:1,end:3}]}};
  const files=new Map(),dirtyBlobs=new Set(),urls=new Map(),singerProfiles=[],voicePitches=new WeakMap(),keepRef={};
  let serial=0;
  const deps={$ ,Option,project,files,dirtyBlobs,urls,singerProfiles,voicePitches,localVoiceTakes:new WeakMap(),keepRef,refGuide:{},
    window:{addEventListener:noop},syncVoiceButtons:noop,stopVoiceAudition:noop,editVoiceSettings:noop,
    cleanVisualSettings:noop,himeStyleDefaults:noop,particleKinds:[],particleColors:{},themes:{},
    cleanMotion:noop,himeClips:()=>[],himeEditState:noop,himeCutMode:noop,validMotionPoints:noop,
    dropMotion:noop,imageCache:new Map(),dirty:noop,assetURL:id=>'blob:'+id,uid:()=>'edited-'+(++serial),
    refImportId:0,referenceBusy:false,voicePreviewCache:{settings:{referenceId:"b"}},safeName:s=>s,
    async decodeBlob(blob,sampleRate){
      assert.equal(sampleRate,rate);
      const pcm=new Int16Array(await blob.arrayBuffer(),44);
      const samples=Float32Array.from(pcm,v=>v/32768);
      return {duration:pcm.length/rate,length:pcm.length,sampleRate:rate,numberOfChannels:1,getChannelData:()=>samples}
    }};
  const api=Function(...Object.keys(deps),core+
    '\nreturn {refreshReferences,activeReference,referenceSlice,trimEdge,sampleWav,projectBlob,readProject,sameVoice,draft:()=>trimDraft,cache:()=>voicePreviewCache,takes:()=>localVoiceTakes}')(...Object.values(deps));
  const wav=(hz,duration)=>api.sampleWav(Float32Array.from({length:rate*duration},(_,i)=>.2*Math.sin(2*Math.PI*i*hz/rate)),rate);
  files.set("a",wav(160,1));files.set("b",wav(430,2));files.set("mix",wav(110,4));files.set("render",wav(215,1));
  dirtyBlobs.add("b");singerProfiles.push({ref:files.get("b")});voicePitches.set(files.get("b"),430);
  api.refreshReferences("b");
  return {...api,...deps,wav}
}
test("Redécouper restitue le WAV isolé. Le garder ne réencode rien, même après comparaison et retrait de la source",async()=>{
  const {$,files,draft,referenceSlice,keepRef,activeReference}=editor();
  const retained=files.get("b");
  await $("refEdit").onclick();
  const solo=referenceSlice(draft()).samples;
  assert.equal(solo.length,rate*2);assert.equal(draft().clean.active,true);
  await $("refIsolate").onclick();
  assert.notEqual(referenceSlice(draft()).samples[45],solo[45]);
  await $("refIsolate").onclick();assert.equal(referenceSlice(draft()).samples,solo);
  $("refTrimSave").onclick();assert.equal(activeReference().id,"b");assert.equal(files.get("b"),retained);
  await $("refEdit").onclick();keepRef.checked=false;$("refTrimSave").onclick();
  assert.equal(activeReference().isolated,true);assert.equal(activeReference().sourceId,null);
  assert.equal(files.get("b"),retained);assert(!files.has("mix"))
});
test("La redécoupe suit la bonne voix sur plusieurs modifications et après sauvegarde, sans conserver les anciens WAV",async()=>{
  const app=editor(),{$,files,project,dirtyBlobs,voicePitches,singerProfiles,cache}=app;
  const old=files.get("b"),track=project.tracks[0];
  for(const end of [2.4,2.1]){
    await $("refEdit").onclick();app.trimEdge("end",end);$("refTrimSave").onclick();
    app.refreshReferences(track.voice.referenceId);
    assert.equal(app.activeReference().end,end);assert.equal(app.activeReference().name,"Prise")
  }
  assert.equal(cache(),null);assert(!voicePitches.has(old));assert.equal(singerProfiles.length,0);
  assert.notEqual(app.takes(),app.localVoiceTakes);
  assert(!dirtyBlobs.has("b"));assert(!dirtyBlobs.has("edited-1"));assert(files.has("mix"));
  const {p,blobs}=await app.readProject(app.projectBlob());
  assert.deepEqual([...blobs.keys()].sort(),["a","edited-2","mix","render"]);
  Object.assign(project,p);app.refreshReferences(project.tracks[0].voice.referenceId);
  const current=app.activeReference();
  assert.equal(current.id,"edited-2");assert.deepEqual(current.replaces,["b"]);
  assert.equal(project.tracks[0].voice.referenceId,"b");
  assert(!app.sameVoice(track.voice,{...track.voice,referenceId:current.id}))
});
test("Un extrait seul garde ses 18 secondes et son empreinte en rouvrant la découpe",async()=>{
  const {$,files,activeReference,wav,draft}=editor();
  Object.assign(activeReference(),{sourceId:null,start:7,end:25});
  const retained=wav(180,18);files.set("b",retained);
  await $("refEdit").onclick();assert.equal(draft().start,0);assert.equal(draft().end,18);
  $("refTrimSave").onclick();assert.equal(files.get("b"),retained);assert.equal(activeReference().id,"b")
});
test("Une référence absente ou supprimée ne désigne jamais une autre voix, mais le choix manuel reste possible",()=>{
  const {$,activeReference,refreshReferences,project,files}=editor();
  const choice=$("refChoice");
  for(const missing of ["old-id",""]){
    refreshReferences(missing);assert.equal(activeReference(),undefined);
    assert.equal(choice.disabled,false);assert.equal(choice.value,"")
  }
  refreshReferences("b");$("removeRef").onclick();assert(!files.has("b"));
  assert.equal(activeReference(),undefined);assert.equal(choice.disabled,false);
  choice.value="a";choice.onchange();assert.equal(activeReference().id,"a");assert.equal(project.settings.lastReference,"a");
  files.delete("a");refreshReferences("a");assert.equal(choice.disabled,true);assert.equal(activeReference(),undefined)
});
