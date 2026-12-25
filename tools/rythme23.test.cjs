'use strict';
// Node 22+. These tests exercise the production planner and the .hime serializer.
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);return src.slice(first,last)
}
const source=[part('const clamp =','const uid ='),
  part('function neededIds(','function releaseUnusedMedia('),
  part('const lyricKinetics =','const defaults ='),
  part('function normalize(p)','function downloadBlob('),
  part('const himeTransitions=', 'function himeCutEnvelope('),
  part('async function readProject(','// Positions use playlist time'),
  part('function himeBeatMap(','function himeZoom('),
  part('const himeHistory=','function himePanel('),
  part('function himeFrameStats(','async function himeInspectClip('),
  part('let himeSceneJob=', 'function himeTrimOpen(')].join('\n');
function setup(){
  const tr={id:'a',fileId:'mix',duration:28,clipMode:'flow',cues:[],clips:['A','B','C'].map((id,i)=>({
    id,name:id+'.mp4',kind:'video',duration:25,start:.1,end:22,scenes:[{start:.5,end:20,motion:i/2}]
  }))};
  const files=new Map(['mix','A','B','C'].map(id=>[id,new File(['source '+id],id)]));
  const project={tracks:[tr],settings:{},images:[],selected:'a'};
  const raw={bpm:120,confidence:1,beats:Array.from({length:56},(_,i)=>({t:i*.5,strong:i%4===0,strength:i%4===0?1:.4,energy:i<16?0:1,drop:i===16}))};
  const controls={},$=id=>controls[id]??={};
  const fn=Function('tr','files','project','raw','$','inspect',source+
  `\nconst selected=()=>project.tracks.find(t=>t.id===project.selected),rhythmFor=()=>({map:raw}),motionOf=()=>null;
   const noop=()=>{},cleanMotion=noop,cleanVisualSettings=noop,validMotionPoints=()=>[],themes={},defaults={},particleKinds=[],particleColors={},uid=()=>'id';
   const dirtyBlobs=new Set(),releaseUnusedMedia=noop,dirty=noop,updateUI=noop,pauseMotion=noop,himeRefresh=noop,previewFrame=noop;
   const stopPlay=noop,himeScan=noop,himeInspectClip=(...args)=>inspect.run(...args);
   let himePending=false,exporting=false;
   himeEditBindings();
   return {himeFrameStats,himeStoryCuts,himeBeatMap,himeGrid,himeStoryMarks,himePlan,himeSceneRanges,himeSceneState,himePin,himeSource,himeFindCut,himeInspectClips,himePhrase,himeVariants,projectBlob,readProject}
  `);
  const inspect={};
  return {...fn(tr,files,project,raw,$,inspect),tr,files,project,raw,$,inspect}
}
function waveform(gain=1){
  const sampleRate=12000,length=28*sampleRate,pcm=new Float32Array(length);
  for(let i=0;i<56;i++){
    const t=i*.5;
    if(t>=16 && t<20)continue;
    const level=gain*(t<8 ? .16 : t<16 ? .96 : .92);
    for(let j=0;j<800;j++)pcm[i*sampleRate/2+j]=level*(i%4===0?1:.4)*Math.cos(2*Math.PI*99*j/sampleRate)*Math.exp(-j/200)
  }
  const inv=pcm.map(s=>-s);
  return {sampleRate,length,numberOfChannels:2,getChannelData:i=>i?inv:pcm}
}
function continuous(cuts,tr){
  let end=0;
  for(const cut of cuts){
    assert.ok(Math.abs(cut.t-end)<1e-7 && cut.duration>0);
    const clip=tr.clips[cut.clip],a=(clip.start||0)+cut.indexInClip;
    assert.ok(cut.indexInClip>=-1e-7 && a+cut.duration<=(clip.end??clip.duration)+1e-7);
    if(!cut.locked && clip.scenes?.length)assert.ok(clip.scenes.some(s=>a>=s.start-1e-7 && a+cut.duration<=s.end+1e-7));
    end+=cut.duration
  }
  assert.ok(Math.abs(end-tr.duration)<1e-6)
}
test('Énergie en stéréo opposée · deux reprises détectées, silence respecté, niveau du mix sans effet sur les coupes',t=>{
  const e=setup(),{tr}=e;
  const results=[1,.5,.1].map(gain=>{
    const m=e.himeBeatMap(waveform(gain));
    assert.deepEqual(m.beats.filter(b=>b.drop).map(b=>b.t),[8,20]);
    const plan=e.himeStoryCuts(m,28,tr.clips,'flow',0);
    continuous(plan,tr);return plan.map(c=>c.t)
  });
  assert.deepEqual(results[0],results[1]);assert.deepEqual(results[0],results[2]);
  assert.deepEqual(results[0].filter(x=>x<8),[0,4]);
  assert.equal(results[0].filter(x=>x>=8 && x<16).length,8);
  assert.ok(!results[0].some(x=>x>=16 && x<20));
  t.diagnostic('28 s synthétiques, coupes à '+results[0].join(', ')+' s. Reprises à 8 s et 20 s à trois niveaux de sortie.')
});
test('Montée · resserrement avant le changement d’énergie et maintien du plan d’impact',()=>{
  const e=setup(),{tr}=e;
  const cuts=e.himeStoryCuts(e.himeBeatMap(waveform()),28,tr.clips,'rise',0);
  continuous(cuts,tr);
  assert.deepEqual(cuts.filter(c=>c.t>6&&c.t<=8).map(c=>c.t),[6.5,7,7.5,8]);
  const drop=cuts.find(c=>c.t===8);
  assert.equal(drop.drop,true);assert.equal(drop.duration,2);
  assert.equal(drop.clip,2);
});
test('Phrases · tolérance de 120 ms, ligne éloignée conservée, brouillon et repère estimé ignorés',()=>{
  const e=setup(),{tr}=e;
  Object.assign(tr,{clipMode:'line',cueKind:'timed',cues:[{t:1.55,text:'Départ'},{t:2.33,text:'Refrain'},{t:3.3,text:'Estimé',estimated:true},{t:5.1,text:'Suite'}]});
  const first=e.himePlan(tr);
  assert.deepEqual(first.filter(c=>c.reason==='paroles').map(c=>c.t),[1.5,2.33,5]);
  tr.cues=[{t:2.27,text:'Autre ligne'}];
  assert.ok(e.himePlan(tr).some(c=>c.t===2.27));
  tr.cueKind='draft';const fallback=e.himePlan(tr);tr.clipMode='flow';
  assert.deepEqual(e.himePlan(tr),fallback);
});
test('Scènes · éviter les noirs, différencier une scène calme et un passage mobile, borner les données importées',()=>{
  const e=setup(),samples=Array.from({length:25},(_,i)=>({t:i*.25,black:i<2||i>22,change:i===11?94:i<11?2:24}));
  const ranges=e.himeSceneRanges(samples,6.1);
  assert.deepEqual(ranges,[{start:.5,end:2.75,motion:.091},{start:2.75,end:5.5,motion:1}]);
  const state=e.himeSceneState({duration:6.1,scenes:[null,{},...ranges,{start:5.4,end:5.8},{start:5.6,end:6.3}]});
  assert.deepEqual(state.scenes,ranges);
  assert.deepEqual(e.himeSceneRanges(samples.map(s=>({...s,black:true})),6.1),[]);
});
test('Scènes mélangées · variation déterministe des passages, mêmes coupes, respect des verrouillages et de la sauvegarde',async t=>{
  const e=setup(),{tr,$}=e;
  tr.clips[1].scenes=[{start:1,end:4,motion:.4},{start:5,end:8,motion:.8}];
  tr.clips[2].scenes=[{start:2,end:6.88,motion:.9}];
  const orig=e.himePlan(tr);
  const c=orig.find(c=>c.t===8);e.himePin(tr,c);
  tr.manualCuts=[2.033,16.33];
  const ref=e.himePlan(tr);$('rollCuts').onclick();
  const after=e.himePlan(tr);
  assert.deepEqual(ref.map(c=>c.t),after.map(c=>c.t));assert.notDeepEqual(ref,after);
  const fixed=after.find(c=>c.locked);assert.equal(fixed.clip,c.clip);assert.equal(fixed.indexInClip,c.indexInClip);
  for(const mode of ['flow','rise','line']){
    tr.clipMode=mode;tr.cues=[{t:6.08,text:'Le ciel'}];tr.cueKind='timed';
    const result=e.himePlan(tr);continuous(result,tr);assert.ok(result.some(c=>c.t===2.033));
    const backup=await e.readProject(e.projectBlob()),again=backup.p.tracks[0];
    assert.equal(again.clipMode,mode);
    assert.deepEqual(e.himePlan(again),result);
    for(let i=0;i<700;i++){
      const a=i/25;assert.deepEqual(e.himeSource(again,a),e.himeSource(tr,a))
    }
  }
  t.diagnostic('2 100 positions sur trois cadences, avec repères manuels et plan verrouillé après lecture du projet .hime.')
});
test('Modes adaptatifs · sources très courtes, décalage, cadence manuelle, 180 combinaisons sans trou ni dépassement',()=>{
  const e=setup(),{tr}=e;
  tr.clips=[.13,.53,1.9,1.03].map((duration,i)=>({duration,id:String(i)}));
  tr.manualCuts=[.12,2.41,12.58];
  for(const mode of ['flow','rise','line'])for(const cutBpm of [0,120,190])for(const cutShift of [-1300,-235,0,410,1930])for(const clipSeed of [0,1,2,3]){
    Object.assign(tr,{clipMode:mode,cutBpm,cutShift,clipSeed});
    const result=e.himePlan(tr);continuous(result,tr);
    for(const t of tr.manualCuts)assert.ok(result.some(c=>c.t===t));
    if(cutBpm===120)assert.ok(result.some(c=>c.drop && Math.abs(c.t-(8+cutShift/1000))<.001))
  }
});
test('Analyse des scènes · validation groupée, mode adaptatif, annulation et restauration du choix de départ',async()=>{
  const e=setup(),{tr,inspect,$}=e;tr.clipMode='4';
  const original=tr.clips;
  inspect.run=async()=>[{start:2,end:5,motion:.5}];
  await $('scanClips').onclick();
  assert.equal(tr.clipMode,'flow');assert.ok(tr.clips.every(c=>c.scenes[0].start===2));
  $('undoCuts').onclick();assert.equal(tr.clipMode,'4');assert.equal(tr.clips,original);
  inspect.run=async(c,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve([])));
  const job=$('scanClips').onclick();$('scanClips').onclick();await job;
  assert.equal(tr.clips,original);assert.equal(tr.clipMode,'4');assert.match($('clipStatus').textContent,/arrêtée/);
  inspect.run=async()=>{e.project.selected='other';return [{start:1,end:3,motion:.8}]};
  await $('scanClips').onclick();assert.equal(tr.clips,original);
});
const {spawnSync}=require('node:child_process');
test('Projet de démonstration · sept cadences sur les flux MP3 et MP4 réellement décodés',async t=>{
  if(spawnSync('ffmpeg',['-version']).status!==0)return t.skip('FFmpeg nécessaire.');
  const e=setup(),folder=path.dirname(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'));
  const pack=fs.readFileSync(path.join(folder,'exemples','Les-heures-bleues.hime'));
  const {p,blobs}=await e.readProject(new Blob([pack]));
  const cache=new Map();
  async function decode(id,args){
    const input=Buffer.from(await blobs.get(id).arrayBuffer());
    const res=spawnSync('ffmpeg',['-v','error','-threads','1','-i','pipe:0',...args,'pipe:1'],{input,maxBuffer:16000000});
    assert.equal(res.status,0,res.stderr?.toString());return res.stdout;
  }
  const counts=[];
  for(const tr of p.tracks){
    const sound=await decode(tr.fileId,['-ac','1','-ar','12000','-f','f32le']);
    const pcm=new Float32Array(sound.buffer,sound.byteOffset,sound.byteLength/4);
    Object.assign(e.raw,e.himeBeatMap({numberOfChannels:1,sampleRate:12000,length:pcm.length,getChannelData:()=>pcm}));
    assert.ok(e.raw.beats.length>0);
    for(const c of tr.clips){
      if(!cache.has(c.name)){
        const frameSize=32*18*4;
        const pixels=await decode(c.id,['-an','-vf','scale=32:18','-pix_fmt','rgba','-f','rawvideo']);
        const samples=[];let prev;
        for(let i=0;i<pixels.length;i+=frameSize*4){
          const frame=pixels.subarray(i,i+frameSize);
          samples.push({t:i/frameSize/24,...e.himeFrameStats(frame,prev)});prev=frame;
        }
        cache.set(c.name,e.himeSceneRanges(samples,c.duration))
      }
      c.scenes=cache.get(c.name);assert.ok(c.scenes.length>0);e.files.set(c.id,blobs.get(c.id))
    }
    const group=[];
    for(const mode of ['flow','rise','line','amv','cinema','velocity','lyrics']){
      tr.clipMode=mode;
      const cuts=e.himePlan(tr);continuous(cuts,tr);assert.ok(cuts.length>1);
      if(mode==='line')assert.ok(cuts.some(c=>c.reason==='paroles'));
      group.push(cuts.length);
      for(let f=0;f<Math.floor(tr.duration*30);f++){
        const s=e.himeSource(tr,f/30);
        assert.ok(s && s.sourceTime>=0 && s.sourceTime<s.duration)
      }
    }
    counts.push(group)
  }
  assert.equal(cache.size,4);assert.equal(counts.length,3);
  t.diagnostic('Plans par piste (énergie, montée, phrases, anime, cinéma, velocity, paroles) '+JSON.stringify(counts)+'. 7 560 instants vérifiés après décodage des médias.')
});
