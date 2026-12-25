'use strict';
// Exercise the same Canvas renderer as playback and export. The simulated
// video decoder holds one still frame so only the camera can move it.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const {createCanvas,CanvasElement,DOMMatrix,ImageData,Path2D}=require('@napi-rs/canvas');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0 && b>a,first);return src.slice(a,b)
}
const context=vm.createContext({
  crypto:require('node:crypto').webcrypto, URL,URLSearchParams,File,Blob,TextDecoder,TextEncoder,performance,console,
  Path2D,DOMMatrix,ImageData,HTMLCanvasElement:CanvasElement,OffscreenCanvas:CanvasElement,
  document:{getElementById:()=>({}),createElement:()=>createCanvas(300,150)},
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
  'let decoded=null;motionFrame=()=>decoded;',
  '({defaults,project,renderFrame,makeTimeline,trackRecord,studioLayouts,files,imageCache,rhythmFiles,backgroundShake,projectBlob,readProject,video:img=>decoded=img})'
].join('\n;\n'),context);
const track=Object.assign(api.trackRecord({name:'Voyage.wav'},20),{
  id:'music',title:'Voyage',artist:'Anna',duration:20,fileId:'audio',coverId:'cover',backId:'photo',
  cues:[{t:0,e:18,text:'Du ciel aux vagues'}]
});
api.project.tracks=[track];api.project.selected=track.id;
api.files.set('audio',new File(['test'],'Voyage.wav'));
// Simulate analysis still in progress without starting a browser worker.
api.rhythmFiles.set(api.files.get('audio'),{curve:null});
for(const id of ['cover','photo']){
  const cv=createCanvas(420,270),g=cv.getContext('2d');
  for(let i=0;i<420;i+=35){
    g.fillStyle=(i/35%2)?'#cc1188':'#50ddaa';g.fillRect(i,0,35,270)
  }
  g.fillStyle='#242438';g.fillRect(0,115,420,38);
  api.imageCache.set(id,cv);
  api.files.set(id,new File([cv.toBuffer('image/png')],id+'.png'));
  api.project.images.push({id,kind:id==='cover'?'cover':'back',name:id+'.png'})
}
const gentle={shakeOn:true,shakeAmount:22,shakeSpeed:1.1};
const strong={shakeOn:true,shakeAmount:76,shakeSpeed:5.8};
function frame(layout,changes={},t=1.28,w=480,h=270){
  const cv=createCanvas(w,h),c=cv.getContext('2d'),out=[],drawing=c.fillText;
  const s={...api.defaults,layout,motion:false,spinOn:false,lyricMotion:'still',showTemplateMeter:false,...changes};
  api.project.settings=s;
  c.fillText=function(text,x,y,...args){
    const m=c.getTransform();out.push([text,m.a*x+m.c*y+m.e,m.b*x+m.d*y+m.f]);
    return drawing.call(c,text,x,y,...args)
  };
  api.renderFrame(cv,t,api.makeTimeline([track],s),s);
  return {image:cv.data(),text:out}
}
for(const video of [false,true])test('Vibrations sur les 24 modèles · '+(video?'vidéo':'image')+' · fond mobile et texte fixe',()=>{
  if(video){
    api.video(api.imageCache.get('photo'));track.motionBg={id:'video'}
  }
  try{
    assert.equal(api.studioLayouts.length,24);
    for(const [layout,label] of api.studioLayouts){
      const base=frame(layout),soft=frame(layout,gentle),hard=frame(layout,strong);
      assert.ok(!base.image.equals(soft.image),label+' · doux');
      assert.ok(!soft.image.equals(hard.image),label+' · énergique');
      assert.deepEqual(soft.text,base.text,label);
      assert.deepEqual(hard.text,base.text,label);
      // A video under an opaque design and a transparent one must both react.
      const opts={templateBackOpacity:25,shakeBass:true,shakeAngle:90};
      const off=frame(layout,opts,1.37,270,480),on=frame(layout,{...opts,...strong},1.37,270,480);
      assert.ok(!off.image.equals(on.image),label+' · vertical, sans analyse des basses');
      assert.deepEqual(off.text,on.text,label)
    }
  }finally{api.video(null);delete track.motionBg}
});
test('Vibrations · amplitude, direction, marge fixe et basses avec ou sans analyse',()=>{
  const pose=changes=>api.backgroundShake(track,1.28,{...gentle,shakeBass:true,...changes},640,360);
  assert.equal(pose({shakeAmount:0}),null);assert.equal(pose({shakeOn:false}),null);
  const a=pose({}),b=pose({shakeAngle:90}),file=api.files.get('audio');
  assert.ok(Math.abs(a.x)>.8 && Math.abs(a.y)<1e-6);
  assert.ok(Math.abs(b.y-a.x)<1e-6 && Math.abs(b.x)<1e-6);
  const bass=new Uint8Array(180);
  api.rhythmFiles.set(file,{curve:{bass,frames:bass.length,fps:50}});
  try{
    const quiet=pose({});bass.fill(255);
    const loud=pose({});
    assert.equal(quiet.margin,loud.margin);
    assert.ok(Math.abs(quiet.x)>0 && Math.abs(loud.x)>Math.abs(quiet.x)*2);
    assert.equal(loud.x,a.x)
  }finally{api.rhythmFiles.set(file,{curve:null})}
});
test('Vinyle en verre · export fixe au même instant après une recherche et une copie .hime',async()=>{
  const name='vinyl-crystal',options={...strong,shakeAngle:-63,shakeBass:true,playbackSpeed:1.25};
  const source=frame(name,options,1.2);
  const backup=api.projectBlob(),saved=(await api.readProject(backup)).p.settings;
  for(const key of Object.keys(options))assert.equal(saved[key],options[key],key);
  assert.ok(!source.image.equals(frame(name,options,1.25).image));
  assert.ok(source.image.equals(frame(name,saved,1.2).image));
  assert.ok(frame(name).image.equals(frame(name,{...strong,shakeAmount:0}).image))
});
test('Opacité · les 24 fonds révèlent le média sans effacer le premier plan',()=>{
  const original=api.imageCache.get('photo'),source=createCanvas(480,270);
  const c=source.getContext('2d');c.fillStyle='#13579f';c.fillRect(0,0,480,270);
  api.imageCache.set('photo',source);
  try{
    for(const [layout,label] of api.studioLayouts){
      const render=templateBackOpacity=>frame(layout,{templateBack:'#db1244',backBlur:0,templateBackOpacity});
      const clear=render(0),half=render(50),full=render(100);
      // The top left corner is free of artwork on every landscape layout.
      // Allow for a slight disc shadow in the airy player.
      const distance=({image})=>Math.abs(image[0]-19)+Math.abs(image[1]-87)+Math.abs(image[2]-159);
      assert.ok(distance(clear)<8,label+' · photo à 0 %');
      assert.ok(distance(half)>distance(clear) && distance(half)<distance(full),label+' · demi-teinte');
      assert.ok(full.image.equals(render(undefined).image),label+' · rendu historique');
      assert.deepEqual(clear.text,full.text,label+' · texte inchangé')
    }
    api.video(source);track.motionBg={id:'video'};api.imageCache.set('photo',original);
    for(const [layout,label] of api.studioLayouts){
      const {image}=frame(layout,{templateBack:'#db1244',templateBackOpacity:0,backBlur:0});
      assert.ok(Math.abs(image[0]-19)+Math.abs(image[1]-87)+Math.abs(image[2]-159)<8,label+' · vidéo à 0 %')
    }
  }finally{api.imageCache.set('photo',original);api.video(null);delete track.motionBg}
});
test('Opacité · sans média, réduire la couleur éclaircit le fond',()=>{
  const {coverId,backId}=track;
  try{
    track.coverId=track.backId=null;
    for(const layout of ['vinyl-crystal','full','cd-night','stream-player','mist-player']){
      const light=k=>frame(layout,{templateBack:'#321847',templateBackOpacity:k}).image[1];
      assert.ok(light(0)>248 && light(50)>light(100),layout)
    }
  }finally{Object.assign(track,{coverId,backId})}
});
test('Couleurs · intensité, retour au thème et restauration depuis la sauvegarde .hime',async()=>{
  const layout='pocket-player',opts={templateBackOpacity:0,templateAccent:'#ff0000',templateInk:'#0078ee'};
  const neutral=frame(layout,{templateBackOpacity:0});
  assert.ok(frame(layout,{...opts,templateAccentStrength:0,templateInkStrength:0}).image.equals(neutral.image));
  const options={...opts,templateInkStrength:65,templateAccentStrength:37};
  const mixed=frame(layout,options);
  const {p}=await api.readProject(api.projectBlob());
  for(const key of Object.keys(options))assert.equal(p.settings[key],options[key],key);
  assert.ok(mixed.image.equals(frame(layout,p.settings).image));
  assert.ok(!mixed.image.equals(neutral.image));
  assert.ok(!mixed.image.equals(frame(layout,opts).image))
});
