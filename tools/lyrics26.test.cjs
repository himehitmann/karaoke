'use strict';
// Run with node --test tools/lyrics26.test.cjs. No media or network required.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+1);
  assert(i>=0 && j>i,a);
  return src.slice(i,j)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('function cueIndex(','function trackRecord('),
  part('function smoothStep(','const discLabels ='),
  part('const lyricLead =','function karaokeTimes('),
  part('function changeCue(','function drawCues('),
  part('function tapCue(','window.addEventListener("online"'),
  part('function himeMoveWords(','\n}')+'\n}',
  part('function wordRowEnd(','function wordPreviewRow(')
].join('\n');
function app(raw,duration=15){
  return Function('raw','duration',core+`
  let tapIndex=0,now=0,playing=true;
  const tr={...parseLyrics(raw,duration),duration},fxLines=new WeakMap(),himeSyncHold=new WeakSet();
  const selected=()=>tr,localCursor=()=>now,noop=()=>{},refreshLyrics=noop,previewFrame=noop,rememberLyrics=noop,cancelSync=noop,dirty=noop;
  return {tr,parseLyrics,syncedLrc,lyricWindow,changeCue,tap:t=>{now=t;tapCue()},shiftCues,cueWarning}`)(raw,duration)
}
function checkIntervals(tr){
  for(const [i,c] of tr.cues.entries()){
    const limit=tr.cues[i+1]?.t??tr.duration,end=c.e??limit;
    assert.ok(c.t>=0 && c.t<end && end<=limit);
    const row=tr.wordCues?.[i]||[];
    for(const [j,w] of row.entries())assert.ok(c.t<=w.t && w.t<w.e && w.e<=(row[j+1]?.t??end)+1e-8)
  }
}
test('LRC sans horaires de mots · garder chaque ligne courte jusqu’au départ de la suivante',()=>{
  const {tr,lyricWindow}=app('[00:01]Lumière\n[00:02]Un\n[00:02.11]deux\n[00:02.25]trois');
  for(const [t,i] of [[2,1],[2.109,1],[2.11,2],[2.249,2],[2.25,3]]){
    const w=lyricWindow(tr,t);
    assert.equal(w.i,i);assert.equal(w.progress,1);assert.equal(w.exit,1)
  }
  assert.equal(lyricWindow(tr,.99),null);
  assert.equal(lyricWindow(tr,1.96).i,0);
  assert.equal(lyricWindow(tr,1.96,{karaokeOn:true}).i,0);
  assert.equal(lyricWindow(tr,1.96,{karaokeOn:true}).exit,1)
});
test('Affichage direct · respecter le début et la fin SRT au lieu d’anticiper les lignes',()=>{
  const {tr,lyricWindow}=app('1\n00:00:01,000 --> 00:00:02,000\nMaintenant\n\n2\n00:00:02,150 --> 00:00:03,000\nPuis');
  const current=t=>{const w=lyricWindow(tr,t,{lyricMotion:'still'});return w && t<w.until?w.i:null};
  assert.equal(current(.999),null);assert.equal(current(1),0);assert.equal(current(1.999),0);
  assert.equal(current(2),null);assert.equal(current(2.15),1);assert.equal(current(3),null)
});
test('LRC enrichi · conserver le silence entre mots, les ponctuations et les syllabes après export',()=>{
  const {tr,syncedLrc,parseLyrics}=app('[00:01]<00:01>É<00:01.2>té, <00:02.5>l’été &amp; <00:04>toi !<00:05>');
  tr.wordCues[0][0].e=1.5;tr.wordCues[0][0].syllables[0].at=.4;
  tr.wordCues[0][1].e=3.35;
  const parsed=parseLyrics(syncedLrc(tr),tr.duration);
  assert.equal(parsed.cues[0].text,'Été, l’été & toi !');
  assert.deepEqual(parsed.wordCues[0].map(w=>[w.t,w.e]),[[1,1.5],[2.5,3.35],[4,5]]);
  assert.ok(Math.abs(parsed.wordCues[0][0].syllables[0].at-.4)<1e-8)
});
const song='[00:01]<00:01>En<00:01.3>core <00:01.9>une <00:02.5>fois<00:03>\n[00:03]<00:03>Le <00:03.5>jour<00:04>\n[00:06]Fin';
test('Repères · un champ vide ne décale rien, une collision conserve chaque mot',()=>{
  const {tr,changeCue}=app(song),before=structuredClone(tr);
  for(const value of ['',NaN,Infinity])changeCue(tr,1,value);
  assert.deepEqual(tr,before);
  changeCue(tr,1,1.75);checkIntervals(tr);
  assert.equal(tr.cues[2].t,6);
  assert.equal(tr.wordCues[0][0].syllables[0].at,before.wordCues[0][0].syllables[0].at);
  assert.equal(tr.wordCues[1][1].t,2.25);
  changeCue(tr,1,-1);checkIntervals(tr);
  changeCue(tr,0,9);checkIntervals(tr);
  changeCue(tr,2,99);checkIntervals(tr)
});
test('Marquage tardif · redistribuer seulement les lignes rattrapées entre deux départs',()=>{
  const {tr,tap}=app(song);
  tap(4);checkIntervals(tr);
  assert.deepEqual(tr.cues.map(c=>c.t),[4,5,6]);
  assert.equal(tr.cues[1].estimated,true);
  tap(5.3);checkIntervals(tr);
  assert.equal(tr.cues[1].estimated,false);
  tap(15);checkIntervals(tr)
});
test('Décalage global · aucune ligne ni mot écrasé aux extrémités',()=>{
  const {tr,shiftCues}=app('[00:00.01]a b\n[00:00.14]c d\n[00:04.89]e f\n[00:04.97]<00:04.97>g <00:04.99>h<00:05>',5);
  for(const d of [-.25,.25,.25]){shiftCues(d);checkIntervals(tr)}
});
test('Contrôle de lecture · lignes rapides, invalides, superposées, silences et accents',()=>{
  const {tr,cueWarning}=app('[00:00]Un instant\n[00:00.3]a\n[00:00.4]\n[00:02]Effacée\n[00:02]Après\n[00:04]Été');
  tr.cues[4].e=4.4;
  const snapshot=structuredClone(tr);
  assert.deepEqual(tr.cues.map((_,i)=>cueWarning(tr,i)),[
    'Lecture rapide · 30 car./s','Moins de 0,18 s','','Ligne sans durée','Fin après le repère suivant',''
  ]);
  assert.deepEqual(tr,snapshot);
  tr.wordCues=[];tr.wordCues[5]=[{t:4,e:4}];
  assert.equal(cueWarning(tr,5),'Mots hors repères')
});
test('Filtre des repères · cibler les lignes signalées et quitter le filtre après correction',()=>{
  const {tr}=app('[00:00]Un instant\n[00:00.30]Encore\n[00:02]Après');
  tr.id='track';
  const create=(tag,cls,textContent)=>({
    tag,cls,textContent,dataset:{},style:{},children:[],
    classList:{add(key){this[key]=true},toggle(key,on){this[key]=on}},
    setAttribute(k,v){this[k]=v},getAttribute(k){return this[k]},
    replaceChildren(){this.children=[]},append(...nodes){this.children.push(...nodes)}
  });
  const nodes={},$=id=>nodes[id]??=create(id),document={createDocumentFragment:create};
  const draw=Function('tr','$','el','document',core+part('function drawCues(','function tapCue(')+`
    let tapIndex=0;
    const project={settings:{}},selected=()=>tr,lyricFxOn=()=>false,iconButton=el,noop=()=>{};
    const fxLines=new WeakMap(),himeSyncHold=new WeakSet(),refreshLyrics=drawCues;
    const rememberLyrics=noop,cancelSync=noop,dirty=noop,previewFrame=noop;
    return drawCues`)(tr,$,create,document);
  draw();
  const review=$('cueReview'),box=$('cueList'),rows=box.children[0].children;
  assert.equal(review.textContent,'1 ligne à vérifier');
  assert.equal(rows[0].classList.flagged,true);assert.ok(!rows[1].classList.flagged);
  assert.equal(rows[0].children[0]['aria-describedby'],'cueIssue0');
  review.onclick();assert.equal(box.classList['flagged-only'],true);
  draw();assert.equal(review['aria-pressed'],'true');
  review.onclick();assert.equal(box.classList['flagged-only'],false);
  const input=box.children[0].children[1].children[0];
  input.valueAsNumber=1;input.onchange();
  assert.equal(review.hidden,true);assert.equal(box.classList['flagged-only'],false)
});
