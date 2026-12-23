'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(first,last){
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0&&b>a,first+' / '+last);return src.slice(a,b)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('function cueIndex(','function parseStamp('),
  part('function smoothStep(','const discLabels ='),
  part('const lyricLead =','function karaokePaint('),
  part('const fxStopWords =','function fxCapsuleRow('),
  part('function fxNeon(c,','function fxBoundedRows('),
  part('const himeFiller =','function himeMoveWords('),
  part('const himeTranslationIndexes=','function himeTranslationInput('),
  part('function sungTokens(','let speechWorker,'),
  part('function limitLyricSpans(','function guardLyricPauses('),
  part('function snapLineOnsets(','// Isolated lead vocal')
].join('\n');
const {fitSungPhrases,snapLineOnsets,fxState,neon}=Function(core+`
  function neon(track,t){
    const printed=[];
    const c=new Proxy({measureText:text=>({width:text.length*10})},{get:(target,key)=>target[key]||(()=>{})});
    fxPlane={getContext:()=>c};
    fxNeonLine=text=>{printed.push(text);return {height:30}};
    fxNeon(c,640,360,360,fxState(track,t),{},{},0,track);
    return printed
  }
  const himeBounds=()=>({right:0,bottom:0});
  let fxPlane,fxNeonLine;
  return {fitSungPhrases,snapLineOnsets,fxState,neon}
`)();
function phrases(next=6){
  return {duration:8,cueMode:'auto',cueKind:'aligned',cues:[{t:0,text:'Oh'},{t:next,text:'Oui'}],
    wordCues:[[{t:0,e:.32,text:'oh'}],[{t:next,e:next+.4,text:'oui'}]]}
}
test('Effets · après un long silence, seule la nouvelle phrase peut réapparaître',()=>{
  const tr=phrases();
  assert.equal(fxState(tr,.29).i,0);
  assert.equal(fxState(tr,1),null);
  for(const t of [5.76,5.87,5.99]){
    const fx=fxState(tr,t);
    assert.equal(fx.i,1);
    assert.ok(fx.alpha>0&&fx.alpha<1)
  }
  assert.equal(fxState(tr,6).alpha,1)
});
test('Effets · une ligne sans mots mesurés reste lisible sur sa dernière syllabe',()=>{
  const tr=phrases(1);
  delete tr.wordCues;
  assert.equal(fxState(tr,.99).i,0);
  assert.equal(fxState(tr,1).i,1)
});
test('Néon · conserver les lignes voisines uniquement si le chant est continu',()=>{
  assert.ok(!neon(phrases(),.2).includes('Oui'));
  assert.ok(!neon(phrases(),6.2).includes('Oh'));
  assert.ok(neon(phrases(.4),.2).includes('Oui'));
  assert.ok(neon(phrases(.4),.5).includes('Oh'))
});
const wave=new Float32Array(3*16000);
for(let i=.68*16000;i<2*16000;i++)wave[i]=.15*Math.sin(i*.1);
function phrase(extra){
  return {duration:3,cueMode:'auto',cueKind:'aligned',cues:[{t:.5,e:2.5,text:'Lumière'}],
    wordCues:[[{text:'lumiere',t:.5,e:2.5,estimated:true,...extra}]]}
}
for(const [label,extra] of [['repère manuel',{manual:true}],['syllabes',{syllables:[{chars:2,at:.25}]}]]){
  test('Attaque tardive · respecter les positions du mot avec '+label,()=>{
    const tr=phrase(extra);
    snapLineOnsets(tr,wave);
    assert.deepEqual(tr,phrase(extra))
  });
  test('Recalage sur la voix · préserver le mot avec '+label+' et sa fin',()=>{
    for(const guided of [false,true]){
      const tr=phrase(extra);
      fitSungPhrases(tr,wave,guided?structuredClone(tr.cues):null);
      assert.deepEqual(tr,phrase(extra))
    }
  })
}
test('Les mots automatiques restent recalés sur la voix',()=>{
  const tr=phrase({});
  snapLineOnsets(tr,wave);
  assert.ok(Math.abs(tr.cues[0].t-.68)<.04);
  fitSungPhrases(tr,wave);
  assert.ok(Math.abs(tr.wordCues[0][0].e-2)<.05)
});
