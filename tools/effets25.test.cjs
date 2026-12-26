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
    words.push({text,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,font:c.font,scale:m.d});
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
test(modes.length+' animations · la traduction reste unique, visible et liée au vers courant',()=>{
  const lyric='Une pluie de lumière',tr=sample(lyric);
  const sheet=createCanvas(1200,240*Math.ceil(modes.length/3)),c=sheet.getContext('2d');
  assert.equal(modes.length,59);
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

function couplet(text,index=1){
  const tokens=text.split(' '),cues=[0,3].map(t=>({t,e:t+3,text}));
  const wordCues=cues.map(({t})=>tokens.map((text,i)=>({text,t:t+i*.4,e:t+(i+1)*.4})));
  return {duration:6,cues,wordCues,lyricKeys:cues.map(()=>({text,index}))}
}
test('Murmure et Affiche · le mot choisi commande la police et le titre sans dupliquer le fragment',()=>{
  const tr=couplet('Les flammes de demain');
  const lead=draw(tr,.24,'whisper').words;
  assert.deepEqual(lead.map(w=>w.text),['Les']);
  assert.match(lead[0].font,/Instrument Serif/);
  const live=draw(tr,.68,'whisper').words;
  assert.deepEqual(live.map(w=>w.text),['Les','flammes']);
  assert.match(live[1].font,/Caveat/);
  const poster=draw(tr,.68,'poster',{subRight:18,subBottom:27}).words;
  assert.deepEqual(poster.map(w=>w.text),['FLAMMES','Les']);
  assert.equal(poster[0].x,200);assert.equal(poster[0].y,120);
  assert.match(poster[0].font,/Bebas Neue/);
  assert.ok(poster[1].y>poster[0].y);
  assert.deepEqual(draw(tr,1.36,'poster').words.map(w=>w.text),['DEMAIN','de']);
  assert.equal(draw(couplet('Les flammes',0),.34,'poster').words[0].text,'LES')
});
test('Raccord · glissé alterné, rémanence à l’entrée et rebond sur le mot accentué',()=>{
  const tr=couplet('Les flammes de demain');
  for(const start of [0,3]){
    const at=(d,calmCuts=false)=>draw(tr,start+d,'match',{calmCuts}).words;
    const early=at(.01).filter(w=>w.text==='LES'),still=at(.29)[0];
    assert.equal(early.length,3);
    assert.ok(start?early.at(-1).x>still.x:early.at(-1).x<still.x);
    assert.equal(at(.01,true).length,2);
    assert.equal(at(.01,true)[0].x,still.x);
    assert.ok(at(.49)[1].scale>at(.49,true)[1].scale)
  }
});
test('Bloc · accumulation, taille décroissante et alternance du côté sans déplacer les mots déjà chantés',()=>{
  const tr=couplet('Aube Soleil Lune');
  const at=t=>draw(tr,t,'stack',{},360,640).words;
  const left=at(1.05),right=at(4.05);
  assert.deepEqual(at(.32).map(w=>w.text),['AUBE']);
  assert.deepEqual(left.map(w=>w.text),['AUBE','SOLEIL','LUNE']);
  assert.deepEqual(left[0],at(.32)[0]);
  assert.ok(left[0].x<right[0].x);
  for(const words of [left,right])for(const i of [1,2]){
    assert.ok(words[i-1].y<words[i].y);
    assert.ok(words[i-1].scale>words[i].scale)
  }
});
test('Animations de montage · police imposée, mise en pause et retour précis après un saut',()=>{
  const tr=couplet('Les flammes de demain'),snapshot=JSON.stringify(tr);
  for(const mode of ['whisper','poster','match','stack','duet','halftone','medallion','caustic','quill','salvo']){
    const own=draw(tr,.49,mode,{lyricFace:'mono'});
    assert.ok(own.words.length>0 && own.words.every(w=>w.font.includes('IBM Plex Mono')),mode);
    const before=Buffer.from(own.cv.data());
    draw(tr,4.52,mode);
    assert.ok(before.equals(draw(tr,.49,mode,{lyricFace:'mono'}).cv.data()),mode);
    const calm=t=>Buffer.from(draw(tr,t,mode,{calmCuts:true}).cv.data());
    assert.ok(calm(.46).equals(calm(.66)),mode)
  }
  assert.equal(JSON.stringify(tr),snapshot)
});
test('Repères partiels · conserver chaque mot et les départs connus du refrain rapide',()=>{
 const track={duration:1,cues:[{t:0,e:.6,text:"Un deux trois quatre"},{t:.6,e:1,text:"Cinq six"}],
   wordCues:[[{text:"Un",t:0,e:.1},{text:"trois",t:.3,e:.425}]]};
 const snap=JSON.stringify(track);
 for(const speed of [.7,.85,1,1.25,1.5]){
   const seen=new Set();
   for(let frame=0;frame<30/speed;frame++){
     const t=frame*speed/30,fx=api.fxState(track,t);
     if(fx)seen.add(fx.words.findLast(w=>w.t<=t)?.text)
   }
   assert.deepEqual([...seen],["Un","deux","trois","quatre","Cinq","six"]);
   assert.equal(api.fxWords(track,0,0,.6)[2].t,.3)
 }
 assert.equal(JSON.stringify(track),snap)
});
test('Duo · une réplique de chaque côté, le texte suit la phrase et le retour est stable',()=>{
  const tr=couplet('Très loin',1);
  const a=draw(tr,.55,'duet').words,b=draw(tr,3.55,'duet').words;
  for(const row of [a,b])assert.deepEqual(row.map(w=>w.text),['Très','loin']);
  assert.ok(a[0].x<b[0].x && a[0].y<b[0].y);
  assert.ok(a[0].y>a[1].y && b[0].y<b[1].y);
  assert.deepEqual(draw(tr,.55,'duet').words,a);
});
test('Trame · la frappe suit le mot marqué et se stabilise en mode doux',()=>{
  const tr=couplet('Les mots',1);
  const at=(t,calmCuts=false)=>draw(tr,t,'halftone',{calmCuts},640,360).words;
  const start=at(.42),end=at(.77),soft=at(.42,true);
  assert.deepEqual(start.map(w=>w.text),['LES','MOTS']);
  assert.ok(start[1].scale>end[1].scale);
  assert.ok(start[1].scale>soft[1].scale);
  assert.deepEqual(soft,at(.77,true));
  assert.deepEqual(start,at(.42))
});
test('Duo et Trame · les pages changent au départ du mot, même sur des phrases rapides',()=>{
  const text='Un Deux Trois Quatre Cinq Six Sept Huit Neuf Dix Onze Douze';
  const wordCues=[text.split(' ').map((text,i)=>({text,t:i*.12,e:(i+1)*.12}))];
  const tr={duration:1.45,cues:[{text,t:0,e:1.45}],wordCues};
  for(const mode of ['duet','halftone']){
    for(const word of wordCues[0]){
      const {words}=draw(tr,word.t+.028,mode,{fxSize:170},288,512);
      assert.ok(words.some(it=>it.text.toLowerCase()===word.text.toLowerCase()),mode+' '+word.text)
    }
  }
});
test('Pastille, Cristalline, Plume et Salve RVB · les mots rapides restent présents sur chaque page après changement de vitesse',()=>{
  const text='Toute la ville se réveille et nos voix dessinent une comète';
  const wordCues=[text.split(' ').map((text,j)=>({text,t:j*.124,e:(j+1)*.124}))];
  const tr={duration:1.6,cues:[{text,t:0,e:1.56}],wordCues};
  for(const mode of ['medallion','caustic','quill','salvo']){
    for(const speed of [.7,1,1.25,1.5]){
      for(const word of wordCues[0]){
        const sourceTime=Math.ceil((word.t+.01)/speed*24)/24*speed;
        assert.ok(sourceTime<word.e);
        const row=draw(tr,sourceTime,mode,{fxSize:160},270,480).words;
        // The circular initial and the rest of the word are painted separately.
        assert.ok(row.map(it=>it.text).join('').includes(word.text),mode+' '+speed+' × '+word.text)
      }
    }
  }
});
test('Nouveaux lettrages · un mot arabe reste entier et le chant se lit de droite à gauche',()=>{
  const text='نور القمر',tr={duration:3,cues:[{text,t:0,e:3}]};
  for(const mode of ['medallion','caustic','quill','salvo']){
    const row=draw(tr,2.4,mode,{},640,360).words;
    const a=row.find(it=>it.text==='نور'),b=row.find(it=>it.text==='القمر');
    assert.ok(a && b && a.x>b.x,mode)
  }
});
test('Nouveaux lettrages · un mot tenu reste animé, sans dérive au retour arrière',()=>{
  const tr={duration:2,cues:[{text:'Aurora',t:0,e:2}]};
  for(const mode of ['medallion','caustic','quill','salvo']){
    const pic=t=>Buffer.from(draw(tr,t,mode).cv.data());
    const early=pic(.07);
    assert.ok(!early.equals(pic(.83)),mode);
    assert.ok(early.equals(pic(.07)),mode)
  }
});
test('Salve RVB · quatre arrivées, zoom autour du bloc puis retrait du bas vers le haut',()=>{
  const tr=couplet('La ville se réveille');
  const at=t=>draw(tr,t,'salvo',{},640,360).words;
  const first=at(.23),full=at(1.48);
  assert.deepEqual(first.map(w=>w.text),['La']);
  assert.deepEqual(at(.65).map(w=>w.text),['La','ville']);
  assert.deepEqual(full.map(w=>w.text),['La','ville','se','réveille']);
  for(let i=1;i<4;i++)assert.ok(full[i].y>full[i-1].y);
  assert.ok(full[0].scale>first[0].scale);
  assert.ok(full[0].x<full[1].x && full[1].x>full[2].x);
  // The last measured syllable stops at 1.60 s, well before the cue
  // ends. The staggered release should finish before the instrumental.
  assert.deepEqual(at(1.69).map(w=>w.text),['La','ville','se']);
  assert.deepEqual(at(1.78).map(w=>w.text),['La']);
  assert.deepEqual(at(2.60),[]);
  assert.deepEqual(at(2.71),[]);
  assert.deepEqual(at(1.48),full)
});
