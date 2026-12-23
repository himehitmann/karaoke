'use strict';
// Node 22+, FFmpeg. Optional local directory HIME_CHANT_DIR for a separate
// checkout containing the Dagstuhl ChoirSet soprano.wav and alto.wav excerpts.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const {execFileSync}=require('node:child_process');
const test=require('node:test'),assert=require('node:assert/strict');
const root=path.join(__dirname,'..'),read=name=>fs.readFileSync(path.join(root,name),'utf8');
const src=read('studio.js'),sw=read('speech-worker.js');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);
  return src.slice(first,last)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('function cueIndex(','function parseStamp('),
  part('function smoothStep(','const discLabels ='),
  part('const lyricLead =','function karaokeReach('),
  part('function sungTokens(','let speechWorker,'),
  part('// Lines the decoder','function syncMessage('),
  part('function snapLineOnsets(','// Isolated lead vocal')
].join('\n');
const model=Function(core+'\nreturn {lyricClock,keepOnlineTimes,lyricSections,forcedWordCues,lyricWindow,fitSungPhrases,refineWordOnsets}')();
const speech=(more='')=>Function('self',sw+'\n'+more+'\nreturn {alignSequence,voiceActivity,hasSound}')({location:{}});
const acoustic=()=>{
  const self={addEventListener(){}};
  vm.runInNewContext(read('acoustic-worker.js'),{self,Float32Array});
  return self.AcousticAlign
};
const pulse=(seconds,spans)=>{
  const wave=new Float32Array(seconds*16000);
  for(const [from,to,amplitude=.13] of spans)
    for(let i=Math.round(from*16000);i<Math.round(to*16000);i++){
      const t=i/16000,phase=2*Math.PI*320*t+2.7*Math.sin(2*Math.PI*5.7*t);
      wave[i]=amplitude*(.7*Math.sin(phase)+.23*Math.sin(2*phase+.3)+.07*Math.sin(3*phase))
    }
  return wave
};
const near=(x,ref,eps=1e-5)=>assert.ok(Number.isFinite(x) && Math.abs(x-ref)<eps,x+' ~ '+ref);

test('Karaoké · ne pas masquer une voyelle longue ni une ligne rapide pendant le préaffichage',()=>{
  const tr={duration:5,cues:[{text:'Oh',t:1,e:3},{text:'si',t:3,e:3.18},{text:'loin',t:3.18,e:4.8}],
    wordCues:[[{t:1,e:2.99}],[{t:3,e:3.14}],[{t:3.18,e:4.6}]]};
  const line=t=>model.lyricWindow(tr,t);
  assert.equal(line(2.98).i,0);assert.equal(line(2.98).exit,1);
  assert.equal(line(3.00).i,1);assert.equal(line(3.13).i,1);
  assert.equal(line(3.19).i,2);assert.equal(line(4.5).exit,1);
  assert.equal(line(.5),null);
  tr.wordCues=null;assert.equal(line(2.89).i,1)
});
test('Mots contractés et découpages différents · préserver les horaires intacts autour du mot',()=>{
  const row=model.forcedWordCues('Je t’aime encore',[
    {text:'Je',t:1,e:1.26},{text:'t',t:1.39,e:1.44},{text:'aime',t:1.44,e:3.7},{text:'encore',t:3.83,e:4.85}],1,5);
  assert.deepEqual(row.map(w=>[w.t,w.e]),[[1,1.26],[1.39,3.7],[3.83,4.85]]);
  const split=model.forcedWordCues('La bas ici',[{text:'labas',t:0,e:1},{text:'ici',t:2,e:3}],0,3);
  near(split[0].e,.4);assert.ok(split[0].estimated && split[1].estimated);
  assert.equal(split[2].t,2);assert.ok(!split[2].estimated)
});
test('En concert · deux tempos avec un pont ajouté, deux phrases absentes et des horaires par mot',()=>{
  const guide=Array.from({length:14},(_,i)=>({text:'Mot '+i,t:1+4*i,e:3+4*i}));
  const full=guide.map((g,i)=>i<7?g.t*1.03+.7:g.t*.95+11.5);
  const heard=new Set(guide.map((_,i)=>i).filter(i=>![2,9].includes(i)));
  const tr={duration:70,cues:guide.map((g,i)=>({...g,t:heard.has(i)?full[i]:g.t,e:full[i]+2,estimated:!heard.has(i)}))};
  const words=guide.map(g=>[{text:'Mot',t:g.t,e:g.t+.5},{text:'M',t:g.t+.5,e:g.e}]);
  const original=JSON.stringify([guide,words]);
  assert.equal(model.keepOnlineTimes(tr,guide,heard,words),12);
  for(const [i,c] of tr.cues.entries())near(c.t,full[i]);
  near(tr.wordCues[2][1].t,full[2]+.515);near(tr.wordCues[9][1].t,full[9]+.475);
  assert.ok(tr.cues[2].estimated && tr.cues[9].estimated);
  assert.equal(JSON.stringify([guide,words]),original)
});
test('En concert · un seul repère aberrant ne crée pas de rupture',()=>{
  const guide=Array.from({length:12},(_,i)=>({t:i*5,text:'Mot'})),heard=new Set(guide.keys());
  const tr={duration:67,cues:guide.map((g,i)=>({...g,t:g.t+(i===5?4.8:.7)}))};
  assert.equal(model.lyricSections(tr.cues,guide,heard,model.lyricClock(tr.cues,guide,heard)),null);
  assert.equal(model.keepOnlineTimes(tr,guide,heard),11);
  near(tr.cues[5].t,25.7);assert.equal(tr.cues[5].estimated,true)
});
test('Début de mot · deux notes autour d’un souffle ne doivent pas éliminer la première attaque',()=>{
  const wave=pulse(4,[[1.10,1.56],[1.83,2.1]]);
  const shifted=model.refineWordOnsets([['ciel',.79,2.2]],wave);
  near(shifted[0][1],1.1,.03)
});
test('Vibrato · prolonger une fin tronquée, sans aller sur la phrase suivante ni toucher un horaire explicite',()=>{
  const initial={duration:8,cues:[{text:'Bleu',t:1,e:1.75},{text:'Ciel',t:4,e:5.4}],
    wordCues:[[{text:'bleu',t:1,e:1.75}],[{text:'ciel',t:4,e:5.4}]]};
  const wave=pulse(8,[[1,3.18],[4,4.78]]),tr=structuredClone(initial);
  model.fitSungPhrases(tr,wave);
  near(tr.cues[0].e,3.18,.06);near(tr.wordCues[0][0].e,3.18,.05);
  near(tr.cues[1].e,4.78,.07);
  const explicit=structuredClone(initial);model.fitSungPhrases(explicit,wave,initial.cues);
  near(explicit.cues[0].e,1.75);
  const manual={...structuredClone(initial),cueMode:'manual'};model.fitSungPhrases(manual,wave);
  assert.deepEqual(manual.cues,initial.cues);
  const noGap=structuredClone(initial);model.fitSungPhrases(noGap,pulse(8,[[1,5]]));
  assert.ok(noGap.cues[0].e<=4 && noGap.wordCues[0][0].e<=4)
});
test('Aucune prolongation d’une phrase sur un bruit non périodique ou dans le silence',()=>{
  const tr={duration:5,cues:[{t:.5,e:1.9,text:'vent'}]};
  const noise=pulse(5,[[.5,1.9]]);let seed=23;
  for(let i=1.9*16000;i<3.6*16000;i++){seed=(Math.imul(seed,1664525)+1013904223)>>>0;noise[i]=(seed/2**32-.5)*.11}
  model.fitSungPhrases(tr,noise);near(tr.cues[0].e,1.9);
  const empty={duration:6,cues:[{t:0,e:2,text:'bleu'}]};model.fitSungPhrases(empty,new Float32Array(96000));
  assert.equal(empty.wordCues,undefined);near(empty.cues[0].e,2)
});
test('Trois mots sur trois attaques, une pause centrale et une information de confiance pour chaque estimation',()=>{
  const tr={duration:5,cues:[{t:.5,e:4.2,text:'bleu nuit mer',estimated:true}]};
  const wave=pulse(5,[[.5,1.01],[1.82,2.1],[3.1,4.19]]);model.fitSungPhrases(tr,wave);
  assert.ok(tr.wordCues[0].every(w=>w.estimated));
  tr.wordCues[0].forEach((w,i)=>near(w.t,[.5,1.82,3.1][i],.02));
  assert.equal(tr.cues[0].estimated,true);assert.ok(tr.wordCues[0][0].e<1.10)
});
test('Seuil local sur un couplet de faible amplitude avant un refrain très fort',()=>{
  const {voiceActivity,hasSound}=speech();
  const wave=pulse(15,[[1.5,2,.005],[8,12,.50]]);
  const {on}=voiceActivity(wave);
  assert.equal(hasSound(on,1.5,1.9),true);assert.equal(hasSound(on,2.4,6),false);
  assert.equal(hasSound(on,9,10),true)
});
test('Silence avant le premier mot · reprise justifiée par la voix et le décodeur uniquement',async()=>{
  const make=score=>speech(`
    recognizer={model:{generation_config:{lang_to_id:{},task_to_id:{}}},tokenizer:{encode:()=>[1,2,3]}};
    alignWindow=async()=>[{i:0,t:1,firstEnd:1.91,lastStart:1.9,e:2.12,score:${score},evidence:.7,
      words:[{text:'vent',t:1,e:1.91},{text:'bleu',t:1.91,e:2.12}]}]`);
  const wave=pulse(4,[[1.8,2.12]]);
  const found=await make(.56).alignSequence(wave,'fr',['vent bleu'],()=>{});
  assert.equal(found.length,1);near(found[0].t,1.8,.035);
  assert.equal((await make(.01).alignSequence(wave,'fr',['vent bleu'],()=>{})).length,0);
  assert.equal((await make(.56).alignSequence(pulse(4,[[2.6,3]]),'fr',['vent bleu'],()=>{})).length,0)
});

const fixture=process.env.HIME_CHANT_DIR||path.join(root,'exemples','chant');
for(const [name,ref] of [['soprano',[0,3.30,5.70,7.28]],['alto',[.10,3.40,5.79,7.25]]]){
  const file=path.join(fixture,name+'.wav');
  if(fs.existsSync(file))test('Voix chantée · Locus iste · '+name,t=>{
    const data=execFileSync('ffmpeg',['-v','error','-i',file,'-ac','1','-ar','16000','-f','f32le','pipe:1']);
    const wave=new Float32Array(data.buffer,data.byteOffset,data.length/4);
    const lines=['Locus iste','a…'],fit=acoustic().alignRecording(wave,16000,lines,'auto',()=>{});
    assert.equal(fit.method,'activity');assert.equal(fit.times.length,2);
    const tr={duration:8,cues:lines.map((text,i)=>({text,t:fit.times[i],e:fit.ends[i],estimated:true}))};
    model.fitSungPhrases(tr,wave);
    const measured=[tr.wordCues[0][0].t,tr.wordCues[0][1].t,tr.wordCues[0][1].e,tr.wordCues[1][0].t];
    assert.ok(tr.wordCues.flat().every(w=>w.estimated));
    const err=measured.map((v,i)=>Math.round(Math.abs(v-ref[i])*1000));
    assert.ok(Math.max(...err)<90,JSON.stringify(measured));
    const clipped=structuredClone(tr);clipped.cues[0].e=4.2;clipped.wordCues[0][1].e=4.2;
    model.fitSungPhrases(clipped,wave);near(clipped.cues[0].e,ref[2],.10);
    t.diagnostic('Secondes '+measured.map(v=>v.toFixed(2)).join(' / ')+'. Écarts au relevé manuel en ms '+err.join(' / ')+'. Fin tronquée à 4,20 s retrouvée à '+clipped.cues[0].e.toFixed(2)+' s. Repères acoustiques estimés avec texte fourni, hors reconnaissance des mots.')
  });
}
if(fs.existsSync(path.join(fixture,'soprano.wav')))test('Vrai chant · du fichier à la surbrillance, modèle indisponible',async t=>{
  const data=execFileSync('ffmpeg',['-v','error','-i',path.join(fixture,'soprano.wav'),'-ac','1','-ar','16000','-f','f32le','pipe:1']);
  const speech=new Float32Array(data.buffer,data.byteOffset,data.length/4);
  const tr={fileId:'chant',id:'s',duration:8,lyrics:'Locus iste\na…',cueKind:'draft',lang:'auto'};
  // Browser transport is simulated. The acoustic worker and main alignment
  // orchestration receive the actual samples from the licensed fixture.
  await Function('tr','speech','acoustic',core+part('function parseStamp(','function trackRecord(')+
    part('async function alignTrack(','function localCursor(')+`
    let activeSync=null,syncWorkerURL='acoustic-worker.js';
    const noop=()=>{},project={tracks:[tr]},files=new Map([[tr.fileId,{}]]),syncQueue=new Map(),isolatedVocals=new WeakMap(),attemptedSpeech=new WeakSet();
    const previewFrame=noop,refreshLyrics=noop,nextSync=noop,drawMediaList=noop,dirty=noop,notify=noop,$=()=>({}),syncMessage=noop,warmSpeech=noop;
    const alignmentVersion=7,deepCopy=structuredClone,isolateVocal16k=async()=>null,recognizeWords=async()=>{throw Error('Modèle absent')};
    const pcmFor=async()=>({pcm:Float32Array.from({length:speech.length/2},(_,i)=>(speech[2*i]+speech[2*i+1])*.5),speech});
    class Worker{
      postMessage({id,lines,samples,sampleRate,language}){
        const result=acoustic.alignRecording(samples,sampleRate,lines,language,noop);
        this.onmessage({data:{...result,id,type:'result'}})
      }
      terminate(){}
    }
    return alignTrack(tr)`)(tr,speech,acoustic());
  assert.equal(tr.speechRetry,true);assert.equal(tr.cueKind,'uncertain');
  near(tr.wordCues[0][1].t,3.30,.08);near(tr.wordCues[1][0].t,7.28,.08);
  assert.ok(tr.wordCues.flat().every(w=>w.estimated));
  assert.ok(model.lyricWindow(tr,6.6).until<6.6);
  t.diagnostic('Secondes '+tr.wordCues.flat().map(w=>w.t.toFixed(2)).join(' / ')+'. Silence sans sous-titres à 6,60 s.')
});
