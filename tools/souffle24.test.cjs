'use strict';
// Exercise the activity fallback on an uncertain text, without a model.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const test=require('node:test'),assert=require('node:assert/strict');
const self={addEventListener(){}};
vm.runInNewContext(fs.readFileSync(path.join(__dirname,'..','acoustic-worker.js'),'utf8'),{self,Float32Array});
const sr=8000;
function onset(kind){
  const wave=new Float32Array(7*sr);let seed=29;
  for(let j=0;j<wave.length;j++){
    const t=j/sr;
    const note=.14*Math.sin(2*Math.PI*320*t+1.6*Math.sin(2*Math.PI*4.8*t));
    if((t>.5&&t<1.6)||(t>4&&t<5.6))wave[j]=note;
    const breathEnd=kind==='consonant'?3.94:3.75;
    if(t>3.42&&t<breathEnd){
      seed=(Math.imul(seed,1664525)+1013904223)>>>0;
      wave[j]=kind==='note'?.105*note:(seed/2**32-.5)*.032
    }
  }
  const fit=self.AcousticAlign.alignRecording(wave,sr,['雲','雨'],'zh',()=>{});
  assert.equal(fit.method,'activity');assert.equal(fit.confidence,'low');
  return fit.times[1]
}
test('Respiration · bruit faible isolé avant une attaque plus forte',()=>assert.ok(Math.abs(onset('breath')-4)<.03));
test('Respiration · garder une note faible et une consonne liée à la voyelle',()=>{
  for(const kind of ['note','consonant'])assert.ok(Math.abs(onset(kind)-3.42)<.03)
});
