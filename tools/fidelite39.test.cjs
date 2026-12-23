'use strict';
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{pathToFileURL,fileURLToPath}=require("node:url");
const {execFileSync}=require("node:child_process");
const root=path.join(__dirname,".."),studio=fs.readFileSync(path.join(root,"studio.js"),"utf8");
const worker=fs.readFileSync(path.join(root,"clone-worker.js"),"utf8");
const ops=Function('self',worker+'\nreturn {correctedPrint,printDistance,voicePilot,preferTimbre,toneProfile,matchVoiceTexture,medianPitch}')({postMessage(){}});
const rate=22050;
const sine=(hz,i)=>Math.sin(2*Math.PI*hz*i/rate);
const tone=(hz,bend)=>Float32Array.from({length:rate*3},(_,i)=>i<rate||i>rate*2?.18*sine(hz,i)+bend*sine(4*hz,i):0);
function code(from,to){
  const a=studio.indexOf(from),b=studio.indexOf(to,a+1);
  assert(a>0 && b>a);return studio.slice(a,b)
}
test('Calibrage · comparer le timbre sans accepter une perte de notes, de niveau ou de couverture',()=>{
  const base={distance:.5,colour:4,level:.05,pitch:{coverage:.96,median:4,p90:16}};
  const gain={...base,distance:.43,colour:3.7};
  assert.ok(ops.preferTimbre(gain,base));
  for(const candidate of [null,base,{...gain,level:0},{...gain,colour:6},{...gain,distance:.51},{...gain,colour:NaN}]){
    assert.equal(ops.preferTimbre(candidate,base),false)
  }
  for(const test of [{median:null},{coverage:.7},{median:14},{p90:1210}]){
    assert.equal(ops.preferTimbre({...gain,pitch:{...gain.pitch,...test}},base),false)
  }
  const b=new Float32Array(256).fill(1),a=b.map(x=>x-.24),dark=b.map(x=>x-36);
  const c=ops.correctedPrint(b,a,dark,1);
  assert(ops.printDistance(c,b)<=ops.printDistance(b,a)*.651);
  assert.deepEqual(ops.correctedPrint(b,a,b,1),b);assert.equal(b[0],1)
});
test('Fidélité · une longue chanson utilise trois secondes chantées au niveau de la prise',()=>{
  const sung=tone(280,.05),song=new Float32Array(rate*30);
  for(let n=0;n<rate*4;n++)song[n+rate*16]=.13*sine(220,n);
  const part=ops.voicePilot(song,rate);
  assert.equal(ops.voicePilot(sung,rate),sung);
  assert.equal(part.length,rate*3);assert.equal(part.buffer,song.buffer);
  assert(part.byteOffset/4>=rate*16 && part.byteOffset/4<=rate*17);
  assert(Math.abs(ops.medianPitch(part,rate)-220)<3)
});
test('Harmoniques et souffle · rapprocher les partiels sans transposer, saturer ou remplir les silences',()=>{
  const source=tone(260,.025),target=tone(260,.10);
  const ref=ops.toneProfile(target,rate),dry=ops.toneProfile(source,rate);
  const wet=ops.matchVoiceTexture(source,rate,ref);
  assert(wet.every(Number.isFinite));assert(wet.every(v=>Math.abs(v)<1));
  assert.equal(wet.length,source.length);assert(wet.subarray(rate,rate*2).every(v=>v===0));
  assert(Math.abs(ops.medianPitch(wet,rate)-260)<3);
  assert(ops.printDistance(ops.toneProfile(wet,rate),ref)<ops.printDistance(dry,ref));
  assert.equal(ops.matchVoiceTexture(source,rate,null),source);
  assert.equal(ops.toneProfile(new Float32Array(rate),rate),null)
});
test('Aperçu et rendu · réutiliser le court essai, partager les coefficients sur la chanson, ignorer une transposition et respecter une annulation',async()=>{
  const body=code('async function cloneVocal(','async function renderReference(')+'\nreturn cloneVocal';
  const audio=new Float32Array(rate*2),short=audio.map(()=>.08);
  const original=new Float32Array(256).fill(1),adjusted=original.map(()=>.6),calls=[];
  let shift=0,response={sourcePrint:original,embedding:adjusted,changed:short,choice:'both'};
  const deps={
    voiceShift:async()=>shift,singerReferenceProfile:async()=>({embedding:original,colour:{}}),resampleVoice:async x=>x,
    parallelRevoice:async(a,job)=>{calls.push(job.profile===adjusted?'adjusted':'standard');return a.slice()},
    runVoiceModel:async job=>{
      calls.push(job.engine);
      if(job.engine==='clone-source')return original;
      if(job.engine==='clone-colour'){calls.push(!!job.texture);return job.source}
      if(response instanceof Error)throw response;
      assert.notEqual(job.source.buffer,audio.buffer);
      return response
    }
  };
  const clone=Function(...Object.keys(deps),body)(...Object.values(deps));
  const run=()=>clone(audio,{},rate,new AbortController().signal,()=>{},{fidelity:true});
  assert.equal(await run(),short);assert.deepEqual(calls.splice(0),['clone-fit']);
  response.changed=null;await run();assert.deepEqual(calls.splice(0),['clone-fit','adjusted','clone-colour',true]);
  shift=-12;await run();assert.deepEqual(calls.splice(0),['clone-source','standard','clone-colour',false]);
  shift=0;response=new Error('Mémoire');await run();
  assert.deepEqual(calls.splice(0),['clone-fit','clone-source','standard','clone-colour',false]);
  response=new DOMException('Arrêt','AbortError');await assert.rejects(run(),{name:'AbortError'});
  assert.deepEqual(calls,['clone-fit'])
});
test('Réglages · changer la fidélité invalide le timbre mémorisé, y compris au changement de mix',()=>{
  const controls={},$=id=>controls[id]??={value:0,checked:false};
  const {voiceSettings,sameVoice}=Function('$','activeReference',code('function voiceSettings()','function voiceAborted(')+'\nreturn {voiceSettings,sameVoice}')($,()=>({id:'s'}));
  $('voiceMode').value='clone';$('refPitch').value='0';$('voiceFidelity').checked=true;
  const detailed=voiceSettings();assert.equal(detailed.fidelity,true);
  $('voiceFidelity').checked=false;assert(!sameVoice(detailed,voiceSettings(),true));
  $('voiceFidelity').checked=true;$('refPitch').value='12';assert(!voiceSettings().fidelity);
  $('refPitch').value='0';$('voiceMode').value='neural';assert(!voiceSettings().fidelity)
});
if(process.env.HIME_VOICE_REAL==="1")test("Deux prises réelles · conversion locale dans les deux sens et comparaison au premier rendu",async t=>{
  const base=pathToFileURL(root+path.sep).href;
  const ort=await import(base+"recognition/ort.bundle.min.mjs");
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths={mjs:base+"recognition/ort-wasm-simd-threaded.jsep.mjs",wasm:base+"recognition/ort-wasm-simd-threaded.jsep.wasm"};
  ort.env.wasm.wasmBinary=fs.readFileSync(path.join(root,"recognition","ort-wasm-simd-threaded.jsep.wasm"));
  const local=async url=>{
    assert(url.startsWith(base+"voice-model/"));
    return {ok:true,arrayBuffer:async()=>fs.readFileSync(fileURLToPath(url))}
  };
  const read=name=>{
    const a=execFileSync("ffmpeg",["-v","error","-i",path.join(root,"exemples","chant",name+".wav"),"-ac","1","-ar",String(rate),"-f","f32le","pipe:1"],{maxBuffer:4000000});
    return new Float32Array(a.buffer,a.byteOffset,a.byteLength/4)
  };
  const measurements=new Map();
  const box={postMessage(v,list){
    if(v.type==='error')throw Error(v.message);
    if(v.type==='result'){
      box.metric=measurements.get(v.profile?.changed);
      box.result=structuredClone(v,{transfer:list})
    }
  }};
  const close=Function('self','fetch','ort','measurements',worker+`
    runtime=ort;
    const measure=trialMeasure;
    trialMeasure=async(...args)=>{
      const result=await measure(...args);
      measurements.set(args[1],result);
      return result
    };
    return async()=>{for(const session of [encoder,converter])await session?.release()}
  `)(box,local,ort,measurements);
  try{
    let gains=0;
    for(const name of ["alto","soprano"]){
      const dry=read(name),target=read(name==='alto'?'soprano':'alto');
      await box.onmessage({data:{base,engine:'clone-profile',reference:target}});
      const profile=structuredClone(box.result.profile);
      measurements.clear();
      await box.onmessage({data:{base,engine:'clone-fit',source:dry,profile,strength:1}});
      const {choice,changed,limited}=box.result.profile;
      assert(!limited);assert.equal(changed.length,dry.length);assert(changed.every(Number.isFinite));
      const first=measurements.values().next().value,last=box.metric;
      const desc=m=>[m.distance,m.colour,m.pitch.median,m.pitch.coverage].map(x=>x.toFixed(3)).join(" / ");
      t.diagnostic(name+" · "+choice+" · distance, dB, cents, couverture · "+desc(first)+" → "+desc(last));
      assert(last.pitch.median<10 && last.pitch.p90<60 && last.pitch.coverage>.90);
      assert(last.distance<=first.distance+.001 && last.colour<=first.colour+.18);
      if(last.distance<first.distance && last.colour<first.colour)gains++
    }
    assert(gains>=1)
  }finally{await close()}
});
test('Passage de calibrage · éviter une intro forte sans voix et préférer le chant moins fort',()=>{
  let seed=123;
  const song=new Float32Array(rate*24);
  for(let i=0;i<rate*8;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    song[i]=.26*(seed/4294967296-.5);
    song[i+rate*8]=.35*sine(152,i);
    song[i+rate*16]=(.034+.01*sine(4,i))*sine(308,i)+.017*sine(616,i)
  }
  assert(ops.voicePilot(song,rate).byteOffset/4>=rate*16)
});
