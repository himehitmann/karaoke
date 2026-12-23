'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas}=require('@napi-rs/canvas');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const code=read('tracking.js')+'\n'+read('staging.js')+'\nHimeStage';
const stage=vm.runInNewContext(code);
function pathOf(n){
  return Array.from({length:n},(_,i)=>({t:i/10,x:.2+i/(4*n),y:.5,confidence:1,...(i===7||i===13?{fixed:true}:{})}))
}
const mark={source:'clip',start:0,end:2,cue:0,offset:-10,across:3,path:pathOf(21)};
test('Corriger une trajectoire uniquement entre les points manuels et la relire dans un projet',()=>{
  const [m]=stage.clean([mark]),before=JSON.stringify(m),updated=stage.correct(m,1.03,.86,.27);
  assert.equal(JSON.stringify(m),before);
  assert.equal(updated.path.length,22);
  for(const p of m.path){
    const same=updated.path.find(q=>q.t===p.t);
    if(p.t<=.7||p.t>=1.3)assert.deepEqual(same,p);
    else assert.ok(same.x>p.x&&same.y<p.y)
  }
  assert.deepEqual(stage.clean(JSON.parse(JSON.stringify([updated])))[0],updated);
  const fixed=stage.correct(updated,1.03,.81,.21);
  assert.equal(fixed.path.length,22);assert.equal(fixed.path.find(p=>p.t===1.03).x,.81);
  assert.equal(fixed.path.filter(p=>p.fixed).length,3);
  assert.equal(stage.correct(m,m.end,.5,.5),null);
  assert.equal(stage.correct(m,1,.5,Infinity),null);
  assert.equal(stage.correct({...m,source:''},1,.5,.5),null)
});
test('Un suivi plein conserve ses extrémités, ses repères manuels et sa limite de 160 positions',()=>{
  const m={...mark,path:pathOf(160),end:16};
  const next=stage.correct(m,1.01,.5,.4);
  assert.equal(next.path.length,160);
  assert.deepEqual(next.path[0],m.path[0]);assert.deepEqual(next.path.at(-1),m.path.at(-1));
  assert.equal(next.path.filter(p=>p.fixed).length,3);
  assert.equal(stage.correct({...m,path:m.path.map(p=>({...p,fixed:true}))},1.01,.5,.4),null);
  const [legacy]=stage.clean([{...mark,across:undefined}]);
  assert.equal(legacy.across,0);assert.equal(stage.clean([{...mark,across:81}])[0].across,60)
});

function studio(){
  const nodes={},$=id=>nodes[id]??={value:'',classList:{toggle(){}},dataset:{},
    setAttribute(k,v){this[k]=v},addEventListener(k,f){this[k]=f},replaceChildren(...args){this.options=args}};
  const tr={sceneMarks:[],cues:[{t:0,e:2,text:'A'},{t:2,e:3,text:''},{t:3,e:5,text:'B'}]},part={track:tr,start:0};
  const settings={lyricsOn:true,subjectBehind:true,sceneInk:'solid',subjectAmount:100};
  const canvas=nodes.previewCanvas=createCanvas(160,90);
  canvas.addEventListener=function(k,fn){this[k]=fn};
  canvas.getBoundingClientRect=()=>({left:0,top:0,width:160,height:90});
  $('sceneLyrics').open=true;
  const ctx={document:{addEventListener(){},createElement:()=>createCanvas(2,2)},Option:class{},$,
    selected:()=>tr,project:{settings},stopPlay(){ctx.playing=false},playing:false,exporting:false,position:.15,
    atTime:()=>({now:part}),lineup:{parts:[part]},localCursor:()=>ctx.position,seekTo:t=>ctx.position=t,
    wordRowEnd:(tr,i)=>tr.cues[i].e,cueIndex:(cues,t)=>cues.findLastIndex(c=>c.t<=t),
    himeHasEdit:()=>false,himeSource:()=>({id:'clip'}),timeLabel:String,
    dirty(){},previewFrame(){},updateSettings(){ui.refresh()},AbortController,
    HimeFollow:{analyse:async(tr,t,start,end,x,y)=>[{t,x,y,confidence:1},{t:end,x:x+.05,y,confidence:1}]},
    HimeForeground:{mask:(img,anchor)=>{ctx.focus=anchor;return {data:new Uint8Array(img.width*img.height).fill(255)}}},
    lyricFxOn:()=>true,drawLyricFx:(g,cv)=>{g.fillStyle='white';g.fillRect(0,0,cv.width,cv.height)}};
  const ui=vm.runInNewContext(code,ctx);
  ui.bind();ui.refresh();
  const pick=(clientX,clientY)=>canvas.click({button:0,clientX,clientY,preventDefault(){},stopPropagation(){}});
  return {ui,ctx,tr,$,pick,settings,canvas}
}
test('Deux phrases séparées par un silence, sélection automatique et décalage sur la seule phrase visible',async()=>{
  const {ui,ctx,tr,$,pick,canvas}=studio();
  assert.equal(ui.phrase(tr,-.5),0);assert.equal(ui.phrase(tr,2.4),2);
  assert.equal(ui.phrase(tr,6),2);assert.equal(ui.phrase({cues:[]},2),-1);
  $('stagePlace').onclick();await pick(40,45);
  $('stageNext').onclick();assert.equal($('stageLine').textContent,'B');
  $('stagePlace').onclick();await pick(80,45);
  assert.equal(tr.sceneMarks.length,2);
  $('stageAcross').value='14';$('stageAcross').oninput();$('stageAcross').onchange();
  assert.equal(tr.sceneMarks[0].across,0);assert.equal(tr.sceneMarks[1].across,14);
  ctx.position=.75;ui.guide(canvas,ctx.position);
  assert.equal($('stageMarks').value,'0');
  $('stageOffset').value='-5';$('stageOffset').oninput();
  $('stageOffset').value='-7';$('stageOffset').oninput();$('stageOffset').onchange();
  assert.equal(tr.sceneMarks[0].offset,-7);assert.equal(tr.sceneMarks[1].offset,0);
  $('stageRevert').onclick();assert.equal(tr.sceneMarks[0].offset,0);
  $('stageNext').onclick();$('stageClear').onclick();
  assert.equal(tr.sceneMarks.length,1);assert.equal(tr.sceneMarks[0].cue,0);
  $('stageRevert').onclick();assert.equal(tr.sceneMarks.length,2);assert.equal(tr.sceneMarks[1].across,14);
  $('stagePrev').onclick();assert.equal($('stageLine').textContent,'A')
});
test('Choisir, corriger à la centiseconde, annuler puis interrompre la sélection',async()=>{
  const {ui,tr,ctx,$,pick}=studio();
  $('stagePick').onclick();assert.ok(ui.hideInk());await pick(40,45);
  assert.equal(ui.hideInk(),false);assert.equal($('stageConfidence').textContent,'Point manuel');
  $('stageTime').value='85';$('stageTime').oninput();
  assert.equal(ctx.position,.85);
  $('stageFix').onclick();assert.ok(ui.hideInk());await pick(80,45);
  assert.equal(tr.sceneMarks[0].path[1].x,.5);assert.equal(tr.sceneMarks[0].path[1].fixed,true);
  assert.equal(tr.sceneMarks[0].path[0].x,.25);
  $('stageRevert').onclick();assert.equal(tr.sceneMarks[0].path.length,2);
  $('stageFix').onclick();$('stageUndo').onclick();await pick(64,36);
  assert.equal(ui.hideInk(),false);assert.equal(tr.sceneMarks[0].path.length,2);
  $('stagePick').onclick();ctx.position=1.5;await pick(32,45);
  assert.equal(ui.hideInk(),false);assert.equal(tr.sceneMarks[0].path[0].x,.25)
});
test('Annuler le premier placement restitue aussi la visibilité initiale des paroles',async()=>{
  const {tr,settings,$,pick}=studio();settings.lyricsOn=false;
  $('stagePlace').onclick();await pick(80,45);
  assert.equal(settings.lyricsOn,true);
  $('stageRevert').onclick();assert.equal(settings.lyricsOn,false);assert.equal(tr.sceneMarks.length,0)
});
test('Le masque progressif agit sur les pixels et le guide turquoise reste hors de l’export',()=>{
  const {ui,ctx,tr,$,settings,canvas}=studio(),g=canvas.getContext('2d');
  function frame(amount,source=''){
    g.fillStyle='black';g.fillRect(0,0,160,90);
    ui.paint(g,canvas,tr,.15,{...settings,subjectAmount:amount},{mark:{offset:0,source},anchor:{x:.5,y:.5,confidence:1}},0);
    ui.guide(canvas,.15);
    return [...g.getImageData(80,45,1,1).data]
  }
  assert.equal(frame(0)[0],255);assert.ok(Math.abs(frame(50)[0]-127.5)<2);
  assert.equal(frame(100)[0],0);assert.equal(ctx.focus,null);
  $('stageMask').onclick();assert.ok(frame(0)[0]<255);const color=frame(100,'clip');
  assert.equal(ctx.focus.x,.5);assert.ok(color[1]>color[0]);
  ctx.exporting=true;assert.deepEqual(frame(100),[0,0,0,255]);
  ctx.exporting=false;ctx.playing=true;assert.deepEqual(frame(100),[0,0,0,255]);
  assert.equal($('stageMask')['aria-pressed'],'false')
});
