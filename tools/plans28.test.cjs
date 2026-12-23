'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+1);
  assert.ok(i>=0 && j>i,a);return src.slice(i,j)
}
const engine=Function('tr','raw',[
  part('const clamp =','const uid ='),
  part('function himeBeatMap(','function himeZoom('),
  part('function refreshLyrics()', 'const onlineLyricsKey ='),
  `const rhythmFor=()=>({map:raw}),project={tracks:[tr]},selected=()=>tr,$=()=>({hidden:true});
  const himeSyncHold=new WeakSet(),activeSync=null,syncQueue=new Map(),files=new Map();
  const noop=()=>{},refreshWordEditor=noop,himeDetectionUI=noop,himeSelectionNote=noop,himeTranslationUI=noop,statusFor=noop;
  return {himePlan,himeChooseScene,refreshLyrics}`
].join('\n'));
function fixture(duration=24,films=2,scenes=1){
  const raw={bpm:150,beats:Array.from({length:duration*2.5},(_,i)=>({
    t:i*.4,energy:(i*17%123)/123,drop:i%47===0,strong:i%4===0
  }))};
  const tr={id:'a',duration,clipMode:'amv',lyrics:'Au loin',cueKind:'timed',
    clips:Array.from({length:films},(_,f)=>({id:String(f),duration:4*scenes,
      scenes:Array.from({length:scenes},(_,i)=>({start:i*4,end:i*4+1+(i*3%13)/13*3,
        motion:(i*57+f*23)%100/100,peak:i*4+.55}))})),
    cues:Array.from({length:Math.floor(duration/3)},(_,i)=>({text:'a b c d e',t:i*3}))
  };
  tr.wordCues=tr.cues.map(({t})=>[0,.25,.5,1.3,1.8].map(x=>({t:t+x})));
  return {tr,raw,...engine(tr,raw)}
}
test('Une seule planification entre validation, aperçu et rafraîchissement de 1 800 scènes',t=>{
  const {tr,himePlan,refreshLyrics}=fixture(900,60,30);
  const patch={clips:tr.clips.slice(),clipMode:'amv'};
  const start=performance.now(),before=himePlan({...tr,...patch},tr);
  Object.assign(tr,patch);
  const ready=performance.now();
  refreshLyrics();
  assert.equal(before.length,1328);
  assert.ok(himePlan(tr)===before);
  const checked=performance.now();
  tr.cues=structuredClone(tr.cues);
  tr.wordCues=structuredClone(tr.wordCues);
  tr.cues[4].text='Une simple correction du texte';
  refreshLyrics();
  assert.ok(himePlan(tr)===before);
  t.diagnostic('15 min, 60 clips, 1 328 plans. Création '+(ready-start).toFixed(2)+' ms, relecture '+(checked-ready).toFixed(2)+' ms.')
});
test('Les repères retouchés sur place et les mots redevenus estimés invalident le plan',()=>{
  const {tr,raw,himePlan,refreshLyrics}=fixture();
  for(const beat of raw.beats){beat.drop=false;beat.energy=.2}
  tr.clipMode='lyrics';tr.cues=[{t:0,text:'Très loin'}];
  tr.wordCues=[[{t:.65,estimated:true},{t:1.75}]];
  tr.clips[0].scenes=tr.clips[1].scenes=[{start:0,end:4,peak:2.5}];
  const plan=()=>{refreshLyrics();return himePlan(tr)};
  const original=plan();assert.equal(original[0].syncAt,1.75);
  tr.wordCues[0][1].t=1.83;
  const moved=plan();assert.equal(moved[0].syncAt,1.83);
  tr.wordCues[0][1].estimated=true;
  const estimated=plan();assert.equal(estimated[0].syncAt,undefined);
  tr.cues[0].t=1.2;
  const phrase=plan();assert.notEqual(phrase,estimated);assert.ok(phrase.some(c=>Math.abs(c.t-1.2)<1e-8));
  tr.cues[0].estimated=true;
  const hidden=plan();assert.notEqual(hidden,phrase);assert.deepEqual(hidden,estimated)
});
test('Une grille manuelle reste réutilisable et se recalcule après changement de tempo ou de média',()=>{
  const {tr,raw,himePlan,refreshLyrics}=fixture();
  tr.cutBpm=110;tr.cutShift=140;
  const initial=himePlan({...tr},tr);
  refreshLyrics();assert.equal(himePlan(tr),initial);
  tr.cutShift=120;
  const moved=himePlan(tr);assert.notEqual(moved,initial);
  tr.cutBpm=125;const faster=himePlan(tr);assert.notEqual(faster,moved);
  tr.clipSeed=1;const next=himePlan(tr);assert.notEqual(next,faster);
  tr.clipLocks=[{id:'0',t:.95,length:.45,source:0}];assert.ok(himePlan(tr).some(c=>c.locked));
  tr.clipLocks=[];tr.manualCuts=[1.196];assert.ok(himePlan(tr).some(c=>c.t===1.196));
  const before=himePlan(tr);
  tr.clips=tr.clips.slice(0,1);refreshLyrics();
  assert.notEqual(himePlan(tr),before);
  assert.deepEqual(himePlan(tr),engine(tr,raw).himePlan(tr))
});
test('Le choix rapide donne le même résultat que le calcul exhaustif avec pics, égalités et extraits trop courts',()=>{
  const {himeChooseScene}=fixture();
  let state=12027;
  const rnd=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
  for(let i=0;i<500;i++){
    const index=i+1,costs=Array.from({length:5},()=>Math.min(4,Math.floor(rnd()*20)*.33));
    const sources=Array.from({length:30},(_,j)=>({
      clip:j%5,length:rnd()*4,motion:rnd(),rot:.23*j/30,last:Math.floor(rnd()*(index+1))-1,
      peak:j%7?rnd()*4:null,usedPeak:j%2===0
    }));
    sources.push({...sources[0]});
    const offset=i%3?rnd():null,span=rnd()*2,energy=rnd(),weight=i%5?2.1:1.25;
    let best=Infinity,chosen=null;
    for(const s of sources){
      if(s.length+1e-7<span)continue;
      const sync=offset!==null && s.peak!==null && s.peak>=offset && s.peak-offset+span<=s.length;
      const cost=(s.clip===1?8:0)+(s.clip===2?6:0)+costs[s.clip]+Math.abs(energy-s.motion)*weight-
        (sync && !s.usedPeak ? .85 : 0)+(s.last<0?0:s.last===index-1?2:1/(index-s.last))+s.rot;
      if(cost<best){best=cost;chosen=s}
    }
    assert.equal(himeChooseScene(sources,costs,1,2,energy,weight,offset,span,index),chosen)
  }
});
