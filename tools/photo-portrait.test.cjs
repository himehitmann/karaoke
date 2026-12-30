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
},async t=>{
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
        // A flat dark card isolates light from image motion during the iris.
        if(i===9){ctx.fillStyle="#181818";ctx.fillRect(0,0,420,600)}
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
    await p.selectOption("#photoTransition","noir");
    const checks=await p.evaluate(async()=>{
      await installProject(await readProject(projectBlob()));
      await prepareAssets(lineup);
      const tr=selected(),s=project.settings;
      const saved=tr.photoEdit.transition;
      const cv=document.createElement("canvas"),ctx=cv.getContext("2d",{willReadFrequently:true});
      const timings=[0,80,95,117,179,230,257,280,315,381,430];
      const cuts=timings.map(f=>Number((f/60).toFixed(6)));
      HimePhotos.portrait(tr,{slots:tr.photoEdit.slots,cuts,intro:28/60,transition:saved,power:90});
      await prepareAssets(lineup);
      const read=(n,calm=false)=>{
        HimePhotos.paint(ctx,cv.width,cv.height,tr,n/60,{...s,calmCuts:calm});
        const data=ctx.getImageData(0,0,cv.width,cv.height).data;
        return (u,v)=>{
          const at=4*(Math.floor(u*cv.width)+cv.width*Math.floor(v*cv.height));
          return Math.max(...data.slice(at,at+3))
        }
      };
      return {saved,shapes:[[200,200],[180,320],[320,180]].map(([w,h])=>{
        cv.width=w;cv.height=h;
        const a=read(94),b=read(95),edge=read(203),tail=read(228);
        const iris=read(381),wide=read(389),calm=read(381,true);
        const first=read(384)(.5,.5);
        read(157);
        return {
          slit:a(.5,.4)>0&&a(.2,.5)===0&&b(.2,.5)===0&&b(.32,.76)>0&&b(.68,.76)===0,
          border:edge(.06,.5)>155&&edge(.94,.5)>155&&tail(.06,.5)<140,
          iris:iris(.5,.5)>0&&iris(.8,.5)===0&&wide(.8,.5)>0&&wide(.05,.05)===0,
          calm:calm(.8,.5)>0,
          repeat:first===read(384)(.5,.5)
        }
      })}
    });
    assert.equal(checks.saved,"noir");
    for(const shape of checks.shapes)
      assert.deepEqual(shape,{slit:true,border:true,iris:true,calm:true,repeat:true});
    await t.test("Clair-obscur · le reflet monte à gauche sans barrer le visage à 60 i/s",async()=>{
      const samples=await p.evaluate(()=>{
        const cv=document.createElement("canvas"),ctx=cv.getContext("2d",{willReadFrequently:true});
        const side=216,tr=selected(),s=project.settings;
        cv.width=cv.height=side;
        return Array.from({length:49},(_,i)=>{
          HimePhotos.paint(ctx,side,side,tr,(381+i)/60,s);
          const pixels=ctx.getImageData(0,0,side,side).data;
          let power=0,moment=0,face=0;
          for(let k=0;k<pixels.length;k+=4){
            const x=(k/4)%side,y=Math.floor(k/(4*side)),light=Math.max(0,pixels[k+1]-32);
            if(x>=side*.4)face=Math.max(face,light);
            power+=light;moment+=light*y
          }
          return {power,face,center:moment/(power||1)}
        })
      });
      const power=samples.map(f=>f.power),peak=Math.max(...power);
      assert.equal(Math.max(...samples.map(f=>f.face)),0);
      assert.ok(peak>10000&&power[0]===0&&power.at(-1)===0);
      assert.ok(samples[14].center>samples[30].center+5);
      for(let i=1;i<power.length;i++)assert.ok(Math.abs(power[i]-power[i-1])<peak*.18,"Saut à "+(381+i))
    });
    await p.click('[data-panel="clips"]');
    if(!await p.isVisible("#photoSetup"))await p.click("#photoBoard summary");
    await t.test("Clair-obscur · paroles sur les volets et l’iris, réouverture et fondus doux",async()=>{
      const option="#photoKeepLyrics",row="#photoLyricRow";
      const measure=()=>p.evaluate(async()=>{
        await loadSelectedFaces({...project.settings,lyricMotion:"caustic"});
        // Keep one line sounding through both effects without replacing the
        // project's actual lyrics or the settings used in the export test.
        const tr={...selected(),cues:[{text:"Lumière du soir",t:0,e:10}],
          wordCues:[[{text:"Lumière",t:0,e:3},{text:"du",t:3,e:5},{text:"soir",t:5,e:10}]]};
        const cv=document.createElement("canvas"),ctx=cv.getContext("2d",{willReadFrequently:true});
        cv.width=cv.height=256;
        const seq=makeTimeline([tr]),out=[];
        function pixels(n,s,lyricsOn){
          renderFrame(cv,n/60,seq,{...s,lyricsOn});
          return ctx.getImageData(0,0,cv.width,cv.height).data
        }
        for(const lyricMotion of ["caustic","negativeXL","overlayWord"]){
          for(const calmCuts of [false,true]){
            const s={...project.settings,lyricMotion,calmCuts};
            for(const n of [70,94,95,129,367,381,389,418]){
              const a=pixels(n,s,false),b=pixels(n,s,true);
              let changed=0;
              for(let i=0;i<a.length;i+=4)
                if(Math.abs(a[i]-b[i])+Math.abs(a[i+1]-b[i+1])+Math.abs(a[i+2]-b[i+2])>30)changed++;
              out.push({lyricMotion,calmCuts,n,changed})
            }
          }
        }
        return out
      });
      assert.ok(await p.isVisible(row)&&await p.isChecked(option));
      const kept=await measure();
      for(const sample of kept)assert.ok(sample.changed>100,JSON.stringify(sample));
      await p.click(row);
      assert.equal(await p.isChecked(option),false);
      await p.evaluate(async()=>{
        await installProject(await readProject(projectBlob()));
        await prepareAssets(lineup);await rhythmFor(selected()).ready
      });
      await p.click('[data-panel="clips"]');
      if(!await p.isVisible("#photoSetup"))await p.click("#photoBoard summary");
      assert.ok(await p.isVisible(row)&&!await p.isChecked(option));
      assert.equal(await p.evaluate(()=>selected().photoEdit.waitForLight),true);
      const masked=await measure();
      for(const [i,sample] of masked.entries()){
        const hide=!sample.calmCuts&&[94,95,381,389].includes(sample.n);
        assert.equal(sample.changed,hide?0:kept[i].changed,JSON.stringify(sample))
      }
      await p.selectOption("#photoTransition","soft");
      assert.ok(await p.isHidden(row));
      const soft=await measure();
      for(const sample of soft)assert.ok(sample.changed>100,JSON.stringify(sample));
      await p.selectOption("#photoTransition","noir");
      await p.click(row);
      assert.ok(await p.isChecked(option));
      await p.selectOption("#photoTransition","soft");
      assert.deepEqual(await measure(),soft);
      await p.selectOption("#photoTransition","noir")
    });
    await p.click('[data-photo-mode="slow"]');
    assert.equal(await p.inputValue("#photoTransition"),"auto");
    assert.ok(await p.evaluate(()=>$("photoNoir").hidden));
    await p.click("#photoUndo");
    assert.equal(await p.inputValue("#photoTransition"),"noir");
    await t.test("Éclat · accès depuis le montage, teinte locale et relecture du projet",async()=>{
      await p.click("#photoVivid");
      await p.click('[data-repair="vivid"]');
      assert.equal(await p.inputValue("#enhanceMode"),"vivid");
      await p.fill("#enhanceDenoise","85");
      assert.equal(await p.inputValue("#enhanceDenoise"),"85");
      await p.click('[data-panel="clips"]');
      await p.click('[data-slot="3"]');
      await p.waitForSelector("#photoBalance");
      await p.fill("#photoBalance","46");
      const data=await p.evaluate(async()=>{
        const {p}=await readProject(projectBlob());
        const edit=p.tracks[0].photoEdit;
        return [p.settings.enhanceMode,p.settings.enhanceDenoise,edit.focus[edit.slots[3]].balance,edit.focus[edit.slots[2]]?.balance||0]
      });
      assert.deepEqual(data,["vivid",85,46,0]);
      await p.click("#photoClose");
      await p.click("#photoVivid");
      await p.click("#repairOff");
      assert.ok(await p.isHidden("#denoiseStrength"));
      await p.click('[data-panel="clips"]');
      await p.click('[data-slot="3"]');
      assert.ok(await p.isHidden("#photoBalanceRow"));
      await p.click("#photoClose");
      await p.click("#photoVivid");
      await p.click('[data-repair="vivid"]');
      await p.click('[data-panel="clips"]')
    });
    await t.test("Signature · lettrage net, sans halo gris, stable et restauré après relecture",async()=>{
      const values=await p.evaluate(async()=>{
        const canvas=document.createElement("canvas");
        // Inspect a 253 px em at a supported output size. Moving to the centre
        // no longer makes the glyphs 5.6 times larger.
        const side=2880;
        canvas.width=canvas.height=side;
        const c=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
        await document.fonts.load(signatureFont("italic",256),"hime");
        const s={...project.settings,signOn:true,signText:"hime",signMotion:"inkReveal",
          signPos:"center",signAlpha:100,signKind:"text",signStyle:"plain",signFont:"italic",
          signDrift:"off",signColor:"#ffffff",signWindow:"finish",signSize:200,
          signDuration:2,signPeriod:2,signOnce:true};
        const shot=(q,signMotion)=>{
          c.fillStyle="#000";c.fillRect(0,0,side,side);
          drawSignature(c,canvas,{...s,signMotion},q*2);
          const pixels=c.getImageData(side/2-350,side/2-210,700,420).data;
          let whites=0,greys=0,total=0;
          for(let i=0;i<pixels.length;i+=4){
            const y=pixels[i];
            if(y>200)whites++;
            if(y>15&&y<125)greys++;
            total+=y
          }
          return {whites,greys,total}
        };
        return ["inkReveal","focusStar"].map(mode=>[.15,.76,.53,.76,1].map(q=>shot(q,mode)))
      });
      for(const [early,hold,flash,back,black] of values){
        assert.ok(hold.whites>16000);
        assert.ok(hold.greys<hold.whites*.25,JSON.stringify(hold));
        assert.ok(early.total<hold.total);
        assert.ok(flash.whites<hold.whites*1.10);
        assert.equal(black.total,0);
        assert.deepEqual(back,hold)
      }
    });
    if(process.env.HIME_RENDER)await verifyExport(p,"portrait");
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
});
