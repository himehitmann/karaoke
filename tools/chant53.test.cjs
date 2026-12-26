"use strict";
const fs=require("node:fs"),path=require("node:path");
const test=require("node:test"),assert=require("node:assert/strict");
const worker=fs.readFileSync(path.join(__dirname,"../clone-worker.js"),"utf8");
const {vocalPitchTrack,restoreHighPeriods,keepVocalMelody,singingPitchReview}=Function(
  "self",worker+"\nreturn {vocalPitchTrack,restoreHighPeriods,keepVocalMelody,singingPitchReview}"
)({postMessage(){}});
const rate=22050,hop=Math.round(.009*rate);
const tone=(i,hz)=>Math.sin(2*Math.PI*hz*i/rate);
const signal=fn=>Float32Array.from({length:rate},(_,i)=>.15*fn(i));
const middle=i=>i>.45*rate&&i<.55*rate;
function level(x,hz){
  let a=0,b=0;
  for(let i=0;i<.06*rate;i++){
    const s=x[Math.round(.47*rate)+i]*(.5-.5*Math.cos(2*Math.PI*i/(.06*rate)));
    a+=s*tone(i,hz);b+=s*Math.cos(2*Math.PI*hz*i/rate);
  }
  return Math.hypot(a,b)
}

test("Chant · une quinte en arrière-plan ne fait pas plonger la mélodie d’une octave",()=>{
  const dry=signal(i=>tone(i,380)+(middle(i) ? .34*tone(i,570) : 0));
  const vocoder=signal(i=>tone(i,201)+.45*tone(i,402)+.19*tone(i,603));
  const periods=vocalPitchTrack(dry,rate,hop),index=Math.round(.5*rate/hop);
  assert.ok(Math.abs(rate/periods[index]-190)<3,"Le cas de confusion doit être exercé");
  restoreHighPeriods(dry,rate,hop,periods);
  assert.ok(Math.abs(rate/periods[index]-380)<3);
  const wet=keepVocalMelody(dry,vocoder,rate);
  assert.ok(wet.every(Number.isFinite));
  assert.equal(wet.length,dry.length);
  assert.ok(level(wet,380)>10*level(wet,190));
  assert.ok(level(wet,380)>1,"La note doit rester audible")
});

test("Chant · une conversion fidèle avec quinte parasite ne subit aucun recalage",()=>{
  const dry=signal(i=>tone(i,380)+(middle(i) ? .34*tone(i,570) : 0));
  const wet=dry.map(v=>.5*v);
  assert.deepEqual(keepVocalMelody(dry,wet,rate),wet)
});

test("Chant · un vrai saut dans le grave et une note séparée par une pause restent intacts",()=>{
  const dry=signal(i=>middle(i)?tone(i,190)+.7*tone(i,380):tone(i,380));
  const raw=vocalPitchTrack(dry,rate,hop),check=raw.slice();
  restoreHighPeriods(dry,rate,hop,check);
  const index=Math.round(.5*rate/hop);
  assert.ok(Math.abs(rate/check[index]-190)<3);
  const quiet=signal(i=>middle(i)?tone(i,380):0);
  const isolated=Float32Array.from(raw,(_,i)=>Math.abs(i-index)<6?rate/190:Math.abs(i-index)===6?0:rate/380);
  const before=isolated.slice();
  restoreHighPeriods(quiet,rate,hop,isolated);
  assert.deepEqual(isolated,before)
});

test("Chant · la vérification distingue une vraie octave d’une transposition voulue",()=>{
  const low=signal(i=>tone(i,190)+.95*tone(i,380));
  const high=signal(i=>tone(i,380)+.12*tone(i,760));
  const error=singingPitchReview(low,high,rate);
  assert.ok(error.coverage>.95&&Math.abs(error.median-1200)<3);
  assert.ok(singingPitchReview(low,high,rate,12).p90<3)
});

test("Chant · une seule estimation isolée ne déplace pas les impulsions du rendu",()=>{
  const x=signal(i=>tone(i,520));
  const periods=new Float32Array(Math.ceil(x.length/hop)).fill(rate/520);
  periods[40]*=3;
  const before=periods.slice();
  restoreHighPeriods(x,rate,hop,periods);
  assert.deepEqual(periods,before);
  restoreHighPeriods(x,rate,hop,periods,true);
  assert.ok(Math.abs(rate/periods[40]-520)<1)
});
