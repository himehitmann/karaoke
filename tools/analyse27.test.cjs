'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const first=source.indexOf(a),last=source.indexOf(b,first+1);
  assert.ok(first>=0 && last>first,a);
  return source.slice(first,last)
}
const engine=part('async function himeProbeClip(','function himeTrimOpen(')+
  part('async function himeAddClips(','async function himeScan(');
// Count decoder opens, seeks and UI writes, independently of machine speed.
// The fake video serves real RGBA buffers at the requested sample times.
function app(cores=8,memory=8){
  const stats={opened:0,active:0,max:0,seeks:0,frames:0,updates:[],ended:[]};
  const urls=new Map(),files=new Map(),track={id:'t',fileId:'mix',clips:[],clipMode:'flow'};
  const project={tracks:[track],settings:{}},rhythm={map:{}};
  const URL={
    createObjectURL(file){
      const id='clip-'+(++stats.opened);
      urls.set(id,file);stats.max=Math.max(stats.max,++stats.active);
      return id
    },
    revokeObjectURL(id){
      stats.ended.push(urls.get(id).name);urls.delete(id);stats.active--
    }
  };
  class Video extends EventTarget{
    readyState=2;time=0;
    set src(id){
      this.file=urls.get(id);this.duration=this.file.duration;
      queueMicrotask(()=>this.onloadeddata?.())
    }
    removeAttribute(){} load(){}
    get currentTime(){return this.time}
    set currentTime(t){
      this.time=t;stats.seeks++;
      if(this.file.block)return;
      queueMicrotask(()=>this.dispatchEvent(new Event(this.file.fail?'error':'seeked')))
    }
  }
  const document={createElement(type){
    if(type==='video')return new Video();
    assert.equal(type,'canvas');
    let value;
    return {getContext:()=>({
      drawImage(v){value=v.file.dark?0:v.currentTime<2?60:v.currentTime<5?240:120},
      getImageData(){stats.frames++;return {data:new Uint8ClampedArray(32*18*4).fill(value)}}
    })}
  }};
  const ui={clipStatus:{set textContent(v){stats.updates.push(v)},get textContent(){return stats.updates.at(-1)}}};
  const $=id=>ui[id]??={};
  const api=Function('track','files','project','rhythm','URL','document','$','globalThis','Date',engine+`
    let exporting=false,himePending=false,himeAutoJob=false,himeClipImport=null,id=0;
    const noop=()=>{},stopPlay=noop,himeRefresh=noop,himePanel=noop,himeRemember=noop,dropMotion=noop;
    const himeClips=t=>t.clips,selected=()=>track,himeScan=noop,dirty=noop,updateUI=noop,himeControl=$;
    const himeReadTypes=async f=>f,himeSmart=()=>true,himeAutoMode=()=>true,uid=()=>String(++id);
    const playbackFileId=t=>t.fileId,rhythmFor=()=>rhythm,himeApplyEdit=Object.assign,notify=noop;
    const releaseUnusedMedia=noop,previewFrame=noop,dirtyBlobs=new Set(),lineup={parts:[]},himeCursor=new WeakMap();
    const himePlan=()=>[{}],himeAutoProfiles={amv:{title:'Anime'}},himePhrase=()=>[];
    const clamp=(n,lo,hi)=>Math.max(lo,Math.min(hi,n));
    return {himeAddClips,himeInspectClip,himeInspectClips,himeScanScenes,busy:()=>himePending}
  `)(track,files,project,rhythm,URL,document,$,{navigator:{hardwareConcurrency:cores,deviceMemory:memory}},{now:()=>0});
  function file(name,duration=8){
    return Object.assign(new File(['fixture'],name,{type:'video/mp4'}),{duration})
  }
  function attach(file){
    const id=String(files.size);
    files.set(id,file);
    const clip={id,name:file.name,duration:file.duration};
    track.clips.push(clip);
    return clip
  }
  return {...api,track,stats,file,files,attach,rhythm,video:file=>Object.assign(new Video(),{file})}
}
const signal=()=>new AbortController().signal;
test('Import · une seule ouverture, échantillonnage intégral et progression limitée',async t=>{
  const e=app(),{stats}=e;
  await e.himeAddClips([e.file('film.mp4')],true);
  const [clip]=e.track.clips;
  const updates=stats.updates.filter(s=>s.includes('détection des scènes'));
  t.diagnostic(JSON.stringify({opened:stats.opened,frames:stats.frames,seeks:stats.seeks,updates:updates.length}));
  assert.deepEqual(clip.scenes.map(s=>s.start),[0,2,5.119]);
  assert.equal(stats.opened,1);assert.equal(stats.active,0);
  assert.equal(stats.frames,stats.seeks+1);
  assert.equal(updates.length,2);
  assert.ok(updates.at(-1).endsWith('75 / 75'))
});
test('Même fichier · réemploi après annulation, en découpe et sur un autre extrait, jamais par nom',async t=>{
  const e=app(),{stats}=e,file=e.file('film.mp4'),clip=e.attach(file);
  const read=c=>e.himeInspectClip(c,signal(),()=>{});
  const ranges=await read(clip),first=stats.seeks;
  assert.deepEqual(await read({...clip,start:1,end:3}),ranges);
  const choices=await e.himeScanScenes(e.video(file),8,signal(),()=>{},false,file);
  t.diagnostic(JSON.stringify({initialSeeks:first,repeatAndTrimSeeks:stats.seeks-first}));
  assert.deepEqual(choices.slice(1),ranges.map(({start,end})=>({start,end})));
  assert.equal(stats.opened,1);assert.equal(stats.seeks,first);
  const replacement=Object.assign(e.file('film.mp4'),{dark:true});
  e.files.set(clip.id,replacement);
  assert.deepEqual(await read(clip),[]);assert.deepEqual(await read(clip),[]);
  assert.equal(stats.opened,2);
  await read({...clip,duration:7});
  assert.equal(stats.opened,3)
});
test('Découpe seule · une analyse moins dense ne remplace jamais celle du montage',async()=>{
  const e=app(),file=e.file('mouvement.mp4'),clip=e.attach(file);
  await e.himeScanScenes(e.video(file),8,signal(),()=>{},false,file);
  const count=e.stats.frames;
  await e.himeInspectClip(clip,signal(),()=>{});
  assert.ok(e.stats.frames-count>count);
  assert.equal(e.stats.opened,1)
});
test('Plusieurs clips · ouverture bornée, fichier partagé, progression monotone et ordre stable',async()=>{
  for(const [cores,ram,limit] of [[8,8,2],[8,4,1],[2,8,1]]){
    const e=app(cores,ram),file=e.file('long.mp4');
    e.attach(file);e.attach(e.file('court.mp4',.5));e.attach(file);e.attach(e.file('dernier.mp4',2));
    await e.himeInspectClips();
    assert.equal(e.stats.opened,3);assert.equal(e.stats.max,limit);assert.equal(e.stats.active,0);
    assert.deepEqual(e.track.clips.map(c=>c.id),['0','1','2','3']);
    assert.equal(e.track.clips[1].scenes[0].end,.5);
    if(limit===2){
      assert.equal(e.stats.ended[0],'court.mp4');
      const progress=e.stats.updates.filter(x=>x.endsWith('%')).map(x=>Number(x.match(/(\d+) %/)[1]));
      assert.ok(progress.length>1);assert.equal(progress.at(-1),100);
      assert.ok(progress.every((p,i)=>!i || p>progress[i-1]))
    }
  }
});
test('Arrêt pendant deux lectures et erreur de décodage · ressources libérées, nouvel essai possible',async()=>{
  const e=app(),a=e.file('a'),b=e.file('b');
  a.block=b.block=true;
  const first=e.attach(a);e.attach(b);e.attach(e.file('c'));
  const original=e.track.clips;
  const job=e.himeInspectClips();
  await new Promise(resolve=>setImmediate(resolve));
  assert.equal(e.stats.active,2);
  await e.himeInspectClips();await job;
  assert.equal(e.stats.opened,2);assert.equal(e.stats.active,0);
  assert.equal(e.track.clips,original);assert.equal(e.busy(),false);
  a.block=false;a.fail=true;
  assert.equal(await e.himeInspectClip(first,signal(),()=>{}),undefined);
  a.fail=false;
  assert.ok((await e.himeInspectClip(first,signal(),()=>{})).length>0);
  assert.equal(e.stats.opened,4);assert.equal(e.stats.active,0)
});
test('Annuler le montage libère les commandes sans attendre la fin de l’analyse audio partagée',async()=>{
  const e=app(),original=e.track.clips;
  e.attach(e.file('a'));
  let release;
  e.rhythm.ready=new Promise(resolve=>{release=resolve});delete e.rhythm.map;
  const job=e.himeInspectClips({mode:'amv'});
  await new Promise(resolve=>setImmediate(resolve));
  assert.match(e.stats.updates.at(-1),/rythme/);
  await e.himeInspectClips();
  await new Promise(resolve=>setImmediate(resolve));
  try{
    assert.equal(e.busy(),false);assert.equal(e.track.clips,original);
    assert.match(e.stats.updates.at(-1),/arrêtée/)
  }finally{release();await job}
});
