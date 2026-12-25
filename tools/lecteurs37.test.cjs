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
  '({defaults,project,drawScene,drawMusicTemplate,trackRecord,studioLayouts,lyricFxModes,drawLyricFx,himeCaptionLines})'
].join('\n;\n'),context);
const models=['winter-player','mist-player','petal-player','sky-player','sky-deck','cd-mint','cd-night','cd-astral','rose-desktop','reflet-player','window-player','diptych','pocket-player','signal-player'];
const tracks=Array.from({length:31},(_,i)=>Object.assign(api.trackRecord({name:'Voyage.wav'},200),{
  id:String(i),title:'Piste '+String(i+1).padStart(2,'0'),artist:'Artiste '+(i+1),duration:200,cues:[{t:0,e:100,text:'Un peu de lumière'}]}));
function render(layout,i,change={},w=960,h=540,items=tracks,at=40){
  const cv=createCanvas(w,h),c=cv.getContext('2d'),out=[],drawing=c.fillText;
  const s={...api.defaults,layout,lyricMotion:'fade',lyricsOn:true,...change};
  api.project.tracks=items;api.project.title="Ciel de minuit";api.project.settings=s;
  c.fillText=function(text,x,y,...args){
    const m=c.getTransform();out.push({text,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f});
    return drawing.call(c,text,x,y,...args)
  };
  api.drawScene(c,cv,items[i],at,s,false,1);
  return {cv,out,text:out.map(v=>v.text).join('|')}
}
test("Les nouveaux lecteurs affichent le bon titre, même après un déplacement ou un changement de page",()=>{
  for(const name of models){
    assert.ok(api.studioLayouts.some(([id])=>name===id),name);
    for(const [w,h] of [[960,540],[540,960],[540,540],[540,675]]){
      const {text,cv}=render(name,26,{},w,h);
      assert.match(text,/Piste 27/);assert.match(text,/Artiste 27/);
      if(name.startsWith("sky-")){
        assert.match(text,/Piste 28/);
        assert.match(render(name,26,{},w,h,tracks.toReversed()).text,/Piste 05/)
      }
      if(process.env.HIME_LAYOUT_OUT)fs.writeFileSync(path.join(process.env.HIME_LAYOUT_OUT,name+'-'+w+'-'+h+'.png'),cv.toBuffer('image/png'))
    }
  }
});
test('Un renommage de projet ne modifie aucun des 24 rendus',()=>{
  const anonymous=tracks.map(t=>({...t,title:""}));
  for(const [layout,name] of api.studioLayouts){
    for (const list of [tracks,anonymous]) {
      const {text}=render(layout,1,{filmTitles:true},640,360,list);
      assert.doesNotMatch(text,/Ciel de minuit|Ma playlist/i,name)
    }
  }
});
test('Les 24 modèles ne gravent aucun mot fixe, y compris sur les appareils et les listes paginées',()=>{
  assert.equal(api.studioLayouts.length,24);
  const numeric=tracks.map((tr,i)=>({...tr,title:String(i+1),artist:"2026",cues:[]}));
  for(const [layout,name] of api.studioLayouts){
    for(const [w,h] of [[640,360],[360,640]]){
      for(const [i,items] of [[0,numeric.slice(0,1)],[26,numeric]]){
        const {text}=render(layout,i,{filmTitles:true,discLabel:"title"},w,h,items);
        assert.doesNotMatch(text,/\p{L}/u,name+" "+w+"×"+h+" · "+text)
      }
    }
  }
});
test('Les titres et accroches saisis restent visibles même si leur texte correspond à un ancien libellé',()=>{
  const owner=[{...tracks[0],title:"En lecture",artist:"Aurore",cues:[]}];
  for(const layout of ['sky-player','sky-deck','cd-mint','cd-astral','cd-night','rose-desktop','pocket-player','signal-player']){
    const {text}=render(layout,0,{templateTagline:"Face B",lyricsOn:false},960,540,owner);
    assert.match(text,/En lecture/,layout);
    assert.match(text,/Aurore/,layout);
    assert.equal(text.match(/Face B/g)?.length,1,layout+" · "+text)
  }
});
test('La boule de Noël se masque indépendamment et ne tourne pas comme un vinyle',()=>{
  const paint=over=>render("winter-player",1,{showTemplateProgress:false,...over},640,360).cv.data();
  const on=paint({winterOrnament:true});
  assert.ok(on.equals(paint({discOn:false,extraDisc:true,discStyle:'gold',spinOn:false})));
  assert.ok(!on.equals(paint({winterOrnament:false})));
});
test('Tous les modèles peuvent masquer titre, artiste, ornement et progression indépendamment',()=>{
  for(const [layout] of api.studioLayouts){
    const fixed={discOn:false,extraDisc:false,winterOrnament:false,showTemplateProgress:false,lyricsOn:false};
    const bare=render(layout,1,{...fixed,showTemplateArtist:false,showTemplateTitle:false});
    assert.doesNotMatch(bare.text,/Piste |Artiste /,layout);
    const title=render(layout,1,{...fixed,showTemplateArtist:false});
    assert.match(title.text,/Piste 02/i,layout);assert.doesNotMatch(title.text,/Artiste 2/i,layout);
    const artist=render(layout,1,{...fixed,showTemplateTitle:false});
    assert.match(artist.text,/Artiste 2/i,layout);assert.doesNotMatch(artist.text,/Piste 02/i,layout);
    const ornament=layout==='winter-player'?{winterOrnament:true}:{discOn:true,extraDisc:true};
    for(const delta of [ornament,{showTemplateProgress:true}]){
      const on=render(layout,1,{...fixed,showTemplateTitle:false,showTemplateArtist:false,...delta});
      assert.ok(!bare.cv.data().equals(on.cv.data()),layout+' '+JSON.stringify(delta))
    }
  }
});
test('Les quatre variantes de progression se dessinent dans les vingt-quatre compositions et disparaissent au même endroit',()=>{
  const keys=['lights','stars','wave','segments'];
  for(const [layout] of api.studioLayouts){
    const sample=(progressStyle,on=true)=>render(layout,1,{progressStyle,showTemplateProgress:on},480,270).cv.data();
    const hidden=sample('native',false),seen=layout==='winter-player'?[sample('line')]:[sample('native')];
    for(const style of keys){
      const pixels=sample(style);
      assert.ok(seen.every(frame=>!frame.equals(pixels)),layout+' '+style);
      assert.ok(hidden.equals(sample(style,false)),layout+' masqué '+style);
      seen.push(pixels)
    }
  }
});
test('La guirlande allume chaque ampoule dans l’ordre et revient à son état exact après un saut',()=>{
  const canvas=createCanvas(640,360),ctx=canvas.getContext('2d');
  function lit(t){
    ctx.clearRect(0,0,640,360);
    api.drawMusicTemplate.customRail(ctx,{s:{progressStyle:'lights',templateAccent:'#ff2244'},t,duration:100,u:360},20,140,600,2,'#ffffff','#ff2244');
    const rgba=ctx.getImageData(0,140,640,1).data;
    const bulbs=Array.from({length:15},(_,i)=>rgba[4*Math.round(20+600*i/14)+3]);
    return bulbs.filter(a=>a>195).length
  }
  assert.equal(lit(0),1);
  assert.equal(lit(50),8);
  assert.equal(lit(100),15);
  assert.equal(lit(0),1)
});
test('Lecteurs CD · le trait vertical se règle indépendamment des paroles',()=>{
  for(const layout of ['cd-mint','cd-night','cd-astral']){
    const snap=change=>render(layout,3,{fxLineOn:true,fxInk:'#cf301a',...change}).cv.data();
    const red=snap({fxLine:'#ff0000'}),blue=snap({fxLine:'#0000ff'});
    assert.ok(!red.equals(blue));
    assert.ok(snap({fxLineOn:false,fxLine:'#ff0000'}).equals(snap({fxLineOn:false,fxLine:'#0000ff'})))
  }
});
