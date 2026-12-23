'use strict';
// No online inference. The two licensed, time-matched recordings of Locus iste
// are used with the local quick timbre engine. No converted audio is retained.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.dirname(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'));
const studio=fs.readFileSync(path.join(root,'studio.js'),'utf8');
const worker=fs.readFileSync(path.join(root,'clone-worker.js'),'utf8');
const self={postMessage(data){self.result=data}};
const {vocalPitchTrack,keepVocalMelody,singingPitchReview,quickSinging,quickSingerProfile}=
  Function('self',worker+'\nreturn {vocalPitchTrack,keepVocalMelody,singingPitchReview,quickSinging,quickSingerProfile}')(self);
const polishStart=studio.indexOf('function voicePolishRecipe('),polishEnd=studio.indexOf('function voiceMixParams(',polishStart);
assert.ok(polishEnd>polishStart && polishStart>0);
const buildPolish=run=>Function('runVoiceModel',studio.slice(polishStart,polishEnd)+'\nreturn {voicePolishRecipe,polishSummary,reviewVoicePitch}')(run);
const {voicePolishRecipe}=buildPolish();
const rate=22050;
function generated(hz,vibrato=.026,seconds=1.5){
  let phase=0;
  return Float32Array.from({length:Math.round(rate*seconds)},(_,i)=>{
    const freq=hz*(1+vibrato*Math.sin(2*Math.PI*5*i/rate));
    phase+=freq*2*Math.PI/rate;
    return .22*(Math.sin(phase)+.45*Math.sin(phase*2)+.18*Math.cos(phase*3))
  })
}
function errorP90(input,hz,vibrato=.026){
  const hop=198,periods=vocalPitchTrack(input,rate,hop),errors=[];
  for(let i=5;i<periods.length-5;i++){
    const expected=hz*(1+vibrato*Math.sin(i*hop/rate*2*Math.PI*5));
    if(periods[i])errors.push(Math.abs(1200*Math.log2(periods[i]*expected/rate)))
  }
  assert.ok(errors.length>=.85*periods.length,'Trop peu de points comparables');
  return errors.sort((a,b)=>a-b)[Math.floor(.90*errors.length)]
}
test('Chant · vibrato de 5 Hz dans le grave, le médium et le suraigu',t=>{
  for(const hz of [110,220,440,740,871,998,1025]){
    const dry=generated(hz),wrong=generated(hz*1.08,0),wet=keepVocalMelody(dry,wrong,rate);
    const original=errorP90(dry,hz),corrected=errorP90(wet,hz);
    assert.ok(original<4 && corrected<12,'Écart du vibrato à '+hz+' Hz');
    assert.equal(wet.length,dry.length);assert.ok(wet.every(Number.isFinite));
    t.diagnostic(hz+' Hz · erreur absolue en cents au 90e centile, analyse '+original.toFixed(2)+', correction '+corrected.toFixed(2))
  }
});
test('Chant · note décalée dans un passage lié, même si la dérive moyenne est faible',()=>{
  const dry=generated(280,0,3),wet=dry.slice(),off=generated(304,0,.25);
  wet.set(off,rate);
  const out=keepVocalMelody(dry,wet,rate);
  const part=a=>a.subarray(rate+800,rate+4800);
  assert.ok(errorP90(wet,280,0)<5);
  const track=keep=>vocalPitchTrack(part(keep),rate,198).filter(Boolean).map(p=>Math.abs(1200*Math.log2(280*p/rate))).sort();
  const before=track(wet),after=track(out);
  assert.ok(before.length>10 && before[8]>100);assert.ok(after.length>10 && after[8]<8)
});
test('Chant · niveau corrigé progressivement, limite de trois dB, aucune réinjection dans une pause',t=>{
  const dry=generated(330,.02,6),wet=dry.map((v,i)=>i<rate*2?v*.5:i<rate*4?v:v*2);
  const recipe=voicePolishRecipe(dry,wet,rate);
  const db=v=>20*Math.log10(v),gainAt=t=>db(recipe.gain[Math.floor(t*rate/recipe.hop)]);
  assert.ok(gainAt(1)>2.8 && gainAt(5)<-2.8);
  assert.ok(Math.abs(gainAt(3))<.1);
  assert.ok(recipe.gain.every((g,i,a)=>Math.abs(db(g))<3.001&&(!i||Math.abs(db(g/a[i-1]))<.4)));
  t.diagnostic('Ajustement en dB sur trois niveaux de syllabes '+[1,3,5].map(t=>gainAt(t).toFixed(2)).join(' / '));
  const silent=voicePolishRecipe(dry,new Float32Array(dry.length),rate);
  assert.ok(silent.gain.every(g=>g===1));assert.equal(silent.adjustedSeconds,0);
  const unchanged=voicePolishRecipe(dry,dry.map(v=>.25*v),rate);
  assert.ok(unchanged.gain.every(g=>Math.abs(1-g)<1e-5))
});
test('Chant · mesure de justesse, transposition d’une octave et manque de couverture',async()=>{
  const dry=generated(233),wet=generated(466);
  const plain=singingPitchReview(dry,wet,rate);
  assert.ok(plain.median>1190 && plain.median<1210);
  await self.onmessage({data:{engine:'pitch-review',source:dry,reference:wet,rate,shift:12}});
  const shifted=self.result.profile;
  assert.ok(shifted.median<2 && shifted.coverage>.95);
  for(const input of [new Float32Array(wet.length),wet.map((v,i)=>i<rate*.5?v:0)]){
    const r=singingPitchReview(dry,input,rate);
    assert.ok(r.coverage<.45);assert.equal(r.median,null);assert.equal(r.p90,null)
  }
});
test('Préécoute · diagnostic indépendant, cache sans détacher les pistes, annulation et panne de mesure',async()=>{
  const vocal=generated(220),changed=generated(440),controller=new AbortController();
  const layers={buffer:{sampleRate:rate},vocal,changed,shift:12,polish:voicePolishRecipe(vocal,changed,rate)};
  let calls=0;
  const {reviewVoicePitch,polishSummary}=buildPolish(async data=>{
    calls++;
    assert.notEqual(data.source,vocal);assert.notEqual(data.reference,changed);
    assert.equal(data.shift,12);assert.equal(data.engine,'pitch-review');
    await self.onmessage({data});return self.result.profile
  });
  await reviewVoicePitch(layers,controller.signal);await reviewVoicePitch(layers,controller.signal);
  assert.equal(calls,1);assert.match(polishSummary(layers.polish),/cent[s] sur \d+ %/);
  const faulty=buildPolish(async()=>{throw Error('Indisponible')});
  delete layers.polish.review;
  await faulty.reviewVoicePitch(layers,controller.signal);
  assert.match(polishSummary(layers.polish),/indisponible/);
  delete layers.polish.review;controller.abort();
  await assert.rejects(faulty.reviewVoicePitch(layers,controller.signal))
});
function take(name){
  const file=path.join(root,'exemples','chant',name+'.wav');
  const raw=execFileSync('ffmpeg',['-v','error','-i',file,'-ac','1','-ar',String(rate),'-f','f32le','pipe:1']);
  const data=new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength));
  assert.equal(data.length,8*rate);
  return data
}
for(const [a,b] of [['soprano','alto'],['alto','soprano']]){
  test('Locus iste · chant réel · timbre rapide de '+a+' vers '+b,t=>{
    const dry=take(a),ref=take(b),prior=dry.slice();
    const [changed]=quickSinging([dry],rate,quickSingerProfile(ref,rate),()=>{});
    assert.equal(changed.length,dry.length);assert.deepEqual(dry,prior);
    const review=singingPitchReview(dry,changed,rate);
    let delta=0,energy=0,peak=0;
    for(let i=0;i<dry.length;i++){
      energy+=dry[i]**2;delta+=(changed[i]-dry[i])**2;peak=Math.max(peak,Math.abs(changed[i]))
    }
    assert.ok(delta/energy>.001 && peak>0 && Number.isFinite(peak));
    assert.ok(review.commonSeconds>4 && review.coverage>.88);
    assert.ok(Number.isFinite(review.median) && review.median<10 && review.p90<40);
    t.diagnostic(a+' vers '+b+' · '+review.commonSeconds.toFixed(2)+' s comparées, couverture '+(review.coverage*100).toFixed(1)+' %, écart médian '+review.median.toFixed(2)+' cents, P90 '+review.p90.toFixed(2)+' cents. Cette mesure ne quantifie pas la ressemblance du timbre.')
  })
}
