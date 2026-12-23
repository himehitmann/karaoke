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
  part('const lyricLead =','function karaokePaint('),
  part('function sungTokens(','let speechWorker,'),
  part('// Lines the decoder','function syncMessage('),
  part('function snapLineOnsets(','// Isolated lead vocal')
].join('\n');
const {fitSungPhrases,snapLineOnsets,placeEstimatedPhrases,limitLyricSpans,matchSpokenLines,karaokeReach}=
  Function(core+'\nreturn {fitSungPhrases,snapLineOnsets,placeEstimatedPhrases,limitLyricSpans,matchSpokenLines,karaokeReach}')();
function audio(spans){
  const pcm=new Float32Array(2*16000);
  for(const [a,b,gain=.12] of spans){
    for(let i=Math.round(a*16000);i<Math.round(b*16000);i++)pcm[i]=gain*Math.sin(.1*i)
  }
  return pcm
}
const near=(a,b,tol=.02)=>assert.ok(Number.isFinite(a)&&Math.abs(b-a)<=tol,a+' ≈ '+b);
function phrase(text,t,e,times){
  const tr={duration:2,cueMode:'auto',cueKind:'aligned',cues:[{text,t,e}]};
  if(times)tr.wordCues=[text.split(' ').map((word,i)=>({text:word,t:times[i],e:times[i+1]??e}))];
  return tr
}
test('Attaque · un premier mot bref et discret ne part pas sur le deuxième mot plus fort',()=>{
  const tr=phrase('le jour',.5,.95,[.5,.61]);
  tr.wordCues[0][0].e=.6;
  snapLineOnsets(tr,audio([[.5,.6,.004],[.63,.95]]));
  limitLyricSpans(tr);
  near(tr.cues[0].t,.5);
  assert.equal(tr.wordCues[0][1].t,.61);
  assert.ok(tr.wordCues[0][0].e-tr.wordCues[0][0].t>=.08)
});
test('Décodage · la fin trop tardive du premier mot ne décale pas les suivants',()=>{
  const spoken=[['le',.2,.51],['jour',.34,.49],['se',.49,.62],['lève',.62,.92]];
  const tr={...matchSpokenLines(['le jour se lève'],spoken,[{t:.2}],2),duration:2};
  assert.deepEqual(tr.wordCues[0].map(w=>w.t),[.2,.34,.49,.62]);
  assert.equal(tr.wordCues[0][0].e,.34);
  tr.wordCues[0][0].e=.51;
  tr.wordCues[0][1].manual=true;
  limitLyricSpans(tr);
  assert.equal(tr.wordCues[0][0].e,.34);
  assert.equal(tr.wordCues[0][1].t,.34)
});
test('Reprise rapide · choisir le mot le plus proche de la respiration, garder les autres départs',()=>{
  const tr=phrase('je ne sais plus',0,1.5,[0,.3,.63,.95]);
  fitSungPhrases(tr,audio([[0,.71],[.86,1.5]]));
  const words=tr.wordCues[0];
  assert.deepEqual(words.slice(0,3).map(w=>w.t),[0,.3,.63]);
  near(words[2].e,.735);
  near(words[3].t,.86)
});
test('Un mot manqué se loge entre deux départs mesurés même si leurs intervalles se chevauchent',()=>{
  const spoken=[['je',.1,.42],['sais',.35,.59],['plus',.59,.78]];
  const {wordCues:[words]}=matchSpokenLines(['je ne sais plus'],spoken,[{t:.1}],2);
  assert.equal(words[0].t,.1);
  assert.equal(words[0].e,words[1].t);
  assert.ok(words[1].estimated && words[1].e>words[1].t);
  assert.equal(words[1].e,words[2].t);
  assert.equal(words[2].t,.35);
  assert.equal(words[3].t,.59)
});
const rapid=audio([[.2,.31],[.39,.48],[.57,.69],[.79,.93]]);
test('Débit rapide · figer le surlignage dans les pauses de 80 à 100 ms',()=>{
  const tr=phrase('tout va très vite',.2,.94);
  fitSungPhrases(tr,rapid);
  assert.ok(tr.wordCues?.[0]?.every(w=>w.estimated));
  const words=tr.wordCues[0];
  assert.equal(words.length,4);
  const pen={measureText:s=>({width:s.length})};
  const edge=t=>karaokeReach(pen,tr.cues[0].text,words,{n:0},t);
  for(const [i,t] of [.2,.39,.57,.79].entries())near(words[i].t,t);
  for(const [i,end] of [.31,.48,.69].entries()){
    const resume=words[i+1].t;
    near(words[i].e,end+.025);
    assert.equal(edge(end+.04),edge(resume-.005));
    assert.ok(edge(resume+.03)>edge(resume-.005))
  }
});
test('Débit rapide · retenir les départs déjà précis et ignorer une séparation ambiguë',()=>{
  const tr=phrase('tout va très vite',.2,.94,[.2,.398,.58,.79]);
  fitSungPhrases(tr,rapid);
  assert.deepEqual(tr.wordCues[0].map(w=>w.t),[.2,.398,.58,.79]);
  near(tr.wordCues[0][1].e,.505);
  for(const spans of [[[.2,.31],[.39,.48],[.57,.93]],[[.2,.93]],[[.2,.31],[.39,.48],[.57,.69],[.79,.81],[.86,.93]]]){
    const unclear=phrase('tout va très vite',.2,.94);
    fitSungPhrases(unclear,audio(spans));
    if(spans.length<4)assert.equal(unclear.wordCues,undefined);
    else near(unclear.wordCues[0][3].t,.86)
  }
});
test('Édition · préserver les mots corrigés et les syllabes même dans une phrase estimée',()=>{
  for(const extra of [{manual:true},{syllables:[{chars:1,at:.04}]}]){
    const tr=phrase('la nuit',.1,.95,[.1,.46]);
    tr.cues[0].estimated=true;
    Object.assign(tr.wordCues[0][1],extra);
    const saved=structuredClone(tr),pcm=audio([[.18,.87]]);
    placeEstimatedPhrases(tr,pcm);
    fitSungPhrases(tr,pcm);
    assert.deepEqual(tr,saved)
  }
});
test('Repères fournis et imports horodatés · ne pas créer de nouvelles subdivisions rapides',()=>{
  for(const entry of [{cueMode:'manual'},{cueKind:'timed'},{}]){
    const tr=Object.assign(phrase('tout va très vite',.2,.94,[.2,.39,.57,.79]),entry);
    const saved=structuredClone(tr);
    fitSungPhrases(tr,rapid,Object.keys(entry).length?null:saved.cues);
    assert.deepEqual(tr,saved)
  }
});
