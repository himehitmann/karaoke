'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const i=src.indexOf(first),j=src.indexOf(last,i+first.length);
  assert.ok(i>=0 && j>i,first);
  return src.slice(i,j)
}
// A later seek on the same player supersedes an unfinished one.
class Video extends EventTarget{
  time=0;duration=30;readyState=4;paused=true;playbackRate=1;seeks=0;
  get currentTime(){return this.time}
  set currentTime(t){
    const request=++this.seeks;
    this.time=t;
    queueMicrotask(()=>{
      if(request===this.seeks)this.dispatchEvent(new Event(this.broken?'error':'seeked'))
    })
  }
  set src(id){this.id=id;this.dispatchEvent(new Event('loadeddata'))}
  pause(){this.paused=true}
  async play(){this.paused=false}
  removeAttribute(){delete this.id}
  load(){}
}
function fixture(){
  const shared={kind:'video',name:'Mer.mp4',id:'mer',duration:30,start:0,end:30,mode:'loop'};
  const tracks=['A','B','C'].map(id=>({id,duration:10,motionBg:{...shared}}));
  const parts=tracks.map((track,index)=>({track,index,start:index*8,fade:index?2:0}));
  const files=new Map([['mer',{}],['lac',{}]]),media=[],layers=[];
  const document={createElement(type){
    assert.equal(type,'video');const video=new Video();media.push(video);return video
  }};
  const engine=Function('files','document','layers','lineup',[
    part('const clamp =','const uid ='),
    part('function atTime(','function cueIndex('),
    part('const motionMedia =','// Blur for moving pictures'),
    part('function himeWindow(','function himeEditState('),
    part('function himeFindCut(','function himeZoom('),
    part('function renderFrame(','function signatureFont('),
    `const noop=()=>{},assetURL=String,project={settings:{}},previewFrame=noop,drawParticles=noop;
    const lyricFxOn=()=>false,himeHasEdit=tr=>!!tr.clips,himePlan=tr=>tr.cuts;
    const context={save:noop,restore:noop,drawImage:noop},canvas={getContext:()=>context},blendCanvas=canvas;
    function drawScene(c,canvas,tr,t){layers.push(motionFrame(tr,t))}
    let playing=true,exporting=false,discSpot;
    return {motionMedia,dropMotion,render(t){layers.length=0;renderFrame(canvas,t);return layers.slice()},
      pause(){playing=false;pauseMotion()},
      async exact(t){playing=false;exporting=motionExact=true;await syncMotion(t,lineup);return this.render(t)}}`
  ].join('\n'))(files,document,layers,{parts});
  return {...engine,media,tracks}
}
const near=(actual,want)=>assert.ok(Math.abs(actual-want)<.00001,actual+' / '+want);
test('Fondu · le même arrière-plan ne déclenche pas de sauts concurrents entre les deux titres',t=>{
  const f=fixture(),[first]=f.render(7.99);
  first.seeks=0;
  for(let i=0;i<120;i++){
    const at=8+i/60;
    for(const video of f.media)if(!video.paused)video.time+=i?1/60:.01;
    f.render(at)
  }
  const seeks=f.media.reduce((n,v)=>n+v.seeks,0);
  t.diagnostic('120 images de fondu · '+seeks+' repositionnements vidéo');
  assert.equal(seeks,0);assert.equal(f.media.length,2);
  const [outgoing,incoming]=f.render(8+119/60);
  assert.equal(first,outgoing);assert.notEqual(outgoing,incoming);
  near(outgoing.time,8+119/60);assert.ok(Math.abs(incoming.time-119/60)<.02);
  assert.equal(f.render(10)[0],incoming);
  assert.ok(outgoing.paused&&!incoming.paused);
  assert.deepEqual(f.render(16.25),[incoming,outgoing]);
  assert.equal(f.media.length,2);
  f.dropMotion('mer');assert.equal(f.motionMedia.size,0);
  assert.ok(f.media.every(v=>v.paused&&!v.id))
});
test('Curseur · les deux images après un saut et un retour en arrière conservent leurs repères et vitesses',()=>{
  const f=fixture();
  f.pause();
  f.tracks[0].motionBg.end=13;
  Object.assign(f.tracks[1].motionBg,{start:3,end:8,mode:'stretch'});
  for(const time of [8.4,9.95,8.35,8.4]){
    const [a,b]=f.render(time);
    near(a.time,time);near(b.time,3+(time-8)*.5*.9995);
    assert.ok(a.paused&&b.paused)
  }
  assert.equal(f.media.length,2)
});
test('Export exact · le fond partagé est décodé aux deux temps, y compris si un des titres contient des coupes',async()=>{
  const f=fixture(),tr=f.tracks[1];
  tr.clips=[tr.motionBg];tr.cuts=[{t:0,duration:1,clip:0,indexInClip:4},{t:1,duration:9,clip:0,indexInClip:16}];
  for(const [t,expected] of [[8.5,4.5],[9.1,16.1],[9.8,16.8],[8.25,4.25]]){
    const [earlier,later]=await f.exact(t);
    near(earlier.time,t);near(later.time,expected);
    assert.ok(earlier.paused&&later.paused)
  }
  assert.equal(f.media.length,2)
});
test('Deux fichiers différents · un lecteur par fichier, aucun décodeur de fondu supplémentaire',async()=>{
  const f=fixture();
  f.tracks[1].motionBg.id='lac';
  const [a,b]=await f.exact(9);
  near(a.time,9);near(b.time,1);
  assert.equal(a.id,'mer');assert.equal(b.id,'lac');
  assert.equal(f.media.length,2)
});
test('Export exact · une erreur du lecteur interrompt immédiatement la recherche de l’image',async()=>{
  const f=fixture();
  const [video]=await f.exact(1);
  video.broken=true;
  const failed=assert.rejects(f.exact(3),/Image vidéo indisponible.*Mer\.mp4/);
  let timer;
  try{
    await Promise.race([failed,new Promise((_,reject)=>{timer=setTimeout(()=>reject(Error('Erreur vidéo ignorée')),400)})])
  }finally{clearTimeout(timer)}
});
test('Superpositions · horloges distinctes du montage et du fond pendant le fondu, reprise et pause',async()=>{
  const f=fixture(),[a,b]=f.tracks;
  a.particleVideo={kind:'video',id:'mer',name:'Mer.mp4',mode:'loop',opacity:55};
  b.particleVideo={...a.particleVideo};
  b.clips=[b.motionBg];b.cuts=[{t:0,duration:10,clip:0,indexInClip:11}];
  f.render(8.7);
  const old=f.motionMedia.get(a.particleVideo),incoming=f.motionMedia.get(b.particleVideo);
  for(const entry of [old,incoming]){
    assert.ok(entry.video.muted && entry.video.loop && !entry.video.paused);
    entry.duration=2
  }
  assert.notEqual(old.video,incoming.video);
  assert.equal(f.media.length,4);
  for(const t of [9.6,8.35,9.6]){
    const [first,second]=await f.exact(t);
    near(first.time,t);near(second.time,11+t-8);
    near(old.video.currentTime,t%2);near(incoming.video.currentTime,t-8);
    assert.ok(f.media.every(v=>v.paused))
  }
  f.dropMotion('mer');assert.equal(f.motionMedia.size,0)
});
test('Superposition seule · muette et en pause hors du morceau, fichier invisible facultatif et erreur si absent à l’export',async()=>{
  const f=fixture(),[tr]=f.tracks;
  delete tr.motionBg;
  tr.particleVideo={kind:'video',id:'lac',name:'Poussière.mp4',mode:'loop',opacity:80};
  f.render(2);
  const v=f.motionMedia.get(tr.particleVideo).video;
  near(v.time,2);assert.ok(v.muted && !v.paused);
  f.render(11);assert.ok(v.paused);
  tr.particleVideo={...tr.particleVideo,id:'absent',opacity:0};
  await f.exact(3);
  assert.ok(!f.motionMedia.has(tr.particleVideo));
  tr.particleVideo.opacity=30;
  await assert.rejects(f.exact(4),/réassocier.*Poussière/)
});
test('Fusion Écran · noir neutre, blanc dosé par le fondu, format portrait sans étirement ni fuite de contexte',()=>{
  const {createCanvas}=require('@napi-rs/canvas');
  const film=createCanvas(160,90),fg=film.getContext('2d');
  film.videoWidth=160;film.videoHeight=90;
  fg.fillStyle='black';fg.fillRect(0,0,160,90);fg.fillStyle='white';fg.fillRect(70,35,20,20);
  const particleVideo={id:'p',opacity:50},track={particleVideo},layer={start:5,track};
  const paint=Function('files','motionFrame',part('function drawParticleVideo(','function signatureFont(')+'\nreturn drawParticleVideo')(
    new Set(['p']),(tr,t,m)=>{assert.equal(tr,track);assert.equal(m,particleVideo);near(t,.7);return film});
  const canvas=createCanvas(90,180),c=canvas.getContext('2d');
  c.fillStyle='#192837';c.fillRect(0,0,90,180);
  paint(c,canvas,layer,5.7,.5);
  const rgb=(x,y)=>[...c.getImageData(x,y,1,1).data].slice(0,3);
  assert.deepEqual(rgb(0,0),[25,40,55]);
  const glow=rgb(45,90);
  assert.deepEqual(glow,rgb(27,90));assert.deepEqual(glow,rgb(45,108));
  for(const [i,v] of [25,40,55].entries())assert.ok(Math.abs(glow[i]-(v+(255-v)*.25))<2);
  assert.equal(c.globalCompositeOperation,'source-over');assert.equal(c.globalAlpha,1)
});
