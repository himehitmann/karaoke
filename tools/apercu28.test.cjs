'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
test('Chargement · pochette originale préchargée, partagée et intégrée hors connexion',()=>{
  const read=name=>fs.readFileSync(path.join(__dirname,'..',name));
  const cover=read('exemples/pochette.webp'),digest=require('node:crypto').createHash('sha256').update(cover).digest('hex');
  const html=read('index.html').toString(),offline=read('Hime-Lyrics-Studio.html').toString();
  const url='./exemples/pochette.webp?v='+digest.slice(0,12);
  assert.ok(html.includes('id="studioCover" rel="preload" href="'+url+'" as="image"'));
  assert.equal(offline.split('data:image/webp;base64,'+cover.toString('base64')).length,2);
  assert.ok(!src.includes(cover.toString('base64')));
  const item=JSON.parse(read('offline-assets.json')).files.find(f=>f.path==='exemples/pochette.webp');
  assert.equal(item.sha256,digest);assert.equal(item.mime,'image/webp');
  const load=src.slice(src.indexOf('const artURL ='),src.indexOf('const defaultArt ='));
  assert.equal(Function('$',load+';return coverThumbURL')(()=>({href:url})),url)
});
const part=(first,last)=>{
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0 && b>a,first);
  return src.slice(a,b)
};
test('Aperçu · aucune photo de démonstration pour un son seul ou un média absent',()=>{
  const photo={},files=new Map([['photo',{}]]),images=new Map([['photo',photo]]);
  const get=Function('files','imageCache','defaultArt',part('function getImage(id)','function dimensions(')+';return getImage')(files,images,{});
  assert.equal(get(),null);
  assert.equal(get('absent'),null);
  assert.equal(get('photo'),photo);
});
function monitor({storage=new Map(),mode,speed=1,delay=.075,observer=true}={}){
  const frames=[],audio=[],queue=[],buttons={},listeners={};
  const screen={width:1920,height:1080};
  let reads=0,painted=0,time=0,cost=0,observe;
  const $=id=>buttons[id]??={
    focus(){},addEventListener:(k,fn)=>listeners[id+k]=fn,
    getBoundingClientRect:()=>{reads++;return screen}
  };
  const ctx={
    $,document:{timeline:{currentTime:0}},performance:{now:()=>time},
    window:{ResizeObserver:observer,devicePixelRatio:1,addEventListener:(key,fn)=>listeners[key]=fn},
    ResizeObserver:class {constructor(fn){observe=fn}observe(){}},
    localStorage:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v)},
    closeMenu(){},outputDelay:()=>delay,paintSeek:()=>painted++,
    requestAnimationFrame:cb=>queue.push(cb),
    renderFrame:(c,t)=>{frames.push([t,c.width,c.height]);time+=cost},himeGuide(){},
    previewCtx:{currentTime:0},atTime:()=>null,
    previewAudio:{set:(...args)=>audio.push(args)},lineup:{speed,duration:3600},
    project:{settings:{format:'wide',fps:60,resolution:2160}}
  };
  const code=[
    'let playing=true,exporting=false,wordLoop=null,position=0,anchorTime=0,raf=0;',
    part('const clamp =','const uid ='),
    part('function dimensions(','function makeTimeline('),
    part('let previewScale =','let focusPinId='),
    part('function playLoop()', 'async function playPlaylist('),
    part('const previewModeKey=','$("renameProject").onclick'),
    part('$("seek").addEventListener("pointerdown"','$("screen").onclick'),
    'return {playLoop,previewFrame,drawPreview,playing:x=>playing=x,at:t=>position=t,mode:()=>previewMode}'
  ].join('\n');
  const app=Function(...Object.keys(ctx),code)(...Object.values(ctx));
  const size=(width,height)=>observe?.([{contentRect:{width,height}}]);
  size(screen.width,screen.height);
  const choose=v=>$('previewMode').onchange({target:{value:v}});
  if(mode)choose(mode);
  return {...app,frames,audio,listeners,choose,ctx,size,
    counts:()=>({reads,painted}),cost:v=>cost=v,flush:()=>queue.splice(0).forEach(fn=>fn()),
    step(ms){ctx.document.timeline.currentTime=time=ms;ctx.previewCtx.currentTime=ms/1000;queue.length=0;app.playLoop()}
  }
}
test('Aperçu · la cadence de dessin ne modifie ni le son ni la compensation de latence',()=>{
  for(const [mode,fps] of [['auto',30],['eco',24],['smooth',60]])for(const hz of [60,90,120,144]){
    const f=monitor({mode,speed:1.25});
    for(let i=0;i<10*hz;i++)f.step(1000*i/hz);
    assert.equal(f.frames.length,10*fps,mode+' sur '+hz+' Hz');
    assert.equal(f.audio.length,10*hz);
    assert.deepEqual(f.counts(),{reads:0,painted:10*fps});
    for(let i=0;i<f.frames.length;i++){
      const expected=Math.max(0,(i/fps-.075)*1.25);
      assert.ok(Math.abs(f.frames[i][0]-expected)<1.25/hz+.001);
      assert.equal(f.frames[i][1],mode==='eco'?720:1920)
    }
    assert.equal(f.ctx.project.settings.fps,60);assert.equal(f.ctx.project.settings.resolution,2160)
  }
});
test('Aperçu · mouvement du curseur, retour en arrière et reprise après suspension',()=>{
  const f=monitor();
  f.step(0);f.step(3);f.step(8);assert.equal(f.frames.length,1);
  f.previewFrame();f.step(10);assert.equal(f.frames.length,2);
  f.step(2000);f.step(2005);assert.equal(f.frames.length,3);
  assert.equal(f.frames.at(-1)[0],1.925);
  f.drawPreview(.2);assert.equal(f.frames.at(-1)[0],.2);
  f.size(960,540);f.step(2010);assert.equal(f.frames.at(-1)[1],960);
  const fallback=monitor({observer:false});fallback.step(0);fallback.step(3);
  assert.equal(fallback.counts().reads,1)
});
test('Aperçu · pendant le glissement, 720 pixels puis retour au détail à la pause, même si le pointeur sort',()=>{
  for(const end of ['pointerup','pointercancel','blur','seeklostpointercapture']){
    const f=monitor({mode:'eco'});f.playing(false);f.listeners.seekpointerdown();
    for(let i=0;i<100;i++){f.at(i/10);f.previewFrame()}
    f.flush();assert.deepEqual(f.frames,[[9.9,720,406]]);
    f.listeners[end]();f.flush();assert.deepEqual(f.frames.at(-1),[9.9,1920,1080])
  }
});
test('Aperçu · cadence mémorisée par navigateur, lecture possible sans stockage',()=>{
  const storage=new Map(),f=monitor({storage});
  f.choose('eco');assert.equal(monitor({storage}).mode(),'eco');
  f.choose('inconnu');assert.equal(monitor({storage}).mode(),'auto');
  const blocked=monitor({storage:{}});blocked.choose('smooth');assert.equal(blocked.mode(),'smooth');
  assert.equal(blocked.ctx.project.settings.previewMode,undefined)
});
test('Aperçu · l’adaptation évite les changements de définition à chaque image',()=>{
  const f=monitor({mode:'smooth'});f.cost(25);
  for(let i=0;i<24;i++)f.step(i*35);
  const down=f.frames.at(-1)[1];assert.ok(down<1920);
  assert.ok(new Set(f.frames.map(x=>x[1])).size<=5);
  f.cost(1);
  for(let i=0;i<80;i++)f.step(850+i*17);
  assert.ok(f.frames.at(-1)[1]>down);
  assert.ok(new Set(f.frames.slice(24).map(x=>x[1])).size<=3);
  f.playing(false);f.drawPreview(0);assert.equal(f.frames.at(-1)[1],1920)
});
