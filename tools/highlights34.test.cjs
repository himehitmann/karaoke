'use strict';
// Synthetic waveform, caption, scene and beat fixtures. No network or browser.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','highlights.js'),'utf8');
const {pick,analyse}=Function(src+'\nreturn HimeHighlights')();
function pcm(rate,...channels){
  return {sampleRate:rate,length:channels[0].length,numberOfChannels:channels.length,
    getChannelData:i=>channels[i]}
}
function valid(results,duration,target,limit=5){
  assert.ok(results.length>0&&results.length<=limit);
  for(const [i,r] of results.entries()){
    assert.deepEqual(Object.keys(r).sort(),['end','label','reason','score','start']);
    assert.ok(r.start>=0&&r.end<=duration&&r.end>r.start);
    assert.ok(r.end-r.start<=target+1e-7&&r.end-r.start>=Math.min(target,duration)*.77-1e-7);
    assert.ok(r.score>=0&&r.score<=1&&(!i||results[i-1].score>=r.score));
    assert.ok(r.label&&r.reason);assert.doesNotMatch(r.reason,/viral/i);
    assert.ok(results.slice(0,i).every(x=>x.end<=r.start||r.end<=x.start))
  }
}
test('Enveloppe locale compacte, deux canaux en opposition et bloc final incomplet',async()=>{
  const samples=new Float32Array(48000+17).fill(.25);
  const buffer=pcm(48000,samples,samples.map(v=>-v)),seen=[];
  const map=await analyse(buffer,{onProgress:p=>seen.push(p)});
  assert.equal(map.step,.05);assert.equal(map.levels.length,21);
  assert.ok(map.levels instanceof Float32Array);
  assert.ok(map.levels.every(x=>Math.abs(x-.25)<1e-6));
  assert.equal(seen[0],0);assert.equal(seen.at(-1),1);
  assert.ok(seen.every((x,i)=>x>=0&&x<=1&&(!i||x>=seen[i-1])))
});
test('Une annulation avant ou pendant la lecture ne renvoie pas une carte incomplète',async()=>{
  const b=pcm(12000,new Float32Array(480000)),ctrl=new AbortController();
  await assert.rejects(analyse(b,{signal:ctrl.signal,onProgress:()=>ctrl.abort()}),{name:'AbortError'});
  await assert.rejects(analyse(b,{signal:ctrl.signal}),{name:'AbortError'});
  await assert.rejects(analyse({}),/illisible/)
});
test('Repérer une reprise sonore brève dans une heure de bruit faible, sans proposer de plages muettes',async()=>{
  const rate=100,channel=new Float32Array(rate*3600).fill(.0009);
  channel.fill(.4,rate*3150,rate*3170);
  const map=await analyse(pcm(rate,channel));
  assert.equal(map.levels.byteLength,288000);
  const results=pick({duration:3600},{seconds:20,map});
  valid(results,3600,20);
  assert.equal(results.length,1);assert.ok(Math.abs(results[0].start-3150)<.21);
  assert.match(results[0].label,/Temps fort|Son soutenu/)
});
test('Préférer les phrases ou les accents selon le style, sans déplacer le calage',()=>{
  const cues=Array.from({length:10},(_,i)=>({t:20+i*3,e:22+i*3,text:'Phrase numéro '+i+' !'}));
  const track={duration:125,cues},beats=Array.from({length:36},(_,i)=>({t:70+i*.5,strong:true,energy:.9,drop:i===0}));
  const map={beats},snapshot=structuredClone({track,map});
  const spoken=pick(track,{seconds:15,style:'voice',map}),action=pick(track,{seconds:15,style:'impact',map});
  valid(spoken,125,15);valid(action,125,15);
  assert.equal(spoken[0].start,20);assert.equal(spoken[0].end,34);assert.match(spoken[0].label,/Phrase/);
  assert.ok(action[0].start>=69&&action[0].start<=70);assert.match(action[0].label,/Temps fort/);
  assert.deepEqual({track,map},snapshot);assert.doesNotMatch(JSON.stringify(spoken),/numéro/)
});
test('Éviter de couper les mots dans une même phrase longue',()=>{
  const words=Array.from({length:20},(_,i)=>({t:i*1.35,e:i*1.35+1.3}));
  const tr={duration:28,cues:[{t:0,e:28,text:'Longue ligne de parole'}],wordCues:[words]};
  const results=pick(tr,{seconds:15,style:'voice'});
  valid(results,28,15);
  for(const c of results)for(const edge of [c.start,c.end])
    assert.ok(words.every(w=>edge<=w.t||edge>=w.e));
  assert.equal(results[0].end,words[10].e)
});
test('Un refrain répété avec ponctuation différente ne remplit pas le bilan',()=>{
  const cues=[20,65,112].flatMap(t=>[{t,e:t+6,text:t===65?'UNE AUTRE VOIE !':'Une autre voie'},
    {t:t+7,e:t+14,text:'Un autre ciel'}]);
  const results=pick({duration:150,cues},{seconds:15,style:'voice'});
  valid(results,150,15);
  assert.equal(results.length,1);assert.equal(results[0].start,20)
});
test('La source continue tient compte de ses scènes et ignore celles des autres vidéos',()=>{
  const clips=[{id:'silent',scenes:[{start:0,end:30,motion:1,peak:3}]},
    {id:'master',scenes:[{start:42,end:63,motion:.96,peak:47}]}];
  const tr={duration:150,clips,fileId:'master'};
  const r=pick(tr,{seconds:15,style:'impact'});valid(r,150,15);
  assert.ok(r[0].start>=42&&r[0].start<=47);assert.match(r[0].label,/Mouvement/);
  const alt=pick({...tr,fileId:'autre'},{seconds:15});
  assert.ok(alt.every(x=>x.score===0&&x.label==='Extrait libre'))
});
test('Reporter les scènes sur le bon plan après découpe, déplacement et variation de vitesse',()=>{
  const tr={duration:180,fileId:'video',clips:[{id:'video',start:10,scenes:[{start:30,end:55,motion:.99,peak:35}]}]};
  const cuts=[{clip:0,indexInClip:20,t:100,duration:20,ramp:.65}];
  const a=pick(tr,{seconds:12,map:{cuts}});
  valid(a,180,12);assert.ok(a[0].start>=100&&a[0].end<=120);
  // 5 s in the source is reached in approximately 3.2 s in this sped-up cut.
  const offset=a[0].start+2.4*.45-100;
  assert.ok(Math.abs(offset+20*.65*Math.sin(2*Math.PI*offset/20)/(2*Math.PI)-5)<.01)
});
test('Les repères non fiables ne sont pas présentés comme une détection de paroles',()=>{
  const cues=[null,{t:NaN,text:'a'},{t:-1,text:'b'},{t:27,e:49,text:'C',estimated:true},{t:35,e:37,text:''}];
  const fallback=pick({duration:90,cues},{map:{beats:[null,{t:Infinity},{t:-12}]}});
  valid(fallback,90,30);assert.equal(fallback.length,3);
  assert.ok(fallback.every(c=>c.score===0&&c.label==='Extrait libre'));
  assert.deepEqual(pick({duration:90,cues:[{t:0,e:10,text:'x'}],cueKind:'draft'}),fallback)
});
test('Limiter la durée de sortie en tenant compte de la vitesse choisie',()=>{
  for(const speed of [.7,1,1.25,1.5]){
    const r=pick({duration:225},{seconds:30,speed,limit:4});
    valid(r,225,30*speed,4);
    assert.ok(r.every(x=>Math.abs((x.end-x.start)/speed-30)<1e-8))
  }
  const short=pick({duration:4.7},{seconds:15});
  assert.equal(short.length,1);assert.equal(short[0].start,0);assert.equal(short[0].end,4.7);
  for(const duration of [null,undefined,0,Infinity,NaN,-.05])assert.deepEqual(pick({duration}),[]);
  for(const key of ['limit','speed','seconds'])assert.deepEqual(pick({duration:50},{[key]:0}),[])
});
test('Répartir des passages de qualité semblable sur une longue vidéo et conserver un ordre reproductible',()=>{
  const track={duration:3600},map={step:.2,levels:new Float32Array(18000).fill(.1)};
  const r=pick(track,{map,limit:4});
  valid(r,3600,30,4);assert.equal(r.length,4);
  assert.ok(r.some(x=>x.start<900)&&r.some(x=>x.start>2600));
  assert.deepEqual(r,pick(track,{map,limit:4}))
});
test('Extraits disjoints et bornés sur 90 montages de longueur, de vitesse et de cadence variables',()=>{
  let seed=127;
  function random(){seed=(Math.imul(seed,1664525)+1013904223)>>>0;return seed/4294967296}
  for(let n=0;n<90;n++){
    const duration=.5+random()*480,speed=.7+random()*.8,seconds=[12,15,30,45,60][n%5];
    const cues=[],beats=[];
    for(let t=0;t<duration;t+=.2+random())beats.push({t,strong:random()>.5,strength:random(),drop:random()>.94});
    for(let t=0;t<duration;t+=3.4+random())cues.push({t,e:t+random()*3.4,text:'Proposition numéro '+cues.length});
    const options={seconds,speed,limit:5,style:['voice','impact','balanced'][n%3],map:{beats}};
    valid(pick({duration,cues},options),duration,seconds*speed)
  }
});
