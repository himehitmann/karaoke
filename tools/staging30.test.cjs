'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require('@napi-rs/canvas');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const src=read('studio.js');
function part(first,last){
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0 && b>a,first);return src.slice(a,b)
}
const context=vm.createContext({
  crypto:require('node:crypto').webcrypto, URL,URLSearchParams,Blob,performance,console,
  Path2D,DOMMatrix,ImageData,HTMLCanvasElement:CanvasElement,OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement:()=>createCanvas(8,8)},
  location:{search:''},navigator:{},window:{},defaultArt:createCanvas(8,8)
});
const api=vm.runInContext([
  read('tracking.js'),read('foreground.js'),read('staging.js'),
  part('const $ =','function el('),
  part('const themes =','const artURL'),
  part('function getImage(id)','function makeWavDemo('),
  part('const particleSprites','if (window.ResizeObserver)'),
  part('const studioLayouts','let galleryKey'),
  part('function sungTokens','function lyricLanguage'),
  part('const himeFiller =','function himeMoveWords('),
  part('function wordRowEnd(','function wordRow('),
  part('// EXPRESS-BEGIN','// EXPRESS-END').replace(/^himeBindDetection\(\);?$/gm,''),
  '({defaults,project,trackRecord,stage:HimeStage,source:id=>{himeHasEdit=()=>true;himeSource=()=>({id});himePlan=()=>[{t:0,duration:1.75,indexInClip:.5}]}})'
].join('\n;\n'),context);
const track=()=>Object.assign(api.trackRecord({name:'Voyage.wav'},15),{
  duration:15,cues:[{text:'Le temps des rêves',t:0,e:2},{text:'La vie',t:2,e:15}]
});
const s={...api.defaults,lyricsOn:true,lyricMotion:'poster',fxPlace:'center',subjectBehind:true};
const mark={cue:0,start:0,end:2,offset:0,path:[{t:0,x:.3,y:.5},{t:2,x:.7,y:.5}]};
const {stage}=api;
test('Coordonnées du clic en aperçu horizontal et vertical, sans les bandes vides',()=>{
  const rect={left:10,top:15,width:1000,height:500};
  assert.equal(stage.point(rect,360,640,20,20),null);
  const a=stage.point(rect,360,640,510,265);assert.equal(a.x,.5);assert.equal(a.y,.5);
  assert.equal(stage.point(rect,1920,1080,1100,10),null);
  assert.equal(stage.point(rect,1920,1080,510,140).y,.25)
});
test('Un placement sauvegardé ne déborde pas sur la phrase suivante ou une phrase recalée',()=>{
  const tr=track(),opts={...s,subjectBehind:false};tr.sceneMarks=stage.clean([null,{},mark,{...mark,path:[{t:0,x:2,y:0}]}]);
  assert.equal(tr.sceneMarks.length,1);assert.equal(stage.at(tr,1,opts).anchor.x,.5);
  assert.equal(stage.at(tr,2,opts),null);
  assert.equal(stage.range(tr,7,true).end-stage.range(tr,7,true).start,10);
  tr.cues[0].t=.3;assert.equal(stage.at(tr,1,opts),null);
  assert.equal(stage.at(tr,1,{...s,lyricsOn:false}),null)
});
test('Composition réelle · le sujet masque le texte, une reprise au même temps donne les mêmes pixels',()=>{
  const tr=track();
  function frame(mode,t,behind,ink='solid'){
    const c=createCanvas(640,360),g=c.getContext('2d'),opts={...s,sceneInk:ink,lyricMotion:mode,subjectBehind:behind};
    g.fillStyle='#182a55';g.fillRect(0,0,640,360);
    g.fillStyle='#bb523d';g.beginPath();g.ellipse(320,130,68,99,0,0,Math.PI*2);g.fill();
    g.fillRect(226,205,188,155);
    const original=c.toBuffer('image/png');
    stage.paint(g,c,tr,t,opts,stage.at(tr,t,opts)||{},.8);
    const out=c.toBuffer('image/png');assert.ok(!out.equals(original),mode);
    return out
  }
  for(const mode of ['duet','halftone','medallion','caustic','quill','salvo','whisper','match','stack','poster','scroll','still','fade']){
    const first=frame(mode,.8,false);
    assert.ok(!first.equals(frame(mode,.8,false,'glass')),mode);
    frame(mode,1.3,false,'trail');
    assert.ok(first.equals(frame(mode,.8,false)),mode)
  }
  const front=frame('poster',.8,false),behind=frame('poster',.8,true);
  assert.ok(!front.equals(behind));
  assert.ok(behind.equals(frame('poster',.8,true)));
  tr.sceneMarks=stage.clean([mark]);
  assert.ok(!front.equals(frame('poster',.8,false)))
});
test('Suivi borné au plan, invalidé quand sa source change',()=>{
  const tr=track(),opts={...s,subjectBehind:false};
  api.source('A');
  const scope=stage.range(tr,.9,true);assert.equal(scope.end,1.75);
  tr.sceneMarks=stage.clean([{...scope,path:[{t:.9,x:.4,y:.4}]}]);
  assert.ok(stage.at(tr,1,opts));assert.equal(stage.at(tr,1.75,opts),null);
  api.source('B');assert.equal(stage.at(tr,1,opts),null)
});
