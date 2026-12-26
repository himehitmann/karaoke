// Run node --test tools/negative24.test.cjs with @napi-rs/canvas installed.
// HIME_OUTPUT=./renders adds an optional visual contact sheet.
'use strict';
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const test=require("node:test"),assert=require("node:assert/strict");
const {createCanvas,CanvasElement,Path2D,ImageData,DOMMatrix}=require("@napi-rs/canvas");
const file=process.env.HIME_STUDIO||path.join(__dirname,"..","studio.js");
const source=fs.readFileSync(file,"utf8");
function part(start,end) {
  const pos=source.indexOf(start),stop=source.indexOf(end,pos+1);
  assert.ok(pos>=0&&stop>pos,start);
  return source.slice(pos,stop)
}
const art=createCanvas(400,400),a=art.getContext("2d");
const shade=a.createLinearGradient(0,0,350,400);
shade.addColorStop(0,"#c77d71");shade.addColorStop(.4,"#553979");shade.addColorStop(1,"#112343");
a.fillStyle=shade;a.fillRect(0,0,400,400);
const ctx=vm.createContext({
  crypto:require("node:crypto").webcrypto, URL, URLSearchParams, Blob, performance,
  Path2D, ImageData, DOMMatrix, HTMLCanvasElement:CanvasElement, OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement(){return createCanvas(300,150)}},
  location:{search:""},navigator:{},console,defaultArt:art,window:{}
});
const express=part('// EXPRESS-BEGIN','// EXPRESS-END');
const code=[
  part('const $ =','function el('),
  part('const themes =','const artURL'),
  part('function getImage(id)','function makeWavDemo('),
  part('const particleSprites','if (window.ResizeObserver)'),
  part('const studioLayouts','let galleryKey'),
  part('function sungTokens','function lyricLanguage'),
  !express.includes('const himeFiller =') ? part('const himeFiller =','function himeMoveWords(') : '',
  express.replace(/^himeBindDetection\(\);?$/gm,''),
  '({fxWords,defaults,project,files,imageCache,trackRecord,drawScene,drawLyricFx,studioLayouts,lyricFxModes,lyricWindow,karaokeReach,karaokePaint,fxBlurWord,fxNeonLine,himeCaptionPage})'
];
const api=vm.runInContext(code.join('\n;\n'),ctx);
const tr=Object.assign(api.trackRecord({name:'Test.wav'},4),{
  id:'t',artist:'Hime',title:'Halo',coverId:'cover',backId:'cover',
  cues:[{text:'Éclat de lumière',t:0,e:2},{t:2,text:'',e:3},{t:3,text:'Suite',e:4}],
  wordCues:[[{text:'Éclat',t:0,e:.6},{text:'de',t:.6,e:.96},{text:'lumière',t:1,e:2}],[],[{text:'Suite',t:3,e:4}]]
});
api.imageCache.set('cover',art);api.files.set('cover',{});api.project.tracks=[tr];
function frame(track,t,mode,opt={},w=680,h=380,back='#213465'){
  const cv=createCanvas(w,h),g=cv.getContext('2d');
  if(back){g.fillStyle=back;g.fillRect(0,0,w,h)}
  const words=[],marks=[],fill=g.fillText.bind(g),rect=g.roundRect.bind(g);
  g.fillText=(text,...p)=>{
    const mat=g.getTransform(),x=mat.e,y=mat.f,half=g.measureText(text).width*mat.a/2;
    words.push({text,x,y,left:x-half,right:x+half,op:g.globalCompositeOperation});
    fill(text,...p)
  };
  g.roundRect=(...p)=>{marks.push(g.getTransform().e);rect(...p)};
  api.drawLyricFx(g,cv,track,t,{...api.defaults,lyricsOn:true,lyricMotion:mode,fxSize:100,fxAccent:'#ffbe44',...opt},.98);
  assert.equal(g.globalCompositeOperation,'source-over');assert.equal(g.globalAlpha,1);
  return {cv,words,marks}
}
test('Négatif · une seule inscription par mot, inversion réelle des canaux et soulignement sur la voix',()=>{
  for(const [t,i] of [[.39,0],[.64,1],[.98,-1],[1.45,2]]){
    const {words,cv,marks}=frame(tr,t,'negative',{fxLineOn:true});
    assert.deepEqual(frame(tr,t,'negative').marks,[],'pas de soulignement par défaut');
    assert.deepEqual(words.map(w=>w.text),['ÉCLAT','DE','LUMIÈRE']);
    assert.ok(words.every(w=>w.op==='difference'));
    assert.deepEqual(marks,i<0?[]:[words[i].x]);
    const d=cv.data();let inverted=0;
    for(let j=0;j<d.length;j+=4)if(d[j]===222&&d[j+1]===203&&d[j+2]===154)inverted++;
    assert(inverted>120,'fond #213465 inversé en #decb9a')
  }
});
test('Ponctuation séparée et mots rapides · aucun accent sur le point ni avant le chant',()=>{
  const text='Éclat ! de lumière ?';
  const track={...tr,cues:[{t:0,e:2,text}]};
  const words=api.fxWords(track,0,0,2);
  assert.deepEqual(Array.from(words,w=>w.text),['Éclat !','de','lumière ?']);
  assert.equal(words[1].t,.6);assert.equal(words[2].t,1);
  assert.equal(frame(tr,2.4,'negative').words.length,0);
  const draft={duration:3,cues:[{t:0,e:2,text:'Feu'},{t:2,e:3,text:'Eau'}]};
  assert.equal(frame(draft,1.96,'kinetic').words[0].text,'FEU')
});
test('Aucune coupe, superposition ou répétition sur un long vers, trois positions et deux formats',()=>{
  const line='Les éclats sous la pluie réveillent des constellations incroyablement lumineuses bien au-delà des montagnes';
  const track={duration:15,cues:[{text:line,t:0,e:15}]};
  const words=api.fxWords(track,0,0,15);
  for(const mode of ['negative','kinetic'])for(const [w,h] of [[360,640],[640,360]])for(const fxPlace of ['high','low','center']){
    for(const word of words){
      const f=frame(track,(word.t+word.e)/2,mode,{fxPlace,fxSize:170,subRight:24,subBottom:35},w,h,null);
      assert.equal(f.words.filter(q=>q.text===word.text.toUpperCase()).length,1,word.text);
      for(const [j,q] of f.words.entries()){
        assert(q.left>=w*.06 && q.right<=w*.76 && q.y>=h*.10 && q.y<h*.65,JSON.stringify(q));
        if(j && Math.abs(f.words[j-1].y-q.y)<8)assert(f.words[j-1].right<q.left)
      }
    }
  }
});
test('Images voisines · pas de saut à la frontière entre deux mots, arrêt stable et export déterministe',()=>{
  const sheet=createCanvas(1360,760),ctx=sheet.getContext('2d');
  for(const [row,mode] of ['negative','kinetic'].entries()){
    const a=frame(tr,.599,mode),b=frame(tr,.601,mode);
    a.words.forEach((v,i)=>{assert(Math.abs(v.x-b.words[i].x)<.05);assert(Math.abs(v.y-b.words[i].y)<.05)});
    assert.deepEqual(Buffer.from(a.cv.data()),Buffer.from(frame(tr,.599,mode).cv.data()));
    for(const [j,t] of [.42,1.43].entries())ctx.drawImage(frame(tr,t,mode).cv,j*680,row*380)
  }
  if(process.env.HIME_OUTPUT){
    fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
    fs.writeFileSync(path.join(process.env.HIME_OUTPUT,'negative.png'),sheet.toBuffer('image/png'))
  }
});
test('Pop, flou et glitch · toutes les pages demeurent dans les marges en portrait et paysage',()=>{
  const text='Étoile nuit matin encore vent pluie neige montagnes panoramiques constellations château';
  const track={duration:11,cues:[{text,t:0,e:11}]};
  for(const mode of ['pop','blur','glitch'])for(const [w,h] of [[270,480],[480,270]]){
    for(const t of [.5,5.5,10.5]){
      const cv=createCanvas(w,h),g=cv.getContext('2d');
      api.drawLyricFx(g,cv,track,t,{...api.defaults,lyricMotion:mode,fxSize:170,subRight:24,subBottom:35,fxPlace:'low'},.85);
      let count=0;const data=cv.data();
      for(let y=0;y<h;y++)for(let x=0;x<w;x++){
        if(data[(y*w+x)*4+3]<32)continue;
        count++;
        assert(x>=Math.floor(w*.06) && x<=w*.76+1 && y>=Math.floor(h*.1) && y<=h*.65+1,mode+' '+x+','+y)
      }
      assert(count>80,mode+' invisible à '+t)
    }
  }
});
test('Négatif XL · un mot par repère, sans trait, couleur réellement inversée et silence',()=>{
  for(const [t,text] of [[.29,"ÉCLAT"],[.71,"DE"],[1.44,"LUMIÈRE"]]){
    const f=frame(tr,t,"negativeXL",{karaokeOn:false,fxHighlight:false});
    assert.deepEqual(f.words.map(w=>w.text),[text]);
    assert.deepEqual(f.marks,[]);
    const d=f.cv.data();let inverted=0;
    for(let j=0;j<d.length;j+=4)if(d[j]===222&&d[j+1]===203&&d[j+2]===154)inverted++;
    assert.ok(inverted>1200)
  }
  assert.equal(frame(tr,2.52,"negativeXL").words.length,0);
});
test('Superposé · mot de fond stable, choix du mot chanté, transparence, couleur et texte intact',()=>{
  const text="baby which one",track={duration:3,cues:[{t:0,e:3,text}]};
  const paint=(t,settings={})=>frame(track,t,"overlayWord",{karaokeOn:false,fxHighlight:false,...settings});
  for(const t of [.4,1.3,2.6])assert.deepEqual(paint(t).words.map(w=>w.text),["ONE",text]);
  assert.deepEqual(paint(.4,{fxOverlayWord:"active"}).words.map(w=>w.text),["BABY",text]);
  function ink(f){
    const d=f.cv.data();let count=0;
    for(let j=0;j<d.length;j+=4)if(d[j]===255&&d[j+1]===0&&d[j+2]===153)count++;
    return count
  }
  assert.ok(ink(paint(1,{fxOverlayInk:"#ff0099"}))>1000);
  assert.equal(ink(paint(1,{fxOverlayInk:"#ff0099",fxOverlayOpacity:0})),0);
  assert.equal(track.cues[0].text,text)
});
