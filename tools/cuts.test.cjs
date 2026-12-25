'use strict';
// Node 20+. Exerce le montage, la sauvegarde et l'horloge de production, sans navigateur.
const test=require('node:test'),assert=require('node:assert/strict');
const script=require('node:fs').readFileSync(process.env.HIME_STUDIO||require('node:path').resolve(__dirname,'../studio.js'),'utf8');
const section=(a,b)=>{
 const i=script.indexOf(a),j=script.indexOf(b,i+a.length);
 assert.ok(i>=0&&j>i,a+" / "+b);return script.slice(i,j)
};
function setup(){
 const tr={id:'a',fileId:'song',duration:30,clipMode:'4',title:'Rade',clips:[5,9,.16,4].map((duration,i)=>({kind:'video',name:'Source '+i,id:'clip'+i,duration,...(!i?{start:.75,end:4}:{} )}))};
 const files=new Map([['song',new File(['tone'],'tone.wav')],...tr.clips.map(c=>[c.id,new File(['test '+c.name],c.name+'.mp4')])]);
 const project={tracks:[tr],settings:{},images:[],selected:'a'};
 const raw={bpm:120,confidence:1,beats:Array.from({length:60},(_,i)=>({t:i*.5,strong:i%4===0,strength:i%4===0?1:.4}))};
 const ui={},$=id=>ui[id]??={value:'',reportValidity:()=>true};
 const declarations=[
   section('const clamp =','const uid ='),
   section('function neededIds(','function releaseUnusedMedia('),
   section('const lyricKinetics =','const defaults ='),
   section('function normalize(p)','function downloadBlob('),
   section('const himeTransitions=', 'function himeCutEnvelope('),
   section('async function readProject(','// Positions use playlist time'),
   section('function himeBeatMap(','function himeZoom('),
   section('const himeHistory=','function himePanel('),
   section('function himeFrameStats(','async function himeScanScenes('),
   section('function motionWindow(','// The picture to draw')
 ];
 const engine=Function('tr','files','project','raw','$',declarations.join('\n')+
 `\nconst selected=()=>tr, rhythmFor=()=>({map:raw}),motionOf=()=>null;
 const noop=()=>{},cleanMotion=noop,cleanVisualSettings=noop,validMotionPoints=()=>[],themes={},defaults={},particleKinds=[],particleColors={},uid=()=>'id';
 const dirtyBlobs=new Set(),releaseUnusedMedia=noop,dirty=noop,updateUI=noop,pauseMotion=noop,himeRefresh=noop,previewFrame=noop;
 let himePending=false,exporting=false;
 himeEditBindings();
 return {himePlan,himeSource,himeFindCut,himePin,himeRemember,himeApplyEdit,himeGrid,himeFrameStats,himeScenes,himeEditState,himeBeatMap,himePulse,projectBlob,readProject,motionClock};`);
 return {...engine(tr,files,project,raw,$),tr,files,project,raw,$};
}
function continuous(tr,engine){
 const plan=engine.himePlan(tr);
 let t=0;
 for(const c of plan){
   assert.ok(Math.abs(t-c.t)<1e-6&&c.duration>0);
   const v=tr.clips[c.clip],start=(v.start||0)+c.indexInClip;
   assert.ok(start>=0&&start+c.duration<=(v.end??v.duration)+1e-6);
   const at=c.t+.5*c.duration,frame=engine.himeSource(tr,at);
   assert.equal(frame.id,v.id);
   assert.ok(Math.abs(engine.motionClock(frame,{duration:v.duration},at,tr.duration)-(start+c.duration/2))<.0011);
   t=c.t+c.duration;
 }
 assert.ok(Math.abs(t-tr.duration)<1e-6)
}
test('Quatre clips dont un de 160 ms, verrouillage, variation, annulation et restauration .hime',async()=>{
 const e=setup(),{tr,$}=e;
 const pin=e.himePlan(tr)[1],fixed=e.himeSource(tr,pin.t+.08);
 e.himePin(tr,pin);
 $('rollCuts').onclick();assert.equal(tr.clipSeed,1);$('undoCuts').onclick();assert.equal(tr.clipSeed,0);
 e.himeApplyEdit(tr,{clipSeed:2,clipMode:'2',clips:tr.clips.slice().reverse(),manualCuts:[.8,20.5],cutShift:220});
 assert.equal(e.himeSource(tr,pin.t+.08).id,fixed.id);
 assert.equal(e.himeSource(tr,pin.t+.08).sourceTime,fixed.sourceTime);
 continuous(tr,e);
 const backup=e.projectBlob(),restored=await e.readProject(backup);
 assert.equal(restored.blobs.size,5);
 assert.equal(await restored.blobs.get('clip0').text(),'test Source 0');
 const t=restored.p.tracks[0];continuous(t,e);
 assert.deepEqual(e.himePlan(t),e.himePlan(tr));assert.equal(t.clips[3].start,.75);
 assert.ok(e.himePlan(t).some(c=>c.t===.8));
 e.himePin(tr,e.himeFindCut(e.himePlan(tr),pin.t));
 assert.equal(tr.clipLocks.length,0)
});
test('Un clip supprimé est récupérable avec son média. Une sauvegarde incomplète échoue.',async()=>{
 const e=setup(),{tr,$,files}=e;
 e.himeRemember(tr);tr.clips=tr.clips.slice(1);files.delete('clip0');
 $('undoCuts').onclick();assert.equal(tr.clips.length,4);assert.ok(files.has('clip0'));
 const backup=e.projectBlob();await assert.rejects(e.readProject(backup.slice(0,backup.size-1)),/incomplet/)
});
test('Conservation des repères manuels et plans fixes pendant 96 changements de cadence',()=>{
 const e=setup(),{tr}=e;
 for(const c of e.himePlan(tr).filter((_,i)=>i%3===0))e.himePin(tr,c);
 for(const clipMode of ['2','4','8','strong'])for(let clipSeed=0;clipSeed<4;clipSeed++)for(const cutShift of [-1960,-660,-20,40,630,1680]){
   Object.assign(tr,{clipMode,clipSeed,cutShift,manualCuts:[.75,16.33,26.01]});
   continuous(tr,e);
   const locked=e.himePlan(tr).filter(c=>c.locked);assert.equal(locked.length,tr.clipLocks.length);
   for(const l of tr.clipLocks){
     const c=e.himeSource(tr,l.t+.01);
     assert.equal(c.id,l.id);assert.ok(Math.abs(c.sourceTime-l.source-.01)<1e-6)
   }
 }
});
test('Tempo à la main, décalage sur le zoom et les coupes, remise à zéro',()=>{
 const e=setup(),{tr,$,raw}=e;
 tr.clips=tr.clips.slice(0,2);
 for(const cutShift of [-200,200]){
   for(const cutBpm of [0,120]){
     $('cutBpm').value=String(cutBpm||'');$('cutShift').value=String(cutShift);$('applyBpm').onclick();
     const t=2+cutShift/1000;
     assert.ok(Math.abs(e.himePlan(tr)[1].t-t)<.00001);
     assert.equal(e.himePulse(e.himeGrid(tr,raw),t,true),1)
   }
 }
 $('resetBpm').onclick();assert.equal(e.himeGrid(tr,raw),raw);assert.equal(e.himePlan(tr)[1].t,2)
});
test('Repérage des bords noirs et de deux plans contrastés sans retirer les images sombres par défaut',()=>{
 const e=setup(),pixels=[0,5,85,90,90,222,230,226,2].map(x=>Uint8ClampedArray.from([x,x,x,255]));
 const samples=pixels.map((f,i)=>({t:i*.5,...e.himeFrameStats(f,pixels[i-1])}));
 assert.deepEqual(e.himeScenes(samples,4.1),[{start:1,end:3.5},{start:1,end:2.5},{start:2.5,end:3.5}]);
 assert.deepEqual(e.himeScenes(samples.slice(0,2),1),[])
});
test('Rechargement de repères invalides, conflits et bornes de sources',()=>{
 const e=setup(),{tr}=e;
 const l={t:0,length:1,id:'clip0',source:1.75};
 Object.assign(tr,{clipLocks:[l,l,{...l,t:2,id:'absent'},{...l,t:10,source:4}],manualCuts:[.01,2,2.01,-20,1,1.08],cutBpm:700});
 const clean=e.himeEditState(tr);assert.deepEqual(clean.clipLocks,[l]);assert.deepEqual(clean.manualCuts,[1,2]);assert.equal(clean.cutBpm,0)
});
test('120 BPM, accents à 2 s, ajout de silence et passage à 150 BPM',t=>{
 const e=setup(),sampleRate=12000;
 const x=new Float32Array(sampleRate*45),truth=[];
 function phrase(start,beats,step){
   for(let b=0;b<beats;b++){
     const a=start+step*b;if(b%4===0)truth.push(a);
     for(let j=0;j<800;j++)x[Math.round(a*sampleRate)+j]=(b%4===0?.97:.34)*Math.cos(2*Math.PI*99*j/sampleRate)*Math.exp(-j/200)
   }
 }
 phrase(0,60,.5);phrase(33,28,.4);
 const map=e.himeBeatMap({sampleRate,length:x.length,numberOfChannels:1,getChannelData:()=>x});
 const accents=map.beats.filter(b=>b.strong);
 const gaps=truth.map(t=>Math.min(...accents.map(c=>Math.abs(c.t-t))));
 const matched=gaps.filter(d=>d<.05).length;
 t.diagnostic(JSON.stringify({bpm:map.bpm,accents:truth.length,matched,falsePositives:accents.length-matched,maxMs:1000*Math.max(...gaps)}));
 assert.equal(map.bpm,120);assert.ok(matched/truth.length>=.95);assert.equal(matched,accents.length);
 for(let t=30;t<33;t+=.05)assert.equal(e.himePulse(map,t,false),0);
});
const {spawnSync}=require("node:child_process");
const ffmpeg=spawnSync("ffmpeg",["-version"]).status===0;
test('Décodage FFmpeg de quatre clips MP4, MOV et WebM, choix des images avant et après sauvegarde',{skip:!ffmpeg},async t=>{
  const e=setup(),{tr,files}=e;
  function run(cmd,input){
    const out=spawnSync("ffmpeg",['-v','error','-threads','1',...cmd,'pipe:1'],{input,maxBuffer:16000000});
    assert.equal(out.status,0,out.stderr?.toString());return out.stdout;
  }
  const clips=[["mp4","libx264","red"],["mov","libx264","green"],["webm","libvpx-vp9","blue"],["mp4","libx264","yellow"]];
  const n=32*18*4,rate=25,frames=[];
  for(const [i,[format,codec,color]] of clips.entries()){
    const clip=tr.clips[i];
    const args=['-f','lavfi','-i','color=c='+color+':s=32x18:r=25:d='+clip.duration,'-c:v',codec,'-threads','1'];
    if(format!=='webm')args.push('-movflags','+empty_moov+frag_keyframe');
    const blob=run([...args,'-f',format]);
    files.set(clip.id,new File([blob],'video-'+i+'.'+format));
    const pixels=run(['-i','pipe:0','-pix_fmt','rgba','-f','rawvideo'],blob);
    assert.equal(pixels.length/n,rate*clip.duration);
    assert.equal(e.himeFrameStats(pixels.subarray(0,n)).black,false);
    frames.push(pixels);
  }
  e.himePin(tr,e.himePlan(tr)[3]);tr.clipSeed=1;tr.clipMode='2';
  const restored=await e.readProject(e.projectBlob());
  const saved=restored.p.tracks[0],seen=new Set();
  for(let f=0;f<rate*tr.duration;f++){
    const local=f/rate,source=e.himeSource(tr,local),replay=e.himeSource(saved,local);
    assert.equal(replay.id,source.id);assert.equal(replay.sourceTime,source.sourceTime);
    const i=tr.clips.findIndex(c=>c.id===source.id),at=Math.floor(e.motionClock(source,{duration:tr.clips[i].duration},local,tr.duration)*rate);
    const pix=frames[i].subarray(at*n,(at+1)*n);
    assert.equal(pix.length,n);assert.ok(Math.max(pix[0],pix[1],pix[2])>90);
    seen.add(i);
  }
  assert.equal(seen.size,4);
  t.diagnostic('750 instants vérifiés à 25 images/s sur les sources décodées par FFmpeg. Le navigateur n’est pas utilisé dans ce test.')
});
