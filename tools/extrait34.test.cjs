'use strict';
// Exercise the original sequence mapper, mixer and live recorder. Browser codecs
// and file pickers are replaced with deterministic, in-memory test doubles.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const src=fs.readFileSync(path.join(__dirname,"..","studio.js"),"utf8");
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0&&last>first,a+" to "+b);
  return src.slice(first,last)
}
const core=[
  part("const clamp =","const uid ="),part("function dimensions(","function cueIndex("),
  part("function deepCopy(","function makeWavDemo("),part("function playbackFileId(","function assetURL("),
  part("function motionOf(","function cleanMotion("),part("function motionWindow(","// The picture to draw"),
  part("let exportPlan =","function recordingType("),part("function himeStamp(","function himeClipCredits(")
].join("\n");
const noop=()=>{},tick=()=>new Promise(resolve=>setImmediate(resolve));
function fixture(){
  const target={title:"Récital",id:"v",duration:120,fileId:"film",voice:{fileId:"voice"},
    clips:[{name:"film.mp4",id:"film",kind:"video",start:20,end:40},{id:"missing",kind:"video"}],
    cues:[{t:0,e:4,text:"Avant"},{t:12,e:14,text:"Ici"},{t:14,e:17,text:"Suite"},{t:17,e:20,text:"Après"}]};
  const other={title:"Autre",id:"other",fileId:"absent",duration:90};
  const project={title:"Programme",tracks:[other,target],settings:{playbackSpeed:1.25,format:"wide",
    container:"webm",quality:"max",resolution:1080,fps:30,lyricsOn:true,transition:"fade",fade:2}};
  const files=new Map([["film",{type:"video/mp4",size:128}],["voice",{}]]);
  const range={trackId:"v",start:13,end:15.5,original:true,format:"tall",title:"Mon extrait",clean:true};
  const controls={},$=id=>controls[id]??={value:"",options:[],showModal(){this.open=true}};
  const env={project,files,$,activeSync:null,syncQueue:new Map(),syncTimer:0,
    himeHasEdit:tr=>tr.clipsOn!==false&&tr.clips?.length,
    himePlan:()=>[{t:0,duration:12,clip:1},{t:12,duration:5,clip:0},{t:17,duration:100,clip:1}],
    himeTranslation:(tr,i,key)=>key==="translation"?"Ligne "+i:"",
    safeName:String,prettySize:n=>n+" octets",timeLabel:n=>n+" s",notify:noop};
  function api(code,names,deps={}){
    const vars={...env,...deps};
    return Function(...Object.keys(vars),core+"\n"+code+"\nreturn {"+names+"};")(...Object.values(vars))
  }
  return {api,project,files,range,target,other,$,env}
}
test("L’extrait utilise une horloge relative et conserve les temps, le film et la voix d’origine",()=>{
  const {api,project,target,range,files}=fixture(),before=structuredClone(project);
  const a=api("","himeExportSequence,atTime,playbackFileId,motionClock");
  const seq=a.himeExportSequence(range,project.settings,true),p=seq.parts[0];
  assert.deepEqual([seq.duration,seq.outputDuration,seq.parts.length,p.start,p.end,p.fade],[2.5,2,1,-13,2.5,0]);
  assert.equal(a.atTime(.5,seq).prev,null);assert.equal(p.track.duration,120);
  assert.equal(p.track.motionBg.id,"film");assert.equal(p.track.clipsOn,false);
  assert.equal(a.motionClock(p.track.motionBg,{duration:120},.5-p.start,120),13.5);
  assert.equal(a.motionClock(p.track.motionBg,{duration:119.98},119.99,120),119.979);
  assert.equal(a.playbackFileId(p.track),"voice");files.delete("voice");assert.equal(a.playbackFileId(p.track),"film");
  p.track.cues[1].text="Hors projet";assert.deepEqual(project,before);
  target.motionBg=target.clips[0];delete target.clips;
  assert.equal(a.himeExportSequence(range).parts[0].track.motionBg.id,"film")
});
test("Refuser une plage invalide au lieu de basculer sur la playlist",()=>{
  const {api,range,target}=fixture(),{himeExportSequence}=api("","himeExportSequence");
  for(const bad of [{trackId:"supprimé"},{start:-1},{end:13},{end:Infinity},{end:128},{start:NaN}]){
    assert.equal(himeExportSequence({...range,...bad}),null)
  }
  delete target.clips;assert.equal(himeExportSequence(range),null);
  const seq=himeExportSequence(null);assert.equal(seq.duration,208);assert.equal(seq.parts[1].fade,2)
});
test("Sous-titres décalés et coupés aux deux bords, langue supplémentaire incluse",()=>{
  const {api,range}=fixture(),{himeExportSequence,himeSrt}=api("","himeExportSequence,himeSrt");
  const text=himeSrt(himeExportSequence(range),"all").replaceAll("\r","");
  assert.equal(text,"1\n00:00:00,000 --> 00:00:00,800\nIci\nLigne 1\n\n2\n00:00:00,800 --> 00:00:02,000\nSuite\nLigne 2\n")
});
test("Seuls les plans utilisés dans la plage sont exigés",()=>{
  const {api,range}=fixture(),a=api("","himeExportSequence,himeExportVisuals");
  for(const original of [true,false]){
    const seq=a.himeExportSequence({...range,original});
    assert.deepEqual(a.himeExportVisuals(seq.parts[0],seq).map(m=>m.id),["film"])
  }
  const whole=a.himeExportSequence(null);assert.equal(a.himeExportVisuals(whole.parts[1],whole).length,2)
});
test("Pas de mélange ni de fuite du son à l’extérieur du clip, même au ralenti et en accéléré",async()=>{
  const {api,range,files,project}=fixture();
  const data=new Float32Array(2*48000);data.fill(-1);data.fill(.25,24000,72000);
  const mixer=api(part("function mixer(seq)","async function waitForEncoder("),"himeExportSequence,mixer",{
    decodeBlob:async file=>{
      assert.equal(file,files.get("voice"));
      return {numberOfChannels:1,length:data.length,getChannelData:()=>data}
    }
  });
  for(const playbackSpeed of [1,.8,1.25]){
    const seq=mixer.himeExportSequence({...range,start:.5,end:1.5},{...project.settings,playbackSpeed});
    const mix=mixer.mixer(seq);
    for(const start of [0,Math.round(seq.outputDuration*48000)-180]){
      const audio=await mix(start,180);
      assert.ok(audio.every(v=>Math.abs(v-.25)<.00001))
    }
  }
});
test("Décodage des deux médias prêt avant le démarrage de l’enregistrement temps réel",async()=>{
  const {api,range}=fixture();
  const events=[],stream={getAudioTracks:()=>[],getTracks:()=>[],addTrack:noop};
  const node=()=>({gain:{},connect:noop,disconnect:noop});
  const ctx={currentTime:0,createGain:node,createMediaElementSource:node,resume:noop,close:async()=>{},
    createMediaStreamDestination:()=>({stream,disconnect:noop})};
  class Audio extends EventTarget{
    constructor(){super();this.paused=true;this.readyState=4;this.base=0}
    set currentTime(t){events.push(["seek",t]);this.base=t;this.seeking=true;this.readyState=1;
      queueMicrotask(()=>{this.seeking=false;this.readyState=4;events.push(["ready",t]);this.dispatchEvent(new Event("seeked"))})}
    get currentTime(){return this.base+(this.paused?0:ctx.currentTime*this.playbackRate)}
    async play(){events.push(["play",this.currentTime]);this.paused=false}
    load(){}pause(){this.paused=true}removeAttribute(){}
  }
  class MediaRecorder{
    start(){events.push(["record"]);this.state="recording"}
    stop(){this.state="inactive";this.onstop()}
  }
  const a=api(part("class AudioTransport","let previewCtx,")+"\n"+part("async function renderRealtime(","async function makeSink("),
    "himeExportSequence,renderRealtime",{
    document:{createElement:()=>({captureStream:()=>stream})},MediaRecorder,Audio,
    assetURL:id=>id,aborted:noop,getImage:noop,
    syncMotion:async(t,seq)=>events.push(["video",t-seq.parts[0].start]),
    renderFrame:(c,t,seq)=>events.push(["draw",t-seq.parts[0].start]),
    setTimeout:(fn,delay)=>delay>1000?setTimeout(fn,delay):queueMicrotask(()=>{ctx.currentTime+=delay/1000;fn()})
  });
  const seq=a.himeExportSequence(range),controller=new AbortController();
  await a.renderRealtime(seq,{}, {fps:30,width:108,height:192}, {},controller.signal,noop,ctx);
  const record=events.findIndex(e=>e[0]==="record");
  for(const name of ["video","ready","draw"]){
    const index=events.findIndex(e=>e[0]===name);
    assert.ok(index>=0&&index<record);assert.equal(events[index][1],13)
  }
  assert.deepEqual(events.filter(e=>e[0]==="seek"),[["seek",13]]);
  assert.ok(ctx.currentTime>=2&&ctx.currentTime<2.04)
});
test("Annulation instantanée de la préparation du son",async()=>{
  const {api}=fixture();
  const a=api(part("function himePrimeAudio(","async function makeSink("),"himePrimeAudio");
  const audio=new EventTarget(),abort=new AbortController();audio.readyState=0;
  const waiting=a.himePrimeAudio(audio,13,abort.signal);abort.abort();await assert.rejects(waiting,{name:"AbortError"})
});
test("Un gros fichier ou un titre très long préfère le rendu en temps réel",async()=>{
  const {api,range,files,target,project}=fixture();
  const supported={isConfigSupported:async()=>({supported:true})};
  const a=api(part("function validSize(","async function probeExport("),"himeExportSequence,chooseEncoder",{
    recordingType:()=>"video/mp4",window:{VideoEncoder:supported,AudioEncoder:supported,VideoFrame:true,AudioData:true},
    VideoEncoder:supported,AudioEncoder:supported
  });
  const mode=async()=> (await a.chooseEncoder({...project.settings,container:"mp4"},a.himeExportSequence(range))).mode;
  assert.equal(await mode(),"fast");files.get("film").size=256*1024*1024;
  assert.equal(await mode(),"record");files.get("film").size=512;target.duration=1250;
  assert.equal(await mode(),"record")
});
test("Rendu accéléré, image et audio au début demandé et horodatages du fichier à zéro",async()=>{
  const {api,range}=fixture(),audio=[],video=[],positions=[],frames=[];
  class Muxer {
    constructor(opts){assert.equal(opts.duration,2)}
    addVideo(chunk){video.push(chunk)}
    addAudio(chunk){audio.push(chunk)}
    drain(){}finalize(){}
  }
  class Encoder{constructor({output}){this.encode=output}configure(){}flush(){}close(){}}
  class Data{constructor(opts){Object.assign(this,opts)}close(){}}
  const a=api(part("async function renderFast(","async function renderRealtime("),"himeExportSequence,renderFast",{
    document:{createElement:()=>({})},HimeMP4:{Muxer},VideoEncoder:Encoder,AudioEncoder:Encoder,
    VideoFrame:class extends Data{constructor(_,opts){super(opts)}},AudioData:Data,
    mixer:seq=>(first,count)=>[first*seq.speed/48000-seq.parts[0].start,count],
    syncMotion:(t,seq)=>positions.push(t-seq.parts[0].start),renderFrame:(_,t,seq)=>frames.push(t-seq.parts[0].start),
    aborted:noop,prepareAssets:noop,waitForEncoder:noop,tick:noop
  });
  const seq=a.himeExportSequence(range);
  await a.renderFast(seq,{}, {width:108,height:192,fps:24},{},{},noop);
  assert.equal(video.length,48);assert.equal(video[0].timestamp,0);assert.equal(audio[0].timestamp,0);
  assert.deepEqual(frames,positions);assert.equal(frames[0],13);assert.ok(frames.at(-1)<15.5);
  assert.deepEqual(audio.map(a=>a.data),[[13,48000],[14.25,48000]])
});

for(const disk of [false,true])test("Export isolé, partage après relecture et retour au projet complet · "+(disk?"disque":"téléchargement"),async()=>{
  const {api,range,$,project,other,target,files}=fixture(),before=structuredClone(project);
  const review=new Blob(["mp4"],{type:"video/mp4"}),events=[];
  const controls=[part("function exportSettings()","function validSize("),
    part("async function probeExport()","async function prepareAssets("),
    part("async function startExport()","async function cleanOldExports()"),
    part("function himeCreditsRange(","function himeRefreshCredits(")].join("\n");
  const a=api(controls,"openExport,startExport,probeExport,himeCreditsSequence",{
    lineup:api("","makeTimeline").makeTimeline(),exporting:false,importing:false,himePending:false,
    himeDetection:new Map([[other,true]]),himeTranslationDrafts:new Map([[other,{job:true}]]),
    HimeShorts:{settings:(s,r)=>{if(r.clean)s.layout="film";return s}},
    HimePublish:{reset(){events.push("reset")},ready(info){events.push(info)}},
    chooseEncoder:async s=>({bitrate:1800000,container:s.container,mode:"fast",width:108,height:192,fps:30}),
    stopPlay:noop,resetReview:noop,window:{showSaveFilePicker:()=>({})},usesRhythm:()=>false,prepareAssets:noop,
    studioTypefaceReady:Promise.resolve(),makeSink:async picker=>({finish:async()=>picker?{review,saved:true,name:"choisi.mp4"}:{blob:review}}),
    motionEntry:m=>{events.push(m.id);return {ready:true}},motionReady:noop,pauseMotion:noop,
    renderFast:async seq=>events.push(seq.outputDuration),releaseDownload:noop,dirty:()=>events.push("dirty"),
    motionExact:false,rebuildTimeline:noop,updateUI:noop,reviewObjectURL:null,URL:{createObjectURL:()=>"blob:test"},
    checkSavedVideo:async()=>{await tick();events.push("review")}
  });
  a.openExport(range);await tick();
  assert.equal($("startExport").disabled,false);
  assert.equal($("container").value,"mp4");assert.equal($("exportFormat").value,"tall");
  assert.match($("exportSummary").textContent,/Extrait.*00:13.*00:15.*2 s/);
  assert.equal(a.himeCreditsSequence().parts.length,1);
  if(disk)$("destination").value="disk";
  await a.startExport();
  assert.deepEqual(events.slice(0,4),["reset","film",2,"review"]);
  const info=events[4];assert.equal(info.file,review);assert.equal(info.title,range.title);
  assert.deepEqual(info.range,range);assert.equal(info.settings.layout,"film");
  assert.equal(info.filename,disk?"choisi.mp4":"Mon extrait - 00-13.mp4");
  assert.equal(info.seq.parts.length,1);assert.notEqual(info.seq.parts[0].track,target);
  assert.deepEqual(project,before);assert.equal($("videoDownload").hidden,disk);
  $("exportDialog").open=false;assert.equal(a.himeCreditsSequence().parts.length,2);
  a.openExport();await tick();
  assert.equal($("exportFormat").value,"wide");assert.equal($("container").value,"webm");
  assert.ok($("startExport").disabled);assert.match($("exportSummary").textContent,/Programme.*2 morceaux/);
  files.delete("film");a.openExport(range);await tick();
  assert.match($("exportInfo").textContent,/Réassocie les vidéos/)
});
test("Un extrait réutilise la superposition du titre et la vérifie seulement si elle est visible",()=>{
  const {api,range,target}=fixture(),a=api("","himeExportSequence,himeExportVisuals");
  target.particleVideo={id:"poussiere",opacity:55};
  for(const original of [true,false]){
    const seq=a.himeExportSequence({...range,original},undefined,true);
    assert.deepEqual(a.himeExportVisuals(seq.parts[0],seq).map(m=>m.id),["film","poussiere"]);
    seq.parts[0].track.particleVideo.opacity=0;
    assert.deepEqual(a.himeExportVisuals(seq.parts[0],seq).map(m=>m.id),["film"]);
    assert.equal(target.particleVideo.opacity,55)
  }
  const whole=a.himeExportSequence(null);
  assert.deepEqual(a.himeExportVisuals(whole.parts[1],whole).map(m=>m.id),["film","missing","poussiere"])
});
