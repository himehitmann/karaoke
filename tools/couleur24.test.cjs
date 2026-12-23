'use strict';
// A separate test of the post-processor using the actual recordings as input.
// The ONNX conversion upstream is checked in the browser, not measured here.
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.dirname(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'));
const studio=fs.readFileSync(path.join(root,'studio.js'),'utf8');
const test=require('node:test'),assert=require('node:assert/strict');
const src=fs.readFileSync(path.join(root,'clone-worker.js'),'utf8');
const self={postMessage(v){self.result=v}};
const {voiceColourProfile,colourSinging,complexFFT,singingPitchReview}=Function('self',src+'\n return {voiceColourProfile,colourSinging,complexFFT,singingPitchReview}')(self);
const rate=22050;
function take(name){
  const buf=execFileSync('ffmpeg',['-v','error','-i',path.join(root,'exemples','chant',name+'.wav'),'-f','f32le','-ar',String(rate),'-ac','1','pipe:1']);
  return new Float32Array(buf.buffer,buf.byteOffset,buf.byteLength/4)
}
// Independent long-term average spectral distance (LTAS). Assess octave-wide
// bands with smooth shoulders, not the Bark bands or frame weights used by the processor.
function energyProfile(samples){
  const n=2048,fft=complexFFT(n),power=new Float64Array(n/2),a=new Float32Array(n),b=a.slice();
  for(let i=0;i+n<samples.length;i+=n/4){
    b.fill(0);
    for(let k=0;k<n;k++)a[k]=samples[i+k]*(.5-.5*Math.cos(k*2*Math.PI/n));
    fft(a,b);
    for(let k=1;k<n/2;k++)power[k]+=a[k]**2+b[k]**2
  }
  const spectrum=[];
  for(let hz=380;hz<8500;hz*=2**(1/3)){
    let e=0;
    for(let k=1;k<n/2;k++){
      const d=Math.log2(k*rate/(n*hz));
      e+=power[k]*Math.exp(-.5*(d/.34)**2)
    }
    spectrum.push(10*Math.log10(e+1e-14))
  }
  const mean=spectrum.reduce((a,b)=>a+b)/spectrum.length;
  return spectrum.map(v=>v-mean)
}
function distance(s,t){
  const a=energyProfile(s),b=energyProfile(t);
  return Math.sqrt(a.reduce((sum,v,i)=>sum+(v-b[i])**2,0)/a.length)
}
const rms=s=>Math.sqrt(s.reduce((a,b)=>a+b*b,0)/s.length);
for(const [a,b] of [['soprano','alto'],['alto','soprano']]){
  test('Enveloppe · Locus iste · '+a+' vers '+b,t=>{
    const d=take(a),r=take(b),original=d.slice(),target=voiceColourProfile(r,rate);
    const c=colourSinging(d,rate,target,1);
    assert.deepEqual(d,original);
    assert.equal(d.length,c.length);
    assert.ok(c.every(v=>Number.isFinite(v) && Math.abs(v)<=1));
    const before=distance(d,r),after=distance(c,r),db=20*Math.log10(rms(c)/rms(d));
    const review=singingPitchReview(d,c,rate);
    assert.ok(after<.8*before,'Rapprochement spectral trop faible');
    assert.ok(Math.abs(db)<.2,'Niveau sonore modifié');
    assert.ok(review.coverage>.94 && review.median!==null && review.median<4 && review.p90<25);
    t.diagnostic('Correction seule · écart spectral LTAS '+before.toFixed(2)+' → '+after.toFixed(2)+' dB · niveau '+db.toFixed(3)+' dB · erreur mélodique médiane '+review.median.toFixed(2)+' cents, P90 '+review.p90.toFixed(2)+', couverture '+(review.coverage*100).toFixed(1)+' %. Ni mesure d’identité ni évaluation du convertisseur ONNX.')
  })
}

test('Silence, voyelles, intensité, consonnes et protection de la référence',()=>{
  let seed=92,phase=0;
  const dry=Float32Array.from({length:rate*3},(_,i)=>{
    const t=i/rate;phase+=Math.PI*2*(191+8*Math.sin(2*Math.PI*5*t))/rate;
    if(t<1.6)return .12*Math.sin(phase)+.053*Math.cos(2*phase)+.011*Math.sin(5*phase);
    if(t<2.1)return 0;
    seed=(1664525*seed+1013904223)>>>0;return .04*(seed/4294967296-.5)
  });
  const ref=take('soprano'),copy=ref.slice(),target=voiceColourProfile(ref,rate);
  const a=colourSinging(dry,rate,target,.6),b=colourSinging(dry,rate,target,1.3);
  assert.deepEqual(ref,copy);
  assert.equal(voiceColourProfile(new Float32Array(rate),rate),null);
  assert.equal(colourSinging(dry,rate,null),dry);
  assert.equal(colourSinging(dry,rate,voiceColourProfile(dry,rate)),dry);
  assert.equal(colourSinging(dry,rate,target,0),dry);
  assert.equal(colourSinging(dry,rate*2,target),dry);
  assert.ok(b.slice(Math.ceil(rate*1.6),Math.floor(rate*2.1)).every(x=>x===0));
  assert.deepEqual(b.slice(Math.ceil(rate*2.2)),dry.slice(Math.ceil(rate*2.2)));
  assert.ok(distance(a,dry)<distance(b,dry));
  assert.ok(singingPitchReview(dry,b,rate).p90<10)
});

test('Le modèle local fournit les coefficients et une enveloppe indépendante, sans changer la destination des tenseurs',async()=>{
  let allocated=0;
  class Tensor{
    constructor(type,data,shape){this.data=data;this.shape=shape;allocated++}
    dispose(){allocated--}
  }
  const encoder={run:async({spec})=>{
    assert.equal(spec.shape[2],513);
    return {se:new Tensor('float32',Float32Array.from({length:256},(_,i)=>spec.data[i]),[1,256])}
  }};
  const box={postMessage(v){box.result=v}};
  const setup=Function('self',src+'\nreturn (rt,enc)=>{runtime=rt;encoder=enc;converter={}}')(box);
  setup({Tensor},encoder);
  const ref=take('alto');
  await box.onmessage({data:{engine:'clone-profile',reference:ref}});
  const profile=box.result.profile;
  assert.equal(profile.embedding.length,256);assert.ok(profile.colour.mean.length>20);
  await box.onmessage({data:{engine:'clone-source',source:ref}});
  assert.deepEqual(profile.embedding,box.result.profile);assert.equal(allocated,0);
  const original=take('soprano');
  await box.onmessage({data:{engine:'clone-colour',source:original,profile:profile.colour,strength:1}});
  const wet=box.result.changed;assert.equal(wet.length,original.length);
  await box.onmessage({data:{engine:'pitch-review',source:original,reference:wet,rate,colour:profile.colour}});
  const review=box.result.profile;
  assert.ok(Number.isFinite(review.before) && review.after<review.before);
  await box.onmessage({data:{engine:'pitch-review',source:original,reference:new Float32Array(original.length),rate,colour:profile.colour}});
  assert.equal(box.result.profile.after,undefined)
});

test('Traitement local · une seule correction après assemblage des passages, y compris à 48 kHz',async()=>{
  const a=studio.indexOf('async function cloneVocal('),b=studio.indexOf('async function renderReference(',a);
  assert.ok(a>0 && b>a);
  const raw=new Float32Array(48000),ref={},colour={},embedding=new Float32Array(256),calls=[];
  let final,seen;
  const params={
    voiceShift:async()=>0,
    singerReferenceProfile:async()=>({embedding,colour}),
    resampleVoice:async(x,from,to,n)=>{calls.push('rate'+to);return new Float32Array(n??x.length*to/from)},
    parallelRevoice:async(x,opts)=>{calls.push('assemble');assert.equal(opts.profile,embedding);return x.slice()},
    runVoiceModel:async ({engine,source,profile,strength})=>{
      calls.push(engine);
      if(engine==='clone-source')return new Float32Array(256);
      assert.equal(strength,1.25);assert.equal(profile,colour);assert.equal(source.length,rate);
      return source
    }
  };
  const clone=Function(...Object.keys(params),studio.slice(a,b)+'\nreturn cloneVocal')(...Object.values(params));
  final=await clone(raw,ref,48000,new AbortController().signal,()=>{},{strength:125,onColour:v=>{seen=v}});
  assert.equal(seen,colour);assert.equal(final.length,raw.length);
  assert.deepEqual(calls,['rate22050','clone-source','assemble','clone-colour','rate48000'])
});
