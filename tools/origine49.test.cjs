'use strict';
// Run the production Canvas paths directly, including the frame renderer used
// by the encoder. No wall clock, network, audio device or browser is needed.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const crypto=require('node:crypto');
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require('@napi-rs/canvas');
const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const a=source.indexOf(first),b=source.indexOf(last,a+first.length);
  assert.ok(a>=0&&b>a,first);
  return source.slice(a,b)
}
// Include temporary text masks in the Unicode checks, even when the visible
// canvas only receives the resulting texture via drawImage.
let painted;
function surface(w=300,h=150){
  const cv=createCanvas(w,h),c=cv.getContext('2d'),fill=c.fillText;
  c.fillText=function(text,...rest){
    painted?.push(text);
    return fill.call(this,text,...rest)
  };
  return cv
}
const context=vm.createContext({
  crypto:crypto.webcrypto,URL,URLSearchParams,File,Blob,TextDecoder,TextEncoder,performance,console,
  Path2D,DOMMatrix,ImageData,HTMLCanvasElement:CanvasElement,OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement:()=>surface()},
  location:{search:''},navigator:{},window:{},defaultArt:createCanvas(8,8)
});
const api=vm.runInContext([
  part('const $ =','function el('),
  part('const themes =','const artURL'),
  part('function getImage(id)','function makeWavDemo('),
  part('function normalize(p)','function downloadBlob('),
  part('function neededIds(','function releaseUnusedMedia('),
  part('async function readProject(','// Positions use playlist time'),
  part('const particleSprites','if (window.ResizeObserver)'),
  part('const studioLayouts','let galleryKey'),
  part('function sungTokens','function lyricLanguage'),
  part('const himeFiller =','function himeMoveWords('),
  part('// EXPRESS-BEGIN','// EXPRESS-END').replace(/^himeBindDetection\(\);?$/gm,''),
  '({defaults,project,files,rhythmFiles,trackRecord,makeTimeline,projectBlob,readProject,'+
  'lyricWindow,fxState,drawScene,studioLayouts,lyricFxModes,drawLyrics,drawLyricFx,renderFrame,normalize,setExport:on=>{exporting=motionExact=on}})'
].join('\n;\n'),context);
const modes=[
  'stagger-text-rise','letter-swing','rolling-letters','popcorn-text','text-dither','pixel-bulge',
  'skew-in-text-effect','type-sequence','letter-drop','text-emerge','focus-reveal','falling-text',
  'infinite-text-passage','cube-roll-letter-role','blob-text-reveal','scroll-text-reveal',
  'smokytext','shiny-pill','typewriter','random-letter-swap','scrambletext','flickertext',
  'textmorph','meshtexthover'
];
const opts={
  ...api.defaults,layout:'caption-film',lyricsOn:true,filmTitles:false,motion:false,
  fxPlace:'center',fxSize:125,fxInk:'#ffffff',fxAccent:'#2fe7ac',karaokeOn:false
};
function song(text,marks){
  const track=api.trackRecord({name:'Voyage.wav'},3);
  track.lyrics=text;
  track.cueKind='timed';
  track.cues=[{text,t:0,e:2.5},{text:'',t:2.5,e:3}];
  if(marks)track.wordCues=[text.split(' ').map((text,i)=>({text,t:marks[i],e:marks[i+1]}))];
  return track
}
const track=song('Au petit matin',[0,.48,1.12,2.5]);
function render(mode,song,t,{w=384,h=216,slot,...settings}={}){
  const cv=createCanvas(w,h),c=cv.getContext('2d');
  const s={...opts,lyricMotion:mode,inSlot:!!slot,...settings};
  api.drawLyricFx(c,cv,song,t,s,.44,null,slot);
  assert.equal(c.globalAlpha,1,mode);
  assert.equal(c.globalCompositeOperation,'source-over',mode);
  assert.ok(c.getTransform().isIdentity,mode);
  return Buffer.from(cv.data())
}
function coverage(pixels,width,slot){
  let count=0;
  for(let i=3;i<pixels.length;i+=4){
    if(!pixels[i])continue;
    if(slot){
      const x=(i>>2)%width,y=Math.floor((i>>2)/width);
      if(x<slot.x||x>=slot.x+slot.w||y<slot.y||y>=slot.y+slot.h)return -1
    }
    count++
  }
  return count
}

test('Les 24 animations ont chacune un mouvement propre et retrouvent la même image après un saut',()=>{
  const seen=new Map();
  for(const mode of modes){
    assert.ok(api.lyricFxModes.includes(mode),mode);
    const signature=crypto.createHash('sha256');
    for(const [w,h] of [[384,216],[216,384]]){
      const at=t=>render(mode,track,t,{w,h});
      const frames=[.064,.29,.55,1.18,1.67].map(at);
      assert.ok(frames.every(frame=>coverage(frame,w)>15),mode+' · image vide en '+w+' × '+h);
      assert.ok(frames.some(frame=>!frame.equals(frames[0])),mode+' · immobile');
      assert.equal(coverage(at(2.68),w),0,mode+' · silence explicite');
      assert.ok(at(.29).equals(frames[1]),mode+' · retour en arrière');
      for(const frame of frames)signature.update(frame)
    }
    const key=signature.digest('hex');
    assert.ok(!seen.has(key),mode+' identique à '+seen.get(key));
    seen.set(key,mode)
  }
  assert.equal(seen.size,24)
});

test('L’intensité module chaque effet et les anciennes sauvegardes reçoivent le réglage standard',()=>{
  const restore=lyricIntensity=>api.normalize({settings:{lyricIntensity},tracks:[]}).settings.lyricIntensity;
  assert.equal(restore(undefined),100);
  assert.equal(restore(-1),0);
  assert.equal(restore(142),140);
  for(const mode of modes){
    const changed=[.08,.24,.55,1.22].some(t=>
      !render(mode,track,t,{lyricIntensity:0}).equals(render(mode,track,t,{lyricIntensity:140})));
    assert.ok(changed,mode+' · curseur sans effet')
  }
});

test('Les paroles restent dans le cadre réservé au texte, y compris à 170 % et sur une phrase longue',()=>{
  const text='Écoute les étoiles sur la mer, regarde la lumière se poser dans les roseaux';
  const tr=song(text),original=JSON.stringify(tr);
  const slot={x:83,y:63,w:201,h:62};
  for(const mode of modes){
    for(const t of [.18,1.2,2.38]){
      const pixels=render(mode,tr,t,{slot,w:320,h:180,fxSize:170,lyricIntensity:140,karaokeOn:true,karaokeGuide:'underline'});
      const n=coverage(pixels,320,slot);
      assert.ok(n>8,mode+' à '+t+' s · '+(n<0?'débordement du cadre':'paroles invisibles'))
    }
  }
  assert.equal(JSON.stringify(tr),original)
});

test('Les accents du karaoké suivent les mots brefs et répétés, de la première à la dernière syllabe',()=>{
  const marks=[0,.17,.3,.81,1.07,1.2,1.68,1.99,2.34,2.5];
  const tr=song('La la nuit se lève et la lune rit',marks);
  const original=JSON.stringify(tr);
  for(const mode of modes){
    for(const {text,t,e} of tr.wordCues[0]){
      const at=color=>render(mode,tr,(t+e)/2,{karaokeOn:true,karaokeGuide:'word',fxAccent:color,lyricCase:'upper'});
      // A missed word leaves the two otherwise identical frames unchanged.
      assert.ok(!at('#10efaa').equals(at('#ef1070')),mode+' · '+text+' à '+t+' s')
    }
  }
  assert.equal(JSON.stringify(tr),original)
});

test('À 1,5× et 24 images par seconde, les enchaînements rapides restent visibles dans les deux cadres',()=>{
  const tr=api.trackRecord({name:'Dense.wav'},3.2);
  const lines=['La nuit glisse','Nos','yeux','voyagent','sans bruit',
    'Entends-tu les vagues couvrir nos voix encore','les étoiles nous entraînent dans la nuit'];
  const starts=[0,.73,.85,.98,1.24,1.60,2.52,3.2];
  tr.cues=lines.map((text,k)=>({text,t:starts[k],e:starts[k+1]}));
  tr.lyrics=lines.join('\n');
  const cv=surface(360,202),c=cv.getContext('2d');
  for(const mode of modes){
    for(const slot of [null,{x:122,y:64,w:184,h:62}]){
      const settings={...opts,lyricMotion:mode,fxSize:160,inSlot:!!slot,playbackSpeed:1.5};
      const frames=Math.floor(tr.duration*24/settings.playbackSpeed);
      for(let i=0;i<frames;i++){
        const t=i/24*settings.playbackSpeed;
        c.clearRect(0,0,cv.width,cv.height);
        api.drawLyricFx(c,cv,tr,t,settings,.44,null,slot);
        const count=coverage(cv.data(),cv.width,slot);
        assert.ok(count>8,mode+' à '+t+' s · '+(count<0?'hors cadre':'image vide'))
      }
    }
  }
});

test('Unicode · les accents composés et les pictogrammes reliés restent groupés pendant le mouvement',()=>{
  const tr=song('e\u0301toile👩🏽‍🚀 demain');
  const cv=surface(384,216),c=cv.getContext('2d');
  for(const mode of modes){
    const words=[];
    try{
      painted=words;
      for(const t of [.12,.87,1.6])api.drawLyricFx(c,cv,tr,t,{...opts,lyricMotion:mode,lyricCase:'original'})
    }finally{painted=null}
    assert.ok(words.some(word=>word.includes('👩🏽‍🚀')),mode+' · emoji absent');
    assert.ok(words.some(word=>word.normalize('NFC').includes('é')),mode+' · accent absent');
    for(const word of words){
      const remainder=word.replaceAll('👩🏽‍🚀','');
      assert.doesNotMatch(remainder,/[\u200d👩🏽🚀\p{Surrogate}]|^\p{M}/u,mode+' · '+word)
    }
  }
});

test('La copie .hime et le rendu pour l’export conservent les animations à vitesse variable',async()=>{
  api.project.tracks=[track];api.project.selected=track.id;
  const audio=new File(['fixture'],track.fileName,{type:'audio/wav'});
  api.files.set(track.fileId,audio);api.rhythmFiles.set(audio,{curve:null});
  const draw=(p,songTime,output)=>{
    const seq=api.makeTimeline(p.tracks,p.settings),cv=createCanvas(384,216);
    const t=output?songTime/seq.speed*seq.speed:songTime;
    api.setExport(output);
    try{api.renderFrame(cv,t,seq,p.settings)}finally{api.setExport(false)}
    return Buffer.from(cv.data())
  };
  for(const mode of modes){
    for(const playbackSpeed of [.85,1.25]){
      const s={...opts,lyricMotion:mode,playbackSpeed,lyricIntensity:64,karaokeOn:true,karaokeGuide:'letters',lyricCase:'lower'};
      api.project.settings=s;
      const t=playbackSpeed*.75;
      const preview=draw(api.project,t,false);
      const {p}=await api.readProject(api.projectBlob());
      assert.equal(p.settings.lyricMotion,mode);
      assert.equal(p.settings.playbackSpeed,playbackSpeed);
      assert.equal(p.settings.lyricIntensity,64);
      assert.ok(preview.equals(draw(p,t,true)),mode+' · dérive à '+playbackSpeed+'×');
      p.settings.lyricsOn=false;
      assert.ok(!preview.equals(draw(p,t,true)),mode+' · paroles absentes de la vidéo')
    }
  }
});

test('Silences mesurés · aucune anticipation avant le chant, à la respiration ou avant la reprise',()=>{
  const tr=Object.assign(song('La mer'),{
    duration:5,cues:[{t:1,e:3,text:'La mer'},{t:3.5,e:5,text:'Après'}],
    wordCues:[[{text:'La',t:1.25,e:1.7},{text:'mer',t:2.55,e:2.87}],[{text:'Après',t:3.5,e:5}]]
  });
  api.project.tracks=[tr];
  for(const lyricMotion of [...api.lyricFxModes,'scroll','still','fade']){
    const s={...opts,lyricMotion};
    for(const t of [.96,1.1,2.1,3.35]){
      const cv=surface(384,216),c=cv.getContext('2d');
      if(api.lyricFxModes.includes(lyricMotion))api.drawLyricFx(c,cv,tr,t,s,.44);
      else api.drawLyrics(c,tr,t,s,'sans-serif',180,32,326,168,false);
      assert.equal(coverage(cv.data(),384),0,lyricMotion+' · '+t)
    }
    assert.ok(api.fxState(tr,1.46,s));
    assert.ok(api.fxState(tr,2.73,s))
  }
  for(const [layout] of api.studioLayouts){
    const cv=surface(384,216);
    try{
      painted=[];
      for(const lyricMotion of ['scroll','still','fade']){
        const s={...opts,layout,lyricMotion};
        for(const t of [.96,1.1,2.1,3.35])api.drawScene(cv.getContext('2d'),cv,tr,t,s)
      }
      assert.doesNotMatch(painted.join(' '),/la mer|après/iu,layout)
    }finally{painted=null}
  }
});

test('Fin du chant · un extrait au milieu de la phrase garde son débit et les quatre sorties sont distinctes',()=>{
  const tr=song('Au petit matin',[0,.48,1.12,2.5]);
  api.project.tracks=[tr];
  const cut={...opts,lyricOutro:'rise',lyricCutStart:.25,lyricCutEnd:1};
  const state=api.fxState(tr,.95,cut);
  assert.ok(state.alpha<.2);
  assert.equal(state.win.current.text,'Au petit');
  assert.equal(state.words.map(w=>w.text).join(' '),'Au petit');
  assert.equal(state.words.at(-1).t,.48);
  assert.equal(api.fxState(tr,.95,opts).alpha,1);
  assert.equal(tr.cues[0].text,'Au petit matin');
  assert.equal(api.fxState(tr,1,cut),null);
  const clipped=Object.assign({},tr,{duration:1});
  assert.equal(api.fxState(clipped,.95,opts).alpha,state.alpha);
  for(const lyricMotion of ['negative','stagger-text-rise','scroll','still']){
    const hashes=new Set();
    for(const lyricOutro of ['none','fade','rise','close']){
      const s={...opts,lyricMotion,lyricOutro};
      api.project.settings=s;
      const seq=api.makeTimeline([tr],s),cv=surface(384,216);
      Object.assign(seq,{duration:.75,excerpt:true});
      seq.parts[0].start=-.25;
      api.renderFrame(cv,.66,seq,s);
      hashes.add(crypto.createHash('sha256').update(cv.data()).digest('hex'))
    }
    assert.equal(hashes.size,4,lyricMotion)
  }
});

test('Une coupe dans un groupe de caractères ne conserve que les syllabes chantées',()=>{
  const tr=song('星空の歌');
  tr.wordCues=[[...'星空の歌'].map((text,i)=>({text,t:i*.5,e:(i+1)*.5}))];
  for(const [end,expected] of [[.9,'星空'],[2.5,'星空の歌'],[.45,'星'],[2.5,'星空の歌']]){
    const {words,win}=api.fxState(tr,.2,{...opts,lyricCutEnd:end});
    assert.equal(win.current.text,expected);
    assert.equal(words.map(w=>w.text).join(''),expected);
    assert.equal(words.at(-1).e,expected.length*.5)
  }
});

test('Le dernier vers est tronqué à la fin du son même sans repère vide après lui',()=>{
  const tr=song('Au petit matin',[0,.48,1.12,2.5]);
  tr.duration=1;
  tr.cues.length=1;
  for(const end of [2.5,undefined]){
    tr.cues[0].e=end;
    const state=api.fxState(tr,.85,opts);
    assert.equal(state.win.current.text,'Au petit');
    assert.equal(state.words.map(w=>w.text).join(' '),'Au petit');
    assert.equal(state.words.at(-1).t,.48)
  }
});
