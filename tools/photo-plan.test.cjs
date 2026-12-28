"use strict";
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {build}=require("../photo-plan.js");
const map={bpm:120,beats:Array.from({length:80},(_,i)=>({t:i*.5,strong:i%4===0,strength:i%4===0?1:.4,energy:.75,drop:i===19}))};
const tr={beatMap:map,duration:40};
const modes=["orbit","pulse","echo","slow"];
function valid(plan,duration,n){
  let t=0,last;
  for(const c of plan.cuts){
    assert.equal(c.t,t);
    assert.ok(c.duration>0 && c.impact>=0 && c.impact<=1);
    assert.ok(c.slot>=0 && c.slot<n && Number.isInteger(c.slot));
    if(n>1)assert.notEqual(c.slot,last);
    last=c.slot;t+=c.duration
  }
  assert.equal(t,duration)
}
test("Montage photo · quatre cadences, calage sur les attaques et retour identique après un saut",()=>{
  const snapshot=structuredClone(tr);
  const sizes={};
  for(const m of modes){
    const plan=build(tr,m,4);
    assert.equal(plan.source,"beats");
    assert.deepEqual(plan,build(tr,m,4));
    valid(plan,tr.duration,4);
    for(const c of plan.cuts)assert.ok(map.beats.some(b=>b.t===c.t));
    if(m==="orbit")assert.deepEqual(plan.cuts.slice(0,4).map(c=>c.slot),[0,1,2,3]);
    if(m==="pulse")assert.equal(plan.cuts.find(c=>c.t===9.5)?.impact,1);
    sizes[m]=plan.cuts.length
  }
  assert.ok(sizes.slow<sizes.orbit && sizes.orbit<sizes.pulse);
  assert.deepEqual(tr,snapshot)
});
test("Refrain · même photo au retour, accents, ponctuation, repères estimés ignorés",()=>{
  const cues=[["Mon étoile !",4],["Sur la route",6],["une autre",10],["MON ÉTOILE",20],["Sur la route!",22],
              ["La chanson",28],["La chanson",34]].map(([text,t])=>({text,t,e:t+2,estimated:t>=28}));
  const plan=build({...tr,cues},"echo",4);
  valid(plan,40,4);
  assert.equal(plan.source,"lyrics");
  assert.deepEqual(plan.choruses,[{t:4,end:8},{t:20,end:24}]);
  for(const part of plan.choruses)assert.equal(plan.cuts.find(c=>c.t===part.t && c.chorus).slot,0);
  assert.equal(build({...tr,cues,cueKind:"draft"},"echo",3).source,"beats")
});
test("Sans paroles · retrouver deux phrases musicales, ignorer le silence et une seule nappe",()=>{
  const studio=fs.readFileSync(path.resolve(__dirname,"..","studio.js"),"utf8");
  const rhythm=Function(studio.slice(studio.indexOf("function measureRhythm("),studio.indexOf("const rhythmFiles="))+"\nreturn measureRhythm")();
  const sr=12000,pcm=new Float32Array(sr*40);
  for(const start of [4,24])for(let i=0;i<8*sr;i++){
    const hz=[120,430,2000,310,820,110,4000,200][Math.floor(i/sr)];
    pcm[sr*start+i]=Math.sin(i*2*Math.PI*hz/sr)*.65
  }
  const curve=rhythm(pcm,sr);
  const plan=build({...tr,curve},"echo",4);
  assert.equal(plan.source,"audio");
  assert.deepEqual(plan.choruses,[{t:4,end:12},{t:24,end:32}]);
  for(const v of [0,140]){
    curve.spectrum.fill(v);
    assert.equal(build({...tr,curve},"echo",4).source,"beats")
  }
});
test("Photos · formats courts et longs, sans analyse, une photo, vitesse variable",()=>{
  for(const m of modes)for(const duration of [.01,1.3,17,94.33])for(const count of [1,2,15]){
    const plan=build({duration,playbackSpeed:1.75},m,count);
    valid(plan,duration,count);
    assert.equal(plan.source,"regular")
  }
  assert.equal(build(tr,"pulse",0).cuts.length,0);
  assert.equal(build({duration:12,cues:[{t:2,text:"Bonjour"}]},"slow",3).source,"lines")
});
test("Écho · deux photos, image de refrain réservée sans double coupe, toutes les images hors refrain",()=>{
  for(const count of [2,3,4,5]){
    const cues=[{t:2.5,text:"J’attends"},{t:6,text:"Plus loin"},{t:16.5,text:"J’attends"}];
    const plan=build({...tr,cues},"echo",count);
    valid(plan,40,count);
    assert.deepEqual(plan.choruses.map(h=>plan.cuts.find(c=>c.t===h.t)?.slot),[0,0]);
    assert.equal(new Set(build(tr,"echo",count).cuts.map(c=>c.slot)).size,count)
  }
});
test("Photos · le vrai détecteur lit les 42 temps avec 230 ms de décalage, les coupes les conservent",()=>{
  const studio=fs.readFileSync(path.resolve(__dirname,"..","studio.js"),"utf8");
  const detect=Function(studio.slice(studio.indexOf("function himeBeatMap("),studio.indexOf("function himePulse("))+"\nreturn himeBeatMap")();
  const sr=12000,pcm=new Float32Array(sr*22);
  for(let i=0;i<42;i++){
    const start=Math.round((.23+i*.5)*sr);
    for(let j=0;j<sr*.05;j++)pcm[start+j]=Math.sin(j*2*Math.PI*138/sr)*(i%4===0 ? .8 : .5)
  }
  const beatMap=detect({sampleRate:sr,getChannelData:()=>pcm,numberOfChannels:1,length:pcm.length});
  assert.equal(beatMap.bpm,120);
  assert.equal(beatMap.beats.length,42);
  for(const mode of modes){
    const plan=build({duration:22,beatMap},mode,3);
    assert.ok(plan.cuts.length>3);
    for(const c of plan.cuts.slice(1))assert.ok(beatMap.beats.some(b=>b.t===c.t))
  }
});
test("Cadence · ralentir ou accélérer les coupes, sans déplacer les attaques ni modifier la musique",()=>{
  for(const mode of modes){
    const make=cadence=>build({...tr,photoEdit:{cadence}},mode,5);
    const slow=make(.67),normal=make(1),quick=make(1.5);
    assert.deepEqual(normal,build(tr,mode,5));
    assert.deepEqual(normal,make("invalide"));
    assert.deepEqual(slow,make(.1));
    assert.deepEqual(quick,make(4));
    assert.ok(slow.cuts.length<normal.cuts.length && normal.cuts.length<quick.cuts.length);
    for(const plan of [slow,normal,quick]){
      valid(plan,tr.duration,5);
      assert.ok(plan.cuts.every(c=>map.beats.some(b=>b.t===c.t)))
    }
  }
});
test("Refrains consécutifs · conserver les débuts de chaque groupe de lignes courtes",()=>{
  const cues=["Sous","la lune","SOUS !","La lune…","Sous","la lune"].map((text,i)=>({text,t:i*2,e:i*2+2}));
  const plan=build({...tr,cues},"echo",4);
  valid(plan,40,4);
  assert.deepEqual(plan.choruses.map(h=>h.t),[0,4,8]);
  for(const h of plan.choruses){
    assert.deepEqual(plan.cuts.filter(c=>c.t>=h.t && c.t<h.end).map(c=>c.slot),[0,1,2,3])
  }
});
test("Deux phrases isolées trop proches ne doivent pas effacer l’image du retour en lecture rapide",()=>{
  const cues=[["Oh la lune",0],["A",2],["Sur la route",4],["B",6],["Oh la lune",12],
    ["Sur la route",14],["C",16]].map(([text,t])=>({text,t,e:t+1.6}));
  for(const count of [2,3,4]){
    const plan=build({duration:20,cues,playbackSpeed:2},"echo",count);
    valid(plan,20,count);
    assert.deepEqual(plan.choruses.map(h=>h.t),[0,12]);
    assert.equal(plan.cuts.find(c=>c.t===12)?.slot,0)
  }
});
test("Une entrée de voix proche du départ conserve la séquence de photos dès le premier refrain",()=>{
  const cues=[["Sous les étoiles",.15],["Le ciel s’allume",2.3],["Au loin",5],
    ["Sous les étoiles",7],["Le ciel s’allume",9.1]].map(([text,t])=>({text,t}));
  const beats=map.beats.map(b=>({...b,energy:b.t<4?.1:.9,drop:false}));
  const plan=build({duration:13,beatMap:{...map,beats},cues},"echo",4);
  const sequence=t=>plan.cuts.filter(c=>c.t>=t&&c.t<t+4).map(c=>[c.t-t,c.slot,c.chorus]);
  assert.deepEqual(sequence(0),sequence(7));
  assert.equal(sequence(0).length,4);
  assert.equal(plan.cuts[0].impact,.95)
});
test("Refrain · rejeter un mot isolé, des syllabes identiques et les simples variations de volume",()=>{
  for(const word of ["Wonderful","la la la la","oooohhhh"]){
    const cues=[word,"Partir",word].map((text,i)=>({text,t:i*5}));
    assert.equal(build({...tr,cues},"echo",4).source,"beats")
  }
  const spectrum=Uint8Array.from({length:40*6*30},(_,i)=>(Math.floor(i/180)%4)*8*(1+i%6));
  const plan=build({...tr,curve:{spectrum,bands:6,fps:30}},"echo",4);
  assert.deepEqual(plan.choruses,[]);
  assert.equal(plan.source,"beats")
});
test("Enregistrement sans texte · identifier trois passages au même timbre",()=>{
  const spectrum=new Uint8Array(60*6*30);
  for(const start of [4,24,44]){
    for(let i=0;i<8*30;i++)spectrum[(start*30+i)*6+Math.floor(i/30)%6]=220
  }
  const plan=build({duration:60,curve:{spectrum,bands:6,fps:30}},"echo",4);
  assert.equal(plan.source,"audio");
  assert.deepEqual(plan.choruses.map(h=>h.t),[4,24,44])
});
test("Dernières secondes · tenir la dernière photo pendant les silences et éviter les microplans en accéléré",()=>{
  const beats=map.beats.filter(b=>b.t<6||b.t>20&&b.t<30);
  for(const mode of modes)for(const playbackSpeed of [.75,1,1.25,1.75,2]){
    const plan=build({...tr,playbackSpeed,beatMap:{...map,beats},photoEdit:{cadence:1.5}},mode,4);
    valid(plan,40,4);
    assert.ok(plan.cuts.every(c=>beats.some(b=>b.t===c.t)));
    assert.ok(plan.cuts.every(c=>c.duration/playbackSpeed>=.58));
    assert.ok(plan.cuts.at(-1).duration>10)
  }
});
test("Tempo variable · suivre les sections à 120, 150 et 90 BPM sans inventer d’attaques",()=>{
  const beats=Array.from({length:80},(_,i)=>({
    t:i<20?i*.5:i<40?10+(i-20)*.4:18+(i-40)*2/3,energy:.8,strength:.6
  }));
  const track={duration:44,beatMap:{bpm:120,beats}};
  const lengths={portrait:[1,2],pulse:[2,4],orbit:[4,6],echo:[4,6],slow:[8,12]};
  for(const [mode,pattern] of Object.entries(lengths)){
    const plan=build(track,mode,4);
    const indices=plan.cuts.map(c=>beats.findIndex(b=>b.t===c.t));
    assert.ok(indices.every(i=>i>=0));
    for(const [start,end] of [[20,40],[40,75]]){
      const run=indices.filter(i=>i>=start&&i<=end);
      assert.ok(run.length>1,mode);
      for(let j=1;j<run.length;j++)assert.ok(pattern.includes(run[j]-run[j-1]),mode+" "+run)
    }
  }
});

test("Tempo inconnu · retrouver les attaques réelles du spectre sans couper dans le silence",()=>{
  const bands=12,fps=30,duration=15,spectrum=new Uint8Array(duration*fps*bands);
  const beats=[],times=[];
  for(let i=0;i<24;i++){
    const f=3+15*i;
    times.push(f/fps);
    spectrum.fill(i%2?175:220,f*bands,(f+2)*bands);
    if(i%4===1)beats.push({t:f/fps,strength:.8})
  }
  const track={duration,beatMap:{bpm:0,beats},curve:{fps,bands,spectrum}};
  const before=structuredClone(track);
  for(const mode of [...modes,"portrait"]){
    const plan=build(track,mode,3);
    assert.ok(plan.cuts.slice(1).every(c=>times.includes(c.t)));
    assert.ok(plan.cuts.some(c=>!beats.some(b=>b.t===c.t)&&c.t>0),mode);
    assert.ok(plan.cuts.at(-1).duration>3);
    assert.deepEqual(build(track,mode,3),plan)
  }
  assert.deepEqual(track,before);
  // A shift is a deliberate correction, as is an imported list of cuts.
  const shifted={...track,cutShift:80};
  assert.deepEqual(build(shifted,"pulse",3),build({...shifted,curve:null},"pulse",3));
  const cuts=[0,.4,1.3,1.7,3.8,5.25];
  const manual=build({...track,photoEdit:{cuts}},"portrait",3);
  assert.deepEqual(manual.cuts.map(c=>c.t),cuts);
  assert.equal(manual.source,"reference");
  spectrum.fill(170);
  assert.deepEqual(build(track,"portrait",3),build({...track,curve:null},"portrait",3))
});

test("Accent · attendre la reprise au lieu de la manquer à cause d’un plan trop court",()=>{
  const beats=map.beats.map(b=>({...b,drop:b.t===5}));
  const plan=build({duration:20,beatMap:{...map,beats}},"slow",4);
  assert.equal(plan.cuts[1].t,5);
  assert.equal(plan.cuts[1].impact,1);
  assert.ok(plan.cuts.every(c=>c.duration>=1.5))
});

test("Refrain écourté · garder la dernière coupe valable avant un retour à 450 ms de la fin",()=>{
  const cues=[{t:0,text:"Ciel bleu",e:2.1},{t:2.5,text:"Un soir"},{t:7.55,text:"Ciel bleu"}];
  const beats=map.beats.map(b=>({t:b.t,strength:.6}));
  const plan=build({duration:8,beatMap:{...map,beats},cues},"pulse",4);
  assert.equal(plan.choruses.at(-1).t,7.55);
  assert.equal(plan.cuts.at(-1).t,7);
  assert.ok(plan.cuts.every(c=>c.duration>=.58))
});
