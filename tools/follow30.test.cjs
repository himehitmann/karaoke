'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const load=name=>fs.readFileSync(path.join(__dirname,'..',name+'.js'),'utf8');
const app=load('studio'),follow=load('follow'),tracking=load('tracking');
const extract=(start,stop)=>app.slice(app.indexOf(start),app.indexOf(stop,app.indexOf(start)));
const geometry=extract('const defaultFrame =','function coverDraw(');
const clock=extract('function motionWindow(','// The picture to draw');
let createCanvas;
try{({createCanvas}=require('@napi-rs/canvas'))}catch{}
const picture=createCanvas?test:test.skip;
const W=200,H=112;
function canvas(){
  if(createCanvas)return createCanvas(W,H);
  const empty=()=>{},ctx={clearRect:empty,save:empty,restore:empty,scale:empty,translate:empty,
    beginPath:empty,rect:empty,clip:empty,drawImage:empty,
    getImageData:()=>({width:W,height:H,data:new Uint8ClampedArray(W*H*4)})};
  return {width:W,height:H,getContext:()=>ctx}
}
function paint(c,x){
  if(!createCanvas)return;
  const g=c.getContext('2d');
  g.fillStyle='#192127';g.fillRect(0,0,W,H);
  g.fillStyle='#fff9cb';g.fillRect(x-5,49,10,10);
  g.fillStyle='#eb8e54';g.fillRect(x-1,49,6,4)
}
function gifBytes(){
  const bytes=[...Buffer.from('GIF89a'),1,0,1,0,128,0,0,0,0,0,255,255,255,33,254,3,1,2,3,0];
  for(const ticks of [20,10,40]){
    bytes.push(33,249,4,0,ticks,0,0,0,44,0,0,0,0,1,0,1,0);
    if(ticks===10)bytes.push(128,0,0,0,255,255,255);
    else bytes.push(0);
    bytes.push(2,2,68,1,0)
  }
  return Uint8Array.from([...bytes,59]).buffer
}
function setup({source=time=>({kind:'video',id:'local',sourceTime:time}),
  file={arrayBuffer:async()=>gifBytes()},settings={},stall=false,fail=false,decoder=true,reader}={}){
  const log={created:0,revoked:0,paused:0,unloaded:0,seeks:[],decoded:[],closed:[],released:0,cuts:0};
  const URL={
    createObjectURL(blob){assert.equal(blob,file);log.created++;return 'blob:detached'},
    revokeObjectURL(url){assert.equal(url,'blob:detached');log.revoked++}
  };
  const document={createElement(type){
    if(type==='canvas')return canvas();
    assert.equal(type,'video');
    let position=0;
    const c=canvas(),target=new EventTarget();
    const fire=type=>queueMicrotask(()=>target.dispatchEvent(new Event(type)));
    c.addEventListener=target.addEventListener.bind(target);
    c.removeEventListener=target.removeEventListener.bind(target);
    c.pause=()=>log.paused++;
    c.removeAttribute=name=>assert.equal(name,'src');
    c.load=()=>log.unloaded++;
    c.duration=32;
    Object.defineProperties(c,{
      src:{set(url){assert.equal(url,'blob:detached');paint(c,50);fire(fail?'error':'loadeddata')}},
      currentTime:{get:()=>position,set(time){
        position=time;log.seeks.push(time);paint(c,50+40*time);
        if(!stall)fire('seeked')
      }}
    });
    return c
  }};
  class GIF{
    constructor({type}){assert.equal(type,file.type||'image/gif');this.tracks={ready:Promise.resolve()}}
    async decode({frameIndex}){
      log.decoded.push(frameIndex);
      const image=canvas();paint(image,60+7*frameIndex);
      image.close=()=>log.closed.push(frameIndex);
      return {image}
    }
    close(){log.released++}
  }
  const api=Function('document','URL','ImageDecoder','FileReader','files','project','himeSource','himeCutDraw','W','H',
    tracking+'\n'+follow+'\n'+`
    const clamp=(n,a,b)=>Math.max(a,Math.min(n,b)),finite=(n,d=0)=>Number.isFinite(n)?n:d;
    const dimensions=()=>[W,H],himeZoom=()=>project.settings.zoom||1,bassAt=()=>.75;
    `+geometry+clock+'\nreturn HimeFollow')(
    document,URL,decoder?GIF:undefined,reader,new Map([['local',file]]),{settings},
    (_,t)=>source(t),(c,w,h,track,t,s,paint)=>{log.cuts++;c.translate(3,-2);paint()},W,H);
  return {analyse:api.analyse,log}
}
const track={duration:30};
const anchor=(t,start,end)=>[track,t,start,end,.35,54/H];
picture('Analyse · lecture vidéo séparée, rampe de temps et suivi dans les deux sens',async()=>{
  const {analyse,log}=setup({source:t=>({kind:'video',id:'local',sourceTime:.2+.6*(t-.5)})});
  const progress=[],path=await analyse(...anchor(1,.5,1.5),null,value=>progress.push(value));
  assert.equal(path.length,11);assert.equal(path[5].t,1);
  assert.equal(path[0].t,.5);assert.equal(path.at(-1).t,1.5);
  for(const p of path){
    assert.ok(Math.abs(p.x*W-(58+24*(p.t-.5)))<.7);
    assert.ok(Math.abs(p.y*H-54)<.6);
    assert.ok(p.confidence>.4)
  }
  assert.equal(log.created,1);assert.equal(log.revoked,1);
  assert.equal(log.paused,1);assert.equal(log.unloaded,1);
  assert.ok(log.seeks.every((v,i,a)=>i===0||v>a[i-1]));
  assert.equal(progress[0],0);assert.equal(progress.at(-1),1);
  assert.ok(progress.every((v,i,a)=>i===0||v>=a[i-1]))
});
picture('Analyse · zoom du fond, décentrage, impulsion et transition ou mode calme',async()=>{
  const shot={...track,backFrame:{fit:'cover',zoom:125,x:8,y:-3}};
  for(const calmCuts of [false,true]){
    const {analyse,log}=setup({settings:{cutFx:'push',cutPower:80,calmCuts,zoom:1.04}});
    const x=t=>100+(50+40*t-100)*1.3+8+(calmCuts?0:3);
    const y=56+(54-56)*1.3-.03*56-(calmCuts?0:2);
    const path=await analyse(shot,.5,.1,.9,x(.5)/W,y/H);
    assert.equal(log.cuts,calmCuts?0:path.length);
    for(const p of path){
      assert.ok(Math.abs(p.x*W-x(p.t))<.8);
      assert.ok(Math.abs(p.y*H-y)<.8)
    }
  }
});
test('Analyse · durée bornée, instants triés malgré les boucles et aucun double seek',async()=>{
  const {analyse,log}=setup({source:()=>({kind:'video',id:'local',start:.3,end:.8,mode:'loop'})});
  const path=await analyse(...anchor(9.84,1,18));
  assert.ok(path.length<=102);assert.ok(path.some(p=>p.t===9.84));
  assert.ok(Math.abs(path.at(-1).t-path[0].t-10)<1e-8);
  assert.ok(log.seeks.length<=7);assert.ok(log.seeks.every(t=>t>=.3&&t<.8))
});
test('Analyse · un changement de média arrête le suivi, sans ouvrir de deuxième lecteur',async()=>{
  const {analyse,log}=setup({source:t=>({kind:'video',id:t<.7?'local':'other',sourceTime:t})});
  const path=await analyse(...anchor(.5,0,1));
  assert.ok(path.every(p=>p.t<.7));assert.equal(log.created,1);
  await assert.rejects(analyse(...anchor(.8,0,1)),/vidéo|GIF/);
  assert.equal(log.created,1)
});
test('Analyse · GIF à durées variables, lecture et fermeture uniques de chaque image',async()=>{
  const {analyse,log}=setup({source:()=>({kind:'gif',id:'local',mode:'loop'})});
  const path=await analyse(track,.3,0,.8,74/W,54/H);
  assert.deepEqual(log.decoded,[0,1,2]);assert.deepEqual(log.closed,log.decoded);
  assert.equal(log.released,1);assert.equal(log.created,0);
  assert.equal(path.length,9);
  if(createCanvas)assert.deepEqual(path.map(p=>Math.round(p.x*W)),[60,60,67,74,74,74,74,60,60])
});
test('Analyse · GIF endommagé, décodeur indisponible et annulation en cours de lecture',async()=>{
  const source=()=>({kind:'gif',id:'local'}),args=anchor(.4,0,1);
  const bad=setup({source,file:{arrayBuffer:async()=>new ArrayBuffer(12)}});
  await assert.rejects(bad.analyse(...args),/GIF/);
  await assert.rejects(setup({source,decoder:false}).analyse(...args),/ImageDecoder/);
  const {analyse,log}=setup({source}),controller=new AbortController();
  await assert.rejects(analyse(...args,controller.signal,v=>{if(v>0)controller.abort()}),{name:'AbortError'});
  assert.deepEqual(log.closed,[0]);assert.equal(log.released,1)
});
test('Analyse · durées des WebP et APNG classés comme GIF par le studio',async()=>{
  const source=()=>({kind:'gif',id:'local',mode:'loop'});
  for(const webp of [true,false]){
    const bytes=Buffer.alloc(webp?12+24*3:8+38*3);
    if(webp){bytes.write('RIFF',0);bytes.write('WEBP',8)}
    else {bytes[0]=137;bytes.write('PNG',1)}
    for(let i=0;i<3;i++){
      const start=webp?12+24*i:8+38*i;
      if(webp){
        bytes.write('ANMF',start);bytes.writeUInt32LE(16,start+4);bytes.writeUInt32LE(200,start+20)
      }else{
        bytes.writeUInt32BE(26,start);bytes.write('fcTL',start+4);
        bytes.writeUInt16BE(1,start+28);bytes.writeUInt16BE(5,start+30)
      }
    }
    const file={type:webp?'image/webp':'image/png',arrayBuffer:async()=>bytes.buffer};
    const {analyse,log}=setup({source,file});
    const path=await analyse(track,.3,0,.7,67/W,54/H);
    assert.deepEqual(log.decoded,[0,1,2]);assert.equal(log.released,1);
    if(createCanvas)assert.deepEqual(path.map(p=>Math.round(p.x*W)),[60,60,67,67,74,74,60,60])
  }
});
test('Analyse · annulation du chargement d’une animation avant le premier décodage',async()=>{
  const controller=new AbortController();
  class Reader{
    readAsArrayBuffer(){queueMicrotask(()=>controller.abort())}
    abort(){this.onabort();this.onloadend()}
  }
  const {analyse,log}=setup({source:()=>({kind:'gif',id:'local'}),reader:Reader});
  await assert.rejects(analyse(...anchor(.4,0,1),controller.signal),{name:'AbortError'});
  assert.deepEqual(log.decoded,[])
});
test('Analyse · erreur et annulation avant ou pendant un seek libèrent le lecteur et son URL',async()=>{
  const args=anchor(.4,.1,.9),before=new AbortController();before.abort();
  const idle=setup();
  await assert.rejects(idle.analyse(...args,before.signal),{name:'AbortError'});
  assert.equal(idle.log.created,0);
  for(const fail of [true,false]){
    const {analyse,log}=setup({fail,stall:true}),controller=new AbortController();
    const pending=analyse(...args,controller.signal);
    if(!fail)setImmediate(()=>controller.abort());
    await assert.rejects(pending,fail?/décoder/:{name:'AbortError'});
    assert.equal(log.paused,1);assert.equal(log.unloaded,1);assert.equal(log.revoked,1)
  }
});
