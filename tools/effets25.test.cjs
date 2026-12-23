// Canvas regression tests for simultaneous foreground lyrics, translation and safe zones.
// HIME_OUTPUT=./renders node --test tools/effets25.test.cjs also writes a contact sheet.
'use strict';
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require('@napi-rs/canvas');
const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const a=source.indexOf(first),b=source.indexOf(last,a+first.length);
  assert(a>=0&&b>a,first);return source.slice(a,b)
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
  '({defaults,lyricFxModes,fxWords,fxState,drawLyricFx,sungTokens})'
].join('\n;\n'),context);
const modes=Array.from(api.lyricFxModes);
const surfaces=new Map();
function draw(track,t,mode,opt={},w=400,h=240){
  const id=w+'x'+h;
  if(!surfaces.has(id))surfaces.set(id,createCanvas(w,h));
  const cv=surfaces.get(id),c=cv.getContext('2d'),words=[];
  c.clearRect(0,0,w,h);
  const fill=c.fillText;
  c.fillText=function(text,x,y,...rest){
    const m=c.getTransform();
    words.push({text,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f});
    return fill.call(c,text,x,y,...rest)
  };
  try{api.drawLyricFx(c,cv,track,t,{...api.defaults,lyricsOn:true,lyricMotion:mode,fxSize:135,
        fxAccent:'#ffe28c',fxInk:'#fffdf8',...opt},.85)}
  finally{c.fillText=fill}
  assert.equal(c.globalAlpha,1);
  assert.equal(c.globalCompositeOperation,'source-over');
  return {cv,words};
}
const sample=(text,translation='Night follows day')=>({
  duration:4,cues:[{text,t:0,e:4}],translation:{source:[text],lines:[translation]}
});
test('Dix-huit animations · la traduction reste unique, visible et liée au vers courant',()=>{
  const lyric='Une pluie de lumière',tr=sample(lyric);
  const sheet=createCanvas(1200,240*Math.ceil(modes.length/3)),c=sheet.getContext('2d');
  assert.equal(modes.length,18);
  for(const [j,mode] of modes.entries()){
    const {cv,words}=draw(tr,1.9,mode);
    const lines=words.filter(r=>r.text==='Night follows day');
    assert.equal(lines.length,1,mode);
    assert.ok(lines[0].y>120&&lines[0].y<222,mode+' '+lines[0].y);
    const x=(j%3)*400,y=Math.floor(j/3)*240;
    c.fillStyle=j%2?'#253f51':'#473746';c.fillRect(x,y,400,240);
    c.drawImage(cv,x,y);
    c.font='13px sans-serif';c.fillStyle='#fffd';c.fillText(mode,x+10,y+18)
  }
  if(process.env.HIME_OUTPUT){
    fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
    fs.writeFileSync(path.join(process.env.HIME_OUTPUT,'effets25.png'),sheet.toBuffer('image/png'))
  }
});
test('La prélecture ne remplace jamais la fin de la phrase, même pour des vers de 120 ms',()=>{
  const source=['Rapide','Éclat','Reflet'],lines=['A1','B2','C3'];
  const tr={duration:1,cues:source.map((text,k)=>({text,t:k*.12,e:k*.12+.12})),translation:{source,lines}};
  tr.cues.push({t:.36,text:'',e:1});
  for(const mode of modes){
    for(const [k,t] of [.115,.239,.355].entries()){
      const {words}=draw(tr,t,mode);
      assert.deepEqual(words.filter(q=>lines.includes(q.text)).map(q=>q.text),[lines[k]],mode+' @ '+t)
    }
    const {cv}=draw(tr,.51,mode);
    assert.equal(cv.data().some((v,i)=>i%4===3&&v>0),false,mode+' pendant le silence')
  }
});
test('Mot central · article et nom restent ensemble, contexte sans répétition',()=>{
  const tr=sample('Sous les étoiles tout recommence');
  const at=t=>draw(tr,t,'focus').words.map(q=>q.text).filter(Boolean);
  for(const t of [1.31,1.83]){
    const [main,context]=at(t);
    assert.match(main,/LES ÉTOILES/);
    assert(!context.toUpperCase().includes('ÉTOILES'),context)
  }
  const twin=sample('Vallée','VALLÉE');
  assert.deepEqual(draw(twin,1,'focus').words.map(q=>q.text).filter(Boolean),['VALLÉE']);
});
test('Mots en plusieurs langues · pas de décalage après un titre japonais, anglais et coréen',()=>{
  for(const text of ['歌えLumièreを今夜、ララ lune','빛나는City지금여기, encore','Sous l’eau là-bas 世界のきらきら星 horizon']){
    const tr=sample(text),tokens=api.sungTokens(text);
    tr.wordCues=[tokens.map((text,i)=>({text,t:i*.13,e:(i+1)*.13}))];
    const words=api.fxWords(tr,0,0,4);
    assert.equal(words.map(w=>w.text).join(''),text.replaceAll(' ',''));
    assert.equal(words.at(-1).t,(tokens.length-1)*.13);
    for(let i=1;i<words.length;i++)assert.equal(words[i].t,words[i-1].e,words[i].text);
    if(text.includes('Lumière'))assert(words.some(w=>w.text.includes('Lumière')));
  }
});
test('Longs vers traduits · taille 170 %, deux formats et trois ancrages, pixels dans les marges',()=>{
  const tr=sample('Éclats de lumière au-dessus de la mer au petit matin, cette montagne est rose et la ville dort encore');
  const failures=[];
  for(const [w,h] of [[288,512],[512,288]])for(const mode of modes){
    for(const fxPlace of ['high','center','low'])for(const t of [.38,2.1,3.8]){
      const {cv}=draw(tr,t,mode,{fxPlace,fxSize:170,subRight:24,subBottom:35},w,h);
      const data=cv.data();let total=0,beyond=0;
      for(let j=3;j<data.length;j+=4){
        if(data[j]<28)continue;
        const x=(j-3)/4%w,y=Math.floor(j/4/w);
        total++;
        if(x<w*.06-1 || x>w*.76+1 || y<h*.1-1 || y>h*.65+1)beyond++
      }
      if(total<35||beyond>0)failures.push({mode,fxPlace,w,t,total,beyond})
    }
  }
  assert.equal(failures.length,0,JSON.stringify(failures.slice(0,15)))
});
