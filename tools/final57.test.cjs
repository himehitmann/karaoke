"use strict";
const {test}=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const src=fs.readFileSync(path.resolve(__dirname,"../video-final.js"),"utf8");
const {measure,dimensionsFor,extend}=Function(src+";return HimeFinal")();

test("Source · format natif, limites paires et agrandissement proportionnel",()=>{
  for(const [w,h,hd,x,y] of [[3840,2160,false,3840,2160],[352,622,false,352,622],
    [360,640,true,1080,1920],[1080,1920,true,1080,1920],[7680,4320,false,4096,2304],[641,359,false,642,360]]){
    assert.deepEqual(dimensionsFor(w,h,hd),{format:"custom",customW:x,customH:y})
  }
});
test("Final · noir interrompu, écran déjà noir, générique bref et dernier plan non noir",async()=>{
  for(const [detect,expected] of [[t=>t>=8.07,1.93],[t=>t<=9,0],[t=>t>9.9,0],
    [()=>true,3],[t=>t>=9||t<8.6,1],[()=>false,0]]){
    const value=await measure(10,3,detect);
    assert.ok(Math.abs(value-expected)<.021,value+" s au lieu de "+expected)
  }
  assert.equal(await measure(.25,.25,()=>true),.25)
});
test("Final · une seule extension en secondes de sortie, aucune piste étirée, signature vide ignorée",()=>{
  const tracks=[{duration:10},{duration:12}];
  for(const speed of [.85,1,1.25]){
    const seq={speed,duration:22,outputDuration:22/speed};
    const settings={signOn:true,signText:"Luz",signKind:"text",signWindow:"card",signSpan:3};
    const overlay=extend(seq,tracks,settings);
    assert.equal(overlay.duration,22);
    assert.equal(overlay.card.overlay,true);
    assert.equal(overlay.card.start,22-3*speed);
    const result=extend(seq,tracks,{...settings,signAppend:true});
    assert.equal(result.card.start,22);assert.equal(result.duration,22+3*speed);
    assert.ok(Math.abs(result.outputDuration-seq.outputDuration-3)<1e-8);
    assert.equal(tracks[1].duration,12);
    for(const change of [{signOn:false},{signText:"  "},{signWindow:"finish"},{signWindow:"all"}]){
      assert.equal(extend(seq,tracks,{...settings,...change}),seq)
    }
  }
})

test("Final · distinguer un fondu, un flash, un plan sombre et un écran uni",async()=>{
  const {detect,levels}=Function(src+";return HimeFinal")();
  const grey=l=>levels([l,l,l,255]);
  for(const shade of ["black","white"]){
    for(const d of [.15,.4,1,1.8]){
      const result=await detect(8,3,t=>{
        const signal=Math.min(190,190*(8-t)/d);
        return grey(shade==="white"?255-signal:signal)
      });
      assert.equal(result?.shade,shade);
      assert.equal(result.fade,true);
      assert.ok(Math.abs(result.span-d)<d*.25+.01,JSON.stringify(result))
    }
    const hold=await detect(8,3,t=>grey(t>7.5?(shade==="white"?255:0):160));
    assert.equal(hold.shade,shade);
    assert.ok(hold.span>.36&&hold.span<=.5);
    assert.equal(hold.fade,false)
  }
  for(const sample of [t=>grey(t>7.97?255:125),()=>grey(25),()=>levels([0,0,95,255])]){
    assert.equal(await detect(8,3,sample),null)
  }
});

test("Final · respecter l’extrait, les coupes, la vitesse et la durée du son",()=>{
  const file={},api=Function("himeHasEdit","himeWindow","files",src+";return HimeFinal")(
    ()=>true,c=>({start:0,end:c.duration}),new Map([["movie",file]]));
  const tr={fileId:"movie",directVideo:true,clipMode:"continuous",clips:[{id:"movie",duration:12}],
    videoRanges:[{start:1,end:3},{start:7,end:8}],duration:3};
  assert.deepEqual(api.sourceWindow(tr),{file,tail:8,span:1,crop:undefined});
  assert.equal(api.sourceWindow(tr,{start:1,end:2}).tail,3);
  assert.equal(api.sourceWindow(tr,{start:2.25,end:2.5}).span,.25);
  assert.equal(api.sourceWindow(tr,{start:2.25,end:2.5,original:true}).tail,2.5);
  assert.equal(api.sourceWindow({...tr,videoRanges:null,duration:12.03}).tail,12);
  assert.equal(api.sourceWindow({...tr,videoRanges:null,duration:16.5}).tail,4.5);
  for(const speed of [.85,1,1.25]){
    const seq={speed,duration:3,outputDuration:3/speed};
    const s={signOn:true,signText:"Hime",signKind:"text",signWindow:"card",signSpan:3};
    for(const signWindow of ["card","finish"]){
      const auto=api.extend(seq,[tr],{...s,signWindow});
      assert.equal(auto.outputDuration,seq.outputDuration);
      assert.equal(auto.card.start,2);
      assert.equal(auto.card.overlay,true);
      assert.equal(auto.card.finish,signWindow==="finish")
    }
    const add=api.extend(seq,[tr],{...s,signAppend:true});
    assert.ok(Math.abs(add.outputDuration-seq.outputDuration-3)<1e-8);
    assert.equal(add.card.overlay,false);
    assert.equal(api.extend(seq,[tr],s,{clean:true}),seq)
  }
});
