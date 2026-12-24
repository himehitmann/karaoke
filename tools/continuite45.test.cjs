'use strict';
// The same file provides the outgoing frame, incoming shot and next preload.
// Only the media decoder is simulated. Routing, seeking and painting are real.
const assert=require('node:assert/strict'),test=require('node:test');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const i=src.indexOf(first),j=src.indexOf(last,i+first.length);
  assert.ok(i>=0&&j>i,first);return src.slice(i,j)
}
class Video extends EventTarget{
  videoWidth=640;videoHeight=360;duration=12;readyState=4;paused=true;
  seeking=false;playbackRate=1;time=0;seeks=0;
  set src(id){this.id=id;this.dispatchEvent(new Event('loadeddata'))}
  get currentTime(){return this.time}
  set currentTime(t){
    const n=++this.seeks;
    this.time=t;this.seeking=true;this.readyState=1;
    queueMicrotask(()=>{
      if(n!==this.seeks)return;
      this.seeking=false;this.readyState=4;this.dispatchEvent(new Event('seeked'))
    })
  }
  async play(){this.paused=false}
  pause(){this.paused=true}
  removeAttribute(){delete this.id}
  load(){}
}
function fixture(){
  const media=[],files=new Map([['A',{}],['B',{}]]);
  const document={createElement(type){
    if(type==='video'){const v=new Video();media.push(v);return v}
    assert.equal(type,'canvas');
    const surface={getContext:()=>({drawImage(img){surface.time=img.time;surface.id=img.id}})};
    return surface
  }};
  const project={settings:{cutFx:'adaptive',playbackSpeed:1.25,backBlur:0}};
  const track={id:'song',duration:3,clipMode:'musical',musicFx:'style',
    clips:['A','B'].map(id=>({id,name:id+'.mp4',kind:'video',start:.3,end:10,duration:12})),
    plan:[{t:0,duration:1,clip:0,indexInClip:0,sourceSpan:.6},
      {t:1,duration:.6,clip:0,indexInClip:5},{t:1.6,duration:1.4,clip:0,indexInClip:2}]};
  for(const cut of track.plan)cut.fx='dissolve';
  const source=[
    part('const clamp =','const uid ='),
    part('function atTime(','function cueIndex('),
    part('const motionMedia =','/*\n * Hime Studio · classic script'),
    part('function himeWindow(','function himeEditState('),
    part('function himeFindCut(','function himeZoom('),
    part('function himeRampTime(','function himeWordMarks('),
    part('function himeMusicalFx(','function himeMusicalMove('),
    part('function renderFrame(','function signatureFont('),
    `const noop=()=>{},assetURL=String,previewFrame=noop,himePlan=tr=>tr.plan,himeHasEdit=tr=>tr?.plan?.length;
    const lineup={parts:[{track,start:0}]},photo={id:'photo'},frame={},canvas={width:640,height:360};
    const stack=[],draws=[],ctx={globalAlpha:1,translate:noop,save(){stack.push(this.globalAlpha)},
      restore(){this.globalAlpha=stack.pop()},fillRect(){draws.push({id:'empty'})}};
    const himeZoom=()=>1,himeCutDraw=(ctx,w,h,tr,t,s,paint)=>paint();
    function coverDraw(c,img){draws.push({id:img.id,time:img.time,opacity:c.globalAlpha})}
    let playing=true,exporting=false,discSpot;
    const lyricFxOn=()=>false,drawParticles=noop,drawScene=(ctx,canvas,tr,t)=>draw(t);
    canvas.getContext=()=>ctx;
    function draw(t){
      draws.length=0;
      drawMovingBackground(ctx,photo,track,640,360,t,project.settings,frame,canvas);
      if(ctx.globalAlpha!==1||stack.length)throw Error('Contexte non restauré');
      return draws.slice()
    }
    return {motionMedia,dropMotion,draw,frame:t=>motionFrame(track,t),
      render(t){renderFrame(canvas,t);return draws.slice()},
      prepare(t){prepareMotionCut(track,himeFindCut(track.plan,t),null,t,project.settings)},
      record(){playing=false;exporting=true},
      pause(){playing=false;pauseMotion()},
      async exact(t){playing=false;exporting=motionExact=true;await syncMotion(t,lineup);return draw(t)}}`
  ].join('\n');
  const app=Function('document','files','project','track',source)(document,files,project,track);
  return {...app,media,files,track,s:project.settings}
}
const near=(actual,want)=>assert.ok(Math.abs(actual-want)<.00001,actual+' / '+want);
const tick=()=>new Promise(resolve=>setImmediate(resolve));

test('Un rendu en retard de 130 ms utilise le lecteur préparé et rattrape le son sans nouvelle recherche',async()=>{
  for(const record of [false,true]){
    const f=fixture();f.s.cutFx='none';
    if(record)f.record();
    f.frame(.5);await tick();const first=f.frame(.5);
    f.prepare(.5);await tick();
    assert.equal(f.media.length,2);
    const second=f.media[1];
    assert.equal(f.frame(1.13),second);
    assert.ok(first.paused&&!second.paused);
    assert.ok(second.playbackRate>1.25);
    for(let i=1;i<=12;i++){
      second.time+=second.playbackRate/40;
      assert.equal(f.frame(1.13+1.25*i/40),second)
    }
    assert.ok(Math.abs(second.time-(5.3+.13+1.25*12/40))<.055);
    assert.equal(second.seeks,1)
  }
});
test('Plan ralenti · la durée source évite le double chargement d’une suite contiguë',async()=>{
  const f=fixture();f.s.cutFx='none';
  f.track.plan[1].indexInClip=.6;
  f.frame(.7);await tick();const v=f.frame(.7);f.prepare(.7);
  assert.equal(f.media.length,1);near(v.playbackRate,.75);
  v.time=.9;assert.equal(f.frame(1),v);near(v.playbackRate,1.25)
});
test('Montage court · la préparation du raccord suivant laisse le fondu actif immobile',async()=>{
  const f=fixture();
  f.render(.75);await tick();
  const first=f.render(1.03);assert.equal(first.length,2);
  near(first[0].time,5.30001);near(first[1].time,.3+.999*.6);
  await tick();
  const again=f.render(1.09);
  near(again[1].time,first[1].time);assert.ok(again[1].opacity<first[1].opacity);
  f.render(1.31);await tick();
  const second=f.render(1.62);near(second[1].time,5.899);
  assert.equal(f.media.length,3);
  f.dropMotion('A');assert.equal(f.motionMedia.size,0)
});
test('Export · un seul repositionnement du sortant par raccord, même image après un saut et un retour',async()=>{
  const f=fixture();
  const first=await f.exact(1.08);
  assert.equal(first.length,2);near(first[0].time,5.38);near(first[1].time,.8994);
  const u=.08/(.38*.6);
  near(first[1].opacity,.5*(1-1.5*u+.5*u*u*u));
  for(let i=1;i<8;i++){
    const [current,held]=await f.exact(1.08+i*.02);
    near(current.time,5.38+i*.02);near(held.time,.8994)
  }
  assert.equal(f.media.length,2);
  assert.equal(f.media[1].seeks,1);
  assert.equal((await f.exact(1.27)).length,1);
  near((await f.exact(1.65))[1].time,5.899);
  assert.deepEqual(await f.exact(1.08),first);
  f.s.backBlur=7;assert.deepEqual(await f.exact(1.08),first)
});
test('Aperçu en pause · ni photo ni flash sur un saut, même résultat qu’à l’export une fois les lecteurs prêts',async()=>{
  const f=fixture();f.pause();f.draw(.62);await tick();
  const before=f.draw(.62);assert.equal(before.length,1);near(before[0].time,.672);
  assert.deepEqual(f.draw(1.12),before);
  await tick();const paused=f.draw(1.12);
  assert.equal(paused.length,2);assert.deepEqual(await f.exact(1.12),paused)
});
test('Pas de lecteur supplémentaire si le raccord est désactivé ou si le mode reste inchangé',async()=>{
  for(const mode of ['musical','amv','story','continuous']){
    const f=fixture();f.track.clipMode=mode;
    if(mode==='musical')f.s.cutFx='none';
    assert.equal((await f.exact(1.05)).length,1);assert.equal(f.media.length,1)
  }
});
test('Deux fichiers · la dernière image du plan sortant est requise dans le raccord uniquement',async()=>{
  const f=fixture();f.track.plan[1].clip=1;
  const image=await f.exact(1.02);
  assert.deepEqual(image.map(it=>it.id),['B','A']);
  f.files.delete('A');
  await assert.rejects(f.exact(1.09),/réassocier.*A.mp4/);
  assert.equal((await f.exact(1.26))[0].id,'B')
});
test('Préchargement tardif · ne pas rejouer le début si le lecteur principal est déjà calé',async()=>{
  const f=fixture();f.s.cutFx='none';
  f.frame(.7);await tick();
  const first=f.frame(.7);
  f.prepare(.7);
  // Cross the cut before either pending seek has returned its first image.
  assert.equal(f.frame(1.02),null);await tick();
  assert.equal(f.frame(1.04),first);near(first.time,5.32);
  first.time=5.43;
  assert.equal(f.frame(1.13),first);assert.ok(f.media[1].paused)
});
test('Le fondu pivote sur le temps fort, premières et dernières images incluses au retour arrière',async()=>{
  const f=fixture();f.track.plan[1].clip=1;
  const before=await f.exact(.999999);
  assert.deepEqual(before.map(x=>x.id),['A','B']);
  near(before[1].time,5.3);near(before[1].opacity,.5);
  const pivot=await f.exact(1);
  assert.deepEqual(pivot.map(x=>x.id),['B','A']);
  near(pivot[0].time,5.3);near(pivot[1].time,.8994);near(pivot[1].opacity,.5);
  const after=await f.exact(1.05);assert.ok(after[1].opacity<.5);
  assert.deepEqual(await f.exact(.999999),before);
  f.files.delete('B');
  await assert.rejects(f.exact(.91),/réassocier.*B.mp4/);
  assert.equal((await f.exact(.7)).length,1)
});
test('Une seule vidéo · garder les deux images de raccord à des positions distinctes pendant la préparation',async()=>{
  const f=fixture();f.render(.65);await tick();
  const before=f.render(.9);
  near(before[1].time,5.30001);
  const seeks=f.media.reduce((n,v)=>n+v.seeks,0);
  for(const t of [.92,.95,.98]){
    const image=f.render(t);near(image[1].time,5.30001);
    await tick()
  }
  assert.equal(f.media.length,3);
  assert.equal(f.media.reduce((n,v)=>n+v.seeks,0),seeks);
  const pivot=f.render(1);
  near(pivot[0].time,5.30001);near(pivot[1].time,.8994);near(pivot[1].opacity,.5)
});
test('Un décodeur en retard au pivot ne doit jamais réafficher le plan sortant seul',async()=>{
  const f=fixture();f.render(.64);await tick();f.render(.95);
  const incoming=f.media.find(v=>Math.abs(v.time-5.3)<.001);
  incoming.seeking=true;incoming.readyState=1;
  const pivot=f.render(1.02);
  near(pivot[0].time,5.30001);near(pivot[1].time,.8994);
  await tick();near(f.render(1.04)[0].time,5.32)
});
test('Si la dernière image manque au temps fort, ne pas réintroduire le passé en pleine lecture',async()=>{
  const f=fixture();f.render(.65);await tick();f.render(.95);
  const old=f.media.find(v=>Math.abs(v.time-.8994)<.001);
  old.seeking=true;old.readyState=1;
  assert.equal(f.render(1.02).length,1);
  old.seeking=false;old.readyState=4;
  assert.equal(f.render(1.08).length,1);
  assert.equal((await f.exact(1.08)).length,2)
});

test("Musical · fondus et mouvements se croisent sur le temps, le choix Coupes nettes reste sec",async()=>{
  for(const fx of ["glide","surge","dissolve"]){
    const f=fixture();f.track.musicFx="auto";f.track.plan[1].fx=fx;
    for(const speed of [.85,1,1.25,1.5]){
      f.s.playbackSpeed=speed;
      const left=await f.exact(1-speed*.033),middle=await f.exact(1),right=await f.exact(1+speed*.033);
      near(middle[1].opacity,.5);near(left[1].opacity,right[1].opacity);
      assert.ok(left[1].opacity>0&&left[1].opacity<.28);
      assert.equal((await f.exact(1+speed*.13)).length,1)
    }
    f.track.musicFx="dry";assert.equal((await f.exact(1)).length,1)
  }
});
