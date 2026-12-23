'use strict';
// Run with node --test tools/audio37.test.cjs. No files or services needed.
const assert=require("node:assert/strict"),test=require("node:test");
const fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const source=read("studio.js"),shorts=read("shorts.js");
const H=Function(read("spatial.js")+"\nreturn HimeSpatial")();
const section=(first,last,text=source)=>{
  const i=text.indexOf(first),j=text.indexOf(last,i+first.length);
  assert(i>=0&&j>i,first);return text.slice(i,j)
};
const noop=()=>{},rate=48000,room=H.settings({spatialMode:"room",spatialDepth:100}),
  orbit=H.settings({spatialMode:"orbit",spatialDepth:100,spatialPeriod:4});
function code(snippet,names,extra={}){
  const env={HimeSpatial:H,clamp:(v,a,b)=>Math.max(a,Math.min(v,b)),...extra};
  return Function(...Object.keys(env),snippet+"\nreturn {"+names+"}")(...Object.values(env))
}
function sequence(speed=1,offset=0,duration=3){
  const track={id:"song",fileId:0,duration:duration+offset};
  return {speed,duration,outputDuration:duration/speed,excerpt:!!offset,parts:[{
    track,start:-offset,end:duration,index:0,fade:0
  }]}
}
function mixer(left,right){
  return code(section("function mixer(seq)","async function waitForEncoder("),"mixer",{
    files:new Map([[0,{numberOfChannels:right?2:1,length:left.length,getChannelData:i=>i?right:left}]]),
    playbackFileId:t=>t.fileId,decodeBlob:async x=>x
  }).mixer
}
const near=(a,b,tol=1e-6)=>assert(Math.abs(a-b)<tol,a+" vs "+b);
test("Projet · réglages bornés et son strictement inchangé par défaut ou à profondeur nulle",async()=>{
  assert.deepEqual(H.settings(),{spatialMode:"off",spatialDepth:75,spatialPeriod:12});
  assert.deepEqual(H.settings({spatialMode:"8d!",spatialDepth:-5,spatialPeriod:2}),
    {spatialMode:"off",spatialDepth:0,spatialPeriod:4});
  assert.deepEqual(H.settings({spatialMode:"room",spatialDepth:180,spatialPeriod:Infinity}),room);
  const x=Float32Array.of(.1,-.9,.35,1),y=Float32Array.of(.2,.8,-1,.22);
  for(const spatial of [undefined,H.settings(),{...orbit,spatialDepth:0}]){
    const seq={...sequence(),spatial};
    assert.equal(H.offline(seq,spatial,rate),null);
    const original=await mixer(x,y)(seq)(0,x.length);
    assert.deepEqual(original,Float32Array.from([...x,...y]))
  }
});
test("Scène 3D · élargir un fichier mono sans déplacer les attaques",async()=>{
  const x=new Float32Array(4000);x[11]=1;
  const samples=await mixer(x)({...sequence(),spatial:room})(0,x.length);
  const l=samples.subarray(0,x.length),r=samples.subarray(x.length);
  assert.equal(l.findIndex(Boolean),11);assert.equal(r.findIndex(Boolean),11);
  near(l[11],.71);near(r[11],.71);
  const left=l.findLastIndex(Boolean),right=r.findLastIndex(Boolean);
  assert.equal(left,11+Math.round(.0103*rate));assert.equal(right,11+Math.round(.0177*rate));
  near(l[left],.15);near(r[right],.15);assert.notDeepEqual(l,r)
});
test("Orbite 8D · droite puis gauche, tour régulier, stéréo bornée et arrière plus éloigné",()=>{
  for(const s of [room,orbit,{...orbit,spatialDepth:65,spatialPeriod:30}]){
    for(let i=0;i<1000;i++){
      const t=i*.03,g=H.gains(s,t);
      for(const k of [0,3])assert(g.slice(k,k+3).reduce((a,v)=>a+Math.abs(v),0)<=1.00001);
      H.gains(s,t+s.spatialPeriod).forEach((value,k)=>near(value,g[k]))
    }
  }
  const front=H.gains(orbit,0),right=H.gains(orbit,1),back=H.gains(orbit,2),left=H.gains(orbit,3);
  near(front[0],front[3]);assert(right[3]>3*right[0]);assert(left[0]>3*left[3]);
  assert(front[0]>back[0]);assert(front[2]<back[2]);near(left[0],right[3]);
  near(H.gains({...orbit,spatialPeriod:16},4)[0],right[0])
});
test("Orbite 8D · continuité exacte des blocs, ralenti et accéléré, aucune fuite de l’extrait précédent",async()=>{
  const x=Float32Array.from({length:rate*3},(_,i)=>.4*Math.sin(i*.17)),
    y=Float32Array.from(x,(_,i)=>.5*Math.cos(i*.11));
  for(const speed of [.85,1,1.25]){
    const seq={...sequence(speed,1.25,1.75),spatial:orbit},n=Math.round(seq.outputDuration*rate);
    const apply=mixer(x,y)(seq);
    const full=await apply(0,n),joined=new Float32Array(2*n);
    const ends=[0,25,130,7031,rate,n];
    for(let k=1;k<ends.length;k++){
      const start=ends[k-1],len=ends[k]-start,b=await apply(start,len);
      joined.set(b.subarray(0,len),start);joined.set(b.subarray(len),n+start)
    }
    assert.deepEqual(full,joined);
    const next=await apply(0,20);
    assert.deepEqual(next.subarray(0,20),full.subarray(0,20));
    assert.deepEqual(next.subarray(20),full.subarray(n,n+20))
  }
});
test("Extrait · même position dans l’orbite que la source, après changement de vitesse",async()=>{
  const seq=sequence(1.25,1.25,1),n=2048;
  near(H.seconds(seq,0),1);near(H.seconds(seq,.5),1.4);
  const stereo=new Float32Array(2*n).fill(.5);
  H.offline(seq,orbit,rate)(stereo,0,n);
  const g=H.gains(orbit,1);
  near(stereo[0],(g[0]+g[1])*.5);near(stereo[n],(g[3]+g[4])*.5);assert(stereo[n]>3*stereo[0])
});
function context(){
  const nodes=[],events=[],gains=[];
  function make(extra={}){
    const node={targets:[],connect(...target){this.targets.push(target)},disconnect(){this.targets=[]},...extra};
    nodes.push(node);return node
  }
  return {currentTime:0,sampleRate:rate,destination:{},nodes,gains,events,
    createGain(){
      const gain={value:1,cancelScheduledValues:t=>events.push([gain,t,"cancel"]),
        setValueAtTime:(v,t)=>events.push([gain,t,v]),linearRampToValueAtTime:(v,t)=>events.push([gain,t,v])};
      gains.push(gain);return make({gain})
    },
    createChannelSplitter:n=>make({split:n}),createChannelMerger:n=>make({join:n}),
    createDelay:()=>make({delayTime:{}}),createMediaElementSource:a=>make({media:a}),
    resume:async()=>{},close:async function(){this.closed=true}
  }
}
function controls(ctx,at){
  return ctx.gains.slice(-6).map(g=>ctx.events.filter(([node,time])=>g===node&&time===at).at(-1)?.[2])
}
test("Web Audio · upmix mono, horloge commune, programmation anticipée, reprise et nettoyage",()=>{
  const ctx=context(),space=H.live(ctx,ctx.destination);
  assert.equal(space.input.channelCount,2);assert.equal(space.input.channelCountMode,"explicit");
  assert.equal(space.input.channelInterpretation,"speakers");
  space.update(1,orbit,true);assert.deepEqual(controls(ctx,0),H.gains(orbit,1));
  assert(ctx.events.at(-1)[1]>=.23);const count=ctx.events.length;
  ctx.currentTime=.02;space.update(1.02,orbit);assert.equal(ctx.events.length,count);
  ctx.currentTime=.2;space.update(1.2,orbit);assert(ctx.events.length>count);
  ctx.currentTime=2;space.update(3,orbit,true);assert.deepEqual(controls(ctx,2),H.gains(orbit,3));
  ctx.currentTime=2.1;space.update(3.1,H.settings(),true);assert.deepEqual(controls(ctx,2.1),[1,0,0,1,0,0]);
  space.dispose();assert(ctx.nodes.every(n=>n.targets.length===0))
});
class Audio{
  constructor(){this.paused=true;this.readyState=4}
  play(){this.paused=false;return Promise.resolve()}
  pause(){this.paused=true}
  load(){}
  removeAttribute(){}
}
const transport=section("class AudioTransport","let previewCtx,");
const helpers={Audio,playbackFileId:t=>t.fileId,assetURL:String,atTime:(t,seq)=>({now:seq.parts[0]})};
test("Lecteur · changement d’effet sans redémarrage, volume d’écoute en aval des deux pistes",()=>{
  const {AudioTransport}=code(transport,"AudioTransport",helpers);
  const ctx=context(),monitor={},seq=sequence();
  const player=new AudioTransport(ctx,monitor,seq,assert.fail);
  player.set(0,true,true);assert(!player.space);
  const slot=player.slots[0],request=slot.request;
  player.setSpace(room);const stage=player.space;
  assert(player.slots.every(s=>s.gain.targets[0][0]===stage.input));
  assert(ctx.nodes.find(n=>n.join).targets[0][0]===monitor);
  player.set(.1,true);player.setSpace(orbit);player.set(.2,true);
  player.setSpace(H.settings());player.set(.3,true);
  assert.equal(player.space,stage);assert.equal(slot.request,request);assert(!slot.audio.paused);
  player.dispose();assert(ctx.nodes.every(n=>n.targets.length===0))
});
test("WebCodecs · le MP4 reçoit le mix spatial de la vidéo, au bon nombre d’échantillons",async()=>{
  const seq=sequence(1,1,.05),captured=[];
  class Muxer{addAudio(sample){captured.push(sample)}addVideo(){}drain(){}finalize(){}}
  class Encoder{constructor({output}){this.encode=output}configure(){}flush(){}close(){}}
  class Frame{constructor(options){Object.assign(this,options)}close(){}}
  const {renderFast}=code(section("async function renderFast(","async function renderRealtime("),"renderFast",{
    document:{createElement:()=>({})},HimeMP4:{Muxer},VideoEncoder:Encoder,AudioEncoder:Encoder,AudioData:Frame,
    VideoFrame:Frame,mixer:mixer(new Float32Array(2*rate).fill(.5)),
    prepareAssets:noop,aborted:noop,waitForEncoder:noop,syncMotion:noop,renderFrame:noop,tick:noop
  });
  await renderFast(seq,orbit,{fps:24,width:32,height:18},{},{},noop);
  assert.equal(captured.length,1);const {data,numberOfFrames:n}=captured[0];
  assert.equal(n,.05*rate);assert.equal(data.length,2*n);assert(data[n]>3*data[0])
});
test("MediaRecorder · même phase de l’orbite que le rendu rapide, même durée et fin de flux",async()=>{
  const seq=sequence(1.25,1.25,.25),ctx=context();
  const stream={getAudioTracks:()=>[],getTracks:()=>[],addTrack:noop};
  ctx.createMediaStreamDestination=()=>({stream,disconnect:noop});
  class MediaRecorder{start(){this.state="recording"}stop(){this.state="inactive";this.onstop()}}
  const {renderRealtime}=code(transport+section("async function renderRealtime(","function himePrimeAudio("),"renderRealtime",{
    ...helpers,document:{createElement:()=>({captureStream:()=>stream})},MediaRecorder,
    renderFrame:noop,getImage:noop,aborted:noop,himePrimeAudio:noop,syncMotion:noop,
    setTimeout:(fn,delay)=>queueMicrotask(()=>{ctx.currentTime+=delay/1000;fn()}),clearTimeout:noop
  });
  await renderRealtime(seq,orbit,{fps:24,width:32,height:18},{},new AbortController().signal,noop,ctx);
  assert.deepEqual(controls(ctx,0),H.gains(orbit,1));assert(ctx.closed);
  near(ctx.currentTime,.2,1/24)
});
test("Clips courts · écoute de l’extrait avec la même phase, arrêt puis fermeture du contexte",async()=>{
  const ctx=context(),seq=sequence(1.25,1.25,2),audio=new Audio();
  const state={view:orbit,seq,audio,range:{start:1.25},time:0};
  const {play,dispose}=code(section("  function pause(){","  function wave(){",shorts),"play,dispose",{
    window:{AudioContext:class{constructor(){return ctx}}},state,frame:0,previewMuted:false,previewLevel:25,
    $:()=>({}),queue:noop,pauseMotion:noop,cancelAnimationFrame:noop,status:assert.fail
  });
  await play();assert.equal(audio.volume,.25);assert.equal(audio.currentTime,1.25);assert.equal(audio.playbackRate,1.25);
  assert.deepEqual(controls(ctx,0),H.gains(orbit,1));assert(!audio.paused);
  dispose();assert(ctx.closed);assert(audio.paused);assert(ctx.nodes.every(n=>n.targets.length===0))
});
test("Clips courts · un refus précoce en 3D ou 8D est signalé, nettoyé et permet de réessayer",async()=>{
  for(const view of [room,orbit]){
    const messages=[],ctx=context(),partial=context(),audio=new Audio();
    audio.cloneNode=()=>new Audio();
    const state={view,seq:sequence(1,1,2),audio,range:{start:1},time:0,play:false};
    const denied=new DOMException("quota","NotSupportedError");
    const source=partial.createMediaElementSource(audio);
    source.connect=()=>{throw denied};
    partial.createMediaElementSource=()=>source;
    let attempt=0;
    const {play,dispose}=code(section("  function pause(){","  function wave(){",shorts),"play,dispose",{
      window:{AudioContext:class{constructor(){
        if(++attempt===1)throw denied;
        return attempt===2?partial:ctx
      }}},state,frame:0,previewMuted:false,previewLevel:25,
      $:()=>({}),queue:noop,pauseMotion:noop,cancelAnimationFrame:noop,status:text=>messages.push(text)
    });
    for(let i=0;i<2;i++){
      await play();
      assert.match(messages[i],/3D.*8D.*Original/);
      assert(!state.play&&state.audio.paused);
      assert(!state.context&&!state.space&&!state.sourceNode)
    }
    assert(partial.closed);assert(partial.nodes.every(n=>n.targets.length===0));
    assert.notEqual(state.audio,audio);assert.equal(view.spatialDepth,100);
    await play();assert(state.play&&!state.audio.paused);assert.equal(state.audio.currentTime,1);
    assert.equal(messages.at(-1),"");
    dispose();assert(ctx.closed)
  }
});
test("Menu · profondeur et orbite dans le projet, maintien des réglages en revenant au son original",()=>{
  const nodes={},$=name=>nodes[name]??={dataset:{},setAttribute(k,v){this[k]=v},addEventListener:noop};
  const project={settings:H.settings()};
  let changes=0;
  const {showSpatialAudio}=code(section("function showSpatialAudio(","// Timeline positions"),"showSpatialAudio",{
    $,project,previewAudio:null,document:{addEventListener:noop},exporting:false,dirty(){changes++}
  });
  showSpatialAudio();assert($("spatialDepthRow").hidden);
  $("spatialOrbit").onclick();assert(!$("spatialPeriodRow").hidden);
  $("spatialDepth").oninput({target:{value:"82"}});$("spatialPeriod").oninput({target:{value:"20"}});
  $("spatialOff").onclick();assert($("spatialPeriodRow").hidden);
  assert.equal(project.settings.spatialDepth,82);assert.equal(project.settings.spatialPeriod,20);
  $("spatialRoom").onclick();assert(!$("spatialDepthRow").hidden);assert($("spatialPeriodRow").hidden);
  assert.equal(changes,5)
});
