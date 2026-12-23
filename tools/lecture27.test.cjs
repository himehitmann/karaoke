'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const i=source.indexOf(first),j=source.indexOf(last,i+first.length);
  assert.ok(i>=0 && j>i,first);
  return source.slice(i,j)
}
class Video extends EventTarget {
  constructor(){
    super();this.paused=true;this.seeking=false;this.duration=12;this.readyState=0;
    this.playbackRate=1;this.time=0;this.seeks=0
  }
  get currentTime(){return this.time}
  set currentTime(t){this.seeks++;this.time=t}
  load(){}
  ready(){this.readyState=4;this.dispatchEvent(new Event('loadeddata'))}
  async play(){this.paused=false}
  pause(){this.paused=true}
  removeAttribute(name){delete this[name]}
}
const math=part('const clamp =','const uid =');
function fixture(extra={}){
  const media=[],files=new Map([['A',{}],['B',{}]]);
  const scene={id:'A',kind:'video',start:.3,end:10,duration:12};
  const track={clips:[scene,{...scene,id:'B'}],duration:3,plan:[
    {t:0,duration:1,clip:0,indexInClip:0},
    {t:1,duration:1,clip:0,indexInClip:5},
    {t:2,duration:1,clip:0,indexInClip:2}
  ]};
  const document={createElement(type){
    assert.equal(type,'video');const v=new Video();media.push(v);return v
  }};
  const scope={document,files,track,...extra};
  const engine=Function(...Object.keys(scope),[
    math,
    part('const motionMedia =','// Offline export:'),
    part('function himeWindow(','function himeEditState('),
    part('function himeFindCut(','function himeZoom('),
    part('function himeRampTime(','function himeWordMarks('),
    part('function renderFrame(','function signatureFont('),
    `const noop=()=>{},project={settings:{}},lineup={},assetURL=String,himeHasEdit=()=>true,himePlan=t=>t.plan;
    let playing=true,exporting=false,out,discSpot,draws=0;
    const previewFrame=()=>draws++,atTime=()=>({now:{track,start:0}});
    const lyricFxOn=()=>false,drawParticles=noop,drawScene=(ctx,canvas,tr,t)=>{out=motionFrame(tr,t)};
    return {motionMedia,motionEntry,motionReady,dropMotion,decodeAnimation,draws:()=>draws,
      run(value){playing=value},exact(){playing=false;exporting=motionExact=true},
      render(t){renderFrame({getContext:noop},t);return out}}`
  ].join('\n'))(...Object.values(scope));
  return {media,files,track,...engine}
}
test('Aperçu · deux sauts dans la même source réutilisent deux lecteurs sans déplacer celui qui est affiché',()=>{
  const f=fixture();
  assert.equal(f.render(0),null);
  const first=f.media[0];first.ready();
  first.time=.7;assert.equal(f.render(.4),first);
  assert.equal(f.media.length,2);
  const second=f.media[1];second.ready();
  assert.equal(second.seeks,1); // loadeddata primes the next shot before the next screen refresh.
  for(let i=40;i<100;i++){
    first.time=.3+i/100;
    assert.equal(f.render(i/100),first);
    assert.ok(second.paused)
  }
  assert.equal(first.seeks,0);
  assert.equal(second.seeks,1);assert.ok(Math.abs(second.time-5.3)<.001);
  assert.equal(f.render(1.01),second);
  assert.ok(first.paused && !second.paused);
  second.time=5.8;f.render(1.5);
  assert.equal(first.seeks,1);assert.equal(second.seeks,1);
  assert.equal(f.render(2.01),first);
  assert.ok(Math.abs(first.time-2.3)<.001);
  assert.equal(f.media.length,2);
  f.dropMotion('A');assert.equal(f.motionMedia.size,0);
  assert.ok(f.media.every(v=>v.paused&&!v.src))
});
test('Aperçu · pas de lecteur doublé sur des plans contigus, un média distinct est préchargé',()=>{
  const f=fixture();
  f.track.plan[1].indexInClip=1;
  f.track.plan[2].clip=1;
  f.render(0);f.media[0].ready();f.render(.6);
  assert.equal(f.media.length,1);
  f.render(1.5);assert.equal(f.media.length,2);f.media[1].ready();f.render(1.51);
  assert.ok(f.media[1].paused);assert.equal(f.media[1].seeks,1);
  assert.equal(f.render(2),f.media[1]);assert.ok(f.media[0].paused)
});
test('Aperçu · un décodeur en attente ne remplace jamais le lecteur prêt, export exact intact',()=>{
  const f=fixture();
  f.render(0);f.media[0].ready();f.render(.6);
  f.media[1].ready();f.render(.61);
  f.media[1].seeking=true;
  assert.equal(f.render(1.01),f.media[0]);
  f.media[1].seeking=false;
  f.exact();const previous=f.media[0].seeks;
  assert.equal(f.render(1.03),f.media[0]);assert.equal(f.media[0].seeks,previous)
});
test('Défilement rapide · six décodeurs maximum même avant le chargement, aucun rendu tardif',async()=>{
  const f=fixture();f.run(false);
  const pinned=f.motionEntry({id:'protected',kind:'video'});
  const ready=f.motionReady(pinned,15000);
  for(let i=0;i<60;i++)f.motionEntry({id:'file'+i,kind:'video'});
  assert.equal(f.motionMedia.size,6);
  assert.equal(f.media.filter(v=>v.src).length,6);
  assert.ok(f.motionMedia.has('protected'));
  f.media[1].ready();f.media[1].dispatchEvent(new Event('seeked'));
  assert.equal(f.draws(),0);
  pinned.video.ready();await ready;
  assert.equal(f.draws(),1);assert.equal(pinned.waiters.length,0);
  const slow=f.motionEntry({id:'slow',kind:'video'});
  await f.motionReady(slow,1);assert.equal(slow.waiters.length,0)
});
test('GIF retiré · les images partielles et le décodeur sont libérés dès l’interruption',async()=>{
  let closed=0,images=0,decoder=0;
  const entry={};
  class ImageDecoder {
    tracks={selectedTrack:{frameCount:8},ready:Promise.resolve()};
    async decode(){return {image:{displayWidth:10,displayHeight:20,close(){images++}}}}
    close(){decoder++}
  }
  const createImageBitmap=async()=>{entry.disposed=true;return {close(){closed++}}};
  const f=fixture({ImageDecoder,createImageBitmap});
  await assert.rejects(f.decodeAnimation(new Blob(['gif']),entry),/Animation retirée/);
  assert.deepEqual([closed,images,decoder],[1,1,1])
});
test('Affichage · un seul rendu calé sur le son même après une rafale de réglages',()=>{
  const queue=[],frames=[];
  const f=Function('requestAnimationFrame','drawPreview',[
    'let playing=false,exporting=false,position=3;',
    part('let previewScale =','function drawPreview('),
    'return {previewFrame,set:v=>playing=v}'
  ].join('\n'))(job=>queue.push(job),t=>frames.push(t));
  for(let i=0;i<50;i++)f.previewFrame();
  assert.equal(queue.length,1);f.set(true);queue.shift()();
  for(let i=0;i<50;i++)f.previewFrame();
  f.previewFrame(2.92);assert.deepEqual(frames,[2.92]);
  f.set(false);f.previewFrame();queue.shift()();assert.deepEqual(frames,[2.92,3])
});
test('Audio · la correction de dérive ne relance pas une recherche en cours, un saut manuel garde la priorité',()=>{
  const tr={id:'A',duration:30},now={track:tr,start:0,index:0};
  const Transport=Function('Audio','atTime',math+part('class AudioTransport','let previewCtx,')+
    'const playbackFileId=t=>t.id,assetURL=String;return AudioTransport')(Video,()=>({now}));
  const node=()=>({gain:{},connect(){}});
  const transport=new Transport({createGain:node,createMediaElementSource:node},{},{parts:[now]},assert.fail);
  transport.set(1,true);
  const audio=transport.slots[0].audio;audio.seeking=true;
  for(let i=0;i<40;i++)transport.set(2+i*.01,true);
  assert.equal(audio.seeks,1);
  transport.set(5,true,true);assert.equal(audio.seeks,2);
  audio.seeking=false;transport.set(7,true);assert.equal(audio.time,7)
});
test('Déplacement du curseur · images et son suivent la sélection sans reconstruire horloge et icône à chaque pas',()=>{
  const counts={icon:0,stamp:0,aria:0,saves:0},lists=[];
  const controls={},$=id=>controls[id]??={
    style:{setProperty(){}},getAttribute(k){return this[k]},
    setAttribute(k,v){if(k==='aria-valuetext')counts.aria++;this[k]=v},
    get textContent(){return this.text},set textContent(v){if(id==='playtime')counts.stamp++;this.text=v},
    replaceChildren(){counts.icon++}
  };
  const api=Function('$','lists','counts',[
    math,part('function timeLabel(','function prettySize('),part('function paintSeek(','function selectTrack('),
    `const lineup={duration:20},project={selected:'A'},atTime=t=>({now:{track:{id:t<10?'A':'B'}}});
    const wordLoop=null,playing=false,previewAudio=null,drawMediaList=t=>lists.push(t),dirty=()=>counts.saves++;
    let tapIndex=3,position=0;
    const noop=()=>{},refreshLyrics=noop,refreshFraming=noop,refreshVisualEditor=noop,
      icon=noop,previewFrame=noop,highlightSequence=noop;
    return {seekTo,tap:()=>tapIndex}`
  ].join('\n'))($,lists,counts);
  api.seekTo(10.02);
  assert.deepEqual(lists,['audio','image']);assert.equal(api.tap(),0);assert.equal(counts.saves,1);
  for(let i=3;i<100;i++)api.seekTo(10+i*.01);
  assert.equal(counts.icon,1);assert.equal(counts.stamp,1);assert.equal(counts.aria,1);
  api.seekTo(11.25);assert.equal(counts.stamp,2);assert.equal($('playtime').textContent,'0:11')
});
