"use strict";
// HIME_BROWSER=1 node --test tools/photo-portrait.test.cjs
// HIME_RENDER=1 also encodes a local MP4 and compares its frames.
const test=require("node:test");
const assert=require("node:assert/strict");
const {build,referenceCuts}=require("../photo-plan.js");

test("Portrait · plans courts et respirations sur les attaques, sans microplans à vitesse double",()=>{
  const beats=Array.from({length:64},(_,i)=>({t:i*.5,energy:.78,strength:.6,drop:i===11}));
  const tr={duration:36,beatMap:{bpm:120,beats}};
  const plan=build(tr,"portrait",3);
  assert.equal(plan.source,"beats");
  assert.deepEqual(plan.cuts.slice(0,4).map(c=>c.duration),[1,.5,.5,1]);
  assert.equal(plan.cuts.find(c=>c.t===5.5).impact,1);
  for(const playbackSpeed of [.7,1,1.5,2]){
    const data=build({...tr,playbackSpeed},"portrait",3);
    for(const [i,c] of data.cuts.entries()){
      assert.equal(c.slot,i%3);
      assert.ok(beats.some(b=>b.t===c.t));
      assert.ok(c.duration/playbackSpeed>=.34)
    }
    assert.ok(data.cuts.at(-1).duration>4)
  }
});

test("Portrait · deux cycles de dix photos, calage à l’image près et ordre préservé",()=>{
  const starts=[28,80,95,117,179,230,257,280,315,381];
  const cuts=[0,...starts.slice(1).map(f=>f/60),...starts.map(f=>(f+402)/60)];
  const tr={duration:16.04,photoEdit:{cuts},playbackSpeed:1.75};
  const data=build(tr,"portrait",10);
  assert.equal(data.source,"reference");
  assert.deepEqual(data.cuts.map(c=>c.t),cuts);
  assert.deepEqual(data.cuts.map(c=>c.slot),[...starts.keys(),...starts.keys()]);
  assert.equal(data.cuts.at(-1).t+data.cuts.at(-1).duration,tr.duration);
  assert.deepEqual(referenceCuts([1,0,NaN,null,"2",.3,.3001,.31,1,Infinity,-2]),[0,.3,1]);
  const many=referenceCuts(Array.from({length:5000},(_,i)=>i+1));
  assert.deepEqual(referenceCuts(many),many);
  assert.equal(build({duration:3,photoEdit:{cuts:[.01,2.95,10]}},"portrait",1).source,"regular");
  assert.equal(build(tr,"slow",10).source,"regular")
});

test("Portrait · sauvegarde, gestes, rendu, raccords et export dans le studio",{
  skip:!process.env.HIME_BROWSER&&!process.env.HIME_RENDER
},async()=>{
  const {chromium}=require("playwright");
  const {load,verifyExport}=require("./photos50.cjs");
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:910},serviceWorkers:"block"});
    const errors=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.setDefaultTimeout(14000);
    await load(p);
    await p.click('[data-photo-mode="portrait"]');
    assert.equal(await p.evaluate(()=>selected().photoEdit.mode),"portrait");
    const result=await p.evaluate(async()=>{
      const cv=document.createElement("canvas"),ctx=cv.getContext("2d",{willReadFrequently:true});
      cv.width=420;cv.height=600;
      const files=[];
      for(let i=0;i<10;i++){
        ctx.fillStyle="hsl("+i*36+",55%,65%)";ctx.fillRect(0,0,420,600);
        ctx.fillStyle="white";ctx.beginPath();ctx.arc(190,195,135,0,Math.PI*2);ctx.fill();
        ctx.fillStyle="#333";ctx.font="bold 180px sans-serif";ctx.fillText(String(i),128,250);
        files.push(new File([await new Promise(r=>cv.toBlob(r))],i+".png",{type:"image/png"}))
      }
      await importBatch(files,"image","cover",null);
      const slots=project.images.slice(-10).map(i=>i.id);
      const cuts=Array.from({length:20},(_,i)=>i*.61);
      Object.assign(project.settings,{format:"square",resolution:1080,grade:"raw",cutFx:"none",signOn:false,calmCuts:false});
      HimePhotos.portrait(selected(),{slots,cuts,focus:{[slots[2]]:{x:.59,y:.4,zoom:1.21}},intro:.2,outro:.64});
      await installProject(await readProject(projectBlob()));
      await prepareAssets(lineup);await rhythmFor(selected()).ready;
      const tr=selected(),s=project.settings,plan=HimePhotos.plan(tr,s);
      [cv.width,cv.height]=dimensions(s);
      const size=[cv.width,cv.height];
      renderFrame(cv,2.56,lineup,s);
      const pixel=ctx.getImageData(cv.width/2,cv.height/2,1,1).data;
      const frame=t=>{HimePhotos.paint(ctx,cv.width,cv.height,tr,t,s);return ctx.getImageData(0,0,cv.width,cv.height).data};
      const diff=(a,b)=>a.reduce((n,x,i)=>n+Math.abs(x-b[i]),0)/a.length;
      const black=a=>a.every((v,i)=>i%4===3||!v);
      let seam=0,repeat=0;
      for(const [w,h] of [[144,144],[96,160],[160,96]]){
        cv.width=w;cv.height=h;
        for(const cut of plan.cuts.slice(1)){
          const a=frame(cut.t-.0001),b=frame(cut.t);
          seam=Math.max(seam,diff(a,b));
          frame(.78);repeat=Math.max(repeat,diff(b,frame(cut.t)))
        }
      }
      return {size,slots:plan.ids.length,focus:tr.photoEdit.focus[slots[2]],source:plan.source,
        cuts:plan.cuts.map(c=>c.t),seam,repeat,visible:!black(pixel),intro:black(frame(0)),outro:black(frame(12.9))}
    });
    assert.deepEqual(result.size,[1080,1080]);
    assert.equal(result.slots,10);
    assert.equal(result.source,"reference");
    assert.deepEqual(result.cuts,Array.from({length:20},(_,i)=>i*.61));
    assert.deepEqual(result.focus,{x:.59,y:.4,zoom:1.21});
    assert.ok(result.visible&&result.intro&&result.outro);
    assert.ok(result.seam<2,"Raccord discontinu "+result.seam);
    assert.equal(result.repeat,0);
    await p.click('[data-panel="clips"]');
    if(!await p.isVisible("#photoSetup"))await p.click("#photoBoard summary");
    await p.click("#photoShots button:first-child");
    assert.ok(await p.evaluate(()=>position>.3&&position<.61),"Le premier plan doit être visible après le noir");
    await p.click("#photoNext");
    assert.ok(await p.evaluate(()=>position>.61&&position<1.22));
    await p.click('[data-pace="1.5"]');
    assert.equal(await p.evaluate(()=>selected().photoEdit.cuts),undefined);
    await p.click("#photoUndo");
    assert.equal(await p.evaluate(()=>selected().photoEdit.cuts.length),20);
    if(process.env.HIME_RENDER)await verifyExport(p,"portrait");
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
});
