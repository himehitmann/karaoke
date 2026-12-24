'use strict';
// node --test tools/musical45.test.cjs
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,"..","studio.js"),"utf8");
const part=(first,last)=>source.slice(source.indexOf(first),source.indexOf(last,source.indexOf(first)+1));
const studio=Function("project","files","rhythmFor",
  part("const clamp =","const uid =")+part("function himeBeatMap(","function himeZoom(")+
  "\nreturn {himeBeatMap,himeStoryCuts,himePlan,himeSource,himeFindCut,himeEditState,himeNextVariation}");
function groove(count=88,step=.5){
  return {bpm:60/step,confidence:1,beats:Array.from({length:count},(_,i)=>({
    t:i*step,strong:i%4===0,strength:i%4===0?1:.6,energy:.5
  }))}
}
function fixture(map=groove(),duration=31.37,clip={duration:52}){
  const settings={playbackSpeed:1.25};
  const track={clipMode:"musical",duration,clips:[{id:"A",kind:"video",...clip}]};
  const api=studio({settings},new Map([["A",{}]]),()=>({map}));
  return {track,settings,...api}
}
function verify(e,minimum=.54){
  const {himePlan,himeSource,track,settings}=e,plan=himePlan(track);
  let t=0;
  for(const cut of plan){
    const c=track.clips[cut.clip],a=(c.start||0)+cut.indexInClip,b=a+(cut.sourceSpan??cut.duration);
    assert.ok(Math.abs(cut.t-t)<1e-7,"Discontinuité à "+t);
    assert.ok(cut.duration/settings.playbackSpeed>=minimum-1e-7,"Plan trop bref à "+t);
    assert.ok(a>=(c.start||0)-1e-7 && b<=(c.end??c.duration)+1e-7,"Hors du clip à "+t);
    let last=-Infinity;
    for(const ratio of [0,.08,.23,.5,.75,.99]){
      const media=himeSource(track,cut.t+cut.duration*ratio);
      assert.ok(media.sourceTime>=a-1e-7 && media.sourceTime<=b+1e-7);
      assert.ok(media.sourceTime>last && (media.shutterRate??1)>0);
      last=media.sourceTime
    }
    t+=cut.duration
  }
  assert.ok(Math.abs(t-track.duration)<1e-7);
  return plan
}
test("Musical · un fichier continu donne des raccords réels sur les attaques, à durée variable",()=>{
  const e=fixture(),{track}=e;
  const cuts=verify(e),mean=track.duration/cuts.length;
  assert.ok(mean>=1.5 && mean<=2);
  assert.ok(new Set(cuts.map(c=>c.duration)).size>=3);
  assert.ok(cuts.some(c=>c.fx==="glide") && cuts.some(c=>c.fx==="surge") && cuts.some(c=>c.fx==="none"));
  for(let i=1;i<cuts.length;i++){
    const prev=cuts[i-1],cut=cuts[i];
    assert.equal(cut.t*2,Math.round(cut.t*2));
    assert.ok(Math.abs(cut.indexInClip-prev.indexInClip-prev.duration)>.17);
    assert.ok(Math.abs(cut.indexInClip-prev.indexInClip)>.17)
  }
  const sample=cuts.map(c=>e.himeSource(track,c.t+.22).sourceTime);
  track.clipSeed=3;
  const other=verify(e);
  assert.deepEqual(other.map(c=>c.t),cuts.map(c=>c.t));
  assert.notDeepEqual(other.map(c=>c.indexInClip),cuts.map(c=>c.indexInClip));
  track.clipSeed=0;
  assert.deepEqual(cuts.toReversed().map(c=>e.himeSource(track,c.t+.22).sourceTime),sample.toReversed())
});
test("Musical · Varier saute une proposition identique et conserve les temps des raccords",()=>{
  const scenes=[.05,.15,.05,.8,.85].map((motion,i)=>({
    start:4*i,end:4*i+4,peak:4*i+(i===4?2:1.5),motion
  }));
  const {track,himePlan,himeNextVariation}=fixture(groove(),3,{duration:20,sceneVersion:3,scenes});
  const initial=himePlan(track);
  assert.deepEqual(himePlan({...track,clipSeed:1},track),initial);
  const clipSeed=himeNextVariation(track);
  assert.equal(clipSeed,2);
  assert.equal(track.clipSeed,undefined);
  track.clipSeed=clipSeed;
  const changed=himePlan(track);
  assert.deepEqual(changed.map(c=>c.t),initial.map(c=>c.t));
  assert.notDeepEqual(changed.map(c=>c.indexInClip),initial.map(c=>c.indexInClip));
  track.clipLocks=changed.map(c=>({id:"A",source:c.indexInClip,t:c.t,length:c.duration}));
  assert.equal(himeNextVariation(track),null)
});
test("Musical · silence sans coupe, reprise sur le premier coup et accélération après la montée",()=>{
  const map=groove();
  map.beats=map.beats.filter(b=>b.t<8||b.t>=11).map(b=>({...b,energy:b.t<15?.12:.92,drop:b.t===15}));
  const cuts=verify(fixture(map,28));
  assert.ok(!cuts.some(c=>c.t>=8&&c.t<11));
  assert.equal(cuts.find(c=>c.t===11).fx,"dissolve");
  const hit=cuts.find(c=>c.t===15);
  assert.ok(hit.drop && hit.fx==="surge");
  assert.ok(cuts.filter(c=>c.t>=15).length>cuts.filter(c=>c.t<15).length)
});
test("Musical · des attaques aiguës restent audibles au-dessus d’une note tenue",()=>{
  const sampleRate=12000,x=new Float32Array(sampleRate*16);
  for(let i=0;i<x.length;i++){
    const t=i/sampleRate,age=((i+4800)%6000)/sampleRate;
    x[i]=.38*Math.sin(2*Math.PI*100*t)+.06*Math.sin(2*Math.PI*1800*t)*Math.exp(-age*50)
  }
  const map=fixture().himeBeatMap({sampleRate,length:x.length,numberOfChannels:1,getChannelData:()=>x});
  assert.equal(map.bpm,120);
  assert.ok(map.beats.length>=30 && map.beats.every(b=>b.attack>=0&&b.attack<=1));
  assert.ok(verify(fixture(map,16)).slice(1).every(c=>map.beats.some(b=>b.t===c.t)))
});
test("Musical · calage du geste, diversité et marge avant la fin des scènes analysées",()=>{
  const scenes=Array.from({length:5},(_,i)=>({start:i*4,end:i*4+4,peak:i*4+1.6,motion:.05+i*.22}));
  const e=fixture(groove(),26,{duration:20,start:.13,end:19.8,scenes});
  const cuts=verify(e),used=new Set();
  for(const cut of cuts){
    const start=.13+cut.indexInClip,end=start+(cut.sourceSpan??cut.duration);
    const scene=scenes.find(s=>s.start<=start+1e-7 && end<=s.end-(s.end<20?.12:0)+1e-7);
    assert.ok(scene,"Le plan traverse une coupe de la source");
    used.add(scene);
    if(cut.syncAt!=null)assert.ok(Math.abs(e.himeSource(e.track,cut.syncAt).sourceTime-scene.peak)<1e-7)
  }
  assert.ok(used.size>=4 && cuts.some(c=>c.syncAt!=null))
});
test("Musical · pas de flash en fin de morceau ou de plan très court, même après changement de vitesse",()=>{
  for(const duration of [.12,.23,.71,1.02,1.67,2.1,4.05]){
    for(const tempo of [75,109,170,208]){
      const e=fixture(groove(95,60/tempo),12.029,{duration});
      e.settings.playbackSpeed=1;
      const before=verify(e);
      e.settings.playbackSpeed=1.25;
      const after=verify(e);
      assert.notEqual(after,before);
      if(duration<.54)assert.ok(after.every(c=>c.sourceSpan<=duration));
      if(duration>=.7)assert.ok(new Set(after.map(c=>c.indexInClip)).size>1);
      e.settings.calmCuts=true;verify(e)
    }
  }
});
test("Musical · un ralenti verrouillé reste à la même image après changement de cadence",()=>{
  const e=fixture(groove(),20,{duration:.73});
  const {track}=e,shot=verify(e).find(c=>c.sourceSpan && c.ramp);
  assert.ok(shot);
  const ts=[0,.25,.5,.85].map(v=>shot.t+v*shot.duration);
  const frames=()=>ts.map(t=>e.himeSource(track,t).sourceTime),expected=frames();
  const pin={t:shot.t,id:"A",source:shot.indexInClip,length:shot.duration,ramp:shot.ramp,sourceSpan:shot.sourceSpan};
  track.clipLocks=[pin];track.manualCuts=[11.51,16.128];
  Object.assign(track,e.himeEditState(track));
  assert.deepEqual(track.clipLocks,[pin]);
  assert.ok(track.manualCuts.every(t=>e.himePlan(track).some(c=>c.t===t)));
  for(const mode of ["musical","amv","story","4"]){
    track.clipMode=mode;
    assert.deepEqual(frames(),expected)
  }
});
test("Musical · les contretemps ne doublent pas la cadence et la fin syncopée reste montée",()=>{
  const map=groove(128,.25);
  map.bpm=120;
  const before=verify(fixture(map,30));
  assert.ok(before.length<=21);
  // A real attack just beyond the target window must not suppress all later cuts.
  map.beats=map.beats.filter(b=>b.t<=12||b.t>=13.25).map(b=>({...b,energy:.93}));
  const after=verify(fixture(map,30));
  assert.ok(after.filter(c=>c.t>15).length>=8);
  assert.ok(after.every(c=>map.beats.some(b=>b.t===c.t)))
});

test("Tempo · des accents alternés après une intro clairsemée ne divisent pas le BPM par deux",()=>{
  function beat(everyOther){
    const sampleRate=12000,x=new Float32Array(sampleRate*20);
    for(let i=0;i<40;i++){
      if(i%2 && (everyOther||i<8))continue;
      for(let j=0;j<800;j++)x[i*6000+j]=(i%2?.68:1)*Math.exp(-j/250)*Math.cos(2*Math.PI*96*j/sampleRate)
    }
    return fixture().himeBeatMap({sampleRate,length:x.length,numberOfChannels:1,getChannelData:()=>x})
  }
  assert.equal(beat(false).bpm,120);
  assert.equal(beat(true).bpm,60)
});

test("Analyse · une première image tardive ne force pas à reparcourir tout le fichier",async()=>{
  const readPass=Function("document",part("async function himeFramePass(","function himeQuietCut(")+
    ";return himeSequentialFrames")({hidden:false});
  const controller=new AbortController();
  class Probe extends EventTarget{
    muted=true;paused=true;currentTime=0;playbackRate=1;
    requestVideoFrameCallback(fn){this.callback=fn;return 12}
    cancelVideoFrameCallback(id){assert.equal(id,12);this.callback=null}
    async play(){
      this.paused=false;
      for(let i=20;i<200;i++){
        this.currentTime=i/10;
        this.callback(0,{mediaTime:this.currentTime})
      }
      this.dispatchEvent(new Event('ended'))
    }
    pause(){this.paused=true}
  }
  const probe=new Probe(),seeks=[];
  const frames=await readPass(probe,20,controller.signal,()=>[probe.currentTime],async t=>{
    seeks.push(t);probe.currentTime=t
  },()=>{});
  assert.equal(seeks.length,15);
  assert.ok(seeks.every(t=>t>0 && t<2));
  assert.equal(frames.length,196);
  assert.ok(frames.every(({t,rgba},i)=>rgba[0]===t && (!i||t-frames[i-1].t<=.126)));
  assert.equal(probe.callback,null);
  assert.equal(probe.playbackRate,1);
  assert.equal(probe.paused,true);
  probe.currentTime=0;
  probe.play=async()=>controller.abort();
  assert.equal(await readPass(probe,20,controller.signal,()=>[],assert.fail,()=>{}),null);
  assert.equal(probe.callback,null);
  assert.equal(probe.playbackRate,1)
});
