'use strict';
// Pixel tests use the same Canvas painters as preview, thumbnails and export.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require("@napi-rs/canvas");
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,"..","studio.js"),"utf8");
const part=(first,last)=>{
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert(a>=0&&b>a,first);return src.slice(a,b)
};
const nodes={},$=id=>nodes[id]??={setAttribute(k,v){this[k]=v},addEventListener(k,f){this[k]=f}};
const context=vm.createContext({
  crypto:require("node:crypto").webcrypto, URL,URLSearchParams,Blob,performance,console,
  Path2D,DOMMatrix,ImageData,HTMLCanvasElement:CanvasElement,OffscreenCanvas:CanvasElement,
  document:{getElementById:$,createElement:()=>createCanvas(300,150)},
  location:{search:""},navigator:{},window:{},defaultArt:createCanvas(8,8)
});
const api=vm.runInContext([
  fs.readFileSync(path.join(__dirname,"..","staging.js"),"utf8"),
  part("const $ =","function el("),
  part("const themes =","const artURL"),
  part("function getImage(id)","function makeWavDemo("),
  part("function normalize(p)","const magic ="),
  part("const particleSprites","if (window.ResizeObserver)"),
  part("const studioLayouts","let galleryKey"),
  part("function sungTokens","function lyricLanguage"),
  part("const himeFiller =","function himeMoveWords("),
  part("// EXPRESS-BEGIN","// EXPRESS-END").replace(/^himeBindDetection\(\);?$/gm,""),
  part("const motionNames=","function bindMotionPicker("),
  "({HimeStage,project,defaults,trackRecord,normalize,studioLayouts,lyricFxModes,fxColors,drawScene,drawFilmForeground,drawLyricFx,drawMotionSample,motionNames,refreshLyricPalette})"
].join("\n;\n"),context);
const phrase="Pluie douce lumière",tr=Object.assign(api.trackRecord({name:"Sample.wav"},4),{
  artist:"Test",title:"Chant",cues:[{text:phrase,t:0,e:3}],lyricKeys:[{text:phrase,index:1}],
  wordCues:[phrase.split(" ").map((text,j)=>({text,t:j,e:j+1}))]
});
api.project.tracks=[tr];
const ink="#fc1a6a",accent="#21fa54",line="#1665fe",other="#ecd732";
const palette={fxLineOn:true,fxInk:ink,fxAccent:accent,fxLine:line,lyricsOn:true,fxSize:120,karaokeOn:true,
  fxPlace:"center",filmTitles:false,showTemplateProgress:false,layout:"caption-film"};
const modes=Object.keys(api.motionNames),bars=["quill","duet","starlit","glitch","negative","kinetic","shutter","label","verse","ink","type","whisper"];
function image(mode,patch={},t=1.57,scene=false){
  // Compact players need HD for the smallest glyphs to include opaque pixels.
  const hd=scene&&patch.layout?.startsWith("sky-");
  const cv=createCanvas(hd?1280:640,hd?720:360),g=cv.getContext("2d");
  const s={...api.defaults,...palette,lyricMotion:mode,...patch};
  g.fillStyle="#273045";g.fillRect(0,0,cv.width,cv.height);
  if(scene)api.drawScene(g,cv,tr,t,s,false,1);
  else if(api.lyricFxModes.includes(mode))api.drawLyricFx(g,cv,tr,t,s,.1);
  else api.drawFilmForeground(g,640,360,tr,t,s,false);
  assert.equal(g.globalCompositeOperation,"source-over");
  return Buffer.from(cv.data())
}
function matches(data,color,tolerance=10){
  const [r,g,b]=color.slice(1).match(/../g).map(s=>parseInt(s,16));
  let n=0;
  for(let i=0;i<data.length;i+=4)
    if(Math.abs(r-data[i])<=tolerance&&Math.abs(g-data[i+1])<=tolerance&&Math.abs(b-data[i+2])<=tolerance)n++;
  return n
}
test("Négatif · blanc, noir ou encre choisie, mot chanté et ligne ont des pixels indépendants",()=>{
  for(const color of ["#000000","#ffffff",ink]){
    const before=image("negative",{fxInk:color});
    assert.ok(matches(before,color,0)>160,color);
    assert.ok(matches(before,accent,0)>110);
    assert.ok(matches(before,line,0)>15);
    const after=image("negative",{fxInk:color,fxLineOn:false});
    assert.equal(matches(after,line,0),0);
    for(const c of [color,accent])assert.equal(matches(before,c,0),matches(after,c,0));
    const off=image("negative",{fxInk:color,fxHighlight:false});
    assert.equal(matches(off,accent,0),0);assert.ok(matches(off,color,0)>matches(before,color,0))
  }
  const inverse=image("negative",{fxNegativeAuto:true});
  assert.ok(matches(inverse,"#d8cfba",0)>150);
  assert.ok(inverse.equals(image("negative",{fxInk:"",fxNegativeAuto:null})));
  assert.ok(matches(inverse,line,0)>15)
});
test("Karaoké · le premier et le dernier mot suivent le chant même si le mot clé est au centre",()=>{
  for(const mode of modes){
    for(const t of [.57,2.4]){
      const on=image(mode,{fxLineOn:false,fxNegativeAuto:true},t);
      const off=image(mode,{fxLineOn:false,fxNegativeAuto:true,karaokeOn:false,fxHighlight:false},t);
      assert.ok(!on.equals(off),mode+" à "+t+" s")
    }
  }
});
test("Guidage et casse · les 62 animations respectent les quatre guidages et la casse sans toucher au morceau",()=>{
  const before=JSON.stringify(tr);
  for(const mode of modes){
    const choices=[];
    for(const karaokeGuide of ["letters","word","underline","line"]){
      const params={karaokeGuide,lyricCase:"original",karaokeOn:true,fxLineOn:false,fxNegativeAuto:true};
      const current=image(mode,params);
      assert.ok(!current.equals(image(mode,{...params,fxAccent:other})),mode+" "+karaokeGuide);
      assert.ok(!choices.some(buffer=>buffer.equals(current)),mode+" "+karaokeGuide);
      choices.push(current)
    }
    const original=image(mode,{lyricCase:"original"},.51);
    for(const lyricCase of ["upper","lower"]){
      assert.ok(!original.equals(image(mode,{lyricCase},.51)),mode+" "+lyricCase)
    }
    assert.equal(JSON.stringify(tr),before)
  }
});
test("Les 62 animations utilisent la couleur de texte précise, même en mode monochrome",()=>{
  assert.equal(modes.length,62);
  for(const mode of modes){
    const patch={fxHighlight:false,karaokeOn:false,fxLineOn:false};
    const pic=image(mode,patch);
    assert.ok(matches(pic,ink,12)>7,mode+" · "+matches(pic,ink,12));
    assert.equal(matches(pic,accent,0),0,mode);
    assert.ok(!pic.equals(image(mode,{...patch,fxInk:other})),mode);
    assert.ok(pic.equals(image(mode,{...patch,fxLine:other,fxAccent:other})),mode)
  }
});
test("Toutes les mises en valeur modifient effectivement le rendu quand leur couleur change",()=>{
  for(const mode of modes){
    const a=image(mode),b=image(mode,{fxAccent:other});
    assert.ok(!a.equals(b),mode);
    assert.ok(a.equals(image(mode)),mode+" retour au même instant")
  }
});
test("Soulignements et curseur · masquer le trait ne masque ni le texte ni le mot actif",()=>{
  for(const mode of modes){
    const a=image(mode),b=image(mode,{fxLine:other}),c=image(mode,{fxLineOn:false});
    if(bars.includes(mode)){
      assert.ok(!a.equals(b),mode);
      assert.ok(!a.equals(c),mode);
      assert.ok(matches(c,ink)+matches(c,accent)>8,mode);
    }else{
      assert.ok(a.equals(b)&&a.equals(c),mode)
    }
  }
});
test("Couleurs des paroles indépendantes du titre sur chaque mise en page, lecteurs et vinyles compris",()=>{
  for(const [layout] of api.studioLayouts){
    const params={layout,filmTitles:true,discOn:true,showTemplateArtist:true,showTemplateTitle:true,karaokeOn:false};
    for(const mode of ["scroll","still","fade"]){
      const on=image(mode,params,1.57,true);
      assert.ok(matches(on,ink)>4,layout+" "+mode);
      const off=image(mode,{...params,lyricsOn:false},1.57,true);
      assert.equal(matches(off,ink,0),0,layout+" "+mode);
      const live=image(mode,{...params,karaokeOn:true},1.57,true);
      assert.ok(matches(live,accent)>4,layout+" "+mode+" surlignage")
    }
  }
});
test("Vignettes · couleur fixe et soulignement reflètent les réglages, aucun changement de projet",()=>{
  const canvas=createCanvas(288,144);
  function paint(mode){
    api.drawMotionSample(canvas,mode,.66);
    return Buffer.from(canvas.data())
  }
  for(const mode of modes){
    api.project.settings={...api.defaults,...palette,lyricMotion:mode,karaokeOn:false,fxHighlight:false};
    const a=paint(mode);
    api.project.settings.fxInk=other;
    assert.ok(!a.equals(paint(mode)),mode);
    api.project.settings.fxInk=ink;
    const before=JSON.stringify(api.project);
    assert.ok(a.equals(paint(mode)),mode);
    assert.equal(before,JSON.stringify(api.project))
  }
  api.project.settings={...api.defaults,...palette,lyricMotion:"negative"};
  const a=paint("negative");
  api.project.settings.fxLineOn=false;
  assert.ok(!a.equals(paint("negative")))
});
test("Rechargement des couleurs · réglages persistants, valeurs invalides écartées",()=>{
  const restore=patch=>api.normalize({settings:{lyricMotion:"negative",...patch},tracks:[]}).settings;
  const settings=restore({...palette,fxLineOn:false,fxHighlight:false,fxNegativeAuto:true});
  assert.equal(settings.fxLine,line);assert.equal(settings.fxLineOn,false);assert.equal(settings.fxHighlight,false);
  assert.equal(settings.fxNegativeAuto,true);assert.equal(api.fxColors(settings).invert,true);
  const old=restore({fxInk:"",fxNegativeAuto:"non",fxLine:"encre",fxLineOn:0});
  assert.equal(restore({fxLineOn:true}).fxLineOn,false,"ancien trait automatique");
  const saved=restore({fxLineOn:true,fxLineChosen:true,karaokeGuide:"letters",lyricCase:"lower"});
  assert.equal(saved.fxLineOn,true);assert.equal(saved.karaokeGuide,"letters");assert.equal(saved.lyricCase,"lower");
  const invalid=restore({karaokeGuide:"inconnu",lyricCase:"inconnue"});
  assert.equal(invalid.karaokeGuide,"auto");assert.equal(invalid.lyricCase,"auto");
  assert.equal(old.fxLine,"");assert.equal(old.fxLineOn,false);assert.equal(api.fxColors(old).invert,true);
  assert.equal(api.fxColors(restore({fxInk:"#000000"})).invert,false)
});
test("Suivi · le négatif inverse le fond sous les mots déplacés et préserve le soulignement",()=>{
  const canvas=createCanvas(720,405),g=canvas.getContext("2d");
  const original=api.project.settings;
  function paint(x,invert){
    const settings={...api.defaults,...palette,lyricMotion:"negative",fxNegativeAuto:invert};
    api.project.settings=settings;
    g.fillStyle="#132063";g.fillRect(0,0,360,405);
    g.fillStyle="#8b4e23";g.fillRect(360,0,360,405);
    api.HimeStage.paint(g,canvas,tr,1.57,settings,{anchor:{x,y:.45},mark:{across:0,offset:0}},0);
    return Buffer.from(canvas.data())
  }
  try{
    const left=paint(.21,true),right=paint(.79,true);
    assert.ok(matches(left,"#ecdf9c")>45);assert.equal(matches(left,"#74b1dc"),0);
    assert.ok(matches(right,"#74b1dc")>45);assert.equal(matches(right,"#ecdf9c"),0);
    assert.ok(matches(left,line)>1);
    const fixed=paint(.21,false);
    assert.ok(matches(fixed,ink)>25);
    assert.ok(left.equals(paint(.21,true)))
  }finally{api.project.settings=original}
});
test("Panneau d’animation · du négatif automatique au texte fixe, puis retour avec Réinitialiser",()=>{
  const canvas=createCanvas(288,144);
  canvas.dataset={};nodes.motionCurrent=canvas;
  $("motionPicker").hidden=true;
  const s=api.project.settings={...api.defaults,fxLineOn:true,lyricMotion:"negative",lyricFace:"manrope",fxPlace:"low",templateInk:"#fffcea"};
  for(const name of ["fxInk","fxAccent","fxLine"])$(name).type="color";
  for(const name of ["fxNegativeAuto","fxLineOn","karaokeOn"])$(name).type="checkbox";
  Object.assign(context,{dirty(){},previewFrame(){},updateSettings(){api.refreshLyricPalette(s)}});
  vm.runInContext(part("const particleRanges =","for (const [key, th]"),context);
  api.refreshLyricPalette(s);
  assert.equal($("fxNegativeAuto").checked,true);assert.equal($("fxInverseHint").hidden,false);
  const old=Buffer.from(canvas.data()),initial=$("fxLine").value;
  $("fxInk").value="#000000";$("fxInk").input();
  assert.equal(s.fxInk,"#000000");assert.equal($("fxNegativeAuto").checked,false);
  assert.equal($("fxLine").value,initial);assert.ok(!old.equals(Buffer.from(canvas.data())));
  $("fxAccent").value=other;$("fxAccent").input();assert.equal($("fxLine").value,initial);
  $("fxLine").value=line;$("fxLine").input();assert.equal(s.fxLine,line);
  $("karaokeOn").checked=false;$("karaokeOn").change();
  assert.equal($("fxAccent").disabled,true);assert.equal($("fxLine").disabled,false);
  $("fxLineOn").checked=false;$("fxLineOn").change();
  assert.equal($("fxLine").disabled,true);
  $("fxColorsReset").onclick();
  assert.equal($("fxNegativeAuto").checked,true);assert.equal($("fxLine").disabled,true);
  assert.equal(s.lyricFace,"manrope");assert.equal(s.fxPlace,"low");assert.equal(s.templateInk,"#fffcea");
  assert.equal(s.karaokeOn,false,"le nuancier ne doit pas réactiver le karaoké");
  s.lyricsOn=false;
  const before={...s};
  $("karaokeOn").checked=true;$("karaokeOn").change();
  assert.deepEqual({...s},{...before,lyricsOn:true,karaokeOn:true,fxHighlight:true});
  assert.equal($("fxAccent").disabled,false);
  $("karaokeOn").checked=false;$("karaokeOn").change();
  assert.deepEqual({...s},{...before,lyricsOn:true,karaokeOn:false,fxHighlight:false});
  for(const m of modes){
    s.lyricMotion=m;api.refreshLyricPalette(s);
    const classic=!api.lyricFxModes.includes(m);
    assert.equal($("fxLineField").hidden,!classic&&!bars.includes(m));
    if(classic){
      assert.equal($("fxLineLabel").textContent,"Trait vertical");
      s.layout="full";api.refreshLyricPalette(s);
      assert.equal($("fxLineField").hidden,true);
      s.layout="sleeve-player";api.refreshLyricPalette(s);
      $("fxInk").value="#123456";$("fxUniform").onclick();
      assert.equal(s.fxInk,"#123456");assert.equal(s.karaokeOn,false)
    }
    assert.equal($("fxInverseRow").hidden,m!=="negative"&&m!=="negativeXL");
    assert.equal($("karaokeOn").checked,false)
  }
});

test("Négatif teinté · le mot chanté conserve le mélange entre fond inversé et couleur choisie",()=>{
  for(const [amount,color] of [[0,"#d8cfba"],[50,"#ea7592"],[100,ink]]){
    const frame=image("negative",{fxNegativeTint:ink,fxNegativeAmount:amount,fxNegativeAuto:true});
    assert.ok(matches(frame,color,2)>50,amount+" %")
  }
});
