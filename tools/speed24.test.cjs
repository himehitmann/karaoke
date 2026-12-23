"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const path = require("node:path");
const source = fs.readFileSync(path.join(__dirname, "..", "studio.js"), "utf8");
function part(begin, end) {
  const i = source.indexOf(begin), j = source.indexOf(end, i + begin.length);
  assert.ok(i >= 0 && j > i, begin);
  return source.slice(i, j);
}
function api(code, names, context = {}) {
  return Function(...Object.keys(context), '"use strict";\n'+code+"\nreturn {"+names+"}")( ...Object.values(context));
}
function near(actual, expected, tolerance=1e-8) {
  assert.ok(Math.abs(actual-expected) <= tolerance, actual+" ≠ "+expected);
}
const timeline = part("const clamp =", "const uid =") + part("function makeTimeline(", "function cueIndex(");
const tracks = ["Un", "Deux", "Trois"].map((title,i)=>({
  title, id:title, fileId:i, duration:12,
  cues:[{t:1.25, e:2.5, text:title}, {t:9.5, e:12, text:"Fin"}]
}));
const {playbackFactor, makeTimeline, atTime, himeSrt, himeDescription} = api(
  timeline+part("function himeStamp(", "function himeClipCredits("),
  "playbackFactor,makeTimeline,atTime,himeSrt,himeDescription"
);
const empty = () => {};
const sequence = (speed, list=tracks, fade=2) => makeTimeline(list, {transition:"fade", fade, playbackSpeed:speed});
test("Vitesse · limites, anciens projets, durées et repères des fondus conservés en temps source",()=>{
  for (const [input, expected] of [[undefined,1],[null,1],["?",1],[0,1],[Infinity,1],[.5,.7],["1.2559",1.26],[1.6,1.5]]) {
    assert.equal(playbackFactor({playbackSpeed:input}),expected);
  }
  for(const speed of [.7,.85,1,1.25,1.5]){
    const seq=sequence(speed);
    assert.deepEqual(seq.parts.map(p=>p.start),[0,10,20]);
    assert.equal(seq.duration,32);
    near(seq.outputDuration,32/speed);
    near(atTime(11,seq).blend,.5);
  }
});
test("Vitesse · SRT, fins des lignes en fondu, minutage et seuil des chapitres YouTube",()=>{
  const fast=sequence(1.25),slow=sequence(.8);
  assert.equal(himeDescription(fast,"youtube","").valid,false);
  assert.ok(himeDescription(fast,"youtube","").text.endsWith("00:00 Un\n00:08 Deux\n00:16 Trois"));
  assert.equal(himeDescription(slow,"youtube","").valid,true);
  assert.ok(himeDescription(slow,"youtube","").text.endsWith("00:00 Un\n00:12 Deux\n00:25 Trois"));
  assert.equal(himeDescription(slow,"number","").text,"1. Un\n2. Deux\n3. Trois");
  const srt=himeSrt(fast).replace(/\r/g,"");
  assert.ok(srt.includes("00:00:01,000 --> 00:00:02,000\nUn"));
  assert.ok(srt.includes("00:00:07,600 --> 00:00:08,000\nFin"));
  assert.ok(srt.includes("00:00:09,000 --> 00:00:10,000\nDeux"));
  assert.ok(srt.endsWith("00:00:23,600 --> 00:00:25,600\nFin\n"));
  assert.ok(himeSrt(slow).includes("00:00:01,562 --> 00:00:03,125"));
});
const sampleRate=48000;
const tone = (hz,duration) => Float32Array.from({length:Math.round(sampleRate*duration)},(_,i)=>.6*Math.sin(2*Math.PI*hz*i/sampleRate));
const buffer = (...channels) => ({length:channels[0].length,numberOfChannels:channels.length,getChannelData:i=>channels[i]});
const player=part("function playbackFileId(", "function assetURL(");
const mixerCode=part("function mixer(seq)", "async function waitForEncoder(");
function offline(files){
  return api(timeline+player+mixerCode,"mixer",{files,decodeBlob:async b=>b}).mixer;
}
function frequency(samples){
  let n=0;
  for(let i=1;i<samples.length;i++) if(samples[i-1]<0&&samples[i]>=0)n++;
  return n*sampleRate/samples.length;
}
test("Vitesse · la hauteur des deux canaux suit la durée, sans rupture entre blocs",async()=>{
  const l=tone(440,1.25),r=tone(660,1.25);
  const mixer=offline(new Map([[0,buffer(l,r)]]));
  for (const speed of [.7,.85,1,1.13,1.25,1.5]){
    const seq=sequence(speed,[{duration:1.25,fileId:0}]),mix=mixer(seq);
    const n=Math.round(seq.outputDuration*sampleRate),full=await mix(0,n);
    assert.ok(full.every(Number.isFinite));
    near(frequency(full.subarray(0,n)),440*speed,1.5);
    near(frequency(full.subarray(n)),660*speed,1.5);
    if(speed===1){
      assert.deepEqual(full.subarray(0,n),l);
      assert.deepEqual(full.subarray(n),r);
    }
    const split=23457;
    const a=await mix(0,split),b=await mix(split,n-split);
    for(const channel of [0,1]){
      const stitched=new Float32Array(n);
      stitched.set(a.subarray(channel*split,(channel+1)*split));
      stitched.set(b.subarray(channel*(n-split),(channel+1)*(n-split)),split);
      assert.deepEqual(stitched,full.subarray(channel*n,(channel+1)*n));
    }
  }
});
test("Vitesse · rejet du repliement spectral, piste convertie et fondu à puissance constante",async()=>{
  const constant=value=>buffer(new Float32Array(sampleRate*2).fill(value));
  const mixer=offline(new Map([[0,buffer(tone(20000,1))],[1,constant(.2)],[2,constant(.3)]]));
  const lowpass=await mixer(sequence(1.5,[{duration:1,fileId:0}]))(0,32000);
  assert.ok(lowpass.subarray(100,31900).every(v=>Math.abs(v)<.003));
  const seq=sequence(1.25,[{duration:2,fileId:0,voice:{fileId:1}},{duration:2,fileId:2}],1);
  const mix=mixer(seq),midpoint=await mix(Math.round(1.5/1.25*sampleRate),1);
  near(midpoint[0],.5*Math.SQRT1_2,1e-6);
  near(midpoint[1],midpoint[0]);
  assert.deepEqual(await mix(3*sampleRate,1),new Float32Array(2));
});
class FakeAudio{
  constructor(){Object.assign(this,{preservesPitch:true,webkitPreservesPitch:true,readyState:4,currentTime:0,playbackRate:1,paused:true})}
  async play(){this.paused=false}
  pause(){this.paused=true}
  load(){}
  removeAttribute(){}
}
const node=()=>({gain:{},connect:empty,disconnect:empty});
const {AudioTransport}=api(timeline+player+part("class AudioTransport", "let previewCtx,"),"AudioTransport",{
  Audio:FakeAudio,files:new Map(),assetURL:String
});
const makeCtx=()=>({createGain:node,createMediaElementSource:node,currentTime:0});
test("Vitesse · les deux lecteurs suivent le fondu et la hauteur, y compris au retour à la normale",()=>{
  const transport=new AudioTransport(makeCtx(),{},sequence(1.25),assert.fail);
  transport.set(11,true,true);
  for(const {audio,gain} of transport.slots){
    assert.equal(audio.preservesPitch,false);
    assert.equal(audio.webkitPreservesPitch,false);
    assert.equal(audio.playbackRate,1.25);
    near(gain.gain.value,Math.SQRT1_2);
  }
  assert.equal(transport.mediaTime("Un"),11);
  assert.equal(transport.mediaTime("Deux"),1);
  transport.seq=sequence(1);
  transport.set(11,true);
  assert.ok(transport.slots.every(s=>s.audio.playbackRate===1));
  transport.dispose();
});
test("Vitesse · boutons et curseur en lecture, ancrage sans saut, retard de sortie et temps affichés",()=>{
  const project={tracks,selected:"Un",settings:{transition:"fade",fade:2,thumbTime:10}};
  const controls={},$=id=>controls[id]??={style:{setProperty:empty},setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},replaceChildren:empty};
  const calls=[],images=[],ctx={currentTime:20};
  const previewAudio={set:(...args)=>calls.push(args),mediaTime:()=>null};
  const code=timeline+part("function timeLabel(", "function prettySize(")
    +"let lineup=makeTimeline(),position=5,anchorTime=15,playing=true,exporting=false,raf=0;\n"
    +part("function paintSeek(", "function seekTo(")+part("function playLoop(", "async function playPlaylist(")
    +part("function showPlaybackSpeed(", '$("prev").onclick');
  const app=api(code,"playLoop,getPosition:()=>position,lock:()=>exporting=true",{
    project,$,previewCtx:ctx,previewAudio,previewFrame:t=>images.push(t),icon:empty,outputDelay:()=>.1,
    drawSequence:empty,drawMediaList:empty,dirty:empty,requestAnimationFrame:empty
  });
  $("speedNight").onclick();
  assert.equal(app.getPosition(),5);
  assert.equal($("playtime").textContent,"0:04");
  assert.equal($("endtime").textContent,"0:25");
  assert.equal($("thumbTimeLabel").textContent,"0:08");
  assert.equal($("speedNight")["aria-pressed"],"true");
  ctx.currentTime++;
  app.playLoop();
  near(app.getPosition(),6.25);
  near(images.at(-1),6.125);
  $("speedSlow").onclick();
  ctx.currentTime++;
  app.playLoop();
  near(app.getPosition(),7.1);
  $("playbackSpeed").oninput({target:{value:"1.12"}});
  $("playbackSpeed").onchange({target:{value:"1.12"}});
  near(calls.at(-1)[0],7.1);
  assert.equal($("speedValue").textContent,"1,12 ×");
  assert.equal(project.settings.playbackSpeed,1.12);
  $("speedNormal").onclick();
  assert.equal($("totalDuration").textContent,"0:32");
  app.lock();
  $("speedNight").onclick();
  assert.equal(project.settings.playbackSpeed,1);
});
test("Vitesse · lecture d’un clip étiré, coupe automatique, gel sur image",()=>{
  const project={settings:{playbackSpeed:1.25}},video={readyState:4,currentTime:0,playbackRate:1,paused:false,pause(){this.paused=true}};
  const source={mode:"stretch"};
  const {motionFrame}=api(timeline+part("function motionClock(","function pauseMotion("),"motionFrame",{
    project,himeSource:()=>source,motionEntry:()=>({ready:true,video,duration:20}),motionWindow:()=>({a:0,b:20,len:20}),
    playing:true,exporting:false
  });
  assert.equal(motionFrame({duration:10},1),video);
  near(video.playbackRate,2.5);
  near(video.currentTime,1.999);
  source.shutterRate=.7;
  source.sourceTime=9;
  motionFrame({duration:10},2);
  near(video.playbackRate,.875);
  near(video.currentTime,9);
  source.shutterRate=0;
  source.sourceTime=11;
  motionFrame({duration:10},3);
  assert.ok(video.paused);
  near(video.currentTime,11);
});
test("Vitesse · export rapide, piste 48 kHz, horodatage vidéo et recherche sur les clips",async()=>{
  for (const speed of [.85,1.25,1.5]){
    const seq=sequence(speed,[{duration:2.5,fileId:0}]),fps=24;
    const frameTimes=[],clipTimes=[],progress=[],video=[],audio=[];
    let duration;
    class Muxer {
      constructor(options){ duration=options.duration }
      addVideo(v){video.push(v)}
      addAudio(a){audio.push(a)}
      drain(){}
      finalize(){}
    }
    class Encoder {
      constructor({output}){this.encode=output}
      configure(){}
      flush(){}
      close(){}
    }
    class Frame {
      constructor(options){Object.assign(this,options)}
      close(){}
    }
    const {renderFast}=api(part("async function renderFast(", "async function renderRealtime("),"renderFast",{
      document:{createElement:()=>({})},HimeMP4:{Muxer},VideoEncoder:Encoder,AudioEncoder:Encoder,
      VideoFrame:class extends Frame{constructor(c,options){super(options)}},AudioData:Frame,
      mixer:offline(new Map([[0,buffer(tone(440,2.5))]])),aborted:empty,prepareAssets:empty,
      syncMotion:t=>clipTimes.push(t),renderFrame:(c,t)=>frameTimes.push(t),waitForEncoder:empty,tick:empty
    });
    await renderFast(seq,{},{fps,width:32,height:18},{},{},t=>progress.push(t));
    near(duration,2.5/speed);
    near(progress.at(-1),2.5);
    assert.equal(video.length,Math.ceil(duration*fps));
    assert.deepEqual(frameTimes,clipTimes);
    assert.equal(video.at(-1).timestamp+video.at(-1).duration,Math.round(duration*1e6));
    for (const [i,v] of video.entries()) {
      near(v.timestamp/1e6,i/fps,1e-6);
      near(frameTimes[i],i/fps*speed);
    }
    const samples=audio.reduce((sum,a)=>sum+a.numberOfFrames,0);
    assert.equal(samples,Math.round(duration*sampleRate));
    assert.equal(audio[1].timestamp,1e6);
    near(frequency(audio[0].data.subarray(0,sampleRate)),440*speed,1.5);
  }
});
test("Vitesse · enregistreur temps réel, cadence stable et arrêt à la durée de sortie",async()=>{
  for(const speed of [.85,1.25]){
    const seq=sequence(speed,[{duration:2.5,id:"A",fileId:0}]),fps=24;
    const stream={getAudioTracks:()=>[],getTracks:()=>[],addTrack:empty};
    const ctx={...makeCtx(),resume:empty,close:async()=>{},createMediaStreamDestination:()=>({stream,disconnect:empty})};
    class MediaRecorder{
      start(){this.state="recording"}
      stop(){this.state="inactive";this.onstop()}
    }
    const progress=[],frames=[];
    const {renderRealtime}=api(timeline+part("async function renderRealtime(", "async function makeSink("),"renderRealtime",{
      document:{createElement:()=>({captureStream:()=>stream})},MediaRecorder,AudioTransport,
      renderFrame:(c,t)=>frames.push([ctx.currentTime,t]),getImage:empty,aborted:empty,
      setTimeout:(fn,delay)=>queueMicrotask(()=>{ctx.currentTime+=delay/1000;fn()}),clearTimeout:empty
    });
    await renderRealtime(seq,{},{fps,width:32,height:18},{},new AbortController().signal,t=>progress.push(t),ctx);
    near(ctx.currentTime,2.5/speed,1/fps);
    near(progress.at(-1),2.5);
    near(frames.length-1,Math.ceil(2.5/speed*fps),1);
    for(const [clock,source] of frames)near(source,clock*speed);
  }
});
const solo = path.join(__dirname, "..", "exemples", "chant", "soprano.wav");
if(fs.existsSync(solo)) test("Vitesse · voix chantée réelle après compression AAC, hauteur et reprise après silence",async t=>{
  const {execFileSync}=require("node:child_process");
  const audio=(args,input)=>execFileSync("ffmpeg",["-v","error",...args,"pipe:1"],{input,maxBuffer:4<<20});
  const asFloats=bytes=>new Float32Array(bytes.buffer,bytes.byteOffset,bytes.length/4);
  const original=asFloats(audio(["-i",solo,"-ac","1","-ar","48000","-f","f32le"]));
  const mixer=offline(new Map([[0,buffer(original)]]));
  // Dominant frequency near the first held note, measured over the same vowel.
  function fundamental(samples,speed){
    const from=Math.round(sampleRate/speed),n=Math.round(.25*sampleRate/speed);
    let best=0,freq;
    for(let f=300;f<=800;f++){
      let a=0,b=0;
      const c=2*Math.cos(2*Math.PI*f/sampleRate);
      for(let i=from;i<from+n;i++){const value=samples[i]+c*a-b;b=a;a=value}
      const power=a*a+b*b-c*a*b;
      if(power>best){best=power;freq=f}
    }
    return freq;
  }
  const pitch=fundamental(original,1);
  near(pitch,520,7);
  for(const speed of [.85,1.25]){
    const seq=sequence(speed,[{duration:8,fileId:0,cues:[{t:7.28,e:8,text:"a…"}]}]);
    const n=Math.round(seq.outputDuration*sampleRate);
    const mono=(await mixer(seq)(0,n)).subarray(0,n);
    const mp4=audio(["-f","f32le","-ar","48000","-ac","1","-i","pipe:0","-c:a","aac","-b:a","160k",
      "-f","mp4","-movflags","frag_keyframe+empty_moov"],mono);
    const decoded=asFloats(audio(["-i","pipe:0","-f","f32le"],mp4));
    near(decoded.length/sampleRate,seq.outputDuration,.05);
    const freq=fundamental(decoded,speed);
    near(freq,pitch*speed,6);
    let onset=NaN;
    for(let i=Math.round(6.6*sampleRate/speed);i+480<=decoded.length;i+=480){
      let power=0;
      for(let j=i;j<i+480;j++)power+=decoded[j]**2;
      if(Math.sqrt(power/480)>.009){onset=i/sampleRate;break}
    }
    const match=himeSrt(seq).match(/00:00:(\d\d),(\d{3}) -->/);
    const sub=Number(match[1])+Number(match[2])/1000;
    near(onset,sub,.06);
    t.diagnostic(speed+" ×, "+pitch+" → "+freq+" Hz, retour de la voix "+onset.toFixed(3)+" s, sous-titre "+sub+" s");
  }
});
