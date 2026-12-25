'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function part(a,b){
  const i=src.indexOf(a),j=src.indexOf(b,i+1);
  assert.ok(i>=0 && j>i,a+' / '+b);return src.slice(i,j)
}
const core=[
  part('const clamp =','const uid ='),
  part('function smoothStep(','const discLabels ='),
  part('function beatEnvelope(','const blendCanvas ='),
  part('function renderFrame(','function signatureFont('),
  part('function himeBeatMap(','function himePulse('),
  part('const himeGrids=','function himeOverlay('),
  part('function himeLower(','function himePhrase(')
].join('\n');
const api=Function('document',core+`
  let reads=0,playing=false,exporting=false,discSpot;
  const motionExact=true,lyricFxOn=()=>false,routeMotionLayers=()=>{},drawParticles=()=>{};
  const drawScene=(c,cv)=>{c.fillStyle="#fff";c.fillRect(0,0,cv.width,cv.height)};
  const atTime=(t,seq)=>({now:seq.parts[0]});
  const rhythmFor=tr=>{reads++;return tr.rhythm},bassAt=tr=>{reads++;return tr.bass||0};
  const himeHasEdit=tr=>!!tr.cuts,himePlan=tr=>tr.cuts;
  return {cinemaPulse,cinemaEnergy,drawBeatBars,himeBeatMap,renderFrame,
    exportMode(v){playing=!v;exporting=v},reads:()=>reads}
`)({createElement:()=>createCanvas(1,1)});
const settings={barsOn:true,barsSize:8,barsBeat:100,barsSides:'tb',barsSync:'auto',barsColor:'#131126'};
const strong=t=>({t,strong:true,strength:1,energy:.5});
const cut=(t,reason='accent',duration=1)=>({t,duration,reason});
const track={duration:20,rhythm:{map:{beats:[strong(.5),strong(1),strong(3)],bpm:120}}};
test('Bandes cinéma · accents, reprises, coupes, mouvements calés et enveloppe bornée',()=>{
  const map=track.rhythm.map;
  const pulse=t=>api.cinemaPulse(map,null,t);
  assert.equal(pulse(.4),0);assert.ok(pulse(.45)>0&&pulse(.45)<pulse(.5));
  assert.ok(pulse(.5)>pulse(.6));assert.equal(pulse(.85),0);
  assert.equal(pulse(3),1);assert.equal(pulse(3.55),0);
  const cuts=[cut(0),{...cut(1,'paroles',5),syncAt:4.7},cut(6,'reprise'),cut(7,'manuel',.17)];
  assert.equal(api.cinemaPulse(map,cuts,0),0);
  assert.equal(api.cinemaPulse(map,cuts,1),.72);
  assert.equal(api.cinemaPulse(map,cuts,4.7),.76);
  assert.equal(api.cinemaPulse(map,cuts,6),1);
  assert.ok(api.cinemaPulse(map,cuts,7)<.3);
  assert.equal(api.cinemaEnergy({...track,cuts},4.7,'strong'),0);
  assert.equal(api.cinemaEnergy({...track,cuts},4.7,'auto'),.76);
  assert.equal(api.cinemaEnergy({...track,cutShift:200},.5,'auto'),0);
  assert.equal(api.cinemaEnergy({...track,cutShift:200},.7,'auto'),pulse(.5));
  for(let i=0;i<800;i++){const y=api.cinemaPulse(map,cuts,i/100);assert.ok(y>=0&&y<=1)}
});
test('Bandes cinéma · grille mesurée sur des percussions à 120 BPM séparées par un silence',()=>{
  const sampleRate=12000,length=24*sampleRate,pcm=new Float32Array(length);
  for(let i=0;i<48;i++){
    if(i>=32 && i<40)continue;
    for(let k=0;k<800;k++)pcm[i*6000+k]=(i%4?.4:1)*Math.cos(2*Math.PI*99*k/sampleRate)*Math.exp(-k/200)
  }
  const map=api.himeBeatMap({sampleRate,length,numberOfChannels:1,getChannelData:()=>pcm});
  assert.equal(map.bpm,120);
  assert.equal(api.cinemaPulse(map,null,18.5),0);
  assert.ok(api.cinemaPulse(map,null,20)>.95);
  assert.ok(api.cinemaPulse(map,null,4)>api.cinemaPulse(map,null,4.5))
});
let createCanvas;
try{({createCanvas}=require('@napi-rs/canvas'))}catch{}
const pixels=(s,t,tr=track,width=360,height=640,transition)=>{
  const cv=createCanvas(width,height),c=cv.getContext('2d');
  api.drawBeatBars(c,cv,tr,t,{...settings,...s},transition);
  const p=c.getImageData(0,0,width,height).data;
  return {bytes:Buffer.from(p),alpha:(x,y)=>p[4*(y*width+x)+3]}
};
test('Bandes cinéma · bords horizontaux, verticaux et cadre ondulé, silence, épaisseur nulle et mode doux',{skip:!createCanvas},()=>{
  for(const [w,h] of [[640,360],[360,640],[320,320]])for(const barsSides of ['tb','lr','all']){
    const s={barsWave:true,barsSides};
    const a=pixels(s,3,track,w,h),b=pixels(s,3.16,track,w,h),quiet=pixels(s,2,track,w,h);
    assert.ok(!a.bytes.equals(b.bytes));
    assert.equal(a.alpha(w/2,h/2),0);
    assert.equal(a.alpha(w/2,1),barsSides==='lr'?0:255);
    assert.equal(a.alpha(w/2,h-2),barsSides==='lr'?0:255);
    assert.equal(a.alpha(1,h/2),barsSides==='tb'?0:255);
    assert.equal(a.alpha(w-2,h/2),barsSides==='tb'?0:255);
    assert.ok(quiet.bytes.equals(pixels(s,2.1,track,w,h).bytes));
    const area=result=>result.bytes.reduce((sum,v,i)=>sum+(i%4===3?v:0),0);
    const reduced=area(pixels({...s,calmCuts:true},3,track,w,h));
    assert.ok(area(quiet)<reduced && reduced<area(a))
  }
  const start=api.reads(),fixed={barsWave:true,barsBeat:0};
  assert.ok(pixels(fixed,2).bytes.equals(pixels(fixed,3).bytes));
  assert.equal(api.reads(),start);
  assert.ok(!pixels({...fixed,barsSize:0},2).bytes.some(Boolean));
  assert.ok(!pixels({barsOn:false},1).bytes.some(Boolean))
});
test('Bandes cinéma · un fondu conserve la réaction du titre sortant et les anciens réglages sur les basses',{skip:!createCanvas},()=>{
  const transition={now:{start:3},prev:{start:0,track},blend:0};
  const old=pixels({},3).bytes,next=pixels({},0).bytes;
  assert.ok(!old.equals(next));
  assert.ok(pixels({},0,track,360,640,transition).bytes.equals(old));
  assert.ok(pixels({},0,track,360,640,{...transition,blend:1}).bytes.equals(next));
  const bass=pixels({barsBeat:50,barsSync:'bass'},2,{bass:1},600,400);
  assert.equal(bass.alpha(125,24),255);assert.equal(bass.alpha(125,25),0)
});
test('Bandes cinéma · opacité et fondu suivent les quatre côtés, sans assombrir les coins deux fois',{skip:!createCanvas},()=>{
  const width=640,height=400;
  for(const barsWave of [false,true])for(const barsSides of ['lr','tb','all']){
    const config={barsWave,barsSides,barsOpacity:60,barsBeat:0,barsSize:40};
    const draw=patch=>pixels({...config,...patch},0,track,width,height);
    const crisp=draw({}),soft=draw({barsFade:100}),tip=draw({barsFade:100,barsFadeOpacity:50});
    assert.ok(draw({barsFade:100,barsFadeOpacity:100}).bytes.equals(crisp.bytes));
    assert.ok(!draw({barsFade:75,barsOpacity:0}).bytes.some(Boolean));
    if(barsSides==='all')assert.ok(Math.abs(soft.alpha(1,1)-153)<=1);
    for(const vertical of [true,false]){
      if(vertical?barsSides==='tb':barsSides==='lr')continue;
      const length=vertical?height:width,across=vertical?width:height;
      const depths=[];
      for(let x=Math.round(length*.3);x<length*.7;x+=14){
        const val=(img,y)=>vertical?img.alpha(y,x):img.alpha(x,y);
        const mirror=y=>vertical?soft.alpha(across-1-y,length-1-x):soft.alpha(length-1-x,across-1-y);
        let depth=0;while(depth<across/2 && val(crisp,depth)>75)depth++;
        depths.push(depth);
        assert.ok(Math.abs(val(soft,0)-153)<=2);
        assert.ok(val(soft,depth-3)<=5);
        assert.ok(Math.abs(val(tip,depth-3)-77)<=4);
        const halfway=Math.floor(depth/2);
        assert.ok(Math.abs(val(soft,halfway)-77)<=5);
        assert.ok(Math.abs(val(soft,halfway)-mirror(halfway))<=3);
        for(let y=1;y<depth;y++)assert.ok(val(soft,y)<=val(soft,y-1)+1);
      }
      assert.equal(new Set(depths).size>1,barsWave);
    }
  }
});
test('Bandes cinéma · le fondu suit le mouvement et respecte la couleur, le cache et le rendu exporté',{skip:!createCanvas},()=>{
  const cv=createCanvas(540,960),seq={parts:[{track,start:0}]};
  const render=(t,offline,config)=>{
    api.exportMode(offline);
    api.renderFrame(cv,t,seq,{...settings,barsWave:true,barsOpacity:60,barsFade:85,barsSize:20,...config});
    return Buffer.from(cv.getContext('2d').getImageData(0,0,540,960).data)
  };
  const pulse=render(3,false);
  assert.ok(!pulse.equals(render(3.1,false)));
  assert.ok(!pulse.equals(render(3,false,{barsColor:'#6677ff'})));
  assert.ok(!pulse.equals(render(3,false,{barsFadeOpacity:65})));
  assert.ok(!pulse.equals(render(3,false,{barsFade:20})));
  assert.ok(pulse.equals(render(3,true)));
  assert.ok(render(.2,false).equals(render(.3,true)));
});
test('Bandes cinéma · rendu à l’identique après déplacement du curseur et pendant l’export',{skip:!createCanvas},()=>{
  const cv=createCanvas(540,960),seq={parts:[{track,start:0}]};
  const draw=(t,wave,offline)=>{
    api.exportMode(offline);api.renderFrame(cv,t,seq,{...settings,barsWave:wave});
    return Buffer.from(cv.getContext('2d').getImageData(0,0,540,960).data)
  };
  const still=draw(3,true,false),straight=draw(3,false,false);
  assert.ok(!still.equals(straight));
  draw(17.2,true,false);
  assert.ok(still.equals(draw(3,true,true)));
  assert.ok(straight.equals(draw(3,false,true)));
  const depths=new Set();
  for(let x=0;x<540;x+=5){
    let y=0;while(y<960 && still[(y*540+x)*4]<200)y++;
    depths.add(y)
  }
  assert.ok(depths.size>15);
});
test('Bandes cinéma · sélection directe, rappel dans Mes styles et migration des anciens projets',()=>{
  const nodes={},$=id=>nodes[id]??={};
  for(const id of ['barsOff','barsOn','barsWave','barsSync','barsOpacity','barsFade','barsFadeOpacity']){
    assert.equal(html.split('id="'+id+'"').length,2)
  }
  for(const id of ['barsOpacity','barsFade','barsFadeOpacity']){
    Object.assign($(id),{type:'range',min:0,max:100})
  }
  $('barsSync').type='select-one';
  $('barsSync').options=['auto','strong','bass'].map(value=>({value}));
  const ui=Function('$',[
    part('const clamp =','const uid ='),
    'const project={settings:{barsBeat:50,barsSync:"auto"}},dirty=()=>{},previewFrame=()=>{};',
    part('for(const id of ["barsOff","barsOn","barsWave"])','for (const id of montageInputs)'),
    'function updateSettings(){const s=project.settings;',
    part('$(!s.barsOn?"barsOff"', '$("barsSizeValue").value'),
    '}',
    part('function himePersonalStyle(','function himePersonalBindings('),
    'function restore(p){const s={barsSync:"auto",...p.settings};',
    part('s.barsOn = !!s.barsOn;', 'if (!["sleeve","fade","cut"]'),
    'return s}',
    'return {project,restore,style:himePersonalStyle}'
  ].join('\n'))($);
  const choose=id=>{$(id).checked=true;$(id).onchange()};
  choose('barsWave');
  assert.equal($('barsControls').hidden,false);
  assert.deepEqual(ui.style(ui.project.settings).patch,{barsOn:true,barsWave:true,barsSync:'auto'});
  choose('barsOn');assert.equal(ui.project.settings.barsWave,false);
  choose('barsOff');assert.equal($('barsControls').hidden,true);
  assert.equal(ui.restore({settings:{barsOn:true}}).barsSync,'bass');
  assert.equal(ui.restore({settings:{barsOn:false}}).barsSync,'auto');
  assert.equal(ui.restore({settings:{barsOn:true,barsSync:'invalid'}}).barsSync,'auto');
  const old=ui.restore({settings:{barsOn:true}});
  assert.deepEqual([old.barsOpacity,old.barsFade,old.barsFadeOpacity],[100,0,0]);
  const saved={barsOpacity:41,barsFade:60,barsFadeOpacity:13};
  assert.deepEqual(ui.style(saved).patch,saved);
  const bad=ui.restore({settings:{barsOpacity:-20,barsFade:200,barsFadeOpacity:'NaN'}});
  assert.deepEqual([bad.barsOpacity,bad.barsFade,bad.barsFadeOpacity],[0,100,0]);
  assert.ok(!part('const himeQuickChanges=','const himeLookData=').includes('barsOn:false'));
  assert.ok(part('const montageInputs =','for(const id of ["barsOff"').includes('"barsSync"'))
});
