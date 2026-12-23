'use strict';
// HIME_VOICE_REAL=1 node --test tools/voix37.test.cjs also runs the bundled
// ONNX models on the demo takes, without downloading or uploading anything.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{pathToFileURL,fileURLToPath}=require("node:url");
const {execFileSync}=require("node:child_process");
const root=path.join(__dirname,".."),studio=fs.readFileSync(path.join(root,"studio.js"),"utf8");
const worker=fs.readFileSync(path.join(root,"clone-worker.js"),"utf8");
function part(begin,end){
  const i=studio.indexOf(begin),j=studio.indexOf(end,i+1);
  assert(i>0&&j>i,begin);return studio.slice(i,j)
}
const lib=[
  part("function monoSamples(","const narratorSource="),
  part("function voiceSurvey(","$('refEdit').onclick="),
  part("function voiceWavHeader(","function renderVoiceWav("),
  part("function voiceAborted(","async function decodeVoiceSource(")
].join("\n");
const rate=44100;
const sine=(hz,i)=>Math.sin(2*Math.PI*hz*i/rate);
const tone=(seconds,hz=210)=>Float32Array.from({length:seconds*rate},(_,i)=>.2*sine(hz,i));
const initial=()=>tone(4);
async function editor(channels=[initial()],separate=async input=>[input.left.map((_,i)=>.13*sine(310,i))],previous=null){
  const ids=new Map(),files=new Map(),items=[],project={settings:{}};
  const $=id=>{
    if(!ids.has(id))ids.set(id,{focus(){},scrollIntoView(){},pause(){},setAttribute(k,v){this[k]=v}});
    return ids.get(id)
  };
  const n=channels[0].length;
  const noop=()=>{},decoded={numberOfChannels:channels.length,duration:n/rate,length:n,sampleRate:rate,getChannelData:i=>channels[i]};
  const options={project,files,$,keepRef:{},refGuide:{},window:{addEventListener:noop},maxReferenceSeconds:25,minReferenceSeconds:.5,
    clamp:(v,a,b)=>Math.max(a,Math.min(v,b)),stopVoiceAudition:noop,syncVoiceButtons:noop,refreshReferences:noop,
    dirty:noop,editVoiceSettings:noop,releaseUnusedMedia:noop,dirtyBlobs:new Set(),uid:()=>"chosen",referenceItems:()=>items,
    decodeBlob:async()=>decoded,runVoiceModel:separate,safeName:x=>x,optionalWebURL:()=>"",refImportId:0,referenceBusy:false};
  const methods=Function(...Object.keys(options),lib+"\nreturn {addReference,draft:()=>trimDraft,referenceSlice,trimEdge}")(...Object.values(options));
  await methods.addReference({name:"Audio.wav"},{},previous);
  assert.ok(methods.draft(),$("refStatus").textContent);
  return {...methods,items,$,files}
}
test("L’import privilégie le chant centré après une introduction stéréo plus forte",async()=>{
  const a=tone(23),b=a.slice();
  for(let i=0;i<rate*10;i++){
    a[i]=.62*sine(129,i)+.21*sine(70,i);
    b[i]=.62*sine(286,i)+.22*sine(70,i)
  }
  const {draft,$}=await editor([a,b]);
  assert.ok(draft().start>9.6&&draft().end>21);
  $("refSuggest").onclick();assert.equal(draft().start,0);
  assert.equal(draft().end,12);
  const reopened=await editor([a,b],undefined,{start:1,end:3});
  assert.equal(reopened.draft().start,1);assert.equal(reopened.draft().end,3)
});
test("Isoler, comparer et enregistrer le même extrait sans altérer la référence stéréo",async()=>{
  const left=initial(),right=initial(),original=left.slice();
  const {$,draft,referenceSlice,trimEdge,items,files}=await editor([left,right],async input=>{
    assert.notEqual(input.left.buffer,left.buffer);assert.notEqual(input.right.buffer,right.buffer);
    assert.equal(input.left.length,rate*3.2);
    input.left.fill(0);input.right.fill(0);
    return [input.left.map((_,i)=>.13*sine(310,i)),input.right.map((_,i)=>.14*sine(310,i))]
  });
  trimEdge("start",1);trimEdge("end",3);
  const toggle=()=>$("refIsolate").onclick(),view=()=>referenceSlice(draft()).samples;
  await toggle();
  const solo=view();
  assert.equal($("refIsolate")["aria-pressed"],"true");
  assert.equal(solo.length,rate*2);assert.notDeepEqual(solo.subarray(0,40),left.subarray(rate,rate+40));
  await toggle();assert.deepEqual(view(),left.subarray(rate,3*rate));
  await toggle();assert.equal(view(),solo);
  $("refTrimSave").onclick();assert.equal(draft(),null);assert.equal(items[0].isolated,true);
  assert.equal(items[0].sourceId,null);assert.deepEqual(left,original);assert.deepEqual(right,original);
  const wav=new DataView(await files.get("chosen").arrayBuffer());
  assert.equal(wav.byteLength,44+rate*2*2);
  for(let i=0;i<solo.length;i+=371)assert.ok(Math.abs(wav.getInt16(44+2*i,true)/32767-solo[i])<.00002)
});
test("L’annulation, le changement de plage et la fermeture ignorent un résultat retardé",async()=>{
  for(const action of ["cancel","move","close"]){
    let signal,resolve;
    const {$,draft,trimEdge}=await editor([initial()],(_,s)=>{signal=s;return new Promise(done=>{resolve=done})});
    const pending=$("refIsolate").onclick();
    await new Promise(done=>setImmediate(done));
    assert($("refTrimSave").disabled&&$("refTrimPlay").disabled);
    if(action==="cancel")await $("refIsolate").onclick();
    if(action==="move")trimEdge("start",1);
    if(action==="close")$("refTrimCancel").onclick();
    assert.equal(signal.aborted,true);
    resolve([initial()]);await pending;
    assert.equal(draft()?.clean,undefined);
    if(action!=="close")assert.equal($("refTrimSave").disabled,false)
  }
});
test("Un séparateur silencieux, indisponible ou incohérent n’écrase jamais le son",async()=>{
  for(const result of [new Float32Array(4*rate),new Float32Array(5),initial().fill(NaN),null]){
    const a=initial(),{$,draft,referenceSlice}=await editor([a],async()=>{
      if(!result)throw Error("Modèle absent.");return [result]
    });
    await $("refIsolate").onclick();
    assert.match($("refIsolateNote").textContent,/Original conservé/);
    assert.equal($("refTrimSave").disabled,false);assert.equal(draft().clean,undefined);
    assert.deepEqual(referenceSlice(draft()).samples,a)
  }
});
test("Empreintes · écarter un seul passage aberrant et garder les paires contradictoires",()=>{
  const choose=Function("self",worker+"\nreturn representativePrints")({postMessage(){}});
  const pick=values=>choose(values.map(v=>new Float32Array(256).fill(v)));
  assert.deepEqual(pick([1,1.01,2,1.03]),[true,true,false,true]);
  assert.deepEqual(pick([1,2]),[true,true]);
  assert.deepEqual(pick([1,2,3,4]),[true,true,true,true])
});
if(process.env.HIME_VOICE_REAL==="1")test("Modèles embarqués · isoler l’alto et convertir une phrase de soprano",async t=>{
  const base=pathToFileURL(root+path.sep).href;
  const ort=await import(base+"recognition/ort.bundle.min.mjs");
  ort.env.wasm.numThreads=1;
  ort.env.wasm.wasmPaths={mjs:base+"recognition/ort-wasm-simd-threaded.jsep.mjs",wasm:base+"recognition/ort-wasm-simd-threaded.jsep.wasm"};
  ort.env.wasm.wasmBinary=fs.readFileSync(path.join(root,"recognition","ort-wasm-simd-threaded.jsep.wasm"));
  const local=async url=>{
    assert(url.startsWith(base+"voice-model/"));
    return {ok:true,arrayBuffer:async()=>fs.readFileSync(fileURLToPath(url))}
  };
  const ops=Function("self","fetch","ort",worker+`
    runtime=ort;
    return {separateSingerChannels,loadModels,targetPrint,sourcePrint,revoice,voiceColourDistance,voiceColourProfile,
      referenceColour,colourSinging,finishClone,singingPitchReview,medianPitch,close:async()=>{for(const session of [stemSession,converter,encoder])await session?.release()}}
  `)({postMessage(){}},local,ort);
  const read=(name,r)=>{
    const a=execFileSync("ffmpeg",["-v","error","-i",path.join(root,"exemples","chant",name+".wav"),"-ac","1","-ar",String(r),"-f","f32le","pipe:1"],{maxBuffer:4000000});
    return new Float32Array(a.buffer,a.byteOffset,a.byteLength/4)
  };
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0)/a.length;
  const similarity=(a,b)=>dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b));
  const dist=(a,b)=>Math.sqrt(dot(a,a)+dot(b,b)-2*dot(a,b));
  let ref,sp,wetPrint;
  try{
    const target=read("alto",rate).slice(0,rate*4);
    const mixed=target.map((x,i)=>x+.042*sine(62,i)+.03*sine(93,i));
    const [solo]=await ops.separateSingerChannels(mixed,null,base);
    const a=similarity(target,mixed),b=similarity(target,solo);
    t.diagnostic("Corrélation avec la prise propre pour ce mélange de test · "+a.toFixed(3)+" → "+b.toFixed(3));
    assert(b>a+.04);
    await ops.loadModels(base);
    const r=22050,target2=read("alto",r),src=read("soprano",r).slice(0,r*3),kept=[];
    ref=await ops.targetPrint(target2,kept);sp=await ops.sourcePrint(src);
    const colour=ops.referenceColour(kept);
    const output=await ops.revoice(src,null,ref.data,{sourcePrint:sp.data,strength:1.2});
    const previous=ops.colourSinging(output,r,colour,1.2);
    const final=ops.finishClone(output,r,colour,1.2,src,0);
    const pitch=ops.singingPitchReview(src,final,r),prior=ops.singingPitchReview(src,previous,r);
    const oldPrint=await ops.sourcePrint(previous);
    const oldDistance=dist(ref.data,oldPrint.data);oldPrint.dispose();
    t.diagnostic("Ancienne distance de référence · "+oldDistance.toFixed(3)+" · couverture du chant "+(prior.coverage*100).toFixed(1)+" % → "+(pitch.coverage*100).toFixed(1)+" % · écart P90 "+pitch.p90?.toFixed(2)+" cents");
    assert(pitch.coverage>.90&&pitch.median<10&&pitch.p90<75);
    const compare=s=>ops.voiceColourDistance(ops.voiceColourProfile(s,r),colour);
    wetPrint=await ops.sourcePrint(final);
    assert(dist(ref.data,wetPrint.data)<Math.min(oldDistance,dist(ref.data,sp.data)));
    t.diagnostic("Écart spectral avec la prise cible · "+compare(src).toFixed(2)+" → "+compare(final).toFixed(2)+" dB");
    t.diagnostic("Distance entre empreintes du modèle · "+dist(ref.data,sp.data).toFixed(3)+" → "+dist(ref.data,wetPrint.data).toFixed(3));
    assert.equal(final.length,src.length);assert(final.every(Number.isFinite));
    assert(compare(final)<compare(src));
    assert(Math.abs(Math.log2(ops.medianPitch(src,r)/ops.medianPitch(final,r)))<.05)
  }finally{for(const tensor of [ref,sp,wetPrint])tensor?.dispose();await ops.close()}
});
