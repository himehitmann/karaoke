'use strict';
// Exercise the real segment scheduler, envelope estimation and post-processing
// with controlled converter output. No ONNX weights or network are needed here.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {execFileSync}=require('node:child_process');
const root=path.dirname(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'));
const src=fs.readFileSync(path.join(root,'clone-worker.js'),'utf8');
const rate=22050,hop=256,block=280*hop;
function read(name){
  const file=path.join(root,'exemples','chant',name+'.wav');
  const bytes=execFileSync('ffmpeg',['-v','error','-i',file,'-ac','1','-ar',String(rate),'-f','f32le','pipe:1']);
  return new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4)
}
function rig(){
  const worker=Function('self',src+`
    let allocated=0,chunk,calls=0;
    class Tensor {
      constructor(type,data,shape){this.data=data;this.shape=shape;allocated++}
      dispose(){allocated--}
    }
    const original=voiceSpectrum;
    voiceSpectrum=(samples,...options)=>{chunk=samples;return original(samples,...options)};
    runtime={Tensor};
    converter={run:({spec})=>{
      if(chunk.length!==spec.shape[2]*frameHop)throw Error('Nombre de trames incohérent.');
      calls++;return {wav:new Tensor('float32',chunk.slice(),[1,1,chunk.length])}
    }};
    const ref=new Float32Array(256);
    return {get calls(){return calls},get live(){return allocated},voiceColourDistance,voiceColourProfile,
      referenceForClone,singingPitchReview,run:(input,part=0,parts=1)=>revoice(input,null,ref,{sourcePrint:ref,part,parts})}
  `)({postMessage(){}});
  return worker
}
const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);
const peak=a=>a.reduce((s,v)=>Math.max(s,Math.abs(v)),0);
const level=(wet,dry)=>20*Math.log10(rms(wet)/rms(dry));
const different=(a,b)=>a.reduce((worst,x,i)=>Math.max(worst,Math.abs(x-b[i])),0);
for(const name of ['soprano','alto']){
  const recording=read(name);
  test('Empreinte · '+name+' · ignorer la saturation prolongée aux extrémités',t=>{
    const w=rig(),clean=w.voiceColourProfile(recording,rate);
    const overload=recording.slice(rate,2*rate).map(v=>Math.max(-1,Math.min(1,80*v)));
    const ref=new Float32Array(recording.length+rate);
    ref.set(recording,name==='soprano'?rate:0);
    ref.set(overload,name==='soprano'?0:recording.length);
    const restored=w.referenceForClone(ref,rate);
    const deviation=a=>w.voiceColourDistance(clean,w.voiceColourProfile(a,rate));
    const before=deviation(ref),after=deviation(restored);
    t.diagnostic('Écart spectral avec une seconde saturée '+before.toFixed(2)+' dB · après sélection '+after.toFixed(2)+' dB');
    assert.ok(before>2 && after<.1);
    assert.deepEqual(restored,recording);
    assert.equal(w.referenceForClone(recording,rate),recording);
    const peakOnly=recording.slice();peakOnly[0]=1;
    assert.equal(w.referenceForClone(peakOnly,rate),peakOnly);
    const silent=new Float32Array(3*rate);silent.set(overload);
    assert.equal(w.referenceForClone(silent,rate),silent)
  });
  test('Raccord de fin · '+name+' · dernière trame incomplète et chevauchement de moins de 70 ms',async t=>{
    const w=rig(),end=block+6*hop-13,source=recording.slice(0,end),prior=source.slice();
    const out=await w.run(source);
    const dry=source.slice(-512),wet=out.slice(-512),change=level(wet,dry);
    t.diagnostic('Dernières 512 valeurs · différence de niveau '+change.toFixed(5)+' dB · pic initial '+peak(dry).toFixed(4)+' après raccord '+peak(wet).toFixed(4));
    assert.deepEqual(source,prior);assert.equal(w.live,0);
    assert.ok(Math.abs(change)<.001);assert.ok(different(out,source)<2e-6);
    const first=await w.run(source,0,2),second=await w.run(source,1,2);
    assert.ok(different(first.map((v,i)=>v+second[i]),source)<2e-6);
    assert.equal(w.live,0)
  });
  test('Pianissimo · '+name+' · une crête isolée ne doit pas effacer une phrase entière',async t=>{
    const w=rig(),source=new Float32Array(3*block);
    source[100]=.95;
    const phrase=recording.slice(0,rate*2),gain=.008/peak(phrase);
    const start=block+rate/2,end=start+phrase.length;
    source.set(phrase.map(x=>x*gain),start);
    const out=await w.run(source);
    const dry=source.subarray(start,end),wet=out.subarray(start,end),review=w.singingPitchReview(dry,wet,rate);
    t.diagnostic('Signal entrant '+(20*Math.log10(rms(dry))).toFixed(2)+' dBFS · voix conservée '+(100*review.coverage).toFixed(2)+' % · variation '+level(wet,dry).toFixed(4)+' dB');
    assert.equal(w.live,0);assert.equal(w.calls,1);
    assert.equal(out.length,source.length);assert.equal(peak(out.subarray(2*block)),0);
    assert.ok(Math.abs(level(wet,dry))<.001);
    assert.ok(review.coverage>.95);assert.ok(review.median<.03)
  })
}
