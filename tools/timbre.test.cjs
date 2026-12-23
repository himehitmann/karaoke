'use strict';
// Node 22+, FFmpeg. The encoder contract is tested with a stand-in. No calls
// to Openverse, Seed-VC, a cloud service or a model download in this suite.
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(path.join(root,'studio.js'),'utf8');
const worker=fs.readFileSync(path.join(root,'clone-worker.js'),'utf8');
function part(first,last){
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0 && b>a,first+' to '+last);
  return src.slice(a,b)
}
const {voiceSurvey,voiceSelectionStats,suggestedVoiceRange,voicePolishRecipe,polishSummary,renderVocalLayers,sameVoice}=
  Function('clamp',part('function voiceSurvey(', 'let trimDraft=')+part('function voicePolishRecipe(', 'async function previewVoiceBand(')+
    part('async function writeVocalMix(', '$("refExample").onclick=')+part('function sameVoice(', 'async function decodeVoiceSource(')+
    part('function voiceWavHeader(', 'function renderVoiceWav(')+
    'return {voiceSurvey,voiceSelectionStats,suggestedVoiceRange,voicePolishRecipe,polishSummary,renderVocalLayers,sameVoice}')((v,a,b)=>Math.max(a,Math.min(v,b)));
const {timbreSegments,medianPitch,embed}=Function('self',worker+
  '\nreturn {timbreSegments,medianPitch,embed:(samples,rt,enc)=>{runtime=rt;encoder=enc;return targetPrint(samples)}}')({postMessage(){}});
const signal=new AbortController().signal;
const rms=a=>Math.sqrt(a.reduce((s,v)=>s+v*v,0)/a.length);
const sine=(t,hz=220)=>Math.sin(2*Math.PI*hz*t);
const buffer=(samples,rate)=>({length:samples.length,numberOfChannels:1,sampleRate:rate,getChannelData:()=>samples});
const pcm=async blob=>{const b=new DataView(await blob.arrayBuffer());return Float32Array.from({length:(b.byteLength-44)/2},(_,i)=>b.getInt16(44+2*i,true)/32767)};
function spoken(rate=22050){
  const input=Buffer.from(src.match(/const DEMO_REFERENCE="([A-Za-z0-9+/=]+)"/)[1],'base64');
  const raw=execFileSync('ffmpeg',['-v','error','-i','pipe:0','-ac','1','-ar',String(rate),'-f','f32le','pipe:1'],{input});
  return new Float32Array(raw.buffer.slice(raw.byteOffset,raw.byteOffset+raw.byteLength))
}
function shifted(a,n){
  return a.map((v,i)=>a[i-n]||0)
}
test('Référence · les pauses, les crêtes et les portions écrêtées orientent la proposition réversible',()=>{
  const rate=8000, raw=Float32Array.from({length:rate*30},(_,i)=>{
    const t=i/rate;return t<3?Math.sign(sine(t)):t<10||t>=22?0:.18*sine(t)
  }),old=raw.slice();
  const scan=voiceSurvey(raw,rate),p=suggestedVoiceRange(scan);
  assert.ok(p.start>=9.8 && p.start<=10 && p.end<=22.2 && p.end>=22);
  const a=voiceSelectionStats(scan,p.start,p.end);
  assert.equal(a.clip,0);assert.ok(Math.abs(a.peak-.18)<.001);assert.ok(Math.abs(a.active-12)<.001);
  assert.deepEqual(raw,old);assert.equal(suggestedVoiceRange(voiceSurvey(new Float32Array(rate*5),rate)),null)
});
test('Référence · vrai MP3 du narrateur décodé avec FFmpeg, une voix encadrée de longs silences',t=>{
  const rate=22050,clip=spoken(rate),src=new Float32Array(rate*21);
  src.set(clip,rate*9);
  const scan=voiceSurvey(src,rate),range=suggestedVoiceRange(scan);
  assert.ok(range.start>8 && range.start<10 && range.end>12 && range.end<15);
  const best=timbreSegments(src,rate);
  assert.ok(best.length>=1 && best.length<=4);
  for(const segment of best){
    assert.ok(rms(segment)>.012);
    assert.ok(segment.every(v=>Number.isFinite(v) && Math.abs(v)<=.94001))
  }
  t.diagnostic('Référence parlée intégrée · proposition '+range.start.toFixed(2)+'–'+range.end.toFixed(2)+' s pour une insertion à 9 s. '+best.length+' fenêtre(s) de profil.')
});
test('Empreinte · plusieurs passages, moyenne des 256 composantes, rejet du silence et libération des tenseurs',async()=>{
  const rate=22050,src=Float32Array.from({length:rate*17},(_,i)=>.18*sine(i/rate)+.03);
  const windows=timbreSegments(src,rate);assert.equal(windows.length,4);
  for(const w of windows)assert.ok(Math.abs(w.reduce((s,x)=>s+x,0)/w.length)<.00001);
  let live=0,calls=0;
  class Tensor{
    constructor(type,data,shape){this.data=data;this.shape=shape;live++}
    dispose(){live--}
  }
  const rt={Tensor};
  const result=await embed(src,rt,{run:async({spec})=>{
    assert.equal(spec.shape[2],513);assert.ok(spec.data.every(Number.isFinite));
    return {se:new Tensor('float32',new Float32Array(256).fill(++calls),[1,256,1])}
  }});
  assert.equal(calls,4);assert.ok(result.data.every(v=>v===2.5));result.dispose();assert.equal(live,0);
  await assert.rejects(embed(src,rt,{run:async()=>{throw Error('Modèle indisponible')}}),/indisponible/);
  assert.equal(live,0);
  assert.throws(()=>timbreSegments(new Float32Array(10000),rate),/silencieuse/);
  const invalid=src.slice();invalid[90]=NaN;assert.throws(()=>timbreSegments(invalid,rate),/illisible/);
});
test('Calage · avance et retard sur le narrateur intégré, niveau changé et résidu entre les mots',t=>{
  const rate=48000,dry=spoken(rate);
  for(const ms of [-60,-32,0,20,48,76]){
    const wet=shifted(dry,Math.round(ms*rate/1000)).map((v,i)=>.54*v+.00015*sine(i/rate,510));
    const {lagMs}=voicePolishRecipe(dry,wet,rate);
    t.diagnostic('Décalage injecté '+ms+' ms, trouvé '+lagMs+' ms.');
    assert.ok(Math.abs(lagMs-ms)<=4)
  }
});
function phrase(t,hz){
  if(t>2.9 && t<4.2)return 0;
  const phase=(t+.015*Math.sin(t*7))%.41;
  return phase<.18?.15*sine(t,hz):0
}
test('Calage · timbre changé, note préservée, résidu atténué, retard manuel et original intact',async t=>{
  const rate=48000,n=rate*7,dry=Float32Array.from({length:n},(_,i)=>phrase(i/rate,225));
  const wet=shifted(dry.map((v,i)=>phrase(i/rate,275)),Math.round(rate*.044)).map((v,i)=>v+.002*sine(i/rate,760));
  const prior=wet.slice(),polish=voicePolishRecipe(dry,wet,rate);
  assert.equal(polish.lagMs,44);assert.match(polishSummary(polish),/avancé de 44/);
  const layers={buffer:buffer(dry,rate),start:0,length:n,changed:wet,vocal:dry,polish};
  const render=async opts=>pcm(await renderVocalLayers(layers,{monitor:'solo',...opts},signal));
  const a=await render({polish:false}),b=await render({polish:true}),c=await render({polish:true,delayMs:100});
  assert.equal(a.length,n);assert.equal(b.length,n);assert.equal(c.length,n);
  const range=a=>a.subarray(3.5*rate,4*rate);
  assert.ok(rms(range(a))>.001);assert.ok(rms(range(b))<.00003);
  const hz=medianPitch(b.subarray(0,rate*2),rate);
  assert.ok(Math.abs(hz-275)<3);assert.deepEqual(wet,prior);
  assert.deepEqual(c.subarray(rate,rate*2),b.subarray(rate-rate/10,rate*2-rate/10));
  t.diagnostic('Note après correction '+hz.toFixed(2)+' Hz pour 275 Hz. Résidu RMS '+rms(range(a)).toFixed(6)+' puis '+rms(range(b)).toFixed(6)+'.')
});
test('Calage · note continue, silences, décalages contradictoires et invalidation limitée du cache',()=>{
  const rate=8000,flat=Float32Array.from({length:rate*4},(_,i)=>.17*sine(i/rate));
  assert.equal(voicePolishRecipe(flat,shifted(flat,160),rate).lag,0);
  const none=new Float32Array(flat.length);
  assert.equal(voicePolishRecipe(none,none,rate).lag,0);
  const dry=Float32Array.from({length:rate*18},(_,i)=>phrase(i/rate,220));
  const wet=dry.map((v,i)=>dry[i+(i<rate*12?320:-224)]||0);
  assert.equal(voicePolishRecipe(dry,wet,rate).lag,0);
  const s={mode:'clone',polish:true,revision:7};
  assert.equal(sameVoice(s,{...s,polish:false}),false);
  assert.equal(sameVoice(s,{...s,polish:false},true),true);
  assert.throws(()=>voicePolishRecipe(none,none.subarray(10),rate),/incomplet/)
});
test('Catalogue · choix local explicite, refus hors connexion, résultats externes séparés et crédit conservé',async()=>{
  function node(tag='',cls='',textContent=''){
    return {tag,cls,textContent,children:[],append(...items){this.children.push(...items)},replaceChildren(...items){this.children=items}}
  }
  let online=false,queries=[],taken;
  const nodes={refStatus:node(),refQuery:node(),refResults:node(),refBrowseLink:node(),voiceDialog:{open:true}};
  const deps={$:k=>nodes[k],el:node,onlineLyricsReachable:()=>online,referenceItems:()=>[],addReference:(file,info)=>{taken={file,info}},
    unpackBytes:()=>new Uint8Array(32),DEMO_REFERENCE:'local',fetch:async(url,options)=>{
      queries.push(url);assert.equal(options.credentials,'omit');
      if(url.startsWith('https://api.openverse.org/'))return {ok:true,json:async()=>({results:[
        {title:'Voix de test',creator:'Studio',license:'cc0',url:'https://test.invalid/song',foreign_landing_url:'https://test.invalid/credit'},
        {title:'Invalide',url:'http://test.invalid/song',foreign_landing_url:'javascript:void(0)'}]})};
      return {ok:true,blob:async()=>new Blob([new Uint8Array(32)])}
    }};
  const search=Function(...Object.keys(deps),'let refSearchController;'+part('function optionalWebURL(', 'function monoSamples(')+
    part('const narratorSource=', 'function separateLayer(')+'return searchReferences')(...Object.values(deps));
  nodes.refQuery.value='narrateur';await search();
  assert.equal(nodes.refResults.children.length,1);assert.equal(nodes.refBrowseLink.hidden,true);
  await nodes.refResults.children[0].children[1].onclick();
  assert.equal(taken.info.name,'Le narrateur');assert.equal(taken.info.example,true);assert.match(taken.info.source,/karaoke#le-narrateur/);
  nodes.refQuery.value='chant et voix';await search();
  assert.equal(queries.length,0);assert.equal(nodes.refResults.children.length,0);assert.equal(nodes.refBrowseLink.hidden,true);
  online=true;await search();
  assert.equal(nodes.refResults.children.length,1);assert.equal(nodes.refBrowseLink.hidden,false);
  await nodes.refResults.children[0].children[1].onclick();
  assert.equal(queries.length,2);assert.equal(taken.info.credit,'Studio · CC0');assert.equal(taken.info.source,'https://test.invalid/credit');
  nodes.refQuery.value='';await search();assert.equal(nodes.refResults.children.length,0);assert.equal(nodes.refBrowseLink.hidden,true);
});
test('Proposition de référence · retour aux deux limites entrées par l’utilisateur',()=>{
  const rate=8000,raw=Float32Array.from({length:rate*24},(_,i)=>i>=rate*7 && i<rate*20?.1*sine(i/rate):0);
  const draft={start:.35,end:6.16,survey:voiceSurvey(raw,rate)},nodes={refSuggest:{},refStatus:{}};
  let shown=0,stopped=0;
  const setup=Function('$','trimDraft','stopTrimPlayback','showTrimBounds','suggestedVoiceRange',part("$('refSuggest').onclick=", "$('refTrimPlay').onclick="));
  setup(k=>nodes[k],draft,()=>stopped++,()=>shown++,suggestedVoiceRange);
  nodes.refSuggest.onclick();
  assert.ok(draft.start>6 && draft.end>18);
  nodes.refSuggest.onclick();
  assert.equal(draft.start,.35);assert.equal(draft.end,6.16);assert.equal(stopped,2);assert.equal(shown,2)
});
test('Empreinte · chant discret avant et après un passage saturé',()=>{
  const rate=22050;
  const src=Float32Array.from({length:rate*18},(_,i)=>{
    const t=i/rate;
    return t>8&&t<10?Math.sign(sine(t)):.018*sine(t)
  });
  const parts=timbreSegments(src,rate);
  assert.ok(parts.length>=2);
  assert.ok(parts.every(part=>part.every(v=>Math.abs(v)<.2)))
});
