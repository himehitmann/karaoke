'use strict';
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
  '({defaults,project,drawScene,trackRecord,studioLayouts,drawLyricFx})'
].join('\n;\n'),context);
const title=['Le ciel','La terre','La mer','La brise','La nuit'];
const tr=Object.assign(api.trackRecord({name:'Voyage.wav'},10),{
  duration:10,cues:title.map((text,i)=>({text,t:i*2,e:i*2+2}))
});
function render(track,t,opts={},w=360,h=640){
  const cv=createCanvas(w,h),c=cv.getContext('2d'),out=[],drawing=c.fillText;
  const s={...api.defaults,filmTitles:false,templateInk:'#fffdf8',templateAccent:'#ffe28c',
    layout:'caption-film',lyricMotion:'scroll',lyricsOn:true,karaokeOn:false,...opts};
  api.project.tracks=[track];api.project.settings=s;
  c.fillText=function(text,x,y,...args){
    const m=c.getTransform(),px=Number(c.font.match(/([.\d]+)px/)?.[1]);
    out.push({text,x:m.a*x+m.c*y+m.e,y:m.b*x+m.d*y+m.f,alpha:c.globalAlpha,size:px*m.d});
    return drawing.call(c,text,x,y,...args)
  };
  if(['capsule','prism','shutter'].includes(s.lyricMotion))api.drawLyricFx(c,cv,track,t,s,.8);
  else api.drawScene(c,cv,track,t,s,false,1);
  assert.equal(c.globalAlpha,1);
  return {cv,out,get:key=>out.find(r=>r.text===key)}
}
test('Défilement · ligne active, historique réduit et ligne à venir dans les vingt-quatre modèles',()=>{
  const all=api.studioLayouts.map(([name])=>name);
  assert.equal(all.length,24);
  for(const [w,h] of [[640,360],[360,640]])for(const layout of all){
    const {get,out}=render(tr,5,{layout},w,h);
    const [past,live,next]=title.slice(1,4).map(get);
    assert.ok(past && live && next,layout+' '+w+' '+JSON.stringify(out.map(s=>s.text)));
    assert.ok(past.y<live.y && next.y>live.y,layout);
    if(layout==='mist-player'){
      // Equal-size neighbours on the player, with a symmetrical fade to the edges.
      assert.ok(past.size<live.size && past.size>live.size*.9 && Math.abs(next.size-past.size)<.1);
      assert.ok(get(title[0]).alpha<past.alpha && past.alpha<live.alpha);
      assert.ok(get(title[4]).alpha<next.alpha && next.alpha<live.alpha);
      continue
    }
    assert.ok(past.size<live.size*.60 && next.size<live.size && next.size>past.size,layout);
    assert.ok(past.alpha<next.alpha && live.alpha>next.alpha,layout)
  }
});
test('Défilement · aucune rupture au départ chanté, y compris si le dernier mot précédent est tenu',()=>{
  const original=JSON.stringify(tr);
  for(const karaokeOn of [true,false]){
    let prior=Infinity;
    for(const t of [3.7,3.8,3.9,3.99,4,4.01,4.1,4.2]){
      const {get}=render(tr,t,{karaokeOn});
      const {y}=get(title[2]);
      assert.ok(y<prior,'La phrase ne remonte pas à '+t+' s');
      if(t===4)assert.ok(prior-y<1.6);
      prior=y
    }
    const a=render(tr,3.99999,{karaokeOn}),b=render(tr,4.00001,{karaokeOn});
    for(const q of title.slice(1,4))assert.ok(Math.abs(a.get(q).y-b.get(q).y)<.03)
  }
  assert.equal(original,JSON.stringify(tr))
});
test('Défilement · le blanc horodaté et le silence musical séparent les deux séquences',()=>{
  for(const cues of [
    [{t:0,e:2,text:'Aube'},{t:2,e:4,text:''},{t:4,e:5,text:'Soir'}],
    [{t:0,e:2,text:'Aube'},{t:4,e:5,text:'Soir'}]
  ]){
    const song={...tr,cues};
    assert.equal(render(song,1).get('Soir'),undefined);
    assert.deepEqual(render(song,3).out,[]);
    assert.equal(render(song,4.5).get('Aube'),undefined)
  }
});
test('Défilement · un vers de douze mots suit les départs réels et conserve la traduction',()=>{
  const text='Soleil des villes derrière les collines les routes sont encore une histoire';
  const tokens=text.split(' '),track={...tr,cues:[{t:0,e:10,text}],translation:{source:[text],lines:['Sunlight']},
    wordCues:[tokens.map((text,j)=>({text,t:j*.72,e:(j+1)*.72}))]};
  for(const [w,h] of [[288,512],[512,288],[320,320]])for(const capPlace of ['high','middle','low']){
    const s={capPlace,textSize:160,subBottom:30,subRight:18,karaokeOn:true};
    const early=render(track,.25,s,w,h),late=render(track,8.42,s,w,h);
    assert.match(early.out.map(q=>q.text).join(' '),/Soleil/);
    assert.match(late.out.map(q=>q.text).join(' '),/histoire/);
    for(const a of [early,late]){
      assert.equal(a.out.filter(q=>q.text==='Sunlight').length,1);
      assert.ok(a.out.every(q=>q.y>=h*.10 && q.y<=h*.7))
    }
    assert.ok(render(track,8.42,s,w,h).cv.toBuffer('image/png').equals(late.cv.toBuffer('image/png')))
  }
});
test('Capsule, Prisme et Volet · trois rendus distincts, synchrones et répétables après un saut',()=>{
  const frames=new Set();
  for(const lyricMotion of ['capsule','prism','shutter']){
    const frame=t=>render(tr,t,{lyricMotion}).cv.toBuffer('image/png');
    const before=frame(.6);
    assert.ok(!frame(1.05).equals(before));
    assert.ok(frame(.6).equals(before));frames.add(before.toString('base64'))
  }
  assert.equal(frames.size,3)
});

test('Lecteur brume · sept lignes défilent autour de la phrase chantée',()=>{
  const cues=Array.from({length:9},(_,i)=>({text:'Couplet '+i,t:i*2,e:i*2+2}));
  for(const [w,h] of [[640,360],[360,640]]){
    const {out}=render({...tr,cues,duration:18},9,{layout:'mist-player'},w,h);
    const rows=out.filter(x=>x.text.startsWith('Couplet ')).sort((a,b)=>a.y-b.y);
    assert.deepEqual(rows.map(x=>x.text),cues.slice(1,8).map(x=>x.text));
    for(let i=1;i<7;i++){
      assert.ok(rows[i].y>rows[i-1].y+rows[i].size);
      assert.ok(i<=3?rows[i].alpha>rows[i-1].alpha:rows[i].alpha<rows[i-1].alpha)
    }
  }
});

test('Une phrase longue reste lisible jusqu’au dernier mot sur chaque mise en page',()=>{
  const text='Début '+('chanter ensemble '.repeat(58))+'finale';
  const words=text.split(' '),track={...tr,duration:25,cues:[{text,t:0,e:25}],
    wordCues:[words.map((text,i)=>({text,t:i*.2,e:i===words.length-1?25:(i+1)*.2}))]};
  const missing=[];
  for(const [layout] of api.studioLayouts){
    for(const [lyricMotion,karaokeOn,playbackSpeed] of [['still',false,.8],['fade',true,1.25]]){
      const read=t=>render(track,t,{layout,lyricMotion,karaokeOn,playbackSpeed,karaokeGuide:'word'},640,360)
        .out.map(row=>row.text).join(' ');
      const last=read(24),first=read(.01);
      // Word highlight draws the active part over the base row. A reset
      // cursor on the second page would leave the last word unhighlighted.
      const copies=karaokeOn?2:1;
      if(last.match(/finale/giu)?.length!==copies || first.match(/début/giu)?.length!==copies || /…/.test(first+last))
        missing.push(layout+' '+lyricMotion)
    }
  }
  assert.deepEqual(missing,[])
});

test('Le défilement respecte les pauses mesurées même à deux lignes de distance',()=>{
  const track={...tr,cues:title.map((text,i)=>({text,t:i*2})),
    wordCues:title.map((text,i)=>text.split(' ').map((text,j)=>({text,t:i*2+j*.4,e:i*2+(j===0?.4:i===1?.7:2)})))};
  const before=render(track,.9,{layout:'mist-player'}),after=render(track,6.9,{layout:'mist-player'});
  assert.ok(before.get(title[1]) && after.get(title[2]));
  assert.equal(before.get(title[2]),undefined);
  assert.equal(after.get(title[1]),undefined);
});

test('Une ligne voisine partiellement hors extrait reste masquée avant son tour',()=>{
  const s={layout:'mist-player',lyricCutStart:1,lyricCutEnd:5};
  const {get}=render(tr,2.4,s);
  assert.ok(get(title[1]));
  assert.equal(get(title[0]),undefined);
  assert.equal(get(title[2]),undefined);
});

test('Une traduction dense commence et finit avec le chant mesuré, même après un saut',()=>{
  const text='Premier dernier',translation='Start '+('follow the rhythm '.repeat(24))+'finish';
  const track={...tr,cues:[{t:0,e:10,text}],translation:{source:[text],lines:[translation]},
    wordCues:[[{text:'Premier',t:2,e:3.5},{text:'dernier',t:3.5,e:5}]]};
  for(const lyricMotion of ['scroll','still','fade']){
    const s={lyricMotion,karaokeOn:true};
    const read=t=>render(track,t,s,360,640).out.map(row=>row.text).join(' ');
    assert.match(read(4.99),/finish/);
    assert.match(read(2.01),/Start/);
    assert.doesNotMatch(read(1.9)+' '+read(5.5),/Start|finish|rhythm|follow/);
  }
});
