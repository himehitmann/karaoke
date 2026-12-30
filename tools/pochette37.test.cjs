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
test("Fin de vidéo · fondu réel sur un titre, une playlist et un extrait, à la vitesse de sortie",()=>{
  for(const speed of [.7,1,1.5]){
    const s={...api.defaults,signOn:false,backGrain:0,playbackSpeed:speed,endDuration:1};
    const excerpt={parts:[{track:tracks[1],start:-3,end:1.75,fade:0,index:0}],speed,duration:1.75,outputDuration:1.75/speed,excerpt:true};
    for(const seq of [api.makeTimeline([tracks[0]],s),api.makeTimeline(tracks,s),excerpt]){
      const cv=createCanvas(320,180);
      function at(left,endStyle,extra={}){
        api.renderFrame(cv,seq.duration-left*speed,seq,{...s,endStyle,...extra});
        return Buffer.from(cv.data())
      }
      const black=at(0,"black"),white=at(0,"white");
      assert.ok(black.every((v,i)=>v===(i%4===3?255:0)));
      assert.ok(white.every(v=>v===255));
      assert.ok(at(1.1,"black").equals(at(1.1,"off")));
      const mid=at(.5,"black");
      assert.ok(!mid.equals(black)&&!mid.equals(at(.5,"off")));
      assert.ok(mid.equals(at(.5,"black")));
      const mark={signOn:true,signText:"Hime",signWindow:"finish",signPos:"center",signStyle:"negative",signAlpha:100};
      assert.ok(!mid.equals(at(.5,"black",mark)));
      assert.ok(at(1.1,"black").equals(at(1.1,"black",mark)));
      assert.ok(black.equals(at(0,"black",mark)));
      const focus={...mark,signStyle:"glow",signMotion:"focusStar",signOnce:true};
      const glow=at(.28,"black",focus);
      assert.ok(!glow.equals(black));
      assert.ok(glow.subarray(0,320*4).equals(black.subarray(0,320*4)));
      assert.ok(black.equals(at(0,"black",focus)))
    }
  }
});
test("Disque rangé dans la pochette avec et sans lecteur, avec et sans image",()=>{
  for(const layout of ["sleeve-player","vinyl","petal-player","cd-night","caption-film"]){
    for(const coverId of [null,"a"]){
      const tr={...tracks[0],coverId},s={...api.defaults,layout,backGrain:0,endDuration:2};
      const seq=api.makeTimeline([tr],s),cv=createCanvas(260,340);
      function frame(t,endStyle){
        api.renderFrame(cv,t,seq,{...s,endStyle});
        return Buffer.from(cv.data())
      }
      assert.ok(frame(3.9,"off").equals(frame(3.9,"sleeve")));
      const closing=frame(5.2,"sleeve");
      assert.ok(!closing.equals(frame(5.2,"off")),layout);
      assert.ok(!closing.equals(frame(5.2,"black")),layout);
      assert.ok(closing.equals(frame(5.2,"sleeve")),layout);
      assert.ok(frame(6,"sleeve").equals(frame(6,"black")))
    }
  }
});
test("Au changement, à intervalle régulier et sur les moments forts · déclenchements réversibles",()=>{
  for(const speed of [.7,1,1.5]){
    const opts={playbackSpeed:speed,signSpan:2,signEvery:5,signPos:"center",signMotion:"softReveal",signStyle:"clear"};
    const at=(signWindow,time,extra={})=>render("sleeve-player",{...opts,signWindow,...extra},320,180,time*speed);
    const bridge=5.5/speed;
    assert.equal(at("joins",bridge).calls.length,1);
    assert.equal(at("joins",bridge-1.1).calls.length,0);
    assert.equal(at("joins",bridge+1.1).calls.length,0);
    assert.equal(at("repeat",5.5).calls.length,1);
    assert.equal(at("repeat",3).calls.length,0);
    const frame=at("repeat",.4);
    assert.ok(!Buffer.from(frame.rgba).equals(Buffer.from(at("repeat",.4,{signOn:false}).rgba)));
    assert.deepEqual(frame.rgba,at("repeat",.4).rgba)
  }
  const opts={signWindow:"accents",signSpan:1,signPos:"center"};
  const tr=tracks[0],before=tr.cues;
  try{
    tr.cues=[{t:2,e:3,text:"Bonjour"}];
    const count=t=>render("sleeve-player",opts,320,180,t).calls.length;
    assert.equal(count(.3),0);
    assert.equal(count(2),1);
    assert.equal(count(3.1),0)
  }finally{tr.cues=before}
});
