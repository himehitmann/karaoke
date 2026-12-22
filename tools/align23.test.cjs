'use strict';
// Run with node --test tools/align23.test.cjs. No network or model download.
// The synthetic speech exercise also needs an FFmpeg build with the flite filter.
const fs=require('node:fs'),path=require('node:path'),vm=require('node:vm');
const{spawnSync}=require('node:child_process');
const test=require('node:test'),assert=require('node:assert/strict');
const read=name=>fs.readFileSync(path.join(__dirname,'..',name),'utf8');
const src=read('studio.js'),sw=read('speech-worker.js');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);
  return src.slice(first,last)
}
const core=[
  part('const clamp = (v,','const uid ='),
  part('const karaokeWord =','function karaokeReach('),
  part('function parseStamp(','function trackRecord('),
  part('function sungTokens(','let speechWorker,'),
  part('// Lines the decoder','function syncMessage('),
  part('function snapLineOnsets(','// Isolated lead vocal')
].join('\n');
const model=Function(core+'\nreturn {lyricClock,keepOnlineTimes,combineVocalCues,placeEstimatedPhrases,limitLyricSpans,matchSpokenLines,forcedWordCues,snapLineOnsets}')();
const speech=(more='')=>Function('self',sw+'\n'+more+'\nreturn {alignSequence,decodeTimedWords,voiceActivity,hasSound}')({location:{}});
const acoustic=()=>{
  const self={addEventListener(){}};
  vm.runInNewContext(read('acoustic-worker.js'),{self,Float32Array});
  return self.AcousticAlign
};
const pulse=(sr,seconds,spans)=>{
  const wave=new Float32Array(seconds*sr);
  for(const [from,to,amplitude=.13] of spans)
    for(let i=Math.round(from*sr);i<Math.round(to*sr);i++)wave[i]=amplitude*Math.sin(Math.PI*2*250*i/sr);
  return wave
};
const near=(x,ref,eps=1e-5)=>assert.ok(Number.isFinite(x) && Math.abs(x-ref)<eps,x+' ~ '+ref);

test('Voix continue · le curseur repart au dernier mot plutôt qu’à la fin du chant',async()=>{
  // The decoder is simulated. This exercises the real scheduling loop on a
  // continuous signal, where a single active region crosses every window.
  const worker=speech(`
    recognizer={model:{generation_config:{lang_to_id:{},task_to_id:{}}},tokenizer:{encode:()=>[1,2,3]}};
    alignWindow=async(samples,ws,we,prompt,parts,p,q)=>{
      const t=1+p*10;
      if(t<ws || t>we)return [];
      return [{i:p,t,firstEnd:t+.2,lastStart:t+.45,e:t+.9,score:.8,evidence:1,words:[{text:'ligne',t,e:t+.9}]}]
    }`);
  const wave=pulse(16000,68,[[0,68]]);
  const found=await worker.alignSequence(wave,'fr',Array(7).fill('ligne'),()=>{});
  assert.deepEqual(found.map(l=>l.t),[1,11,21,31,41,51,61])
});
test('Silence, clics et syllabe douce avant un refrain fort',()=>{
  const {voiceActivity,hasSound}=speech();
  const wave=pulse(16000,12,[[0,.02],[1.5,2,.014],[8,11,.3],[11.98,12]]);
  const {on}=voiceActivity(wave);
  assert.equal(hasSound(on,0,.4),false);
  assert.equal(hasSound(on,1.5,1.9),true);
  assert.equal(hasSound(on,2.4,6),false);
  assert.equal(hasSound(on,9,10),true);
  assert.equal(hasSound(on,11.8,12),false);
  assert.equal(voiceActivity(new Float32Array(40000)).on.some(Boolean),false)
});
test('Le décodeur rassemble les octets UTF-8 d’un mot avant de produire son horaire',()=>{
  const {decodeTimedWords}=speech('recognizer={tokenizer:{decode:tokens=>new TextDecoder().decode(Uint8Array.from(tokens))}};');
  const bytes=[...new TextEncoder().encode(' été 雨')];
  const words=decodeTimedWords(bytes,Array.from({length:bytes.length+1},(_,i)=>i/10),0,1.5,2.25);
  assert.deepEqual(words.map(w=>w.text),['été','雨']);assert.equal(words[0].t,1.5);assert.equal(words.at(-1).e,2.25)
});
test('Version décalée et ralentie · repères absents et faux refrain rejeté',t=>{
  const guide=Array.from({length:12},(_,i)=>({t:2+i*6,e:6+i*6,text:'ligne '+i}));
  const truth=guide.map(g=>g.t*1.065+2.35);
  const heard=new Set([0,1,2,4,5,6,9,11]);
  const tr={duration:84,cues:guide.map((g,i)=>({...g,t:heard.has(i)?truth[i]+(i===4?4.7:0):g.t,e:truth[i]+4,estimated:!heard.has(i)})),wordCues:[]};
  const source=JSON.stringify(guide);
  const clock=model.lyricClock(tr.cues,guide,heard);assert.ok(clock.calibrated);near(clock.scale,1.065);near(clock.offset,2.35);
  assert.equal(model.keepOnlineTimes(tr,guide,heard),7);
  const err=tr.cues.map((c,i)=>Math.abs(c.t-truth[i]));
  assert.ok(Math.max(...err)<1e-5);
  assert.equal(tr.cues[4].estimated,true);assert.equal(tr.cues[3].estimated,true);
  assert.equal(JSON.stringify(guide),source);
  t.diagnostic('12 lignes, pente 1,065, décalage 2,35 s. Calcul sur repères fournis, erreur maximale '+Math.max(...err).toFixed(4)+' s.')
});
test('Deux repères ne suffisent pas à modifier la vitesse du guide et ses voisins ne peuvent pas se croiser',()=>{
  const guide=[{t:.2},{t:1.1},{t:1.8},{t:4}];
  const tr={duration:9,cues:[{t:2.8,e:4},{t:3,e:4},{t:3.5,e:4},{t:4.2,e:7}],wordCues:[[{t:1,e:8}]]};
  const heard=new Set([0,3]);
  assert.equal(model.lyricClock(tr.cues,guide,heard).calibrated,false);
  model.keepOnlineTimes(tr,guide,heard);
  assert.equal(tr.cues[0].t,2.8);assert.equal(tr.cues[3].t,4.2);
  assert.ok(tr.cues.every((c,i)=>!i||c.t>tr.cues[i-1].t));
  assert.equal(tr.wordCues[0][0].t,2.8);assert.ok(tr.wordCues[0][0].e<=tr.cues[1].t)
});
test('Un repère faible ou inversé ne devient pas un début de ligne reconnu',()=>{
  const guide=[0,3,6,9,12].map(t=>({t,text:'bleu'}));
  const result=model.combineVocalCues(guide,[0,4],[
    {i:1,t:10,e:10.4,score:.12},{i:2,t:5,e:6,score:.95},
    {i:3,t:7,e:8,score:.05,weak:true},{i:4,t:14,e:16,score:.9}
  ],null,20);
  assert.equal(result.count,1);assert.deepEqual([...result.heard],[2]);
  assert.equal(result.cues[2].t,5);assert.equal(result.cues[4].t,12);
  assert.ok(result.cues[1].estimated && result.cues[3].estimated)
});
test('Un début de phrase reconstruit demeure marqué comme estimé',()=>{
  const result=model.matchSpokenLines(['un vent bleu','le jour revient'],[['vent',4,4.2],['bleu',4.4,5],['le',8,8.2],['jour',8.4,8.8],['revient',9,9.7]],[{t:2},{t:7}],14);
  assert.equal(result.cues[0].estimated,true);assert.equal(result.matched,1);
  assert.equal(result.wordCues[0][0].estimated,true);
  assert.ok(model.forcedWordCues('océan calme',[{text:'orage',t:1,e:2},{text:'noir',t:2,e:3}],1,3).every(w=>w.estimated))
});
test('Entre deux lignes reconnues, un passage isolé est préféré au milieu d’un long silence',()=>{
  const tr={duration:25,cues:[{t:1,e:3},{t:9,e:12,text:'la pluie',estimated:true},{t:21,e:23}],wordCues:[null,[{t:9,e:10}]]};
  const wave=pulse(16000,25,[[1,3],[15.4,16.3],[21,23]]);
  model.placeEstimatedPhrases(tr,wave);
  near(tr.cues[1].t,15.4);near(tr.cues[1].e,16.38);
  assert.equal(tr.cues[1].estimated,true);assert.equal(tr.wordCues[1],null);
  tr.cues[1].t=9;
  model.placeEstimatedPhrases(tr,pulse(16000,25,[[7,8],[15,16]]));
  assert.equal(tr.cues[1].t,9)
});
test('Sans voix, le moteur acoustique ne place aucun mot dans le silence',()=>{
  const result=acoustic().align(new Float32Array(8000*5),8000,['paroles'],'fr');
  assert.equal(result.reason,'silence');assert.equal(result.times.length,0);
  const wave=pulse(8000,26,[[.01,.03],[4.4,5.6],[15.2,17],[24,24.8]]);
  const trial=acoustic().align(wave,8000,['雲','雨','光'],'zh');
  assert.equal(trial.confidence,'low');assert.equal(trial.method,'activity');
  trial.times.forEach((value,i)=>near(value,[4.4,15.2,24][i],.021))
});
test('Audio de synthèse · trois phrases parlées à des vitesses différentes, pauses de 6 et 16 secondes',t=>{
  const filters=spawnSync('ffmpeg',['-hide_banner','-filters'],{encoding:'utf8'});
  if(!filters.stdout?.includes(' flite '))return t.skip('FFmpeg sans filtre flite');
  const lines=['Here comes the sunlit air','The ships are leaving in the night','Beneath the clouds I hear the rain'];
  const sr=8000,pcm=new Float32Array(sr*37),starts=[];
  for(const [i,text] of lines.entries()) {
    const run=spawnSync('ffmpeg',['-hide_banner','-loglevel','error','-f','lavfi','-i','flite=text='+text+':voice=slt','-af','atempo='+[.79,.94,.71][i],'-ac','1','-ar',String(sr),'-f','f32le','pipe:1']);
    assert.equal(run.status,0,String(run.stderr));
    const wave=new Float32Array(run.stdout.buffer,run.stdout.byteOffset,run.stdout.length/4);
    const start=[3,11,30][i]*sr;
    starts.push((start+wave.findIndex(x=>Math.abs(x)>.003))/sr);
    pcm.set(wave,start)
  }
  const engine=acoustic();
  for(const text of [lines,['雲','雨','光']]){
    const fit=engine.alignRecording(pcm,sr,text,'en',()=>{});
    const ms=fit.times.map((time,i)=>Math.round(Math.abs(time-starts[i])*1000));
    assert.equal(ms.length,3);assert.ok(Math.max(...ms)<150);
    if(text!==lines)assert.equal(fit.confidence,'low');
    t.diagnostic('Méthode '+fit.method+' · écarts absolus '+ms.join(', ')+' ms. Voix synthétique parlée. Le second texte ne fournit que le nombre de lignes.')
  }
});
test('Paroles en ligne · les repères par mot et le silence final survivent au changement de vitesse',()=>{
  const {lyricCandidate,applyOnlineLyrics,sungTokens}=Function(core+part('function lyricCandidate(','async function lookupOnlineLyrics(')+`
    const noop=()=>{},drawMediaList=noop,drawSequence=noop,refreshLyrics=noop,previewFrame=noop,dirty=noop;
    let tapIndex=0;
    return {lyricCandidate,applyOnlineLyrics,sungTokens}`)();
  const song={trackName:'En mer',artistName:'Marée',duration:10,syncedLyrics:'[00:02.00]<00:02.00>Une <00:02.50>vague<00:03.80>\n[00:04.00]'};
  const tr={duration:8,title:'Exemple'};
  const choice=lyricCandidate(tr,song,true,false);
  applyOnlineLyrics(tr,choice);
  assert.equal(choice.scaled,true);
  assert.deepEqual(tr.wordCues[0].map(w=>w.t),[1.6,2]);
  assert.ok(tr.cues[0].estimated);
  near(tr.cues[0].e,3.04);
  tr.wordCues[0][0].t=2.1;
  assert.equal(tr.onlineWords[0][0].t,1.6);
  assert.deepEqual(sungTokens('노래'),['노','래'])
});
function studio(tr,recognize){
  return Function('tr','recognizeWords',core+part('async function alignTrack(','function localCursor(')+`
  let activeSync=null,syncWorkerURL='acoustic-worker.js';
  const noop=()=>{},project={tracks:[tr]},files=new Map([[tr.fileId,{}]]),syncQueue=new Map(),isolatedVocals=new WeakMap(),attemptedSpeech=new WeakSet();
  const previewFrame=noop,refreshLyrics=noop,nextSync=noop,drawMediaList=noop,dirty=noop,notify=noop,$=()=>({}),syncMessage=noop,warmSpeech=noop;
  const alignmentVersion=7,deepCopy=structuredClone,pcmFor=async()=>({pcm:new Float32Array(80000),speech:new Float32Array(160000)}),isolateVocal16k=async()=>null;
  class Worker{postMessage(){this.onmessage({data:{id:tr.id,type:'result',reason:'silence',times:[]}})} terminate(){}}
  return {run:()=>alignTrack(tr)}
  `)(tr,recognize)
}
test('Recalage explicite en échec · restauration du LRC enrichi avec ses silences et temps par mot',async()=>{
  for(const unavailable of [false,true]){
    const tr={id:'a',fileId:'b',duration:10,lyrics:'[00:01.20]<00:01.20>Le <00:01.90>ciel<00:02.70>\n[00:03.00]\n[00:07.00]Plus loin',cueKind:'draft'};
    const app=studio(tr,async(_src,_lang,_msg,_signal,{lines})=>{
      assert.deepEqual(lines,['Le ciel','Plus loin']);
      if(unavailable)throw Error('Modèle absent');return []
    });
    await app.run();
    assert.equal(tr.cueKind,'timed');assert.equal(tr.speechRetry,unavailable);
    assert.deepEqual(tr.cues.map(c=>c.t),[1.2,3,7]);
    assert.deepEqual(tr.wordCues[0].map(w=>w.t),[1.2,1.9]);
    assert.equal(tr.cues[1].text,'')
  }
});
test('Recalage en silence total · aucun lancement inutile du modèle ni écrasement des repères manuels',async()=>{
  for(const manual of [true,false]){
    let calls=0;
    const tr={id:'a',fileId:'b',duration:10,lyrics:'Le ciel\nPlus loin',cueKind:manual?'manual':'draft',cues:[{t:1,text:'Le ciel'},{t:4,text:'Plus loin'}]};
    await studio(tr,async()=>{calls++;return []}).run();
    assert.equal(calls,0);assert.equal(tr.cueKind,manual?'manual':'silent');
    assert.equal(tr.cues.length,manual?2:0);
    if(manual)assert.deepEqual(tr.manualCues,tr.cues)
  }
});
test('Un seul refrain retrouvé beaucoup plus tard ne déplace pas les horaires fournis',async()=>{
  const tr={id:'a',fileId:'b',duration:10,lyrics:'[00:00.50]Sur le pont\n[00:04.00]Le soleil',cueKind:'draft'};
  await studio(tr,async()=>[{i:0,t:7.8,firstEnd:8,e:8.6,score:.6,words:[]}]).run();
  assert.equal(tr.cueKind,'timed');assert.equal(tr.speechRetry,false);
  assert.deepEqual(tr.cues.map(c=>c.t),[.5,4])
});
test('Les syllabes découpées depuis un seul horodatage restent signalées',()=>{
  const row=model.forcedWordCues('노래',[{text:'노래',t:1,e:2}],1,2);
  assert.equal(row.length,2);assert.equal(row[1].t,1.5);assert.ok(row.every(w=>w.estimated))
});
