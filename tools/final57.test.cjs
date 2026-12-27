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
    const result=extend(seq,tracks,settings);
    assert.equal(result.card.start,22);assert.equal(result.duration,22+3*speed);
    assert.ok(Math.abs(result.outputDuration-seq.outputDuration-3)<1e-8);
    assert.equal(tracks[1].duration,12);
    for(const change of [{signOn:false},{signText:"  "},{signWindow:"finish"},{signWindow:"all"}]){
      assert.equal(extend(seq,tracks,{...settings,...change}),seq)
    }
  }
})
