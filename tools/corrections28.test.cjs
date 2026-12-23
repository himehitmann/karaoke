'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+a.length);
  assert.ok(i>=0 && j>i,a+' / '+b);
  return src.slice(i,j)
}
const lib=[
  part('const clamp = (v,','const uid ='),
  part('const karaokeWord =','function karaokeTimes('),
  part('const himeOffers =','function offerLyrics('),
  part('function changeCue(','function drawCues('),
  part('function tapCue(','window.addEventListener("online"'),
  part('function himeMoveWords(','\n}')+'\n}',
  part('function wordRowEnd(','function syncedLrc('),
  part('function bindWordEditor()', 'const motionNames='),
  part('$("himeUndoText").onclick=', '$("himeDetect").onclick')
].join('\n');
function editor(size=6){
  const tr={id:'track',duration:size*2,cueKind:'timed',
    cues:Array.from({length:size},(_,i)=>({t:i*2,e:i*2+2,text:'Reste ici'})),
    wordCues:Array.from({length:size},(_,i)=>[
      {t:i*2,e:i*2+1,text:'Reste',syllables:[{at:.4,chars:3}]},
      {t:i*2+1,e:i*2+2,text:'ici'}])};
  const nodes={},$=id=>nodes[id]??={focus(){}};
  return Function('tr','$',`
    let tapIndex=0,now=0,wordView=null;
    const playing=true,exporting=false,selected=()=>tr,localCursor=()=>now,outputDelay=()=>0,lineup={speed:1};
    const fxLines=new WeakMap(),himeDetection=new WeakMap(),himeMessages=new WeakMap();
    const noop=()=>{},refreshLyrics=noop,previewFrame=noop,dirty=noop,drawMediaList=noop,drawSequence=noop;
    const cancelSync=noop,himeDetectionUI=noop,chooseWord=noop;
    ${lib}
    bindWordEditor();
    return {tr,tap:t=>{now=t;tapCue()},next:()=>tapIndex,change:(i,t)=>changeCue(tr,i,t),shiftCues,
      hold:()=>himeSyncHold.add(tr),held:()=>himeSyncHold.has(tr),undo:$('himeUndoText').onclick,
      word(i,k,t,here=false){
        wordView={tr,i,k,row:wordRow(tr,i)};now=t;
        if(here)$('wordNow').onclick();else $('wordTime').onchange({target:{valueAsNumber:t}})
      },
      history:()=>himePrevious.get(tr),snapshot:()=>lyricSnapshot(tr)
    }`)(tr,$)
}
test('Marquage à l’écoute · annuler puis reprendre sur la bonne phrase après plusieurs lignes dépassées',()=>{
  const a=editor(),initial=a.snapshot();
  a.tap(.32);a.tap(2.15);
  const before=a.snapshot();
  a.tap(8.7);
  assert.equal(a.next(),3);assert.equal(a.tr.cues[3].estimated,true);
  a.undo();assert.equal(a.next(),2);assert.deepEqual(a.snapshot(),before);
  a.tap(4.128);assert.equal(a.tr.cues[2].t,4.128);
  assert.equal(a.tr.cues[0].t,.32);
  a.undo();a.undo();a.undo();
  assert.equal(a.next(),0);assert.deepEqual(a.snapshot(),initial);
  assert.equal(a.history(),undefined)
});
test('Mot, ligne, décalage · annuler chaque geste, y compris les syllabes de la voisine raccourcie',()=>{
  const a=editor();a.hold();
  const original=a.snapshot();
  a.word(0,1,1.321);
  assert.equal(a.tr.wordCues[0][1].manual,true);
  const first=a.snapshot();
  a.change(1,.79);
  assert.equal(a.tr.wordCues[0][1].e,.79);
  const second=a.snapshot();
  a.shiftCues(.25);
  a.undo();assert.deepEqual(a.snapshot(),second);
  a.undo();assert.deepEqual(a.snapshot(),first);
  a.undo();assert.deepEqual(a.snapshot(),original);assert.equal(a.held(),true)
});
test('Ici · confirmer un départ estimé au curseur sans déplacement, puis retirer le premier repère manuel',()=>{
  const a=editor();delete a.tr.wordCues;
  a.word(2,1,5,true);
  const [left,right]=a.tr.wordCues[2];
  assert.equal(right.t,5);assert.equal(right.manual,true);assert.equal(right.estimated,false);
  assert.equal(left.estimated,true);
  a.word(2,1,5,true);
  a.undo();
  assert.equal(a.tr.wordCues,undefined);assert.equal(a.history(),undefined)
});
test('Long morceau · une correction de mot ne copie pas les autres repères, historique limité',()=>{
  const a=editor(2000);
  let reads=0;
  Object.defineProperty(a.tr.cues[0],'text',{enumerable:true,get(){reads++;return 'Reste ici'}});
  for(let i=1;i<=35;i++)a.word(1999,1,3999+i*.01);
  assert.equal(reads,0);
  for(let i=0;i<32;i++)a.undo();
  assert.equal(a.tr.wordCues[1999][1].t,3999.03);
  assert.equal(a.history(),undefined);
  a.undo();assert.equal(a.tr.wordCues[1999][1].t,3999.03)
});
test('Annulation · les repères remplacés par une autre version ne sont jamais écrasés',()=>{
  const a=editor();
  a.word(0,1,1.35);
  a.tr.cues=[{t:.1,text:'Nouvelle version'}];delete a.tr.wordCues;
  const after=a.snapshot();
  a.undo();assert.deepEqual(a.snapshot(),after);assert.equal(a.history(),undefined)
});
