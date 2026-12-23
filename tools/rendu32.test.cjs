'use strict';
// Exercise real Canvas text, including clipping, alpha and transforms on the
// template cards. The translation service itself isn't needed for rendering.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require('@napi-rs/canvas');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0 && b>a,first);return src.slice(a,b)
}
const context=vm.createContext({
  crypto:require('node:crypto').webcrypto, URL,URLSearchParams,Blob,performance,console,
  Path2D,DOMMatrix,ImageData,HTMLCanvasElement:CanvasElement,OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement:()=>createCanvas(300,150)},
  location:{search:''},navigator:{},window:{},defaultArt:createCanvas(8,8)
});
const api=vm.runInContext([
  part('const $ =','function el('),
  part('const themes =','const artURL'),
  part('function getImage(id)','function makeWavDemo('),
  part('const particleSprites','if (window.ResizeObserver)'),
  part('const studioLayouts','let galleryKey'),
  part('function sungTokens','function lyricLanguage'),
  part('const himeFiller =','function himeMoveWords('),
  part('// EXPRESS-BEGIN','// EXPRESS-END').replace(/^himeBindDetection\(\);?$/gm,''),
  '({defaults,project,drawScene,trackRecord,studioLayouts,lyricFxModes,drawLyricFx,himeCaptionLines})'
].join('\n;\n'),context);
function sample(text='Le matin',first='Morning',second='Mañana'){
  return Object.assign(api.trackRecord({name:'Voyage.wav'},8),{
    duration:8,cues:[{text,t:0,e:4},{text:'',t:4,e:8}],
    translation:{source:[text],lines:[first]},translation2:{source:[text],lines:[second]}
  })
}
const formats=[[288,512],[512,288]],surfaces=new Map();
function frame(tr,t,mode,opts={},w=288,h=512){
  const key=w+'x'+h;
  if(!surfaces.has(key))surfaces.set(key,createCanvas(w,h));
  const cv=surfaces.get(key),c=cv.getContext('2d'),out=[],drawing=c.fillText;
  const s={...api.defaults,filmTitles:false,templateInk:'#fffdf8',templateAccent:'#ffe28c',
    layout:'caption-film',lyricMotion:mode,lyricsOn:true,karaokeOn:false,...opts};
  api.project.tracks=[tr];api.project.settings=s;
  c.clearRect(0,0,w,h);
  c.fillText=function(text,x,y,...args){
    const m=c.getTransform(),px=Number(c.font.match(/([.\d]+)px/)?.[1]);
    out.push({text,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,alpha:c.globalAlpha,size:px*m.d,dir:c.direction});
    return drawing.call(c,text,x,y,...args)
  };
  try{
    if(api.lyricFxModes.includes(mode))api.drawLyricFx(c,cv,tr,t,s,.8);
    else api.drawScene(c,cv,tr,t,s,false,1)
  }finally{c.fillText=drawing}
  assert.equal(c.globalAlpha,1);
  return {cv,out,get:key=>out.find(r=>r.text===key)}
}
function checkPair(out,label){
  const first=out.filter(r=>r.text==='Morning'),second=out.filter(r=>r.text==='Mañana');
  assert.equal(first.length,1,label);assert.equal(second.length,1,label);
  const a=first[0],b=second[0];
  assert.ok(b.y-a.y>a.size*1.1,label+' '+JSON.stringify([a,b]));
  assert.ok(a.alpha>b.alpha&&b.alpha>.5,label);
  return [a,b]
}
test('Deux traductions dans les dix modèles, en fixe, en fondu et en défilement',()=>{
  const tr=sample();
  for(const [w,h] of formats)for(const [layout] of api.studioLayouts)for(const mode of ['still','fade','scroll']){
    const label=[w,layout,mode].join(' ');
    const {get,out}=frame(tr,1.8,mode,{layout},w,h);
    const [a,b]=checkPair(out,label);
    assert.ok(get('Le matin')?.y<a.y&&b.y<h&&a.x>0&&a.x<w,label+' '+JSON.stringify(out))
  }
});
test('Les deux traductions restent distinctes dans les 22 effets, même à 170 % et avec des marges élargies',()=>{
  const tr=sample('La lumière du phare éclaire les bateaux sur la mer au loin');
  for(const [w,h] of formats)for(const mode of api.lyricFxModes)for(const fxPlace of ['high','center','low']){
    const label=[w,mode,fxPlace].join(' ');
    const {cv,out}=frame(tr,1.7,mode,{fxPlace,fxSize:170,subRight:24,subBottom:35},w,h);
    const [a,b]=checkPair(out,label);
    assert.ok(a.y-a.size*.45>=h*.1-1&&b.y+b.size*.45<=h*.65+1,label+' '+JSON.stringify([a,b]));
    const pixels=cv.data();
    let beyond=0;
    for(let i=3;i<pixels.length;i+=4){
      if(pixels[i]<28)continue;
      const x=(i-3)/4%w,y=Math.floor(i/4/w);
      if(x<w*.06-1 || x>w*.76+1 || y<h*.1-1 || y>h*.65+1)beyond++
    }
    assert.equal(beyond,0,label)
  }
});
test('Blanc volontaire, doublons, direction de lecture et coupure du chant',()=>{
  const tr=sample('Lumière','  LUMIÈRE ','نور');
  const lines=()=>Array.from(api.himeCaptionLines(tr,0));
  assert.deepEqual(lines(),['نور']);
  tr.translation.lines[0]='Light';
  tr.translation2.lines[0]='LIGHT';
  assert.deepEqual(lines(),['Light']);
  tr.translation2.lines[0]='نور';
  for(const mode of ['fade','still','scroll',...api.lyricFxModes]){
    const {get}=frame(tr,1,mode);
    assert.equal(get('Light').dir,'ltr',mode);assert.equal(get('نور').dir,'rtl',mode);
    const silent=frame(tr,5,mode);assert.ok(!silent.get('Light')&&!silent.get('نور'),mode)
  }
  tr.translation.lines[0]='';assert.deepEqual(lines(),['نور']);
  tr.translationsHidden=true;assert.deepEqual(lines(),[]);
  tr.translationsHidden=false;assert.deepEqual(lines(),['نور']);
  tr.cues[0].text='Reprise';assert.deepEqual(lines(),[])
});
test('Une phrase traduite très longue se lit par pages et reste identique après un saut de lecture',()=>{
  const text='The winter sunlight reaches the harbour and the waves are turning gold as the fishing boats come home one by one in the morning';
  const tr=sample('Aube',text,'Mañana');
  const before=JSON.stringify(tr);
  const at=t=>frame(tr,t,'poster',{fxSize:170}).out.filter(r=>text.includes(r.text));
  const first=at(.05),last=at(3.95);
  assert.ok(first.some(r=>r.text.startsWith('The winter')));
  assert.ok(last.some(r=>r.text.endsWith('morning')));
  assert.deepEqual(at(.05),first);
  assert.equal(JSON.stringify(tr),before)
});
test('La dernière page traduite finit avec la voix mesurée avant une longue pause',()=>{
  const text='The sunlight reaches the harbour while the boats are leaving and the sky is slowly turning a deep shade of crimson';
  const tr=sample('Soleil',text,'');
  tr.cueKind='recognized';tr.cues=[{text:'Soleil',t:0}];tr.duration=21;
  tr.wordCues=[[{text:'Soleil',t:0,e:3}]];
  for(const mode of ['still','scroll','poster']){
    const opts={fxSize:160,textSize:150};
    const last=frame(tr,2.95,mode,opts);
    assert.ok(last.out.some(r=>r.text.endsWith('crimson')),mode+' '+JSON.stringify(last.out));
    const silent=frame(tr,4,mode,opts);
    assert.equal(silent.out.length,0,mode)
  }
});
