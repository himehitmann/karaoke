'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {execFileSync}=require('node:child_process');
const root=path.join(__dirname,'..');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(root,'studio.js'),'utf8');
const read=name=>fs.readFileSync(path.join(root,name),'utf8');
function part(first,last){
  const a=src.indexOf(first),b=src.indexOf(last,a+first.length);
  assert.ok(a>=0&&b>a,first+' / '+last);return src.slice(a,b)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('function cueIndex(','function parseStamp('),
  part('function smoothStep(','const discLabels ='),
  part('const lyricLead =','function karaokePaint('),
  part('function sungTokens(','let speechWorker,'),
  part('// Lines the decoder','function syncMessage('),
  part('function snapLineOnsets(','// Isolated lead vocal')
].join('\n');
const {fitSungPhrases,lyricWindow,karaokeReach,karaokeTimes,snapLineOnsets}=Function(core+'\nreturn {fitSungPhrases,lyricWindow,karaokeReach,karaokeTimes,snapLineOnsets}')();
const rate=16000;
function sing(duration,spans){
  const wave=new Float32Array(Math.round(duration*rate));
  for(const [a,b,volume=.12] of spans){
    for(let i=Math.round(a*rate);i<Math.round(b*rate);i++)wave[i]=volume*Math.sin(i*.1+Math.sin(i*.002)*.45)
  }
  return wave
}
const near=(a,b,tolerance=.03)=>assert.ok(Number.isFinite(a) && Math.abs(a-b)<=tolerance,a+' ≈ '+b);
const pen={measureText:s=>({width:s.length})};
function edge(tr,t){
  const {current,i,end}=lyricWindow(tr,t,{karaokeOn:true});
  return karaokeReach(pen,current.text,karaokeTimes(tr,i,current.t,end),{n:0},t)
}
const oneLine=(duration,times)=>{
  const words=times.map(([text,t,e])=>({text,t,e}));
  return {duration,cueKind:'aligned',cueMode:'auto',cues:[{text:words.map(w=>w.text).join(' '),t:words[0].t,e:duration}],wordCues:[words]}
};
for(const [name,start,middle,release,resume] of [['soprano',0,3.30,5.70,7.28],['alto',.1,3.4,5.79,7.25]]){
  test('Chant réel · '+name+' · finir la voyelle avant la respiration, puis repartir sur le son',t=>{
    const f=path.join(root,'exemples','chant',name+'.wav');
    const data=execFileSync('ffmpeg',['-v','error','-i',f,'-ar','16000','-ac','1','-f','f32le','pipe:1']);
    const wave=new Float32Array(data.buffer,data.byteOffset,data.length/4);
    // One printed line across the rest. Reproduce a late third word and a
    // preceding vowel stretched over the breath by the decoder.
    const tr=oneLine(8,[['Locus',start,middle],['iste',middle,resume+.17],['a',resume+.17,8]]);
    fitSungPhrases(tr,wave);
    const [a,b,c]=tr.wordCues[0];
    near(a.e,middle,.001);near(b.t,middle,.001);
    near(b.e,release,.10);near(c.t,resume,.06);
    near(edge(tr,6.12),edge(tr,6.91),.0001);
    assert.ok(edge(tr,resume+.10)>edge(tr,6.91));
    const late={duration:8,cues:[{text:'Locus iste',t:start,e:release},{text:'a',t:resume+.20,e:8}],
      wordCues:[null,[{text:'a',t:resume+.20,e:8}]]};
    snapLineOnsets(late,wave);
    near(late.cues[1].t,resume,.06);
    assert.equal(late.wordCues[1][0].t,late.cues[1].t);
    t.diagnostic('Fin de « iste » '+b.e.toFixed(3)+' s, reprise à '+c.t.toFixed(3)+' s. Voix réelle et repères du décodeur simulés.')
  })
}
test('Silence long · une fin estimée ne prolonge plus le surlignage jusqu’à la fin du morceau',()=>{
  const tr=oneLine(27,[['Bleu',.15,.42],['nuit',.42,27]]);
  fitSungPhrases(tr,sing(27,[[.15,.83]]));
  near(tr.cues[0].e,.83,.08);near(tr.wordCues[0][1].e,.83,.06);
  assert.ok(lyricWindow(tr,1.3,{karaokeOn:true}).until<1.3)
});
test('Sans horaires de mots · répartir les débuts de part et d’autre du silence sans annoncer une reconnaissance',()=>{
  const tr={duration:5,cues:[{t:.5,e:3.5,text:'Ton ciel ma nuit',estimated:true}]};
  fitSungPhrases(tr,sing(5,[[.5,1.2],[2.8,3.5]]));
  assert.ok(tr.wordCues[0].every(w=>w.estimated));
  near(tr.wordCues[0][1].e,1.2,.04);near(tr.wordCues[0][2].t,2.8);
  near(edge(tr,1.45),edge(tr,2.73),.001);
  const uncertain={duration:5,cues:[{t:.5,e:3.5,text:'Ton ciel ma nuit'}]};
  fitSungPhrases(uncertain,sing(5,[[.5,.9],[2.8,3.5]]));
  assert.equal(uncertain.wordCues,undefined)
});
test('Affichage · un repère de mot mesuré clôt la ligne automatique, y compris au défilement',()=>{
  const tr={duration:8,cueMode:'auto',cueKind:'aligned',cues:[{t:0,text:'Oh'},{t:6,text:'Oui'}],
    wordCues:[[{t:0,e:.32,text:'oh'}],[{t:6,e:6.4,text:'oui'}]]};
  const settings={lyricMotion:'scroll',karaokeOn:true};
  const w=t=>lyricWindow(tr,t,settings);
  assert.equal(w(.31).exit,1);near(w(.32).exit,1,.001);
  assert.ok(w(.38).exit>0 && w(.38).exit<1);
  assert.ok(w(.5).until<.5);assert.equal(w(.5).nextVisible,false);
  assert.equal(w(6).previousVisible,false);
  tr.cues[0].e=2;assert.equal(w(1).end,2);
  delete tr.cues[0].e;tr.cueMode='manual';assert.equal(w(1).end,6);
  tr.cueMode='auto';tr.cueKind='timed';assert.equal(w(1).end,6)
});
test('Attaque · un bruit ou un mot distinct avant la voix ne doit pas avancer la phrase',()=>{
  const tr=oneLine(3,[['Ici',1,1.8],['maintenant',1.8,3]]);
  snapLineOnsets(tr,sing(3,[[.73,.79],[.96,2.4]]));
  assert.ok(tr.cues[0].t>.92);
  const held=oneLine(3,[['Ici',1,1.8],['maintenant',1.8,3]]);
  snapLineOnsets(held,sing(3,[[.69,.75],[.88,2.4]]));
  assert.ok(held.cues[0].t>.86);
  for(const entry of [{cueMode:'manual'},{cueKind:'timed'}]){
    const base=Object.assign(oneLine(3,[['Ici',1,1.8],['maintenant',1.8,3]]),entry);
    snapLineOnsets(base,sing(3,[[.8,3]]));
    assert.equal(base.cues[0].t,1)
  }
});
test('Respirations · ne pas déplacer les horaires déjà justes ni inventer de mot sur une note tenue',()=>{
  const base=oneLine(3,[['Tout',0,.36],['va',.36,1.5],['bien',1.5,3]]);
  const tr=structuredClone(base);
  fitSungPhrases(tr,sing(3,[[0,.86],[1.5,3]]));
  near(tr.wordCues[0][1].e,.86,.05);near(tr.wordCues[0][2].t,1.5,.0001);
  const held=structuredClone(base);fitSungPhrases(held,sing(3,[[0,3]]));
  assert.deepEqual(held,base);
  const manual={...structuredClone(base),cueMode:'manual'};
  fitSungPhrases(manual,sing(3,[[0,.86],[1.5,3]]));
  assert.deepEqual(manual.wordCues,base.wordCues);
  const supplied=structuredClone(base);fitSungPhrases(supplied,sing(3,[[0,.86],[1.5,3]]),base.cues);
  assert.deepEqual(supplied,base)
});
test('Paroles rapides · la reprise peut suivre le début de la ligne précédente de moins de 600 ms',async()=>{
  // The recognition model is stubbed. Attack detection runs on the PCM.
  const worker=Function('self',read('speech-worker.js')+`
    recognizer={model:{generation_config:{lang_to_id:{},task_to_id:{}}},tokenizer:{encode:()=>[1]}};
    alignWindow=async()=>[
      {i:0,t:.20,lastStart:.2,firstEnd:.42,e:.42,words:[{text:'Oui',t:.2,e:.42}],score:.9},
      {i:1,t:.84,lastStart:.84,firstEnd:1.14,e:1.14,words:[{text:'non',t:.84,e:1.14}],score:.8}
    ];
    return alignSequence`)({location:{}});
  const found=await worker(sing(2,[[.2,.42],[.66,1.14]]),'fr',['Oui','non'],()=>{});
  assert.equal(found.length,2);
  near(found[0].t,.2);near(found[1].t,.66);
  assert.equal(found[1].words[0].t,found[1].t);assert.ok(found[0].e<found[1].t)
});
