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
  '({defaults,project,drawScene,trackRecord,studioLayouts,lyricFxModes,drawLyricFx,himeCaptionLines,himeSrt})'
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
test('Deux traductions dans les vingt-quatre modèles, en fixe, en fondu et en défilement',()=>{
  const tr=sample();
  for(const [w,h] of formats)for(const [layout] of api.studioLayouts)for(const mode of ['still','fade','scroll']){
    const label=[w,layout,mode].join(' ');
    const {get,out}=frame(tr,1.8,mode,{layout},w,h);
    const [a,b]=checkPair(out,label);
    assert.ok(get('Le matin')?.y<a.y&&b.y<h&&a.x>0&&a.x<w,label+' '+JSON.stringify(out))
  }
});
test('Les deux traductions restent distinctes dans les 29 effets, même à 170 % et avec des marges élargies',()=>{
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

// Inspect the vertical coordinates after every canvas transform. A translation
// drawn in a fixed footer can have the correct text and still be on the wrong line.
const verses=[
  ['Aube','Dawn','Alba'],['Nuit','Night','Noche'],['Mer','Sea','Mar'],
  ['Feu','Fire','Fuego'],['Brise','Breeze','Brisa']
];
function song(languages){
  const source=verses.map(v=>v[0]);
  return Object.assign(api.trackRecord({name:'Voyage.wav'},10),{
    duration:10,cues:source.map((text,i)=>({text,t:i*2,e:i*2+2})),
    translation:{source,lines:verses.map(v=>v[1])},
    translation2:languages===3?{source,lines:verses.map(v=>v[2])}:null
  })
}
function checkStack(rows,h,label){
  for(const [i,row] of rows.entries()){
    assert.ok(row && row.alpha>0 && row.size>0 && row.y>0 && row.y<h,label+' '+JSON.stringify(rows));
    const above=rows[i-1];
    if(above)assert.ok(row.y-above.y>(row.size+above.size)*.35,label+' '+JSON.stringify([above,row]))
  }
}
test('Défilement · chaque phrase visible garde ses traductions juste en dessous dans les vingt-quatre modèles',()=>{
  assert.equal(api.studioLayouts.length,24);
  const texts=new Set(verses.flat());
  for(const languages of [2,3]){
    const tr=song(languages);
    for(const [w,h] of formats)for(const [layout] of api.studioLayouts){
      const label=[layout,w,languages].join(' ');
      const {get,out}=frame(tr,5,'scroll',{layout},w,h);
      for(const [original] of verses.slice(1,4))assert.ok(get(original),label+' '+original);
      const rows=out.filter(r=>texts.has(r.text)).sort((a,b)=>a.y-b.y);
      const expected=verses.filter(([original])=>get(original)).flatMap(v=>v.slice(0,languages));
      assert.deepEqual(rows.map(r=>r.text),expected,label);
      checkStack(rows,h,label)
    }
  }
});
test('Défilement · les deux blocs remontent ensemble, sans saut au changement de phrase',()=>{
  for(const languages of [2,3]){
    const tr=song(languages),before=JSON.stringify(tr);
    const keys=verses.slice(1,3).flatMap(v=>v.slice(0,languages));
    for(const [w,h] of formats)for(const [layout] of api.studioLayouts)for(const karaokeOn of [false,true]){
      // The wipe can hold the old verse until its last word. Without the
      // wipe the new verse can enter early. Both paths must travel smoothly.
      const switchAt=karaokeOn?4:3.75,after=switchAt+.00001;
      let prev;
      for(const t of [3.7,switchAt-.00001,after,4.08,4.2]){
        const label=[layout,w,languages,karaokeOn,t].join(' ');
        const rows=keys.map(frame(tr,t,'scroll',{layout,karaokeOn},w,h).get);
        checkStack(rows,h,label);
        if(prev)for(const [i,row] of rows.entries()){
          const dy=prev[i].y-row.y;
          if(t===after)assert.ok(Math.abs(dy)<.05,label+' saut de '+row.text+' '+dy);
          else assert.ok(dy>0,label+' '+row.text+' reste à '+row.y)
        }
        prev=rows
      }
    }
    assert.equal(JSON.stringify(tr),before)
  }
});
test('Défilement · un vers sans traduction ne décale ni ses voisins ni la seconde langue',()=>{
  const tr=song(3);
  tr.translation.lines[1]='';
  tr.translation.lines[2]='';
  tr.translation2.lines[2]='';
  tr.translation2.lines[3]='FIRE';
  for(const [w,h] of formats)for(const layout of ['mist-player','caption-film']){
    const label=[layout,w].join(' ');
    const {get}=frame(tr,5,'scroll',{layout},w,h);
    checkStack(['Nuit','Noche','Mer','Feu','Fire'].map(get),h,label);
    for(const text of ['Night','Sea','Mar','FIRE'])assert.equal(get(text),undefined,label+' '+text)
  }
});
test('Défilement · une troisième langue partielle ne fait pas sauter les phrases voisines',()=>{
  const tr=song(3);
  tr.translation2.lines=['','','','Fuego','Brisa'];
  // At 4 s the first Spanish line enters the queue. At 6 s it takes focus.
  // Neither change may shift the two blocks that were already on screen.
  for(const [w,h] of formats)for(const [layout] of api.studioLayouts)for(const karaokeOn of [false,true]){
    for(const i of [2,3]){
      const start=tr.cues[i].t-(karaokeOn?0:.25);
      const at=t=>frame(tr,t,'scroll',{layout,karaokeOn},w,h);
      const before=at(start-.00001),after=at(start+.00001);
      const keys=verses.slice(i-1,i+1).flat().filter(key=>key!=='Noche'&&key!=='Mar');
      const label=[layout,w,karaokeOn,start].join(' ');
      checkStack(keys.map(before.get),h,label);
      checkStack(keys.map(after.get),h,label);
      for(const key of keys){
        const dy=after.get(key).y-before.get(key).y;
        assert.ok(Math.abs(dy)<.05,label+' saut de '+key+' '+dy)
      }
    }
  }
});
test('Défilement · les longues phrases et leurs traductions se lisent dans le même ordre après un saut',()=>{
  const words=[
    'Soleil sur la ville au bord de la mer tandis que les barques reviennent une à une au petit port près du phare dans les dernières lueurs du crépuscule',
    'Sunlight over the town by the sea as the little fishing boats return one by one to the harbour under the lighthouse in the last light of twilight',
    'Atardecer sobre la ciudad junto al mar mientras los pequeños barcos vuelven uno a uno al puerto bajo el faro en las últimas luces del ocaso'
  ];
  for(const languages of [2,3]){
    const tr=sample(words[0],words[1],languages===3?words[2]:'');
    for(const [w,h] of formats)for(const [layout] of api.studioLayouts){
      const label=[layout,w,languages].join(' ');
      const at=t=>{
        const {out}=frame(tr,t,'scroll',{layout,textSize:150},w,h);
        // Some discs print the artist name one letter at a time.
        const rows=words.slice(0,languages).map(text=>out.find(r=>r.text===text||
          (t<1?text.startsWith(r.text+' '):text.endsWith(' '+r.text))));
        checkStack(rows,h,label+' '+t);
        return rows
      };
      const early=at(.05);
      at(3.95);
      assert.deepEqual(at(.05),early,label)
    }
  }
});

test('Langue affichée · le groupe sortant se fond sans saut quand la phrase suivante entre en avance',()=>{
  const tr=song(3);
  for(const [w,h] of formats)for(const [layout] of api.studioLayouts){
    for(const [view,kept,hidden] of [['translation','Dawn','Alba'],['translation2','Alba','Dawn']]){
      tr.translationView=view;
      const label=[layout,w,view].join(' ');
      const at=t=>frame(tr,t,'scroll',{layout,karaokeOn:false},w,h);
      const before=at(3.74999),after=at(3.75001),fading=at(3.81),gone=at(3.95);
      for(const text of ['Aube',kept]){
        const a=before.get(text),b=after.get(text),c=fading.get(text);
        assert.ok(a && b && c,label+' '+text);
        assert.ok(Math.abs(a.y-b.y)<.05 && Math.abs(a.alpha-b.alpha)<.01,label);
        assert.ok(c.y<b.y && c.alpha>0 && c.alpha<b.alpha,label);
        assert.equal(gone.get(text),undefined,label)
      }
      for(const shot of [before,after,fading,gone])assert.equal(shot.get(hidden),undefined,label)
    }
  }
});
test('Langue affichée · l’anticipation ne saute pas à la dernière page du texte en cours',()=>{
  const tr=song(3);
  tr.translationView='translation2';
  const long='Les yeux ouverts nous marchons sous la lune dans les rues sombres avec quelques mots oubliés au bord de la mer';
  tr.cues[1].text=tr.translation.source[1]=tr.translation2.source[1]=long;
  for(const layout of ['mist-player','winter-player','sky-deck','caption-film']){
    const at=t=>frame(tr,t,'scroll',{layout});
    const page=shot=>shot.out.find(row=>row.text.length>2 && long.includes(row.text));
    const before=at(3.74999),after=at(3.75001);
    assert.ok(page(before) && page(after),layout);
    assert.equal(page(after).text,page(before).text,layout);
    checkStack([page(after),after.get('Noche')],512,layout)
  }
});
test('SRT · respecter la fin automatique avant le silence et le choix de langue propre à l’export',()=>{
  const tr=sample();
  tr.translationView='translation2';
  tr.cueKind='recognized';tr.cueMode='auto';tr.cues=[{t:0,text:'Le matin'}];
  tr.wordCues=[[{text:'Le',t:0,e:.4},{text:'matin',t:.4,e:.85}]];
  const seq={parts:[{track:tr,start:0,end:8}],duration:8,speed:2};
  const srt=mode=>api.himeSrt(seq,mode).replaceAll('\r','');
  for(const layout of ['mist-player','caption-film']){
    const live=frame(tr,.8,'scroll',{layout});
    assert.ok(live.get('Mañana')&&!live.get('Morning'),layout);
    assert.equal(frame(tr,2,'scroll',{layout}).get('Mañana'),undefined,layout)
  }
  assert.equal(srt('all'),'1\n00:00:00,000 --> 00:00:00,425\nLe matin\nMorning\nMañana\n');
  assert.equal(srt('translation'),'1\n00:00:00,000 --> 00:00:00,425\nMorning\n');
  tr.cues[0].e=2;
  assert.match(srt('translation2'),/--> 00:00:01,000\nMañana/);
  delete tr.cues[0].e;tr.cueMode='manual';
  assert.match(srt('original'),/--> 00:00:04,000\nLe matin/)
});
test('SRT multilingue · les accents composés et décomposés ne doublent pas les sous-titres',()=>{
  const tr=sample('Lumière','LUMIÈRE'.normalize('NFD'),'Brume');
  const seq={parts:[{track:tr,start:0,end:8}],duration:8};
  assert.deepEqual(Array.from(api.himeCaptionLines(tr,0)),['Brume']);
  assert.equal(api.himeSrt(seq,'all').replaceAll('\r',''),'1\n00:00:00,000 --> 00:00:04,000\nLumière\nBrume\n')
});
