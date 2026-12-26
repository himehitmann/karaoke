// Run with node --test tools/voice.test.cjs. No files are sent to a service.
'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const studio=process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js');
const code=fs.readFileSync(studio,'utf8');
const read=(a,b)=>{
  const left=code.indexOf(a),right=code.indexOf(b,left+1);
  assert.ok(left>=0&&right>left,a);
  return code.substring(left,right)
};
const audio=(channels,sampleRate=1000)=>({
  length:channels[0].length,sampleRate,numberOfChannels:channels.length,duration:channels[0].length/sampleRate,
  getChannelData:c=>channels[c]
});
const mono=(n,value=0,rate=1000)=>audio([new Float32Array(n).fill(value)],rate);
const close=(a,b,tol=.00006)=>assert.ok(Math.abs(a-b)<tol,'Expected '+b+', got '+a);
const signal=new AbortController().signal;
async function pcm(blob){
  assert.equal(blob.type,'audio/wav');
  const view=new DataView(await blob.arrayBuffer());
  const channels=view.getUint16(22,true),rate=view.getUint32(24,true),frames=view.getUint32(40,true)/(2*channels);
  assert.equal(blob.size,44+frames*channels*2);
  return audio(Array.from({length:channels},(_,c)=>Float32Array.from({length:frames},(_,i)=>view.getInt16(44+2*(i*channels+c),true)/32767)),rate)
}
function engine(spec={}){
  const nodes={};
  const deps={
    clamp:(x,a,b)=>Math.max(a,Math.min(x,b)),
    $:id=>nodes[id]??={value:'',checked:false},
    files:new Map([['ref',{}]]),
    decodeBlob:pcm,voiceExcerptStart:()=>125, ...spec
  };
  return Function(...Object.keys(deps),'"use strict";\n'+
    read('async function renderReference(', '$("refExample").onclick=')+
    read('function voiceWavHeader(', 'function renderVoiceWav(')+
    read('function sameVoice(', 'async function decodeVoiceSource(')+
    read('function voiceWindow(', 'async function listenToVoice(')+
    'return {renderReference,renderVocalLayers,mixVocalLayer,previewVoiceBand,voiceWindow,sameVoice,voiceCompareGain,voiceMixParams,setExternal:t=>{externalTake=t}};')(...Object.values(deps))
}
test('Essai vocal de 4, 8 et 15 s, fin courte et début hors du morceau',()=>{
  const {voiceWindow}=engine(),src=mono(16000);
  assert.deepEqual(voiceWindow(src,{},4,''),{start:125,length:4000});
  assert.deepEqual(voiceWindow(src,{},8,'2.1'),{start:2100,length:8000});
  assert.deepEqual(voiceWindow(src,{},15,'0'),{start:0,length:15000});
  assert.deepEqual(voiceWindow(src,{},15,'15.9'),{start:15900,length:100});
  for(const t of ['-2','16','bad'])assert.throws(()=>voiceWindow(src,{},8,t),/début/);
});
test('Gain, retard et avance du chant sans déplacer la musique, durée exacte et original intact',async()=>{
  const {renderVocalLayers}=engine();
  const buffer=mono(12000,.22),band=[new Float32Array(4000).fill(.04)],changed=new Float32Array(4000);
  changed[1500]=.2;
  const layers={buffer,start:4000,length:4000,band,changed};
  for(const shift of [-200,0,175]){
    const wav=await pcm(await renderVocalLayers(layers,{delayMs:shift,gainDb:6},signal));
    const a=wav.getChannelData(0);
    assert.equal(wav.length,4000);close(a[1500+shift],.04+.2*10**(.3));close(a[0],.04);close(a[3999],.04);
    assert.ok(a.every((v,i)=>i===1500+shift||Math.abs(v-.04)<.00006))
  }
  assert.ok(buffer.getChannelData(0).every(v=>Math.abs(v-.22)<.00001));
  assert.throws(()=>renderVocalLayers({...layers,length:400},{delayMs:500},signal),/Décalage/);
});
test('Même passage, comparaison voix seule, instrumental et mix sans seconde conversion',async()=>{
  let split=0,convert=0,layers;
  const stems=[new Float32Array(4000).fill(.1),new Float32Array(4000).fill(.2)];
  const buffer=audio([new Float32Array(8000).fill(.14),new Float32Array(8000).fill(.28)]);
  const {renderReference,renderVocalLayers,previewVoiceBand}=engine({
    splitVocalStem:async()=>{split++;return stems},
    neuralSinging:async v=>{convert++;return v.slice()},
    runVoiceModel:async({engine,channels,stems})=>{
      assert.equal(engine,'erase');return channels.map((ch,c)=>ch.map((v,i)=>v-stems[c][i]))
    }
  });
  const settings={mode:'neural',focus:'mix',referenceId:'ref',erase:'strong',onLayers:data=>{layers=data}};
  const band=await pcm(await previewVoiceBand(buffer,settings,1000,4000,signal));
  assert.equal(convert,0);
  const wet=await pcm(await renderReference(buffer,settings,1000,4000,signal));
  const solo=await pcm(await renderVocalLayers(layers,{monitor:'solo'},signal));
  assert.equal(convert,1);assert.equal(split,2);
  for(const [ch,g] of [[0,1],[1,2]]){
    close(band.getChannelData(ch)[400],.04*g);close(solo.getChannelData(ch)[400],.1*g);
    close(wet.getChannelData(ch)[400],.14*g);
  }
  await assert.rejects(previewVoiceBand(buffer,{focus:'isolated'},1000,4000,signal),/isolée/)
});
test('Prise locale · le mix réutilise la calibration exacte et invalide chaque changement de source ou de timbre',async()=>{
  const files=new Map([['ref',{}]]),src=mono(8000,.125);
  let converted=0,erased=0,fit,shift,colour;
  const stems=[new Float32Array(4000).fill(.1)];
  const {renderReference}=engine({files,splitVocalStem:async()=>stems,
    cloneVocal:async(v,ref,rate,sig,report,s)=>{
      converted++;
      s.onFit("Calibrée");s.onColour("Profil");s.onShift(0);
      return v.slice()
    },
    runVoiceModel:async job=>{
      assert.equal(job.engine,'erase');erased++;
      return [new Float32Array(4000).fill(job.amount==='strong'?.01:.02)]
    }});
  const defaults={mode:'clone',referenceId:'ref',revision:13,focus:'mix',erase:'strong',fidelity:true};
  const run=(opts={},source=src,at=0)=>renderReference(source,{...defaults,...opts},at,4000,signal);
  const first=await pcm(await run({monitor:'solo'}));
  const wet=await pcm(await run({onFit:v=>fit=v,onShift:v=>shift=v,onColour:v=>colour=v}));
  assert.deepEqual([converted,erased,fit,shift,colour],[1,1,'Calibrée',0,'Profil']);
  close(first.getChannelData(0)[40],.1);close(wet.getChannelData(0)[40],.11);
  const remix=await pcm(await run({delayMs:100,gainDb:6,erase:'normal'}));
  assert.deepEqual([converted,erased],[1,2]);
  close(remix.getChannelData(0)[40],.02);close(remix.getChannelData(0)[140],.02+.1*10**.3);
  for(const opts of [{pitch:'12'},{strength:90},{fidelity:false},{revision:14},{focus:'isolated'},{}]){
    const n=converted;await run(opts);assert.equal(converted,n+1)
  }
  const n=converted;
  files.set('ref',{});await run();await run({},src,1);await run({},mono(8000,.125),1);
  assert.equal(converted,n+3);
});
test('Mode auto · une seule lecture de chaque référence, empreinte source partagée entre timbres sur la même fenêtre',async()=>{
  const prints=[],calls=[],files=new Map([['ref',{}],['other',{}]]);
  let decodes=0,resamples=0;
  const deps={
    voiceAborted:s=>s.throwIfAborted(),singerProfiles:[],
    decodeBlob:async()=>{decodes++;return mono(22050,.1,22050)},
    monoSamples:b=>b.getChannelData(0),
    resampleVoice:async(x,from,to,n)=>{resamples++;return new Float32Array(n??Math.round(x.length*to/from)).fill(.1)},
    runVoiceModel:async job=>{
      calls.push(job.engine);
      if(job.engine==='pitch')return [220];
      if(job.engine==='clone-profile')return {embedding:new Float32Array(256),colour:{}};
      assert.equal(job.engine,'clone-fit');prints.push(job.sourcePrint);
      return {choice:'standard',changed:job.source,sourcePrint:job.sourcePrint||new Float32Array(256)}
    }};
  const cloneVocal=Function(...Object.keys(deps),
    read('async function singerReferenceProfile(','const seedOrigin=')+
    read('const voicePitches =','async function renderReference(')+'return cloneVocal')(...Object.values(deps));
  const {renderReference}=engine({cloneVocal,files}),src=mono(8001,.12,48000);
  for(const [referenceId,strength,start] of [['ref',100,0],['ref',85,0],['other',85,0],['other',85,1]]){
    await renderReference(src,{mode:'clone',focus:'isolated',pitch:'auto',referenceId,fidelity:true,strength},start,8000,signal)
  }
  assert.equal(decodes,2);assert.equal(resamples,8);
  assert.equal(calls.filter(s=>s==='clone-profile').length,2);
  assert.equal(prints.length,4);assert.equal(prints[0],null);
  assert.ok(prints[1] instanceof Float32Array);assert.equal(prints[1],prints[2]);assert.equal(prints[3],null)
});
test('Prise locale · abandon et comparaison incomplète ne mémorisent pas une conversion dégradée',async()=>{
  const src=mono(4000,.12),controller=new AbortController();
  let count=0;
  const {renderReference}=engine({cloneVocal:async(v,ref,rate,sig,report,s)=>{
    if(++count===1)controller.abort();
    s.onFit('Essai',count===2);
    return v.slice()
  }});
  const run=sig=>renderReference(src,{mode:'clone',focus:'isolated',referenceId:'ref',fidelity:true},0,4000,sig);
  await assert.rejects(run(controller.signal),{name:'AbortError'});
  await run(signal);await run(signal);await run(signal);assert.equal(count,3)
});
test('Le gain et le décalage modifient le rendu sauvegardé, tout en réutilisant la même conversion',()=>{
  const {sameVoice}=engine(),settings={mode:'clone',referenceId:'a',revision:6,focus:'mix'};
  assert.ok(sameVoice(settings,{...settings,gainDb:0,delayMs:0}));
  for(const updates of [{gainDb:-3},{delayMs:60}]){
    assert.ok(!sameVoice(settings,{...settings,...updates}));
    assert.ok(sameVoice(settings,{...settings,...updates},true))
  }
  for(const updates of [{pitch:'12'},{referenceId:'b'},{focus:'isolated'},{mode:'quick'}])assert.ok(!sameVoice(settings,{...settings,...updates},true))
});
test('Mix local d’un instrumental et d’une voix importée, sans appel au modèle, 15 s à 48 kHz',async t=>{
  const rate=48000,frames=15*rate;
  const stem=mono(frames-rate,0,rate),src=mono(frames,.1,rate);
  const input=stem.getChannelData(0);
  for(let i=0;i<input.length;i++)input[i]=Math.sin(i*2*Math.PI*440/rate)*.2;
  const {renderReference,setExternal}=engine({decodeBlob:async()=>stem});
  const settings={mode:'external',referenceId:'local',focus:'backing',delayMs:125};
  await assert.rejects(renderReference(src,settings,0,frames,signal),/Réimporte/);
  setExternal({file:{},id:'local'});
  const out=await pcm(await renderReference(src,settings,0,frames,signal));
  assert.equal(out.length,frames);assert.equal(out.sampleRate,rate);
  const samples=out.getChannelData(0);
  const lag=Math.round(.125*rate);
  let peak=0,error=0;
  for(let i=0;i<samples.length;i++){
    peak=Math.max(peak,Math.abs(samples[i]));
    error=Math.max(error,Math.abs(samples[i]-(.1+(input[i-lag]??0))))
  }
  t.diagnostic('Crête '+peak.toFixed(5)+' · retard '+lag+' échantillons · erreur max '+error.toFixed(7));
  close(peak,.3);assert.ok(error<.00002);
  const preview=await pcm(await renderReference(src,settings,5*rate,4*rate,signal));
  assert.deepEqual(preview.getChannelData(0),samples.slice(5*rate,9*rate))
});
test('Import externe silencieux, annulation et refus de décodage sans altération de l’original',async()=>{
  const src=mono(2000,.125),silent=mono(2000);
  const {renderReference,setExternal}=engine({decodeBlob:async file=>{if(!file)throw Error();return silent}});
  const settings={mode:'external',referenceId:'local',focus:'backing'};
  setExternal({id:'local'});
  await assert.rejects(renderReference(src,settings,0,2000,signal),/illisible/);
  setExternal({id:'local',file:{}});
  await assert.rejects(renderReference(src,settings,0,2000,signal),/audible/);
  const cancel=new AbortController();cancel.abort();
  await assert.rejects(renderReference(src,settings,0,2000,cancel.signal),{name:'AbortError'});
  assert.ok(src.getChannelData(0).every(v=>v===.125))
});
test('Égalisation RMS de comparaison et protection des crêtes uniquement sur l’écoute',async()=>{
  const {voiceCompareGain,renderVocalLayers}=engine();
  const dry=mono(1000,.2),wet=mono(1000,.1);
  close(voiceCompareGain(dry,wet,0,1000),2);
  wet.getChannelData(0)[0]=1;close(voiceCompareGain(dry,wet,0,1000),.95);
  const wav=await pcm(await renderVocalLayers({buffer:dry,changed:new Float32Array(1000).fill(.7),start:0,length:1000,band:[dry.getChannelData(0)]},{gainDb:9},signal));
  close(wav.getChannelData(0)[1],.88);
  assert.ok(dry.getChannelData(0).every(v=>Math.abs(v-.2)<1e-5))
});

// Exercise the actual post-processing functions without loading ONNX or a remote model.
const workerText=fs.readFileSync(path.join(path.dirname(studio),'clone-worker.js'),'utf8');
test('Chargement local · deux fragments en vol, arrivées inversées et contrôle des tailles',async()=>{
  let active=0,peak=0,truncated=false;
  const fetch=async url=>{
    const index=Number(url.at(-1));peak=Math.max(peak,++active);
    await new Promise(resolve=>setTimeout(resolve,index===0?8:0));
    active--;
    const n=index===2?9:index===0&&truncated?7999999:8000000;
    return {ok:true,arrayBuffer:async()=>new Uint8Array(n).fill(index+1).buffer}
  };
  const load=Function('self','fetch',workerText+'\nreturn voiceModelFile')({postMessage(){}},fetch);
  const bytes=await load('https://local.invalid/','converter.onnx',16000009);
  assert.equal(peak,2);assert.equal(bytes.length,16000009);
  assert.deepEqual([bytes[0],bytes[7999999],bytes[8000000],bytes[15999999],bytes.at(-1)],[1,1,2,2,3]);
  truncated=true;await assert.rejects(load('https://local.invalid/','converter.onnx',16000009),/incomplet/)
});
const {keepVocalMelody,medianPitch,eraseOriginalVoice}=Function('self',workerText+'\nreturn {keepVocalMelody,medianPitch,eraseOriginalVoice}')({postMessage(){}});
test('Post-traitement sur 15 s synthétiques avec note tenue, silence, bruit de consonne et deux fréquences superposées',t=>{
  const rate=22050,n=15*rate;
  let state=123,previous=0;
  function noise(){
    state=(Math.imul(state,1664525)+1013904223)>>>0;
    const value=state/4294967296,next=value-previous;
    previous=value;
    return .15*next
  }
  const tone=(i,hz)=>Math.sin(i*2*Math.PI*hz/rate);
  const original=Float32Array.from({length:n},(_,i)=>i<rate*4?.2*tone(i,220):i<rate*7?0:i<rate*11?noise():.1*(tone(i,200)+tone(i,320)));
  const altered=Float32Array.from({length:n},(_,i)=>i<rate*4?.2*tone(i,239):i<rate*7?.02*tone(i,125):i<rate*11?0:.1*(tone(i,225)+tone(i,340)));
  const treated=keepVocalMelody(original,altered,rate);
  const rms=(a,start,end)=>Math.sqrt(a.subarray(start*rate,end*rate).reduce((sum,z)=>sum+z*z,0)/((end-start)*rate));
  assert.equal(treated.length,n);assert.ok(treated.every(Number.isFinite));
  const pitch=medianPitch(treated.subarray(rate,rate*3),rate);
  close(pitch,220,1);assert.ok(rms(treated,5,6)<.00001);
  close(rms(treated,8,9),rms(original,8,9),.0001);
  assert.ok(rms(treated,12,14)>.02);
  t.diagnostic('Fréquence médiane mesurée '+pitch.toFixed(2)+' Hz pour une référence à 220 Hz')
});
test('Atténuation locale sur un signal à deux tons avec une fuite de 15 % du premier ton',t=>{
  const rate=48000;
  const tone=(i,hz)=>Math.sin(i*2*Math.PI*hz/rate);
  const vocal=Float32Array.from({length:rate*2},(_,i)=>.3*tone(i,240));
  const mix=vocal.map((v,i)=>.11*tone(i,620)+v),stem=vocal.map(v=>v*.85);
  const amplitude=(a,hz)=>Math.abs(2*a.reduce((z,x,i)=>z+x*tone(i,hz),0)/a.length);
  let previous=.045;
  for(const mode of ['normal','strong','max']){
    const [out]=eraseOriginalVoice([mix],[stem],mode);
    const residue=amplitude(out,240),signal=amplitude(out,620);
    assert.ok(residue<previous);previous=residue;close(signal,.11,.008);
    t.diagnostic(mode+' · résidu '+residue.toFixed(5)+' · accompagnement '+signal.toFixed(5))
  }
});
test('Passage stéréo vers mono, le chant reste audible si un canal manque ou si les canaux sont en opposition',async()=>{
  for(const [left,right] of [[0,.1],[.1,-.1],[.12,.08]]){
    const src=mono(2000,.125);
    const stereo=audio([new Float32Array(2000).fill(left),new Float32Array(2000).fill(right)]);
    const {renderReference,setExternal}=engine({decodeBlob:async()=>stereo});
    setExternal({id:'local',file:{}});
    const wav=await pcm(await renderReference(src,{mode:'external',referenceId:'local',focus:'backing'},0,2000,signal));
    close(wav.getChannelData(0)[1550],.225)
  }
});
test('Annulation pendant le mixage sans publication d’un WAV incomplet',async()=>{
  const {renderVocalLayers}=engine(),controller=new AbortController();
  const length=640000,buffer=mono(length,.1,48000);
  const task=renderVocalLayers({buffer,start:0,length,changed:new Float32Array(length).fill(.1)},{},controller.signal);
  controller.abort();
  await assert.rejects(task,{name:'AbortError'});
  assert.ok(buffer.getChannelData(0).every(v=>Math.abs(v-.1)<1e-6))
});
