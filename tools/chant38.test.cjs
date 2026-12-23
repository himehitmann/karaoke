'use strict';
// Exercise the worker boundaries and the actual overlap / pitch paths. The
// simulated vocoder keeps the PCM and adds a small amount of its frame noise.
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const studio=fs.readFileSync(path.join(__dirname,"../studio.js"),"utf8");
const worker=fs.readFileSync(path.join(__dirname,"../clone-worker.js"),"utf8");
function rig(){
  return Function("self",worker+`
    let pcm,calls=0;
    const spectrum=voiceSpectrum;
    voiceSpectrum=(wave,...args)=>{pcm=wave;return spectrum(wave,...args)};
    class Tensor{constructor(type,data){this.data=data} dispose(){}}
    runtime={Tensor};converter={run({noise}){
      calls++;
      const wav=pcm.map((x,i)=>x*(1+.002*noise.data[i>>8]));
      return {wav:new Tensor("float32",wav)}
    }};
    return {get calls(){return calls},revoice,quickSingerProfile,voiceColourProfile,
      voiceColourDistance,keepVocalMelody,singingPitchReview,medianPitch}
  `)({postMessage(){}})
}
const rate=22050,note=(i,f)=>Math.sin(i*f*2*Math.PI/rate),block=280*256;
function assemble(source,workers,failAt=-1){
  const events=[],states=Array.from({length:workers},rig);
  const a=studio.indexOf("async function parallelRevoice("),b=studio.indexOf("function dispatchVoiceModel(",a);
  assert.ok(a>=0&&b>a);
  const handle=async (k,data,signal,progress)=>{
    if(signal.aborted)throw signal.reason;
    if(k===failAt)throw Error('mémoire indisponible');
    const before=data.source.length;
    const out=await states[k].revoice(data.source,null,data.profile,data);
    events.push({k,before,after:out.length});
    progress("OK",1);
    return out
  };
  const make=Function('clonePoolSize','poolDispatch','runVoiceModel','releaseClonePool',
    studio.slice(a,b)+'\nreturn parallelRevoice')(()=>workers,(i,...args)=>handle(i+1,...args),(...args)=>handle(0,...args),()=>{});
  const profile=new Float32Array(256);
  return make(source,{profile,sourcePrint:profile,strength:1},new AbortController().signal,()=>{}).then(track=>({events,track}))
}
test("Conversion longue · mémoire proportionnelle à la durée, raccords identiques au traitement séquentiel",async t=>{
  const dry=new Float32Array(18*block+311);
  // A full rest, a quiet neighbouring phrase and an incomplete final segment.
  for(let i=0;i<dry.length;i++){
    const j=Math.floor(i/block);
    dry[i]=(j===6||j===7?0:j===12?.0012:.12)*note(i,245)
  }
  dry[400]=.94;
  const original=dry.slice(),single=await assemble(dry,1),multi=await assemble(dry,4);
  assert.deepEqual(dry,original);assert.equal(multi.events.length,4);
  const transfer=multi.events.reduce((s,e)=>s+e.before+e.after,0);
  t.diagnostic('Transferts entrée + sortie pour quatre moteurs, en durées de piste · '+(transfer/dry.length).toFixed(2));
  assert.ok(transfer<2.6*dry.length);
  assert.equal(multi.track.length,single.track.length);
  let worst=0;
  for(let i=0;i<dry.length;i++)worst=Math.max(worst,Math.abs(multi.track[i]-single.track[i]));
  assert.ok(worst<2e-7,String(worst))
});
test("Défaillance parallèle · reprise sur un seul moteur avec l’enregistrement intact",async()=>{
  const dry=Float32Array.from({length:rate*13},(_,i)=>.12*note(i,318));
  const [normal,retried]=await Promise.all([assemble(dry,1),assemble(dry,3,1)]);
  assert.deepEqual(retried.track,normal.track)
});
test("Notes perdues · seul le passage instable est reconstruit, sans décaler le suivant ni effacer le silence",async()=>{
  let result;
  const methods=Function("self",worker+'\nreturn {voiceColourProfile,medianPitch,colourSinging}')({postMessage(){}});
  const service={postMessage(data){result=data}};
  Function("self",worker)(service);
  const target=Float32Array.from({length:rate*3},(_,i)=>.1*note(i,310)+.066*note(i,930)+.016*note(i,2170));
  const profile=methods.voiceColourProfile(target,rate);
  const source=target.map((_,i)=>i>=rate*1.35&&i<rate*1.70?0:.18*note(i,520)+.012*note(i,1560));
  const output=source.map((x,i)=>i<rate*1.35?.086*note(i,260)+.027*note(i,780):x);
  const render=async(reference,shift=0)=>{
    await service.onmessage({data:{engine:"clone-colour",source:output.slice(),reference,profile,shift,strength:1}});
    assert.equal(result.type,'result',result.message);
    return result.changed
  };
  const expected=methods.colourSinging(output,rate,profile,1);
  const actual=await render(source);
  const f0=methods.medianPitch(actual.slice(0,rate),rate);
  assert.ok(Math.abs(f0-520)<2,'Note perdue, fréquence mesurée '+f0);
  assert.ok(actual.every(Number.isFinite));
  assert.notDeepEqual(actual.slice(0,rate),source.slice(0,rate));
  assert.deepEqual(actual.slice(2*rate),expected.slice(2*rate));
  assert.ok(actual.slice(Math.floor(rate*1.42),Math.floor(rate*1.62)).every(x=>x===0));
  assert.deepEqual(await render(source,-12),expected);
  assert.deepEqual(await render(undefined),expected)
});
function compareRig(){
  let nodes=[],buttons={},audition={controller:new AbortController()};
  const $=key=>buttons[key]??={hidden:true,checked:false,setAttribute(k,v){this[k]=v}};
  const buffer=(n,l,rate)=>{const a=Array.from({length:n},()=>new Float32Array(l));
    return {getChannelData:i=>a[i],copyToChannel:(x,i)=>a[i].set(x),numberOfChannels:n,sampleRate:rate,length:l}
  };
  function node(data={}){
    const x={...data,start(...args){this.startAt=args},connect(y){this.target=y},stop(){this.stopped=true},disconnect(){this.target=null}};
    nodes.push(x);return x
  }
  const context={currentTime:3,destination:{},createBuffer:buffer,createBufferSource:()=>node(),createGain:()=>node({
    gain:{value:1,setTargetAtTime(v,t,tc){this.target={v,t,tc}}}
  })};
  const source=context.createBufferSource(),mix=buffer(2,rate*2,rate),solo=new Float32Array(rate).fill(.25);
  mix.getChannelData(0).fill(.2,rate);mix.getChannelData(1).fill(.15,rate);
  audition.source=source;source.buffer=buffer(1,rate,rate);source.buffer.getChannelData(0).fill(.25);
  const part=(first,last)=>studio.slice(studio.indexOf(first),studio.indexOf(last,studio.indexOf(first)+1));
  const controls=Function("voiceAudition","voiceContext","$",`
    let voiceReplayTimer=0;const syncVoiceButtons=()=>{},clamp=(v,a,b)=>Math.max(a,Math.min(v,b));
    ${part("function stopVoiceAudition()","function voiceExcerptStart(")}
    ${part("function voiceCompareGain(","async function listenToVoice(")}
    return {start:prepareVoiceComparison,pick:selectVoiceComparison,loop:loopVoiceComparison,stop:stopVoiceAudition}
  `)(audition,context,$);
  return {nodes,controls,audition,mix,solo,$}
}
test("Comparaison A/B · mêmes instants, voix isolée ou mix, bascule et boucle sans relancer le moteur",()=>{
  for(const mode of ["wet","solo"]){
    const {nodes,controls,audition,mix,solo,$}=compareRig();
    audition.mode=mode;
    const when=controls.start(audition,mix,rate,rate,{vocal:solo});
    const dry=nodes.find(x=>x.buffer&&x!==audition.source);
    audition.source.start(when,0);
    assert.deepEqual(dry.startAt,audition.source.startAt);
    assert.equal(dry.buffer.length,rate);
    assert.equal(dry.buffer.numberOfChannels,mode==="solo"?1:2);
    assert.ok(Math.abs(dry.buffer.getChannelData(0)[0]-(mode==="solo"?.25:.2))<1e-6);
    assert.equal(dry.target.gain.value,0);
    controls.pick(true);
    assert.equal(dry.target.gain.target.v,1);assert.equal(audition.gain.gain.target.v,0);
    controls.pick(false);
    assert.equal(dry.target.gain.target.v,0);assert.equal(audition.gain.gain.target.v,1);
    controls.loop(true);assert.ok(dry.loop&&audition.source.loop);
    controls.loop(false);assert.ok(!dry.loop&&!audition.source.loop);
    controls.stop();
    assert.ok(dry.stopped&&audition.source.stopped&&audition.controller.signal.aborted);
    assert.ok(nodes.every(n=>n.target===null));assert.equal($("voiceAB").hidden,true);
    assert.doesNotThrow(()=>controls.pick(true))
  }
});
test("Mémoire insuffisante · chaque tenseur déjà créé est libéré exactement une fois",async()=>{
  for(const failure of [1,2,3,4,5]){
    const created=[];
    class Tensor {
      constructor(type,data){
        if(created.length+1===failure)throw new RangeError("Mémoire indisponible");
        this.data=data;this.released=0;created.push(this)
      }
      dispose(){this.released++}
    }
    const run=Function("self","Tensor",worker+"\nruntime={Tensor};return revoice")({postMessage(){}},Tensor);
    const dry=Float32Array.from({length:rate},(_,i)=>.2*note(i,235)),profile=new Float32Array(256);
    await assert.rejects(run(dry,null,profile,{sourcePrint:profile,strength:1.2}),/Mémoire indisponible/);
    assert.equal(created.length,failure-1);
    assert.ok(created.every(tensor=>tensor.released===1))
  }
});
