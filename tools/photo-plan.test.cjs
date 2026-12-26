"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {build}=require("../photo-plan.js");
const map={bpm:120,beats:Array.from({length:80},(_,i)=>({t:i*.5,strong:i%4===0,strength:i%4===0?1:.4,energy:.75,drop:i===19}))};
const tr={beatMap:map,duration:40};
const modes=["orbit","pulse","echo","slow"];
function valid(plan,duration,n){
  let t=0,last;
  for(const c of plan.cuts){
    assert.equal(c.t,t);
    assert.ok(c.duration>0 && c.impact>=0 && c.impact<=1);
    assert.ok(c.slot>=0 && c.slot<n && Number.isInteger(c.slot));
    if(n>1)assert.notEqual(c.slot,last);
    last=c.slot;t+=c.duration
  }
  assert.equal(t,duration)
}
test("Montage photo · quatre cadences, calage sur les attaques et retour identique après un saut",()=>{
  const snapshot=structuredClone(tr);
  const sizes={};
  for(const m of modes){
    const plan=build(tr,m,4);
    assert.equal(plan.source,"beats");
    assert.deepEqual(plan,build(tr,m,4));
    valid(plan,tr.duration,4);
    for(const c of plan.cuts)assert.ok(map.beats.some(b=>b.t===c.t));
    if(m==="orbit")assert.deepEqual(plan.cuts.slice(0,4).map(c=>c.slot),[0,1,2,3]);
    if(m==="pulse")assert.equal(plan.cuts.find(c=>c.t===9.5)?.impact,1);
    sizes[m]=plan.cuts.length
  }
  assert.ok(sizes.slow<sizes.orbit && sizes.orbit<sizes.pulse);
  assert.deepEqual(tr,snapshot)
});
test("Refrain · même photo au retour, accents, ponctuation, repères estimés ignorés",()=>{
  const cues=[["Mon étoile !",4],["Sur la route",6],["une autre",10],["MON ÉTOILE",20],["Sur la route!",22],
              ["La chanson",28],["La chanson",34]].map(([text,t])=>({text,t,e:t+2,estimated:t>=28}));
  const plan=build({...tr,cues},"echo",4);
  valid(plan,40,4);
  assert.equal(plan.source,"lyrics");
  assert.deepEqual(plan.choruses,[{t:4,end:8},{t:20,end:24}]);
  for(const part of plan.choruses)assert.equal(plan.cuts.find(c=>c.t===part.t && c.chorus).slot,0);
  assert.equal(build({...tr,cues,cueKind:"draft"},"echo",3).source,"beats")
});
test("Sans paroles · retrouver deux phrases musicales, ignorer le silence et une seule nappe",()=>{
  const studio=fs.readFileSync(path.resolve(__dirname,"..","studio.js"),"utf8");
  const rhythm=Function(studio.slice(studio.indexOf("function measureRhythm("),studio.indexOf("const rhythmFiles="))+"\nreturn measureRhythm")();
  const sr=12000,pcm=new Float32Array(sr*40);
  for(const start of [4,24])for(let i=0;i<8*sr;i++){
    const hz=[120,430,2000,310,820,110,4000,200][Math.floor(i/sr)];
    pcm[sr*start+i]=Math.sin(i*2*Math.PI*hz/sr)*.65
  }
  const curve=rhythm(pcm,sr);
  const plan=build({...tr,curve},"echo",4);
  assert.equal(plan.source,"audio");
  assert.deepEqual(plan.choruses,[{t:4,end:12},{t:24,end:32}]);
  for(const v of [0,140]){
    curve.spectrum.fill(v);
    assert.equal(build({...tr,curve},"echo",4).source,"beats")
  }
});
test("Photos · formats courts et longs, sans analyse, une photo, vitesse variable",()=>{
  for(const m of modes)for(const duration of [.01,1.3,17,94.33])for(const count of [1,2,15]){
    const plan=build({duration,playbackSpeed:1.75},m,count);
    valid(plan,duration,count);
    assert.equal(plan.source,"regular")
  }
  assert.equal(build(tr,"pulse",0).cuts.length,0);
  assert.equal(build({duration:12,cues:[{t:2,text:"Bonjour"}]},"slow",3).source,"lines")
});
test("Écho · deux photos, image de refrain réservée sans double coupe, toutes les images hors refrain",()=>{
  for(const count of [2,3,4,5]){
    const cues=[{t:2.5,text:"J’attends"},{t:6,text:"Plus loin"},{t:16.5,text:"J’attends"}];
    const plan=build({...tr,cues},"echo",count);
    valid(plan,40,count);
    assert.deepEqual(plan.choruses.map(h=>plan.cuts.find(c=>c.t===h.t)?.slot),[0,0]);
    assert.equal(new Set(build(tr,"echo",count).cuts.map(c=>c.slot)).size,count)
  }
});
test("Photos · le vrai détecteur lit les 42 temps avec 230 ms de décalage, les coupes les conservent",()=>{
  const studio=fs.readFileSync(path.resolve(__dirname,"..","studio.js"),"utf8");
  const detect=Function(studio.slice(studio.indexOf("function himeBeatMap("),studio.indexOf("function himePulse("))+"\nreturn himeBeatMap")();
  const sr=12000,pcm=new Float32Array(sr*22);
  for(let i=0;i<42;i++){
    const start=Math.round((.23+i*.5)*sr);
    for(let j=0;j<sr*.05;j++)pcm[start+j]=Math.sin(j*2*Math.PI*138/sr)*(i%4===0 ? .8 : .5)
  }
  const beatMap=detect({sampleRate:sr,getChannelData:()=>pcm,numberOfChannels:1,length:pcm.length});
  assert.equal(beatMap.bpm,120);
  assert.equal(beatMap.beats.length,42);
  for(const mode of modes){
    const plan=build({duration:22,beatMap},mode,3);
    assert.ok(plan.cuts.length>3);
    for(const c of plan.cuts.slice(1))assert.ok(beatMap.beats.some(b=>b.t===c.t))
  }
});
