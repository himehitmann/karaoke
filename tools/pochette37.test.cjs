'use strict';
// Exercise actual templates and final composition, including the frame that
// contains both sides of a transition. No screenshots or model files needed.
const test=require("node:test"),assert=require("node:assert/strict");
const vm=require("node:vm"),fs=require("node:fs"),path=require("node:path");
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require("@napi-rs/canvas");
const root=path.join(__dirname,".."),src=fs.readFileSync(process.env.HIME_STUDIO||path.join(root,"studio.js"),"utf8");
const part=(first,last)=>{
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert(a>=0&&b>a,first);return src.slice(a,b)
};
function artwork(color){
  const cv=createCanvas(252,180),g=cv.getContext("2d");
  g.fillStyle=color;g.fillRect(0,0,252,180);
  g.fillStyle="#aaa";g.fillRect(70,0,50,180);
  return cv
}
const context=vm.createContext({
  crypto:require("node:crypto").webcrypto, URL,URLSearchParams,Blob,performance,console,
  Path2D,DOMMatrix,ImageData,HTMLCanvasElement:CanvasElement,OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement:()=>createCanvas(300,150)},
  location:{search:""},navigator:{},window:{},defaultArt:artwork("#73777a")
});
const api=vm.runInContext([
  part('const $ =','function el('),part('const themes =','const artURL'),
  part('function cleanSignature(','function projectBlob('),
  part('function signatureSettings(s)','async function signaturePreset('),
  part('function getImage(id)','function makeWavDemo('),
  part('const particleSprites','if (window.ResizeObserver)'),
  part('const studioLayouts','let galleryKey'),
  part('function sungTokens','function lyricLanguage'),
  part('const himeFiller =','function himeMoveWords('),
  part('// EXPRESS-BEGIN','// EXPRESS-END').replace(/^himeBindDetection\(\);?$/gm,''),
  `const prints=[],real=drawSignature;
  drawSignature=function(c,cv,s,t,tr,spot){prints.push({t,id:tr?.id,spot});return real(c,cv,s,t,tr,spot)};
  ({defaults,files,imageCache,project,renderFrame,makeTimeline,trackRecord,studioLayouts,prints,signatureSettings})`
].join('\n;\n'),context);
for(const [id,color] of [["a","#293447"],["b","#32473a"],["logo","#ee1122"]]){
  api.files.set(id,{});api.imageCache.set(id,artwork(color))
}
const tracks=["a","b"].map(id=>Object.assign(api.trackRecord({name:id+".wav"},6),{id,coverId:id,backId:id,title:"Titre",artist:"Artiste"}));
api.project.tracks=tracks;
function render(layout,change={},w=640,h=360,t=1.6){
  const s={...api.defaults,signOn:true,signText:"Hime",signFont:"bold",signColor:"#ff0099",signAlpha:100,
    signImageId:"logo",signPos:"sleeve",fade:1,layout,backGrain:0,...change};
  api.project.settings=s;
  const cv=createCanvas(w,h),c=cv.getContext("2d");
  api.prints.length=0;api.renderFrame(cv,t,api.makeTimeline(tracks,s),s);
  assert.equal(s.signatureState,undefined);assert.equal(c.globalAlpha,1);
  const m=c.getTransform();assert.deepEqual([m.a,m.b,m.c,m.d,m.e,m.f],[1,0,0,1,0,0]);
  return {cv,w,h,calls:[...api.prints],rgba:c.getImageData(0,0,w,h).data}
}
function checkInside(v,base,label){
  assert.equal(v.calls.length,1,label);
  const spot=v.calls[0].spot;assert(spot,label);
  const co=Math.cos(spot.angle),si=Math.sin(spot.angle);
  let count=0,x=0,y=0;
  for(let k=0;k<v.rgba.length;k+=4){
    if(Math.max(...[0,1,2].map(j=>Math.abs(v.rgba[k+j]-base.rgba[k+j])))<8)continue;
    const dx=k/4%v.w+.5-spot.x,dy=Math.floor(k/4/v.w)+.5-spot.y;
    const u=-dx*co-dy*si,z=dy*co-dx*si;
    assert(u>=-2&&u<=spot.w+2&&z>=-2&&z<=spot.h+2,label+" · débordement");
    count++;x+=u/spot.w;y+=z/spot.h
  }
  assert(count>4,label+" · aucun pixel signé");
  assert(x/count<.48&&y/count<.42,label+" · position trop centrée")
}
test("L’option et la position d’un modèle de signature survivent à la sauvegarde",()=>{
  assert.match(fs.readFileSync(path.join(root,"index.html"),"utf8"),/<option value="sleeve">Sur la pochette · en haut à droite<\/option>/);
  assert.equal(api.signatureSettings({signPos:"sleeve",signText:"Hime"}).signPos,"sleeve")
});
test("Une seule signature en haut à droite de la photo principale, même sans disque ou sur une photo inclinée",()=>{
  const models=["vinyl","sleeve-player","stream-player","lyric-notebook","sky-player","sky-deck","rose-desktop"];
  for(const name of ["petal-player","mist-player"])if(api.studioLayouts.some(([id])=>name===id))models.push(name);
  for(const layout of models)for(const [w,h,discOn] of [[640,360,true],[405,720,false]]){
    const base=render(layout,{signOn:false,discOn},w,h),signed=render(layout,{discOn},w,h);
    checkInside(signed,base,layout+" · "+w+"×"+h)
  }
});
test("Un changement de cadrage ne déplace pas le coin de la pochette",()=>{
  const before=render("vinyl").calls[0].spot;
  tracks[0].coverFrame={fit:"contain",zoom:63,x:-28,y:71};
  try{assert.deepEqual(render("vinyl").calls[0].spot,before)}finally{delete tracks[0].coverFrame}
});
test("Logo, texte, verre et animations restent attachés à la photo",()=>{
  const layout="rose-desktop",base=render(layout,{signOn:false});
  for(const [signKind,signStyle,signMotion] of [["both","glass","gleam"],["image","plain","cascade"],["text","glow","echo"],["both","plain","orbit"]]){
    checkInside(render(layout,{signKind,signStyle,signMotion,signSize:170}),base,signMotion)
  }
});
test("Une transition imprime les deux pochettes au même instant sans doublon ni redémarrage",()=>{
  for(const transition of ["fade","sleeve"]){
    const settings={transition,signMotion:"trace",signOnce:true};
    const shown=render("vinyl",settings,640,360,5.5);
    assert.deepEqual(shown.calls.map(c=>[c.id,c.t]),[["a",5.5],["b",5.5]]);
    render("vinyl",settings,640,360,1);
    assert.deepEqual(render("vinyl",settings,640,360,5.5).rgba,shown.rgba);
    const beat=render("vinyl",{transition,signMotion:"beat"},640,360,5.5);
    assert.deepEqual(beat.calls.map(c=>c.t),[5.5,.5])
  }
});
test("Sur le disque, la signature ne redémarre pas à la piste suivante et la pulsation suit le morceau",()=>{
  const settings={transition:"fade",signPos:"disc",signMotion:"trace",signOnce:true,signPeriod:4};
  const times=(t,signMotion=settings.signMotion)=>render("vinyl",{...settings,signMotion},640,360,t).calls.map(c=>[c.id,c.t]);
  assert.deepEqual(times(5.5),[["a",5.5],["b",5.5]]);
  assert.deepEqual(times(6.5),[["b",6.5]]);
  assert.deepEqual(times(5.5,"beat"),[["a",5.5],["b",.5]])
});
test("Sans pochette, le résultat est identique à la position en haut à droite",()=>{
  for(const layout of ["full","type","cinema-disc","vinyl-crystal"]){
    const v=render(layout);assert.equal(v.calls.length,1);
    assert.deepEqual(v.rgba,render(layout,{signPos:"tr"}).rgba)
  }
});
test("Présence en secondes de sortie et retour arrière sur un fondu",()=>{
  for(const playbackSpeed of [.7,1,1.5]){
    const settings={playbackSpeed,signWindow:"both",signSpan:2,signMotion:"orbit",signDrift:"wave",signEdge:"rise",transition:"fade",fade:1};
    const at=time=>render("sleeve-player",settings,320,180,time*playbackSpeed);
    const end=11/playbackSpeed;
    const first=at(.35);
    assert.ok(first.calls.length);
    assert.equal(at(end/2).calls.length,0);
    assert.ok(at(end-.35).calls.length);
    assert.deepEqual(at(.35).rgba,first.rgba);
    settings.signWindow="outro";
    assert.equal(at(1).calls.length,0);
    settings.signWindow="intro";
    assert.equal(at(end-1).calls.length,0)
  }
});
