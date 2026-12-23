'use strict';
// Production planner, scene sampler and import callbacks. The video stand-in
// supplies RGBA frames at the requested time and records concurrent decoders.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(from,to){
  const a=src.indexOf(from),b=src.indexOf(to,a+from.length);
  assert.ok(a>=0&&b>a,from);return src.slice(a,b)
}
const engine=Function('env',[
  'const {document,URL,project,files,$,globalThis,rhythmFor}=env;',
  part('const clamp =','const uid ='),
  part('function himeMakeCuts(','function himeZoom('),
  part('async function himeProbeClip(','function himeTrimOpen('),
  part('async function himeAddClips(','async function himeScan('),
  `let himePending=false,himeAutoJob=false,exporting=false,himeClipImport,serial=0;
   const noop=()=>{},stopPlay=noop,himeRefresh=noop,himePanel=noop,releaseUnusedMedia=noop,
     previewFrame=noop,updateUI=noop,dirty=noop,himeScan=noop,himeRemember=noop,
     selected=()=>project.tracks[0],himeReadTypes=async f=>f,uid=()=>String(++serial),
     playbackFileId=t=>t.fileId,himeStreamSource=t=>t.duration>1200,dirtyBlobs=new Set(),
     himeCursor=new WeakMap(),lineup={parts:[]},notify=message=>{env.error=message};
   return {himeAddClips,himeInspectClips,himeStoryCuts,himePlan,himeSceneState,himeRampTime}`
].join('\n'));
function fixture(ram=8){
  const urls=new Map(),files=new Map(),controls={},$=id=>controls[id]??={};
  const stats={opened:0,peak:0,frames:0,finished:[]};
  const URL={
    createObjectURL(file){
      const key='blob:'+ ++stats.opened;urls.set(key,file);stats.peak=Math.max(stats.peak,urls.size);return key
    },
    revokeObjectURL(key){stats.finished.push(urls.get(key).name);urls.delete(key)}
  };
  class Video extends EventTarget{
    readyState=2;time=0;
    set src(url){this.file=urls.get(url);this.duration=this.file.duration;queueMicrotask(()=>this.onloadeddata?.())}
    get currentTime(){return this.time}
    set currentTime(t){this.time=t;queueMicrotask(()=>this.dispatchEvent(new Event('seeked')))}
    removeAttribute(){}load(){}
  }
  const document={createElement(type){
    if(type==='video')return new Video();
    let value;
    return {getContext:()=>({
      drawImage(v){value=v.file.level(v.currentTime)},
      getImageData(){stats.frames++;return {data:new Uint8ClampedArray(32*18*4).fill(value)}}
    })}
  }};
  const tr={fileId:'mix',duration:16,clips:[],clipMode:'flow'};
  files.set('mix',{});
  const env={document,URL,project:{tracks:[tr],settings:{}},files,$,rhythmFor:()=>null,
    globalThis:{navigator:{hardwareConcurrency:8,deviceMemory:ram}}};
  return {...engine(env),tr,$,stats,env,urls}
}
const file=(name,duration,level=()=>85)=>({name,duration,level,type:'video/mp4'});
const pulse={bpm:120,beats:Array.from({length:32},(_,i)=>({t:i*.5,energy:.5,strong:i%4===0}))};
const empty={bpm:120,beats:[]};
function bounds(cuts,clips,duration){
  let t=0;
  for(const c of cuts){
    const clip=clips[c.clip],start=(clip.start||0)+c.indexInClip;
    assert.ok(c.duration>0&&Math.abs(c.t-t)<1e-7);
    assert.ok(start>=0&&start+c.duration<=clip.duration+1e-7);
    if(clip.scenes)assert.ok(clip.scenes.some(s=>s.start<=start+1e-7&&s.end>=start+c.duration-1e-7));
    t+=c.duration
  }
  assert.ok(Math.abs(t-duration)<1e-7)
}
test('Import · ordre stable, deux décodeurs maximum, une seule ouverture par objet File',async()=>{
  for(const ram of [4,8]){
    const f=fixture(ram),first=file('a',14),short=file('b',.5);
    await f.himeAddClips([first,short,first,file('a',2)],true);
    assert.equal(f.env.error,undefined);
    assert.equal(f.stats.opened,3);assert.equal(f.stats.peak,ram===8?2:1);
    assert.equal(f.stats.finished[0],ram===8?'b':'a');assert.equal(f.urls.size,0);
    assert.deepEqual(f.tr.clips.map(c=>c.duration),[14,.5,14,2]);
    assert.equal(new Set(f.tr.clips.map(c=>c.id)).size,4)
  }
});
test('Un flash blanc réversible ne provoque ni une coupe ni un faux pic de geste',async()=>{
  const f=fixture();
  await f.himeAddClips([file('flash',8,t=>Math.abs(t-2.5)<.055?255:t<5?47:157)],true);
  const {scenes}=f.tr.clips[0];
  assert.equal(scenes.length,2);assert.ok(Math.abs(scenes[1].start-5)<.13);
  assert.ok(scenes.every(s=>s.motion===0&&s.peak==null))
});
test('Film long · moments observés du début à la fin, sans mouvement inventé entre fenêtres',async()=>{
  const f=fixture(),length=3600;
  await f.himeAddClips([file('film',length,t=>70+Math.floor((t+10)/60)%2*30)],true);
  const clip=f.tr.clips[0],scenes=clip.scenes;
  assert.ok(f.stats.frames<=160);assert.ok(scenes.length>=14 && scenes.length<=30);
  assert.equal(scenes[0].start,0);assert.equal(scenes.at(-1).end,length);
  assert.ok(scenes.every(s=>s.motion===0&&s.peak==null));
  assert.ok(scenes.every((s,i)=>!i||scenes[i-1].end===s.start));
  assert.deepEqual(f.himeSceneState(clip),{scenes,sceneVersion:3});
  Object.assign(f.tr,{fileId:clip.id,duration:length,cues:[{text:'A',t:4.34},{text:'B',t:3300.8}],cueKind:'timed'});
  await f.himeInspectClips({mode:'lyrics',look:false});
  assert.equal(f.stats.opened,1);assert.equal(f.tr.clipMode,'lyrics');
  assert.match(f.$('clipStatus').textContent,/sans analyse du son/);
  const cuts=f.himePlan(f.tr);
  bounds(cuts,[clip],length);
  for(const t of [4.34,3300.8])assert.ok(cuts.some(c=>c.t===t&&c.reason==='paroles'));
  assert.ok(cuts.every(c=>!c.drop && c.duration<=3.611));
  // The unobserved regions must remain accessible. Repeating only the
  // inspected frames would reuse one minute of footage for the entire film.
  const cells=new Set(cuts.map(c=>Math.floor(c.indexInClip/2)));
  assert.ok(cells.size>1500,cells.size+' distinct starting intervals');
  assert.deepEqual(f.himePlan(structuredClone(f.tr)),cuts)
});
test('Sans grille · une erreur de décodage garde le montage, le tempo manuel permet de repartir',async()=>{
  const f=fixture();await f.himeAddClips([file('a',8)],true);
  const initial=f.tr.clips;
  await f.himeInspectClips({mode:'amv'});
  assert.equal(f.tr.clips,initial);assert.equal(f.tr.clipMode,'flow');
  f.tr.cutBpm=150;await f.himeInspectClips({mode:'amv'});
  assert.equal(f.tr.clipMode,'amv');assert.match(f.$('clipStatus').textContent,/tempo manuel/);
  assert.ok(f.himePlan(f.tr).every(s=>Math.abs(s.t/.4-Math.round(s.t/.4))<1e-7))
});
test('Vidéo unique · huit premiers passages distincts, mêmes coupes après variation',()=>{
  const {himeStoryCuts}=fixture(),clips=[{duration:9.75}];
  const plan=seed=>himeStoryCuts(pulse,12,clips,'amv',seed);
  const cuts=plan(2);bounds(cuts,clips,12);assert.deepEqual(cuts,plan(2));
  const ordered=cuts.slice(0,8).sort((a,b)=>a.indexInClip-b.indexInClip);
  for(let i=1;i<ordered.length;i++)assert.ok(ordered[i-1].indexInClip+ordered[i-1].duration<=ordered[i].indexInClip+1e-7);
  assert.deepEqual(cuts.map(c=>c.t),plan(3).map(c=>c.t));assert.notDeepEqual(cuts,plan(3))
});
test('Sans grille · deux sources inégales alternent sans déplacer les phrases ni les verrous',()=>{
  const {himeStoryCuts}=fixture(),clips=[{id:'a',duration:1.5},{id:'b',duration:.9}];
  const plan=(locks=[])=>himeStoryCuts(empty,8,clips,'lyrics',0,[],locks,[{t:4}]);
  const cuts=plan();bounds(cuts,clips,8);assert.ok(cuts.some(s=>s.reason==='paroles'&&s.t===4));
  assert.ok(cuts.every((s,i)=>s.duration>=.32&&(!i||s.clip!==cuts[i-1].clip)));
  const locked=plan([{t:1.1,id:'a',source:.1,length:1.2}]);
  bounds(locked,clips,8);
  assert.ok(locked.some(s=>s.locked&&s.t===1.1&&s.indexInClip===.1&&s.duration===1.2))
});
test('Un autre mot calé peut recevoir le pic du geste si le premier ferait sortir du plan',()=>{
  const {himeStoryCuts,himeRampTime}=fixture(),clips=[{duration:3,scenes:[{start:0,end:3,motion:.5,peak:2.55}]}];
  for(const mode of ['lyrics','velocity']){
    const cuts=himeStoryCuts({bpm:60,beats:[]},2,clips,mode,0,[],[],[],[{t:.9},{t:1.8}]);
    bounds(cuts,clips,2);const c=cuts[0];
    assert.equal(c.syncAt,1.8);
    assert.ok(Math.abs(c.indexInClip+himeRampTime(c.syncAt,c.duration,c.ramp||0)-2.55)<1e-7)
  }
});
test('Sans pulsation · une phrase isolée reste prioritaire et la rafale reprend sans faux impacts',()=>{
  const {himeStoryCuts}=fixture();
  const clips=[{duration:61,scenes:[{start:0,end:61,peak:22,motion:.8}]}];
  const cuts=himeStoryCuts(empty,60,clips,'burst',0,[],[],[{t:4.7}]);
  bounds(cuts,clips,60);
  const phrase=cuts.find(c=>c.reason==='paroles');
  assert.equal(phrase.t,4.7);assert.equal(phrase.syncAt,4.7);assert.equal(phrase.indexInClip,22);
  assert.ok(cuts.every(c=>!c.drop&&c.duration<5));
  assert.ok(cuts.some(c=>c.t>55&&c.reason==='rafale'))
});
