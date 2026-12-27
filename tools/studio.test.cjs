// From the repository root, run node --test tools/studio.test.cjs
// Install @napi-rs/canvas to include render tests, FFmpeg and ffprobe for MP4 checks.
'use strict';

// express
{
const test=require("node:test"),assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm"), path=require("node:path");
const file=process.env.HIME_STUDIO||path.resolve(__dirname,"../studio.js");
const source=fs.readFileSync(file,"utf8"), html=fs.readFileSync(path.join(path.dirname(file),"index.html"),"utf8");
const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)+1));
const code=[part('const clamp =','const uid ='),part("function makeTimeline(","function cueIndex"),part('function mediaNames(', 'async function recoverStoredNames('),part('function neededIds(', 'function releaseUnusedMedia('),part('function himeBeatMap(','// EXPRESS-END')].join("\n");
function setup(){
 const mock={},clipFiles=new Map();
 const $=key=>mock[key]??={checked:false,value:"",textContent:"",hidden:false,append(){},setAttribute(){},addEventListener(){},replaceChildren(){},showModal(){this.open=true},close(){this.open=false}};
 const project={title:"Été",settings:{transition:"fade",fade:2},images:[],tracks:[12,12,10].map((duration,i)=>({title:["L’aube","Lune","Le port"][i],id:String(i),artist:"Hime",duration,fileName:"file"+i,fileId:"audio"+i,cues:[{t:0,text:"Mot"+i}]}))};
 const state={document:{createElement:()=>({append(){},setAttribute(){}})},project,files:clipFiles,$,selected:()=>project.tracks[0],nativeFile:()=>{},dirty(){},updateUI(){},previewFrame(){},motionOf:t=>t.motionBg,rhythmFor:()=>({map:{beats:[],bpm:0}}),rhythmFiles:new WeakMap(),playbackFileId:t=>t.fileId};
 vm.runInNewContext(code+"\nhimeStudioUI();",state);
 return state
}
test("Aucun ID HTML dupliqué et liaisons présentes pour tous les boutons statiques nommés",()=>{
 const all=[...html.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1]);assert.equal(new Set(all).size,all.length);
 const ids=[...html.matchAll(/<button[^>]*? id="([^"]+)"/g)].map(m=>m[1]);
 const bindings=[source,...['narration.js','hub.js','offline-ui.js','staging.js','playlist-lyrics.js','shorts.js','publish.js','photo-studio.js','video-final.js','video-compat.js','video-link.js'].map(name=>fs.readFileSync(path.join(path.dirname(file),name),'utf8'))].join('\n');
 const tabs=[...html.matchAll(/<button (?:id="([^"]+)" )?data-panel="([^"]+)"/g)];
 assert.equal(tabs.length,6);for(const [,id,key] of tabs)assert.ok(all.includes('panel-'+key),id||key);
 assert.match(source,/b\.onclick = \(\) => \{[^}]*next=b\.dataset\.panel[^}]*panel\(next\)/);
 assert.ok(ids.length>80);for(const id of ids)assert.ok(tabs.some(t=>t[1]===id)||bindings.includes('"'+id+'"')||bindings.includes("'"+id+"'"),id);
 for(const id of [...bindings.matchAll(/\$\(["'](\w+)["']\)/g)].map(m=>m[1]))assert.ok(all.includes(id)||source.includes('id="'+id+'"')||id.endsWith('Worker'),id)
});
test('Description avec recouvrements, liste, remise en ordre',()=>{
 const {project,himeDescription,makeTimeline,$}=setup(),s=makeTimeline();
 assert.equal(s.duration,30);
 assert.equal(himeDescription(s,'youtube','Été').text,'Été\n\nChapitres\n\n00:00 Hime — L’aube\n00:10 Hime — Lune\n00:20 Hime — Le port');
 project.tracks.reverse();$("creditsMode").value="number";$("quickDesc").onclick();
 assert.ok($("credits").open);assert.ok($("creditsText").value.startsWith("Été\n\n1. Hime — Le port"));
 $("creditsMode").value="plain";$("creditsMode").onchange();assert.ok($("creditsText").value.includes("\nHime — Lune\n"));$("closeCredits").onclick();assert.equal($("credits").open,false)
});
test('Durées courtes, horodatage au-delà de 60 minutes et titres neutralisés',()=>{
 const {project,himeDescription,himeStamp,makeTimeline}=setup();project.tracks[2].duration=9.9;
 const d=himeDescription(makeTimeline(),'youtube','<ciel>\n');assert.ok(!d.valid);assert.match(d.text,/Liste des morceaux/);assert.ok(!d.text.includes('<'));
 assert.equal(himeStamp(3611.125),'01:00:11');assert.equal(himeStamp(3611.125,true),'01:00:11,125');
 assert.equal(himeDescription(makeTimeline(project.tracks.slice(0,2)),'youtube','').valid,false)
});
test("SRT continu sans chevauchement sur le fondu",()=>{
 const {himeSrt,makeTimeline}=setup();
 assert.equal(himeSrt(makeTimeline()).replaceAll('\r',''),'1\n00:00:00,000 --> 00:00:10,000\nMot0\n\n2\n00:00:10,000 --> 00:00:20,000\nMot1\n\n3\n00:00:20,000 --> 00:00:30,000\nMot2\n')
});
test("Réouverture, réassociation, ordre et réversibilité des médias",()=>{
 const {project,files,himeSource,mediaNames,neededIds}=setup(),tr=project.tracks[0];
 tr.motionBg={id:"base",name:"fond.mp4"};tr.clips=[{name:"a.mp4",id:"a",duration:3},{name:"b.mp4",id:"b",duration:2}];files.set("a",{});files.set("b",{});
 assert.ok(["base","a","b"].every(id=>neededIds().includes(id)&&mediaNames().has(id)));
 assert.equal(himeSource(tr,0).id,"a");assert.equal(himeSource(tr,2.1).id,"b");assert.equal(himeSource(tr,1.3).sourceTime,1.3);
 tr.clips=[...tr.clips].reverse();assert.equal(himeSource(tr,0).id,"b");tr.clipsOn=false;assert.equal(himeSource(tr,0).id,"base")
});
test("Affichage indépendant de la rotation et changement de modèle",()=>{
 const {project,$}=setup(),s=project.settings;
 $("recordView").onchange({target:{value:"still"}});assert.equal(s.discOn,true);assert.equal(s.spinOn,false);
 $("recordView").onchange({target:{value:"hide"}});assert.equal(s.discOn,false);
 $("recordView").onchange({target:{value:"spin"}});assert.equal(s.discOn,true);assert.equal(s.spinOn,true);assert.ok(s.discSpeed>0)
});

}

// lyrics
{
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const studio = process.env.HIME_STUDIO || path.join(__dirname,'..','studio.js');
let source = fs.readFileSync(studio,'utf8');
function section(a,b) {
  const pos=source.indexOf(a), end=source.indexOf(b,pos+1);
  assert(pos>=0 && end>pos,a);
  return source.slice(pos,end)
}
const lib = [
  section('const clamp = (v,','const uid ='),
  section('function parseStamp(','function trackRecord('),
  section('const karaokeWord =','function karaokeReach('),
  section('const fxStopWords =','function fxState('),
  section('function sungTokens(','function lyricLanguage('),
  section('function matchSpokenLines(','function transcribedLines('),
  section('const songVariant =','async function lookupOnlineLyrics('),
  section('function changeCue(','function drawCues('),
  section('function tapCue(','window.addEventListener("online"'),
  section('function sampleWav(','async function searchReferences('),
  section('function voiceWavHeader(','async function encodeCleanWav('),
  section('const himeDetection =','function himeBindDetection('),
  section('const himeFiller =','function himeMoveWords('),
  section('function himeMoveWords(','\n}')+'\n}'
].join('\n');
function app(track,fetch=()=>{throw Error('Network disabled for tests')}) {
  const items = new Map(), project = {tracks:[track]};
  const api = Function('fetch','project','items',lib+`
let tapIndex=0, playing=true, cursor=0;
const files=new Map([['audio',new Blob(['audio'])]]),activeSync=null,syncQueue=new Map(),attemptedSpeech=new WeakSet();
const onlineLyricsReachable=()=>true,selected=()=>project.tracks[0],localCursor=()=>cursor;
const noop=()=>{},refreshLyrics=noop,previewFrame=noop,dirty=noop,drawMediaList=noop,drawSequence=noop,cancelSync=noop,queueLyricSync=t=>syncQueue.set(t.id,1);
const pcmFor=async()=>({speech:new Float32Array(500000).fill(.2)});
const $=id=>{if(!items.has(id))items.set(id,{});return items.get(id)};
return {himeDetect,himeDetection,himeMessages,himeLoudPart,fxWords,matchSpokenLines,shiftCues,tapCue,setTime:t=>cursor=t,changeCue,findOnlineLyrics,textOverlap,syncQueue};
`)(fetch,project,items);
  return {...api,project}
}
function track(text='') {
  return {id:1,fileId:'audio',fileName:'Singer - Melody.mp3',title:'Singer - Melody',artist:'',duration:75,lyrics:text,cues:text?[{text,t:1,e:3}]:[],cueKind:text?'draft':'empty'}
}
const song = {duration:75,trackName:'Melody',artistName:'Singer',syncedLyrics:'[00:04.25]Moon\n[00:05.58]Stars',id:10};
const ok = value=>({ok:true,status:200,json:async()=>value});
test('ID3 absent, nom exploitable, titre et artiste sur LRCLIB, aucun audio envoyé',async()=>{
  const tr=track(), a=app(tr,async(url,params)=>{assert.match(url,/^https:\/\/lrclib.net\/api\/search/);assert(!params.body);return ok([song])});
  const result=await a.himeDetect();
  assert.equal(result.status,'ok'); assert.equal(tr.artist,'Singer'); assert.equal(tr.title,'Melody'); assert.equal(tr.cues[1].t,5.58); assert(a.syncQueue.has(1));
});
test('Calage léger · recherche sans résultat, aucune transcription annoncée ou planifiée',async()=>{
  const tr=track(),a=app(tr,async()=>ok([]));a.project.lightSync=true;
  const result=await a.himeDetect();
  assert.equal(result.status,'ok');assert.equal(result.queued,false);assert.equal(a.syncQueue.size,0)
  assert.match(a.himeMessages.get(tr),/désactive le calage léger/)
});
test('Les champs corrigés restent prioritaires',async()=>{
  const tr=track('Mon texte'); tr.title='Mélodie';tr.artist='Auteur';tr.cueMode='manual';
  const a=app(tr); const result=await a.himeDetect();
  assert.equal(result.status,'ok'); assert.equal(tr.title,'Mélodie'); assert.equal(tr.lyrics,'Mon texte'); assert(!a.syncQueue.has(1));
});
test('Une réponse lente ne détruit pas les paroles saisies entre-temps',async()=>{
  const tr=track(); const a=app(tr,async()=>{tr.lyrics='Correction';return ok([song])});
  assert.equal((await a.himeDetect()).status,'cancelled'); assert.equal(tr.lyrics,'Correction'); assert.equal(tr.artist,'');
});
test('Annulation et prévention du double clic',async()=>{
  const tr=track(), a=app(tr);
  const first=a.himeDetect();assert.equal((await a.himeDetect()).status,'busy');a.himeDetection.get(tr).abort();
  assert.equal((await first).status,'cancelled'); assert.equal(tr.lyrics,''); assert(!a.himeDetection.has(tr));
});
test('AudD volontaire, WAV mono limité à 12 secondes, aucune clé envoyée ailleurs',async()=>{
  const tr=track(), requests=[];
  const a=app(tr,async(url,opts)=>{
    requests.push(url);
    if(url==='https://api.audd.io/'){
      assert.equal(opts.body.get('file').size,44+2*12*16000);assert.equal(opts.body.get('api_token'),'test');
      return ok({status:'success',result:{artist:'Singer',title:'Melody'}})
    }
    assert(!opts.body);return ok([song]);
  });
  assert.equal((await a.himeDetect(tr,{token:'test'})).source,'AudD');
  assert.equal(requests.length,2);assert(!JSON.stringify(tr).includes('test'));assert.equal(tr.lyrics,'Moon\nStars');
});
test('Pas d’envoi de silence et sélection après une intro muette',()=>{
  const a=app(track()), samples=new Float32Array(24*16000);
  assert.equal(a.himeLoudPart(samples),null);samples.fill(.5,12*16000);
  assert.equal(a.himeLoudPart(samples)[0],.5)
});
test('Homonyme, version instrumentale et mauvaises correspondances rejetés',async()=>{
  const tr=track(), a=app(tr,async()=>ok([{...song,artistName:'Auteur'},{...song,instrumental:true}]));
  assert.equal(await a.findOnlineLyrics(tr,{title:'Melody',artist:'Singer'}),null);
  assert.equal(a.textOverlap('une','lune'),0);
});
test('Erreur de recherche manuelle sans perte de texte',async()=>{
  const tr=track('Texte'),a=app(tr,async()=>ok([]));
  assert.equal((await a.himeDetect(tr,{replace:true,lookupOnly:true})).status,'error');assert.equal(tr.lyrics,'Texte');
});
test('Texte hors durée jamais étiré pour un extrait normal',async()=>{
  const tr=track(),a=app(tr,async()=>ok([{...song,duration:83}]));
  const result=await a.findOnlineLyrics(tr,{title:'Melody',artist:'Singer',variant:false});
  assert.deepEqual(result.cues,[]);assert.deepEqual(result.lines,['Moon','Stars']);
});
test('Décalage et marquage déplacent les mots de la ligne',()=>{
  const tr=track('Bleu ciel');tr.wordCues=[[{text:'bleu',t:1,e:1.75},{text:'ciel',t:2,e:3}]];const a=app(tr);
  a.shiftCues(.25);assert.equal(tr.wordCues[0][0].t,1.25);
  a.setTime(5);a.tapCue();assert.equal(tr.wordCues[0][0].t,5);assert.equal(tr.wordCues[0][1].e,7);
  a.changeCue(tr,0,3);assert.equal(tr.wordCues[0][0].t,3); assert.equal(tr.wordCues[0][1].e,5)
});
test('Les mots outils et interjections seuls ne déclenchent aucun mot géant',()=>{
  const tr=track('Je suis dans la la ohhh');const a=app(tr);
  assert(!a.fxWords(tr,0,1,3).some(w=>w.key))
});
test('Le titre compte, y compris les corrections en direct',()=>{
  const tr=track("j’aime toujours la lumière");const a=app(tr);
  tr.title='Lumière';assert.equal(a.fxWords(tr,0,1,3).find(w=>w.key).text,'lumière');
  tr.title='Aime';assert.equal(a.fxWords(tr,0,1,3).find(w=>w.key).text,'j’aime')
});
test('Les mots intermédiaires occupent toute la durée sans blanc initial',()=>{
  const a=app(track()), r=a.matchSpokenLines(['bleu et blanc','ciel pâle'],[['bleu',1,2],['blanc',3,4],['ciel',5,6],['pâle',6,7]],[{t:0},{t:4}],8);
  assert.equal(r.wordCues[0][1].t,2);assert.equal(r.wordCues[0][1].e,3)
});

}

// voice
{
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const studio = process.env.HIME_STUDIO || path.join(__dirname,'..','studio.js');
let code = fs.readFileSync(studio, 'utf8');
function section(begin, end) {
  const i = code.indexOf(begin), j = code.indexOf(end, i + 1);
  assert.ok(i >= 0 && j > i, begin);
  return code.substring(i, j);
}
function get(names, source, deps={}) {
  return Function(...Object.keys(deps), '"use strict";\n'+source+'\nreturn {' + names + '};')(...Object.values(deps));
}
const {voiceSeams, joinSinging, referenceHint, referenceStart} = get(
  'voiceSeams,joinSinging,referenceHint,referenceStart',
  section('function voiceSeams(', 'async function neuralSinging(') +
  section('function referenceStart(', 'let trimDraft=')
);
test('parses the complete studio file', () => { new Function(code) });
test('reference suggestions detect intro silence, low level, a short clip and overload', () => {
  const samples = new Float32Array(10000);
  assert.match(referenceHint(samples,1000),/faible/);
  samples.fill(.1,3000);
  assert.ok(Math.abs(referenceStart(samples,1000)-2.8)<.05);
  assert.match(referenceHint(samples,1000),/Écoute/);
  assert.match(referenceHint(samples.slice(4000,6000),1000),/court/);
  assert.match(referenceHint(samples.fill(1),1000),/Saturation/);
});
test('balanced requests avoid tiny tails and find a nearby quiet seam', () => {
  const a = new Float32Array(35001).fill(.1);
  a.fill(0,18000,18200);
  const cuts=voiceSeams(a,1000);
  assert.equal(cuts.length,3);
  assert.ok(cuts[1]>18000 && cuts[1]<18200);
  assert.equal(cuts[2],35001);
});
test('crossfades reconstruct a continuous input exactly without changing its pitch', () => {
  const a = Float32Array.from({length:71000}, (_,i)=>.9*Math.sin(i*.812));
  const result = new Float32Array(a.length), cuts=voiceSeams(a,1000);
  for(let i=1;i<cuts.length;i++){
    const lo=Math.max(0,cuts[i-1]-180), hi=Math.min(a.length,cuts[i]+180);
    joinSinging(result,a.subarray(lo,hi),lo,hi,180,1000,a);
  }
  assert.ok(result.every((v,i)=>Math.abs(a[i]-v)<1e-6));
  const short=a.slice(0,997), out=new Float32Array(1000);
  joinSinging(out,short,0,1000,180,1000,a);
  assert.deepEqual(out.slice(0,997),short);
  assert.ok(out.slice(997).every(x=>x===0));
});
test('bad render durations, silence and NaN fail before publishing', () => {
  const out = new Float32Array(2000), src = new Float32Array(2000).fill(.25);
  for (const bad of [new Float32Array(1900),new Float32Array(2000),new Float32Array(2000).fill(NaN)]) {
    assert.throws(()=>joinSinging(out,bad,0,2000,180,1000,src));
  }
});
test('token stays in the dialog and only goes to the configured endpoint', async () => {
  const calls=[], seedOrigin='https://plachta-seed-vc.hf.space';
  const field={value:'hf_' + 't'.repeat(30)};
  const {seedFetch}=get('seedFetch',section('function seedToken()', 'async function seedRequest('),
    {seedOrigin, $:()=>field, fetch:(url,opts)=>calls.push({url,opts})});
  assert.throws(()=>seedFetch('https://example.org/'));
  assert.equal(calls.length,0);
  await seedFetch(seedOrigin+'/gradio_api/upload',{method:'POST'});
  assert.equal(calls[0].opts.headers.Authorization,'Bearer '+field.value);
  assert.equal(calls[0].opts.credentials,'omit');
  assert.equal(calls[0].opts.redirect,'error');
  field.value='bad token';
  assert.throws(()=>seedFetch(seedOrigin));
  assert.doesNotMatch(code,/localStorage\.setItem\("hime\.hfToken"/);
});
test('online singing uses fixed pitch, F0 mode, and 50 steps with a mock backend', async () => {
  const names=['source','target','diffusion_steps','length_adjust','inference_cfg_rate','f0_condition','auto_f0_adjust','pitch_shift'];
  let post;
  const {neuralSinging}=get('neuralSinging',section('async function neuralSinging(', 'const voicePitches ='),{
    voiceSeams,joinSinging,seedPath:'test',voiceShift:async()=>0,
    seedRequest:async (url, opts)=>({json:async()=>{
      if(url.endsWith('/info'))return {named_endpoints:{'/test':{parameters:names.map(parameter_name=>({parameter_name}))}}};
      post=JSON.parse(opts.body).data;
      return {event_id:'offline-test'};
    }}),
    seedUpload:async(_,name)=>name,sampleWav:a=>a,seedOutput:async()=>new Float32Array(1000).fill(.5),
    decodeBlob:async a=>a,monoSamples:b=>b
  });
  const result=await neuralSinging(new Float32Array(1000).fill(.1), {},1000,new AbortController().signal,()=>{});
  assert.deepEqual(post,['chant.wav','reference.wav',50,1,.7,true,false,0]);
  assert.ok(result.every(s=>s===.5));
});
test('an isolated voice skips erasure, fallback is optional and user cancellation wins', async () => {
  const audio=new Float32Array(1000).fill(.1);
  const buf={numberOfChannels:1,sampleRate:1000,getChannelData:()=>audio};
  const seedFallback={checked:false};
  const {renderReference}=get('renderReference',section('async function renderReference(', 'async function mixVocalLayer(')+
    section('function voiceAborted(', 'async function decodeVoiceSource('),{
      seedFallback,files:new Map([['ref',{}]]),$:()=>({}),
      neuralSinging:async()=>{throw Error('quota atteint')},cloneVocal:async a=>a,
      mixVocalLayer:async(...a)=>a.at(-1)
    });
  const controller=new AbortController(), notices=[];
  const run=()=>renderReference(buf,{mode:'neural',focus:'isolated',referenceId:'ref'},0,1000,
    controller.signal,()=>{},(...args)=>notices.push(args));
  await assert.rejects(run,/quota/);
  assert.deepEqual(notices,[]);
  seedFallback.checked=true;
  assert.equal(await run(),'off');
  assert.equal(notices[0][0],'clone');
  assert.match(notices[0][1],/quota/);
  controller.abort();
  await assert.rejects(run,{name:'AbortError'});
  assert.equal(notices.length,1);
});

}

// beat
{
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const studio = fs.readFileSync(process.env.HIME_STUDIO || require('node:path').join(__dirname, '..', 'studio.js'), 'utf8');
const source = studio.slice(studio.indexOf('function himeBeatMap('),studio.indexOf('// EXPRESS-BEGIN'));
const {himeBeatMap, himePulse, himeMakeCuts} = Function('"use strict";\n' + source +
  '\nreturn {himeBeatMap,himePulse,himeMakeCuts};')();

function buffer(sr, seconds, channels = 1) {
  const length = Math.floor(sr * seconds);
  const arrays = Array.from({length: channels}, () => new Float32Array(length));
  return {sampleRate: sr, length, numberOfChannels: channels, getChannelData: i => arrays[i]};
}
function song(bpm, n = 32, start = .35, sr = 44100, hats = false) {
  const period = 60 / bpm;
  const audio = buffer(sr, start + n * period, 2);
  const left = audio.getChannelData(0), right = audio.getChannelData(1);
  function hit(t, volume, freq) {
    for (let j = 0; j < sr * .07; j++) {
      const i = Math.round(t * sr) + j;
      left[i] = volume * Math.cos(2 * Math.PI * freq * j / sr) * Math.exp(-j / (.022 * sr));
      right[i] = -left[i];
    }
  }
  for (let i = 0; i < n; i++) {
    hit(start + i * period, i % 4 ? .35 : 1, 84);
    if (hats) hit(start + (i + .5) * period, .11, 3300);
  }
  return audio;
}

for (const bpm of [90, 120, 150]) {
  test('stereo in phase opposition at ' + bpm + ' BPM with a quiet intro and accents', () => {
    const start = .35;
    const map = himeBeatMap(song(bpm, 32, start, bpm === 150 ? 48000 : 44100));
    assert.ok(Math.abs(map.bpm - bpm) <= 1, 'measured ' + map.bpm);
    assert.ok(map.confidence > .6 && map.confidence <= 1);
    assert.equal(map.beats.length, 32);
    map.beats.forEach((b, i) => {
      assert.ok(Math.abs(b.t - (start + i * 60 / bpm)) < .02);
      assert.equal(b.strong, i % 4 === 0);
      assert.ok(b.strength > 0 && b.strength <= 1);
    });
  });
}
test('silence, trailing partial frame and no audio', () => {
  for (const duration of [0, .003, 5.555]) {
    const map = himeBeatMap(buffer(48000, duration));
    assert.deepEqual(map, {bpm: 0, confidence: 0, beats: []});
    assert.equal(himePulse(map, 1, false), 0);
  }
  assert.equal(himePulse(null, 2, true), 0);
});
test('single transient has no fabricated tempo', () => {
  const audio = buffer(48000, 1);
  audio.getChannelData(0)[0] = 1;
  const map = himeBeatMap(audio);
  assert.deepEqual(map, {bpm: 0, beats: [{t: 0, strength: 1, strong: true}], confidence: 0});
});
test('weak off-beats do not double the number of cuts', () => {
  const map = himeBeatMap(song(120, 32, 0, 48000, true));
  assert.equal(map.bpm, 120);
  assert.equal(map.beats.length, 32);
});
test('pulse is deterministic after a seek, with release and accent filter', () => {
  const map = himeBeatMap(song(120, 16, 0));
  assert.equal(himePulse(map, -.1, false), 0);
  const atStart = himePulse(map, 0, true);
  assert.equal(atStart, 1);
  assert.ok(himePulse(map, .05, true) < atStart && himePulse(map, .05, true) > 0);
  assert.equal(himePulse(map, .31, true), 0);
  assert.equal(himePulse(map, .5, true), 0);
  assert.ok(himePulse(map, .5, false) > 0);
  assert.equal(himePulse(map, 1e5, true), 0);
  assert.equal(himePulse(map, 0, true), atStart);
});

const map = himeBeatMap(song(120, 32, 0));
for (const [mode, step] of [['2', 1], ['4', 2], ['8', 4], ['strong', 2]]) {
  test('cuts at ' + mode + ' beats, rotating clips and advancing offsets', () => {
    const cuts = himeMakeCuts(map, 16, [12, 12], mode);
    assert.equal(cuts.length, 16 / step);
    cuts.forEach((cut, i) => assert.deepEqual(cut, {
      t: i * step, duration: step, clip: i % 2, indexInClip: Math.floor(i / 2) * step
    }));
  });
}
test('silence uses timed cuts, all source failures return no cuts', () => {
  assert.deepEqual(himeMakeCuts(null, 6, [0, 30], 'strong').map(c => c.t), [0, 2, 4]);
  assert.deepEqual(himeMakeCuts(map, 0, [2], '4'), []);
  assert.deepEqual(himeMakeCuts(map, 5, [NaN, 0, Infinity], '2'), []);
  assert.deepEqual(himeMakeCuts(map, .01, [1], '2'), [{t: 0, duration: .01, clip: 0, indexInClip: 0}]);
});
test('source bounds, no gaps and no duplicate timestamps with short clips', () => {
  for (const clips of [[.13], [.001, 0, .75], [NaN, .33, .71, 2.2], [1.01, 1.07, 3.15]]) {
    for (const mode of ['2', '4', '8', 'strong']) {
      const cuts = himeMakeCuts(map, 11.417, clips, mode);
      let end = 0;
      for (const c of cuts) {
        assert.ok(Math.abs(end - c.t) < 1e-8);
        assert.ok(c.duration > 0 && c.indexInClip >= 0);
        assert.ok(c.indexInClip + c.duration <= clips[c.clip] + 1e-8);
        end = c.t + c.duration;
      }
      assert.ok(Math.abs(end - 11.417) < 1e-8);
    }
  }
});
test('a held bass note is not a continuous stream of beats', () => {
  const b = buffer(48000, 4), channel = b.getChannelData(0);
  for (let i = 0; i < channel.length; i++) channel[i] = .5 * Math.sin(i / 48000 * 2 * Math.PI * 84);
  const detected = himeBeatMap(b);
  assert.equal(detected.bpm, 0);
  assert.equal(detected.beats.length, 1);
  assert.equal(himePulse(detected, 1, false), 0);
});
test('off-grid intro and 22.05 kHz decoding keep timing and accents', () => {
  for (const bpm of [75, 96, 123, 154, 168]) {
    const detected = himeBeatMap(song(bpm, 32, 1.343, 22050, true));
    assert.ok(Math.abs(detected.bpm - bpm) <= 1);
    assert.equal(detected.beats.length, 32);
    assert.equal(detected.beats.filter(b => b.strong).length, 8);
    assert.ok(Math.abs(detected.beats[0].t - 1.343) < .02);
    assert.equal(himePulse(detected, 1, false), 0);
  }
});

}

// render
{
let canvasSupport=true;
try {require.resolve('@napi-rs/canvas')}catch{canvasSupport=false}
if(!canvasSupport)require('node:test').skip('Rendu vidéo, installer @napi-rs/canvas');else {
'use strict';
// Node 20+, @napi-rs/canvas. ffmpeg + ffprobe pour vérifier le court montage d'essai.
// node --test render.test.cjs
// HIME_STUDIO=./studio.js HIME_OUTPUT=./rendus node --test render.test.cjs
// Ce banc teste le dessin de production hors DOM. Il ne valide pas l'encodeur WebCodecs du navigateur.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const { spawn, spawnSync, execFileSync } = require('node:child_process');
const { once } = require('node:events');
const { createCanvas, CanvasElement, Path2D, ImageData, DOMMatrix } = require('@napi-rs/canvas');
const originals = [];
const project = [path.join(__dirname,'..','studio.js'),path.join(__dirname,'..','studio.js'),'studio.js'].find(f=>fs.existsSync(f));
const scripts = process.env.HIME_STUDIO ? [process.env.HIME_STUDIO] : originals.length ? originals : [project];
const out = process.env.HIME_OUTPUT || 'render-scratch';
const formats = ['wide','tall'];
const modes = ['scroll','fade','still','negativeXL','overlayWord','starlit','kinetic','negative','neon3d','pop','blur','glitch','marker','verse','echo','comic','sweep','label','type','focus','ink','capsule','prism','shutter','whisper','poster','match','stack','duet','halftone','medallion','caustic','quill','salvo','opal','filmstrip','fold','constellation',
  'stagger-text-rise','letter-swing','rolling-letters','popcorn-text','text-dither','pixel-bulge','skew-in-text-effect','type-sequence','letter-drop','text-emerge','focus-reveal','falling-text','infinite-text-passage','cube-roll-letter-role','blob-text-reveal','scroll-text-reveal','smokytext','shiny-pill','typewriter','random-letter-swap','scrambletext','flickertext','textmorph','meshtexthover'];
const discs = ['sleeve-player','cinema-disc','vinyl','vinyl-airy','vinyl-crystal'];
const rate = 12000;
function audio(duration, base) {
  return Float32Array.from({length:Math.round(duration*rate)}, (_,i)=>{
    const t=i/rate, u=t%.5;
    return .35*Math.sin(2*Math.PI*62*u)*Math.exp(-u*22)
      + .09*Math.sin(2*Math.PI*base*[1,1.25,1.5,1.125][Math.floor(t*2)%4]*u)*Math.exp(-u*5);
  });
}
function art(second=false) {
  const cv=createCanvas(720,720), c=cv.getContext('2d');
  const g=c.createLinearGradient(0,0,500,680);
  g.addColorStop(0,second?'#34496f':'#101432');
  g.addColorStop(.55,second?'#187673':'#693d84');
  g.addColorStop(1,second?'#ffa952':'#db777f');
  c.fillStyle=g; c.fillRect(0,0,720,720);
  c.fillStyle='#ffddb7'; c.beginPath(); c.arc(second?420:292,294,98,0,Math.PI*2); c.fill();
  for(let i=0;i<5;i++){
    c.fillStyle=['#49206588','#211d3888','#141731aa','#191e3eaa','#14152ecc'][i];
    c.beginPath(); c.moveTo(0,720);
    for(let j=0;j<=720;j+=8)c.lineTo(j,375+i*55+48*Math.cos(j/105+2*i));
    c.lineTo(720,720); c.closePath(); c.fill();
  }
  return cv;
}
function studio(file) {
  const source=fs.readFileSync(file,'utf8');
  new vm.Script(source,{filename:file}); // Vérifier aussi la syntaxe du fichier intégral.
  const part=(first,last)=>{
    const a=source.indexOf(first), b=source.indexOf(last,a+first.length);
    assert.ok(a>=0 && b>a,'Délimiteurs du code de rendu introuvables — '+first+' / '+last);
    return source.slice(a,b);
  };
  const dom={
    safeGuides:{checked:false},previewCanvas:createCanvas(640,360),
    screen:{getBoundingClientRect:()=>({width:640,height:640})}
  };
  const ctx=vm.createContext({
    crypto:require('node:crypto').webcrypto, URL, URLSearchParams, Blob, performance,
    Path2D, ImageData, DOMMatrix, HTMLCanvasElement:CanvasElement, OffscreenCanvas:CanvasElement,
    document:{getElementById:id=>dom[id],createElement(tag){assert.equal(tag,'canvas');return createCanvas(300,150)}},
    location:{search:''}, navigator:{}, console, defaultArt:art(), window:{}
  });
  const express=source.includes('// EXPRESS-BEGIN') ? part('// EXPRESS-BEGIN','// EXPRESS-END') : '';
  const selected=[
    part('const $ =','function el('),
    part('const themes =','const artURL'),
    part('const motionNames=', 'function motionPickerState('),
    part('function getImage(id)','function makeWavDemo('),
    part('const particleSprites','if (window.ResizeObserver)'),
    part('const studioLayouts','let galleryKey'),
    part('function sungTokens','function lyricLanguage'),
    source.includes('const himeFiller =')&&!express.includes('const himeFiller =') ? part('const himeFiller =','function himeMoveWords(') : '',
    express.replace(/^himeBindDetection\(\);?$/gm,'')
  ];
  for(const name of ['himeBeatMap','himePulse','himeMakeCuts']){
    const key='function '+name+'(';
    if(source.includes(key)&&!selected.some(s=>s.includes(key)))selected.push(part(key,'\n}')+'\n}');
  }
  selected.push('({drawMotionSample,motionNames,looks:himeLooks,presets:himePresets,defaults, project, files, imageCache, dimensions, trackRecord, makeTimeline, atTime, drawScene, renderFrame, studioLayouts, lyricFxModes, measureRhythm, rhythmFiles, motionMedia, motionFrame, currentDisc:()=>discSpot, plan:typeof himePlan==="function"?himePlan:null, quick:typeof himeQuickChanges==="object"?himeQuickChanges:null, beat:typeof himeBeatMap==="function"?himeBeatMap:null, preview:t=>{lineup=makeTimeline();drawPreview(t)}})');
  const api=vm.runInContext('"use strict";\n'+selected.join('\n;\n'),ctx,{filename:file+' (rendu)',timeout:10000});
  Object.assign(api,vm.runInContext('({himeAutoProfiles,himeAutoLook,himeFrameStats,himeSceneRanges})',ctx));
  ctx.TextEncoder=TextEncoder;
  api.excerpts=()=>vm.runInContext(
    ['shorts.js','publish.js'].map(name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8')).join('\n')+
    '\n'+part('function himeExportSequence(', 'function himeExportVisuals(')+'\n;({HimeShorts,HimePublish,himeExportSequence})',ctx);
  api.dom=dom;
  const tracks=['Les lumières du port','Le large'].map((title,i)=>{
    const tr=api.trackRecord({name:title+'.wav'},3);
    const lines=i?['Le jour se lève','Et la mer nous attend']:['Au bord de la mer','Le vent nous appelle'];
    const coverId='art'+i;
    Object.assign(tr,{id:'tr'+i,fileId:'audio'+i,artist:'Hime · Essai',coverId,backId:coverId,
      lyrics:lines.join('\n'),cues:lines.map((text,j)=>({text,t:j*1.5,e:(j+1)*1.5}))});
    const tone=audio(3,i?330:220);
    api.files.set(tr.fileId,tone);
    const map=api.beat?.({length:tone.length,numberOfChannels:1,sampleRate:rate,getChannelData:()=>tone});
    api.rhythmFiles.set(tone,{curve:api.measureRhythm(tone,rate),map});
    api.files.set(coverId,{}); api.imageCache.set(coverId,art(i===1));
    return tr;
  });
  api.project.tracks=tracks;
  const settings=(over={})=>({...api.defaults,resolution:360,fade:1,transition:'fade',karaokeOn:true,...over});
  const frame=(over={},t=1.12,list=tracks,canvas)=>{
    const s=settings(over), seq=api.makeTimeline(list,s);
    api.project.settings=s;
    const cv=canvas || createCanvas(...api.dimensions(s));
    api.renderFrame(cv,t,seq,s);
    const c=cv.getContext('2d'), m=c.getTransform();
    assert.deepEqual([m.a,m.b,m.c,m.d,m.e,m.f],[1,0,0,1,0,0],'Transformation résiduelle');
    assert.equal(c.globalAlpha,1,'Opacité résiduelle');
    return cv;
  };
  return {api,tracks,frame,settings,hasDisc:/\bdiscOn\b/.test(source)&&/\bspinOn\b/.test(source)};
}
function pixels(cv){ return cv.getContext('2d').getImageData(0,0,cv.width,cv.height).data }
function diff(a,b) {
  assert.equal(a.length,b.length);
  let count=0,x=0;
  for(let i=0;i<a.length;i+=4){
    const dist=Math.max(Math.abs(a[i]-b[i]),Math.abs(a[i+1]-b[i+1]),Math.abs(a[i+2]-b[i+2]));
    if(dist>12) count++;
    x+=dist;
  }
  return {count,total:x};
}
function content(cv) {
  const p=pixels(cv);
  let lo=255,hi=0;
  for(let i=0;i<p.length;i+=116){
    const light=(p[i]+p[i+1]+p[i+2])/3;
    lo=Math.min(lo,light);hi=Math.max(hi,light);
  }
  assert.ok(hi-lo>28,'Rendu trop uniforme, contraste '+(hi-lo));
  return p;
}
function gallery(n,cols,w,h,write) {
  const tileW=w+12, tileH=h+36, cv=createCanvas(cols*tileW,Math.ceil(n/cols)*tileH), c=cv.getContext('2d');
  c.fillStyle='#171624'; c.fillRect(0,0,cv.width,cv.height);
  return {
    add(i,label,frame){
      const x=(i%cols)*tileW+6,y=Math.floor(i/cols)*tileH+6;
      c.drawImage(frame,x,y,w,h);
      c.fillStyle='#e7e5fa'; c.font='14px sans-serif'; c.fillText(label,x+2,y+h+20,w-4);
    },
    save(){write(cv.toBuffer('image/png'))}
  };
}
for(const file of scripts){
  const scenario=path.basename(path.dirname(path.resolve(file))), dir=path.join(out,scenario);
  fs.mkdirSync(dir,{recursive:true});
  const save=name=>bytes=>fs.writeFileSync(path.join(dir,name+'.png'),bytes);
  const {api,tracks,frame,settings,hasDisc}=studio(file);
  test(scenario+' · accroche de clip, rendu à la vitesse finale et titre de publication',()=>{
    const app=studio(file),{HimeShorts,HimePublish,himeExportSequence}=app.api.excerpts();
    const range={trackId:app.tracks[0].id,start:.3,end:3,hook:"Qui a vu le soleil se lever ?",clean:true};
    const s=HimeShorts.settings(app.settings({format:"tall",playbackSpeed:.85,lyricsOn:true}),range);
    const seq=himeExportSequence(range,s);
    app.api.project.settings=s;
    const render=(at,hook)=>{
      const cv=createCanvas(...app.api.dimensions(s));
      app.api.renderFrame(cv,at*seq.speed,seq,{...s,shortHook:hook});
      assert.equal(cv.getContext("2d").globalAlpha,1);
      return cv
    };
    const first=render(.4,s.shortHook);
    const withHook=content(first),withoutHook=content(render(.4,""));
    assert.ok(diff(withHook,withoutHook).count>800);
    // Keep the text inside the upper safe area and clear of subtitles.
    const bottom=Math.floor(first.height*.46)*first.width*4;
    assert.equal(diff(withHook.subarray(bottom),withoutHook.subarray(bottom)).count,0);
    const top=Math.floor(first.height*.07)*first.width*4;
    assert.equal(diff(withHook.subarray(0,top),withoutHook.subarray(0,top)).count,0);
    assert.equal(diff(content(render(2.6,s.shortHook)),content(render(2.6,""))).count,0);
    save("short-intro")(first.toBuffer("image/png"));
    const draft=HimePublish.compose({settings:s,range,seq,title:"Test"},"youtube");
    assert.equal(draft.title,range.hook);assert.ok(draft.description.includes("#Shorts"));
    assert.ok(!draft.description.includes("0:00"));assert.ok(!app.tracks[0].shortHook)
  });
  const layouts=Array.from(api.studioLayouts,([id])=>id);
  test(scenario+' · Toutes les animations du sélecteur sont visibles, synchrones et indépendantes du projet',()=>{
    const names=Object.keys(api.motionNames);
    assert.deepEqual(names,modes);
    const before=JSON.stringify(api.project),tile=createCanvas(288,144),page=createCanvas(288*4,144*Math.ceil(names.length/4)),tiles=page.getContext('2d');
    const seen=new Set(),hash=()=>require('node:crypto').createHash('sha256').update(tile.toBuffer('image/png')).digest('hex');
    for(const [i,mode] of names.entries()){
      api.drawMotionSample(tile,mode,.66);
      tiles.drawImage(tile,(i%4)*288,Math.floor(i/4)*144);
      const h=hash();seen.add(h);
      const diff=[];
      for(const t of [0,.072,.15,.25,.37,.87,1.42,1.77,1.87,2.4,2.85]){
        api.drawMotionSample(tile,mode,t);diff.push(hash())
      }
      assert.ok(diff.some(x=>x!==h),mode);
      api.drawMotionSample(tile,mode,.66);
      assert.equal(hash(),h,mode)
    }
    assert.ok(seen.size>=names.length-3,seen.size+' aspects sur '+names.length);
    assert.equal(JSON.stringify(api.project),before);
    save('motion-list')(page.toBuffer('image/png'))
  });
  test(scenario+' · Vinyle classique garde la pochette et les crédits intacts pour les 62 animations',()=>{
    const base={format:"wide",layout:"vinyl",lyricsOn:true,fxSize:160};
    const protectedPixels=mode=>{
      const cv=frame({...base,lyricMotion:mode});
      const c=cv.getContext("2d"),split=Math.floor(cv.width*.56);
      return [c.getImageData(0,0,split,cv.height).data,
        c.getImageData(split,0,cv.width-split,Math.floor(cv.height*.45)).data]
    };
    const reference=protectedPixels("still");
    for(const mode of modes){
      const areas=protectedPixels(mode);
      for(const i of [0,1])assert.equal(diff(reference[i],areas[i]).count,0,mode+" / "+(i?"crédits":"pochette"))
    }
  });
  test(scenario+' · Platine sans image, disque seul puis pochette associée',()=>{
    const audio={...tracks[0],coverId:null,backId:null};
    const s={format:'wide',layout:'sleeve-player',discOn:true};
    content(frame(s,0,[audio]));
    const solo=api.currentDisc();
    assert.ok(solo && solo.r>0);
    content(frame(s,0,[tracks[0]]));
    assert.ok(api.currentDisc().x>solo.x,'La pochette partage l’espace avec le disque');
    content(frame({...s,discOn:false},0,[audio]));
    assert.equal(api.currentDisc(),null);
  });
  test(scenario+' · Inventaire et rendu sans média',()=>{
    assert.equal(new Set(layouts).size,24);
    assert.deepEqual([...api.lyricFxModes],modes.slice(3));
    for(const format of formats){
      const cv=frame({format},0,[],frame({format}));
      assert.deepEqual([cv.width,cv.height],format==='wide'?[640,360]:[360,640]);
      const rgba=pixels(cv);
      assert.deepEqual(Array.from(rgba.subarray(0,4)),[16,21,38,255]);
      assert.ok(rgba.every((value,i)=>value===rgba[i%4]),'Un projet vierge efface tout le rendu précédent');
      api.project.images.push({id:tracks[0].coverId});
      try { content(frame({format},0,[])); } finally { api.project.images.pop() }
    }
  });
  for (const format of formats) {
    test(scenario+' · '+format+' · '+layouts.length+' modèles × '+modes.length+' animations',t=>{
      const tall=format==='tall';
      const sheet=gallery(layouts.length,tall?5:2,tall?224:448,tall?398:252,save('layouts-'+format));
      const fx=gallery(modes.length,4,tall?243:432,tall?432:243,save('effects-'+format));
      const failures=[], distinct=new Set(),tile=createCanvas(...api.dimensions(settings({format})));
      for(const [i,layout] of layouts.entries()){
        const base={layout,format}, clean=pixels(frame({...base,lyricsOn:false}));
        const blankFx=pixels(frame({...base,lyricMotion:'kinetic'},1.12,[{...tracks[0],lyrics:'',cues:[]},tracks[1]]));
        for(const [j,lyricMotion] of modes.entries()){
          const cv=frame({...base,lyricMotion},1.12,tracks,tile);
          const p=content(cv);
          if(diff(j<3?clean:blankFx,p).count<15)failures.push(layout+'/'+lyricMotion);
          if(j===0)sheet.add(i,api.studioLayouts[i][1],cv);
          if(layout==='caption-film'){
            fx.add(j,lyricMotion,cv);
            if(j>=3)distinct.add(require('node:crypto').createHash('sha256').update(p).digest('hex'));
          }
        }
      }
      sheet.save();fx.save();
      assert.equal(distinct.size,modes.length-3,'Deux effets plein écran sont identiques');
      t.diagnostic((layouts.length*modes.length)+' combinaisons comparées avec la version sans paroles, à 1,12 s.');
      assert.deepEqual(failures,[],'Paroles sans effet visible');
    });
    test(scenario+' · '+format+' · ligne longue et silence',t=>{
      const text='Sous la lumière du phare, les reflets dansent avec les vagues et les bateaux s’éloignent lentement jusqu’à la dernière étoile.';
      const tr={...tracks[0],duration:12,lyrics:text,cues:[{text,t:0,e:10}]};
      const s={format,layout:'caption-film',lyricMotion:'still',karaokeOn:false,resolution:720,showTemplateProgress:false};
      const ref=frame({...s,lyricsOn:false},1,[tr]), cv=frame(s,1,[tr]);
      save('long-'+format)(cv.toBuffer('image/png'));
      const a=pixels(ref), b=pixels(cv);
      let left=cv.width,right=0,top=cv.height,bottom=0;
      for(let y=0;y<cv.height;y++)for(let x=0;x<cv.width;x++){
        const i=(y*cv.width+x)*4;
        if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])<180)continue;
        left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);
      }
      t.diagnostic('Rectangle du texte visible en pixels '+JSON.stringify({left,right,top,bottom,width:cv.width,height:cv.height}));
      assert.ok(right>left && bottom>top && left>cv.width*.025 && right<cv.width*.975 && top>0 && bottom<cv.height*.97);
      const frozen=JSON.stringify(tr.cues);
      const lines=new Set(), cap=createCanvas(cv.width,cv.height), c=cap.getContext('2d'), fill=c.fillText.bind(c);
      c.fillText=(value,...args)=>{if(text.includes(String(value).replace('…','').trim())||String(value).endsWith('…'))lines.add(value);return fill(value,...args)};
      for(let i=0;i<40;i++)frame(s,i/4,[tr],cap);
      t.diagnostic('Fragments observés sur 40 images '+JSON.stringify([...lines]));
      if(scenario!=='origin'){
        const visible=[...lines].join(' ');
        for(const word of text.split(' '))assert.ok(visible.includes(word),'Parole non affichée — '+word);
      }
      assert.equal(JSON.stringify(tr.cues),frozen,'Texte source modifié');
      const silence=frame(s,11,[tr]),none=frame({...s,lyricsOn:false},11,[tr]);
      assert.equal(diff(pixels(silence),pixels(none)).count,0,'Le sous-titre reste affiché dans le silence');
    });
    if(scenario!=='origin')test(scenario+' · '+format+' · position et guides des sous-titres',()=>{
      const positions=['high','middle','low','auto'];
      const tall=format==='tall';
      const sheet=gallery(4,tall?4:2,tall?224:448,tall?398:252,save('positions-'+format));
      const centers=positions.map((capPlace,i)=>{
        const s={format,layout:'caption-film',lyricMotion:'still',capPlace,showTemplateProgress:false};
        const cv=frame(s),visible=pixels(cv),hidden=pixels(frame({...s,lyricsOn:false}));
        api.dom.safeGuides.checked=true;
        assert.equal(diff(visible,pixels(frame(s))).count,0,'Repères dans le rendu');
        api.preview(1.12);
        assert.ok(diff(visible,pixels(api.dom.previewCanvas)).count>100,'Repères absents de l’aperçu');
        api.dom.safeGuides.checked=false;
        api.preview(1.12);
        assert.equal(diff(visible,pixels(api.dom.previewCanvas)).count,0,'Écart entre aperçu et rendu');
        let weight=0, sum=0;
        for(let j=0;j<visible.length;j+=4){
          const d=Math.abs(visible[j]-hidden[j]);
          if(d>45){weight+=d;sum+=Math.floor(j/4/cv.width)*d}
        }
        assert.ok(weight>0);
        sheet.add(i,capPlace,cv);
        return sum/weight/cv.height;
      });
      sheet.save();
      assert.ok(centers[0]<centers[1] && centers[1]<centers[2],JSON.stringify(centers));
      assert.ok(centers[0]>.05 && centers[2]<.96 && centers[3]<.95,JSON.stringify(centers));
    });
  }
  test(scenario+' · disque animé, fixe, masqué dans cinq modèles et deux formats',t=>{
    if(!hasDisc && scenario==='origin')return t.skip('Interrupteurs absents de la version initiale');
    assert.ok(hasDisc,'Contrôles du disque non déclarés');
    const sheet=gallery(15,3,368,207,save('disc-modes')), failures=[];
    for(const format of formats)for(const [i,layout] of discs.entries()){
      const s={layout,format,discSpeed:65,lyricsOn:false,showTemplateProgress:false,showTemplateMeter:false,discLabel:'cover',motion:true};
      const active=frame({...s,discOn:true,spinOn:true});
      const moving=api.currentDisc();
      const stopped=frame({...s,discOn:true,spinOn:false});
      const still=api.currentDisc();
      const hidden=frame({...s,discOn:false,spinOn:true});
      const gone=api.currentDisc();
      const hidden2=frame({...s,discOn:false,spinOn:false});
      const turn=diff(pixels(active),pixels(stopped)).count,hide=diff(pixels(hidden),pixels(stopped)).count;
      if(turn<24||hide<200||gone||!still||still.angle||!moving?.angle||diff(pixels(hidden),pixels(hidden2)).count>0){
        failures.push({format,layout,turn,hide,moving,still,gone});
      }
      if(format==='wide')for(const [j,v] of [active,stopped,hidden].entries())sheet.add(i*3+j,layout+' · '+['rotation','fixe','masqué'][j],v);
    }
    sheet.save();
    assert.deepEqual(failures,[]);
  });
  test(scenario+' · signature sur le cristal et rotation indépendante du mouvement de fond',()=>{
    for(const layout of discs)for(const discStyle of ["auto","crystal"]){
      const params={layout,discStyle,discOn:true,spinOn:true,discSpeed:65,signOn:true,signText:'Lumière',signPos:'disc',signStyle:'plain',motion:false};
      frame(params,1.12);
      const spot=api.currentDisc();
      assert.equal(spot?.signed,true,layout+' / '+discStyle);
      assert.ok(Math.abs(spot.angle-1.1648)<1e-6,layout);
      frame({...params,motion:true,spinOn:false},1.12);
      assert.equal(api.currentDisc().angle,0);
    }
    const cinema={layout:'cinema-disc',transition:'sleeve',discOn:true};
    frame(cinema,1);
    const x=api.currentDisc().x;
    frame(cinema,2.38);
    assert.ok(api.currentDisc().x>x,'Sortie progressive du disque cinéma')
  });
  test(scenario+' · transitions, accès direct et image reproductible',()=>{
    for(const transition of ['fade','sleeve']){
      const s=settings({transition,layout:'sleeve-player'}), seq=api.makeTimeline(tracks,s);
      assert.equal(seq.duration,5);assert.equal(seq.parts[1].start,2);
      assert.equal(api.atTime(2.5,seq).blend,.5);
      assert.equal(api.atTime(3,seq).prev,null);
      const a=frame(s,2.5), b=frame(s,1.9), d=frame(s,3.2);
      assert.ok(diff(pixels(a),pixels(b)).count>500);
      assert.ok(diff(pixels(a),pixels(d)).count>500);
      assert.equal(diff(pixels(a),pixels(frame(s,2.5))).count,0);
      const single=createCanvas(640,360);
      api.drawScene(single.getContext('2d'),single,tracks[0],1.9,s);
      assert.equal(diff(pixels(single),pixels(b)).count,0);
    }
  });
  // Images synthétiques déjà décodées pour isoler le choix des plans du décodage vidéo.
  const clips=[0,1].map(i=>{
    const id='clip-'+i, bitmap=art(i===1);
    api.files.set(id,{}); api.motionMedia.set(id,{id,ready:true,duration:3,frames:[{t:0,bitmap}]});
    return {id,duration:3,kind:'video'};
  });
  const edits=tracks.map((tr,i)=>({...tr,clips:i?[...clips].reverse():clips,clipsOn:true,clipMode:'2'}));
  test(scenario+' · Portrait et Rafale, rendu et retour au même instant',()=>{
    const tile=createCanvas(270,480),samples=[];
    for(const mode of ['portrait','burst']){
      const tr={...edits[0],clipMode:mode,cueKind:'timed',cues:[{t:1.5,text:'La mer se lève'}]};
      const look=api.himeAutoLook(mode),cuts=api.plan(tr);
      assert.ok(cuts.length>1);
      const t=cuts[1].t+.02,snap=(s,at)=>pixels(frame(s,at,[tr],tile));
      const p=snap(look,t);
      content(tile);
      assert.ok(diff(p,snap({...look,cutFx:'none'},t)).count>300,mode);
      snap(look,.12);
      assert.equal(diff(p,snap(look,t)).count,0,mode);
      samples.push(p)
    }
    assert.ok(diff(...samples).count>500)
  });
  test(scenario+' · 22 styles, coupes avant et après, retour au même instant',()=>{
    const sheet=gallery(22,4,180,320,save('montages')),sha=new Set();
    const tile=createCanvas(360,640),snap=(style,t,list)=>pixels(frame(style,t,list,tile));
    assert.equal(Object.keys(api.looks).length,22);
    const boundary=api.plan(edits[0])[1].t;
    for(const [i,id] of Object.keys(api.looks).entries()){
      const s={...api.presets[id],resolution:360};
      const titles=edits.map(tr=>({...tr,translation:{source:tr.cues.map(c=>c.text),lines:['Over the sea','The wind calls us']}}));
      const first=snap(s,boundary+.025,titles);
      sheet.add(i,api.looks[id].title,tile);
      content(tile);sha.add(require('node:crypto').createHash('sha256').update(first).digest('hex'));
      for(const dt of [-.025,.025]){
        const sample=snap(s,boundary+dt,titles);
        const none=snap({...s,cutFx:'none'},boundary+dt,titles);
        assert.ok(diff(sample,none).count>500,id+' / transition '+dt);
        const soft=snap({...s,calmCuts:true},boundary+dt,titles);
        assert.ok(diff(sample,soft).count>100,id+' / doux');
        const zero=snap({...s,cutPower:0},boundary+dt,titles);
        assert.equal(diff(zero,snap({...s,cutFx:'none',grade:'raw'},boundary+dt,titles)).count,0);
      }
      frame(s,.05,titles,tile);
      assert.equal(diff(first,snap(s,boundary+.025,titles)).count,0,id+' / retour');
    }
    sheet.save();assert.equal(sha.size,22);
  });
  test(scenario+' · marges du texte sur trois formats avec seconde langue',()=>{
    for(const [width,height] of [[360,640],[640,360],[480,480]]){
      const text='Sous la lumière du phare, les reflets dansent avec les vagues et les bateaux s’éloignent lentement jusqu’à la dernière étoile.';
      const tr={...tracks[0],duration:9,lyrics:text,cues:[{text,t:0,e:9}],translation:{source:[text],lines:['Le voyage commence']}};
      const tile=createCanvas(width,height);
      for(const lyricMotion of modes.slice(modes.indexOf('marker')))for(const fxPlace of ['low','high','center']){
        const s={layout:'caption-film',subBottom:27,subRight:18,fxPlace,lyricMotion,fxSize:155};
        const cv=()=>tile;
        const p=pixels(frame(s,6.1,[tr],cv())),q=pixels(frame({...s,lyricsOn:false},6.1,[tr],cv()));
        let count=0;
        for(let i=0;i<p.length;i+=4){
          if(Math.abs(p[i]-q[i])<10)continue;
          count++;
          const x=i/4%width,y=Math.floor(i/4/width);
          assert.ok(x>=width*.06-1 && x<=width*.82+1 && y>=height*.1-1 && y<=height*.73+1,lyricMotion+' '+fxPlace+' '+x+','+y);
        }
        assert.ok(count>100,lyricMotion+' et '+fxPlace);
        assert.ok(diff(p,pixels(frame(s,6.1,[{...tr,translation:null}],cv()))).count>100);
      }
    }
  });
  if(api.plan)test(scenario+' · choix des plans et zoom sur pulsation',t=>{
    const map=api.rhythmFiles.get(api.files.get(tracks[0].fileId)).map;
    assert.ok(map?.beats?.length>=4,'Impulsions synthétiques non repérées');
    const cuts=api.plan(edits[0]);
    assert.ok(cuts.length>=2);
    const sample={...api.quick,resolution:360,pulseMode:'off',lyricsOn:false};
    const editFrames=gallery(cuts.length,cuts.length,216,384,save('clips'));
    for(const [i,cut] of cuts.entries()){
      const expected=api.motionMedia.get(clips[cut.clip].id).frames[0].bitmap;
      assert.equal(api.motionFrame(edits[0],cut.t+.001),expected);
      editFrames.add(i,'Clip '+(cut.clip+1)+' · '+cut.t+' s',frame(sample,cut.t+.001,edits));
    }
    editFrames.save();
    const pulse=map.beats.find(b=>b.t>.3);
    const off=frame(sample,pulse.t,edits);
    const on=frame({...sample,pulseMode:'all',pulseAmount:10},pulse.t,edits);
    assert.ok(diff(pixels(off),pixels(on)).count>500,'Zoom non appliqué à la pulsation');
    const disabled={...edits[0],clipsOn:false};
    assert.equal(api.motionFrame(disabled,1),null);
    assert.equal(diff(pixels(frame(sample,1,[disabled])),pixels(frame(sample,1,[tracks[0]]))).count,0);
    t.diagnostic('Plans '+JSON.stringify(cuts));
  });
  // Optional eight-style export. Render only original media from the bundled example.
  const pages=process.env.HIME_STYLES==='1'?[0,1]:[];
  if(process.env.HIME_AUTO==='1')pages.push(2);
  for(const page of pages)test(scenario+(page===2?' · quatre montages automatiques en 32 secondes':' · huit styles en 32 secondes · série '+(page+1)),async t=>{
    const auto=page===2,step=auto?8:4;
    const pack=fs.readFileSync(path.join(path.dirname(file),'exemples','Les-heures-bleues.hime'));
    assert.equal(pack.subarray(0,8).toString(),'HIMEPK02');
    let pos=12+pack.readUInt32LE(8);
    const {project,assets}=JSON.parse(pack.subarray(12,pos)),videos=new Map(),layers=[];
    const fps=24,n=32*fps,sr=44100,width=540,height=960;
    const en=[['The city is still asleep','A sliver of light','And the sea rises'],['We leave the harbour behind','The wind turns','Everything turns blue'],['The quays light up','Daylight glides over the water','Until tomorrow']];
    for(const a of assets){
      const input=pack.subarray(pos,pos+a.size);pos+=a.size;
      const decode=args=>execFileSync('ffmpeg',['-v','error','-i','pipe:0',...args,'pipe:1'],{input,maxBuffer:64000000});
      api.files.set(a.id,a);
      if(a.type==='audio/mpeg'){
        const data=decode(['-vn','-ac','1','-ar',String(sr),'-f','f32le']);
        const raw=new Float32Array(data.buffer,data.byteOffset,data.length/4),audio=raw.subarray(0,12*sr);
        assert.equal(audio.length,12*sr);layers.push(audio);
        api.rhythmFiles.set(a,{curve:api.measureRhythm(audio,sr),map:api.beat({length:audio.length,numberOfChannels:1,sampleRate:sr,getChannelData:()=>audio})})
      }else{
        if(!videos.has(a.name)){
          const data=decode(['-an','-pix_fmt','rgba','-f','rawvideo']),size=360*640*4,frames=[];
          assert.equal(data.length,60*size);
          for(let j=0;j<60;j++){
            const bitmap=createCanvas(360,640),rgba=new Uint8ClampedArray(data.buffer,data.byteOffset+j*size,size);
            bitmap.getContext('2d').putImageData(new ImageData(rgba,360,640),0,0);
            frames.push({bitmap,t:j/fps})
          }
          videos.set(a.name,frames)
        }
        api.motionMedia.set(a.id,{id:a.id,ready:true,duration:2.5,frames:videos.get(a.name)})
      }
    }
    assert.equal(videos.size,4);assert.equal(layers.length,3);
    if(auto)for(const tr of project.tracks){
      delete tr.cutBpm;
      for(const clip of tr.clips){
        const small=createCanvas(32,18).getContext('2d');
        let prev;
        const samples=videos.get(clip.name).filter((_,i)=>i%3===0).map(({t,bitmap})=>{
          small.drawImage(bitmap,0,0,32,18);
          const data=small.getImageData(0,0,32,18).data;
          const sample={t,...api.himeFrameStats(data,prev)};prev=data;return sample
        });
        clip.scenes=api.himeSceneRanges(samples,clip.duration);
        assert.ok(clip.scenes.length>0)
      }
    }
    const mix=Buffer.alloc(32*sr*2);
    for(let i=0;i<32*sr;i++){
      let sample=0;
      for(const [j,l] of layers.entries()){
        const k=i-j*sr*10;if(k<0||k>=l.length)continue;
        sample+=l[k]*Math.min(1,j?k/(2*sr):1,j<2?(l.length-k)/(2*sr):1)
      }
      mix.writeInt16LE(Math.round(32767*Math.max(-1,Math.min(1,sample))),i*2)
    }
    const cv=createCanvas(width,height),c=cv.getContext('2d'),filename=path.join(dir,auto?'Montage-Hime.mp4':page?'Styles-Hime-2.mp4':'Styles-Hime.mp4');
    const renderer=spawn('ffmpeg',['-v','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',width+'x'+height,'-r',String(fps),'-i','pipe:0','-f','s16le','-ar',String(sr),'-ac','1','-i','pipe:3','-c:v','libx264','-threads','3','-preset','fast','-crf','21','-pix_fmt','yuv420p','-movflags','+faststart','-c:a','aac','-b:a','112k',filename],{stdio:['pipe','ignore','pipe','pipe']});
    const done=once(renderer,'close');let err='';renderer.stderr.on('data',d=>err+=d);
    renderer.stdio[3].end(mix);
    const sheet=gallery(auto?4:8,4,198,352,save(auto?'auto':page?'showcase2':'showcase'));
    try{
      const modes=auto?['amv','cinema','velocity','lyrics']:Object.keys(api.looks).slice(page*8,(page+1)*8);
      for(const [i,id] of modes.entries()){
        const {title,note,pace}=auto?api.himeAutoProfiles[id]:api.looks[id];
        const settings={...project.settings,...(auto?api.himeAutoLook(id):api.presets[id]),resolution:height,fps};
        if(auto)Object.assign(settings,{signOn:true,signText:'Hime  /  '+title,signFont:['bold','italic','mono','sans'][i],
          signMotion:['beat','still','breathe','float'][i],signPos:'tl',signAlpha:95,signSize:125});
        const list=project.tracks.map((tr,j)=>auto?{...tr,clipMode:id}:{...tr,clipMode:pace,translation:{source:tr.cues.map(c=>c.text),lines:en[j]}});
        for(let k=0;k<step*fps;k++){
          const j=i*step*fps+k;
          frame(settings,j/fps,list,cv);
          if(auto){
            if(k===35)sheet.add(i,title,cv);
            if(!renderer.stdin.write(Buffer.from(pixels(cv))))await once(renderer.stdin,'drain');
            continue
          }
          // Comparison labels belong to this sample, not the editor's video export.
          c.save();c.textAlign='center';c.textBaseline='middle';c.shadowColor='#080514c9';c.shadowBlur=6;
          c.fillStyle='#fffded';c.font='600 17px sans-serif';c.fillText('H I M E     /     0'+(i+1)+'   —   08',width*.5,78);
          c.font='italic bold 42px serif';c.fillText(title,width*.5,128);
          c.font='500 21px sans-serif';c.fillText(note,width*.5,841);
          c.font='500 16px sans-serif';c.fillStyle='#f8f2edbd';c.fillText(({line:'Sur les phrases',flow:'Énergie adaptative',rise:'Montée vers les impacts'})[pace],width*.5,875);
          for(let b=0;b<8;b++){
            const x=73+b*50;c.fillStyle=b<i?'#fff9':'#fff4';c.fillRect(x,915,44,4);
            if(i===b){c.fillStyle=settings.fxAccent;c.fillRect(x,915,44*(k+1)/(fps*4),4)}
          }
          c.restore();
          if(k===35)sheet.add(i,title,cv);
          if(!renderer.stdin.write(Buffer.from(pixels(cv))))await once(renderer.stdin,'drain')
        }
      }
    }finally{renderer.stdin.end()}
    const [exit]=await done;assert.equal(exit,0,err);sheet.save();
    const meta=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_entries','stream=duration,nb_read_frames,codec_name','-of','json',filename]));
    assert.equal(+meta.streams[0].nb_read_frames,n);
    assert.deepEqual(meta.streams.map(s=>s.codec_name),['h264','aac']);
    for(const stream of meta.streams)assert.ok(Math.abs(+stream.duration-32)<1/fps);
    t.diagnostic(JSON.stringify(meta))
  });
  for(const vertical of api.plan?[false,true]:[false])test(scenario+' · montage témoin MP4 '+(vertical?'vertical avec coupes':'horizontal')+' de 5 s à 24 i/s avec deux pistes et fondu',async t=>{
    if(['ffmpeg','ffprobe'].some(cmd=>spawnSync(cmd,['-version']).status!==0))return t.skip('ffmpeg et ffprobe nécessaires');
    const s=vertical?{...api.quick,resolution:360,transition:'fade'}:{layout:'sleeve-player',lyricMotion:'scroll',transition:'fade',discOn:true,spinOn:true};
    const fps=24,n=5*fps,cv=createCanvas(...api.dimensions(settings(s))), filename=path.join(dir,vertical?'hime-express.mp4':'hime-demo.mp4');
    const mix=Buffer.alloc(5*rate*2),[a,b]=tracks.map(tr=>api.files.get(tr.fileId));
    for(let i=0;i<rate*5;i++){
      const u=Math.max(0,Math.min(1,i/rate-2));
      mix.writeInt16LE(Math.round(32767*((a[i]||0)*(1-u)+(b[i-rate*2]||0)*u)),2*i);
    }
    const enc=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',cv.width+'x'+cv.height,'-r',String(fps),'-i','pipe:0','-f','s16le','-ar',String(rate),'-ac','1','-i','pipe:3','-c:v','libx264','-preset','veryfast','-crf','18','-pix_fmt','yuv420p','-c:a','aac','-ar','48000','-b:a','96k','-movflags','+faststart',filename],{stdio:['pipe','ignore','pipe','pipe']});
    const done=once(enc,'close'),checks=[12,60,108],frames=[];
    let err='';enc.stderr.on('data',d=>err+=d);
    enc.stdio[3].end(mix);
    try{
      for(let j=0;j<n;j++){
        frame(s,j/fps,vertical?edits:tracks,cv);
        const rgba=Buffer.from(pixels(cv));
        if(checks.includes(j))frames.push(rgba);
        if(!enc.stdin.write(rgba))await once(enc.stdin,'drain');
      }
    }finally{enc.stdin.end()}
    assert.equal((await done)[0],0,err);
    const {streams}=JSON.parse(execFileSync('ffprobe',['-v','error','-count_frames','-show_entries','stream=codec_name,codec_type,width,height,duration,nb_read_frames','-of','json',filename]));
    const video=streams.find(s=>s.codec_type==='video'), sound=streams.find(s=>s.codec_type==='audio');
    assert.deepEqual([video.width,video.height],vertical?[360,640]:[640,360]);
    assert.equal(video.codec_name,'h264');assert.equal(sound.codec_name,'aac');
    assert.equal(+video.nb_read_frames,n);
    assert.ok(Math.abs(+video.duration-5)<1/fps && Math.abs(+sound.duration-5)<1/fps);
    const select='select='+checks.map(j=>'eq(n\\,'+j+')').join('+');
    const decoded=execFileSync('ffmpeg',['-v','error','-xerror','-i',filename,'-an','-vf',select,'-vsync','0','-f','rawvideo','-pix_fmt','rgba','-'],{maxBuffer:5e6});
    const size=cv.width*cv.height*4;
    assert.equal(decoded.length,checks.length*size);
    const errors=frames.map((ref,i)=>diff(ref,decoded.subarray(size*i,size*(i+1))).total/(size/4));
    assert.ok(errors.every(x=>x<12),'Écart excessif entre image source et image décodée '+JSON.stringify(errors));
    const decodedAudio=execFileSync('ffmpeg',['-v','error','-xerror','-i',filename,'-vn','-ar',String(rate),'-ac','1','-f','s16le','-']);
    for(let i=0;i<5;i++){
      let sum=0;
      for(let j=0;j<rate;j++)sum+=decodedAudio.readInt16LE(2*(i*rate+j))**2;
      assert.ok(Math.sqrt(sum/rate)>180,'Seconde silencieuse après encodage '+i);
    }
    t.diagnostic('Écarts moyens du canal le plus différent à 0,5 s, au raccord et à 4,5 s '+errors.map(x=>x.toFixed(2)).join(' / '));
    t.diagnostic(JSON.stringify(streams));
  });
}

}
}
