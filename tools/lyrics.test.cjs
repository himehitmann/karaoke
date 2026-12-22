// Run node --test tools/lyrics.test.cjs. No network or audio service is used.
'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const studio=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const i=studio.indexOf(a), j=studio.indexOf(b,i+1);
  assert(i>=0 && j>i,a);
  return studio.slice(i,j)
}
const lib=[
  part('const clamp = (v,','const uid ='),
  part('function parseStamp(','function trackRecord('),
  part('const karaokeWord =','function karaokeReach('),
  part('const fxStopWords =','function fxState('),
  part('function sungTokens(','function lyricLanguage('),
  part('function matchSpokenLines(','let speechWorker,'),
  part('const songVariant =','// Lines the decoder'),
  part('function changeCue(','function drawCues('),
  part('function tapCue(','window.addEventListener("online"'),
  part('function sampleWav(','async function searchReferences('),
  part('function voiceWavHeader(','async function encodeCleanWav('),
  part('const himeDetection =','function himeBindDetection('),
  part('const himeFiller =','function himeMoveWords('),
  part('function himeMoveWords(','\n}')+'\n}',
  part('function mediaStem(','function acceptsFile(')
].join('\n');
const song={id:1,trackName:'Phare',artistName:'Marée',duration:60,albumName:'Sable',syncedLyrics:'[00:02.30]Le phare\n[00:03.80]Cette lumière'};
const ok=data=>({ok:true,status:200,json:async()=>data});
function engine(fetch=async()=>ok([song])){
  const tr={id:'a',fileId:'audio',fileName:'Marée - Phare.mp3',title:'Marée - Phare',artist:'',lyrics:'',duration:60,cues:[],cueKind:'empty'};
  const api=Function('fetch','tr',lib+`
let tapIndex=0,activeSync=null;
const project={tracks:[tr]},syncQueue=new Map(),files=new Map([['audio',new Blob(['audio'])]]),attemptedSpeech=new WeakSet();
const onlineLyricsReachable=()=>true,selected=()=>project.tracks[0],noop=()=>{},refreshLyrics=noop,previewFrame=noop,dirty=noop,drawMediaList=noop,drawSequence=noop,cancelSync=noop,queueLyricSync=t=>syncQueue.set(t.id,1),notify=noop;
const pcmFor=async()=>({speech:new Float32Array(16*16000).fill(.25,4*16000)});
const $=()=>({});
return {tr,parseLyrics,changeCue,storeText,lyricSnapshot,commitLyricChoice,fileLyricsChoice,matchLyricFiles,matchSpokenLines,combineVocalCues,forcedWordCues,transcribedLines,findOnlineLyrics,searchLyricsSite,himeDetect,himeOffers,himePrevious,himeWaitMessage,fxWords};`)(fetch,tr);
  return api
}
test('LRC enrichi, répétition, ponctuation, décalage et silence explicite',()=>{
  const {parseLyrics}=engine(),p=parseLyrics('[offset:+250]\n[00:04.25][00:14.25]<00:04.25>Ça <00:05.25>brille !<00:06.25>\n[00:18.00]',21);
  assert.deepEqual(p.cues.map(c=>[c.t,c.e,c.text]),[[4,6,'Ça brille !'],[14,16,'Ça brille !'],[17.75,undefined,'']]);
  assert.deepEqual(p.wordCues[1].map(w=>[w.text,w.t,w.e]),[['Ça',14,15],['brille',15,16]])
});
test('VTT avec classes, entités, marqueur interne et SRT avec fin bornée',()=>{
  const {parseLyrics}=engine(),v=parseLyrics('WEBVTT\n\n00:01.000 --> 00:04.000 align:center\n<c.a>Rêve</c> &amp; <00:02.500>espoir',8);
  assert.equal(v.cues[0].text,'Rêve & espoir');assert.equal(v.wordCues[0][1].t,2.5);
  const s=parseLyrics('1\r\n00:00:01,000 --> 00:00:04,300\r\n<i>Par ici</i>\r\nencore',3);
  assert.deepEqual(s.cues,[{text:'Par ici encore',t:1,e:3}])
});
test('Les lignes non horodatées et les repères hors morceau sont signalés',()=>{
  const a=engine(),text='[00:01.25]Lune\nUn vers à compléter\n[00:48.22]Plus tard';
  a.storeText(a.tr,text);assert.equal(a.tr.lyrics,text);assert.match(a.tr.lyricNotice,/sans horaire/);
  const p=a.parseLyrics(text,10); assert.match(p.notice,/hors du morceau/);assert.equal(p.cues.length,1)
});
test('Corriger une ligne conserve les heures manuelles et les mots des autres lignes',()=>{
  const a=engine(),tr=a.tr;
  a.storeText(tr,'Le phare\nCette lumière');
  tr.cues=[{t:1,e:2,text:'Le phare'},{t:4,e:5,text:'Cette lumière'}];tr.wordCues=[[{t:1,e:2}],[{t:4,e:5}]];
  a.changeCue(tr,1,7);assert.equal(tr.cues[1].e,8);assert.equal(tr.wordCues[1][0].e,8);
  a.storeText(tr,'Mon phare\nCette lumière',true,true);
  assert.equal(tr.cueMode,'manual');assert.equal(tr.cues[1].t,7);assert.equal(tr.wordCues[1][0].t,7);
  assert.equal(tr.wordCues[0],null)
});
test('Fichier joint homonyme, comparaison avant écrasement et fusion des temps seuls',async()=>{
  const a=engine(),tr=a.tr;
  a.storeText(tr,'Le phare !\nCETTE lumière');
  await a.matchLyricFiles([{name:'Marée - Phare.lrc',text:async()=>song.syncedLyrics}]);
  assert.equal(tr.lyrics,'Le phare !\nCETTE lumière');
  const offer=a.himeOffers.get(tr).choices[0];
  assert(a.commitLyricChoice(tr,offer,true));assert.equal(tr.cues[1].t,3.8);assert.equal(tr.cues[1].text,'CETTE lumière');
  assert.equal(a.himePrevious.get(tr).before.lyrics,tr.lyrics);assert.equal(tr.cueMode,'manual')
});
test('Les homonymes de même durée attendent un choix explicite',async()=>{
  const a=engine(async()=>ok([song,{...song,id:2,artistName:'Estuaire'}]));
  a.tr.fileName='Phare.mp3';a.tr.title='Phare';
  assert.equal((await a.himeDetect()).status,'choice');assert.equal(a.tr.lyrics,'');assert.equal(a.himeOffers.get(a.tr).choices.length,2)
});
test('Une version live ne récupère pas automatiquement les repères studio',async()=>{
  const a=engine();a.tr.fileName='Marée - Phare (Live).mp3';a.tr.title='Marée - Phare (Live)';
  assert.equal((await a.himeDetect()).status,'choice');assert.deepEqual(a.himeOffers.get(a.tr).choices[0].cues,[])
});
test('Une recherche manuelle propose la comparaison et garde les paroles',async()=>{
  const a=engine();a.storeText(a.tr,'Mes paroles');
  const r=await a.himeDetect(a.tr,{replace:true,lookupOnly:true});assert.equal(r.status,'choice');assert.equal(a.tr.lyrics,'Mes paroles');
  const option=a.himeOffers.get(a.tr).choices[0];
  assert(!a.commitLyricChoice(a.tr,option,true));assert(a.commitLyricChoice(a.tr,option));
  assert.equal(a.tr.lyrics,'Le phare\nCette lumière');assert.equal(a.himePrevious.get(a.tr).before.lyrics,'Mes paroles')
});
test('AudD simulé, position de l’extrait moins le silence avant la fenêtre envoyée',async()=>{
  const a=engine(async(url,opts)=>{
    if(url.includes('audd.io'))return ok({status:'success',result:{artist:'Marée',title:'Phare',album:'Sable',timecode:'00:34'}});
    assert(!url.includes('Sable'));assert.match(opts.headers['Lrclib-Client'],/Hime/);
    return ok([{...song,duration:150,syncedLyrics:'[00:21]Avant\n[00:31]Ici\n[00:44]Encore\n[00:51]Après'}])
  });
  a.tr.duration=16;
  const r=await a.himeDetect(a.tr,{token:'factice'});assert.equal(r.status,'choice');
  const opt=a.himeOffers.get(a.tr).choices[0];
  assert.deepEqual(opt.cues.map(c=>c.t),[1,14]);assert.deepEqual(opt.lines,['Ici','Encore']);assert.equal(opt.trusted,false)
});
for(const status of [429,503]){
  test('LRCLIB simulé '+status+' respecte Retry-After et suspend la file',async()=>{
    let calls=0;const api=engine(async()=>{calls++;return {status,ok:false,headers:{get:()=>status===429?'40':new Date(Date.now()+70000).toUTCString()}}});
    await Promise.all([api.searchLyricsSite({q:'un'}),api.searchLyricsSite({q:'deux'})]);
    assert.equal(calls,1);assert.match(api.himeWaitMessage(),/pause/)
  })
}
test('Trois refrains, trente repères de transcription synthétiques et erreur de recalage',t=>{
  const tokens='sur le sable je vois la lumière du phare blanc'.split(' ');
  const stamps=[1,1.3,1.62,2.25,2.57,2.91,3.3,3.86,4.14,4.5];
  const a=engine(),lines=Array(3).fill(tokens.join(' '));
  const truth=lines.flatMap((_,i)=>stamps.map(v=>v+i*8));
  const words=truth.map((t,i)=>[tokens[i%10],t,t+.21]);
  const fit=a.matchSpokenLines(lines,words,lines.map((_,i)=>({t:i*8+.4})),24);
  const error=fit.wordCues.flat().map((w,i)=>Math.abs(w.t-truth[i])).sort((a,b)=>a-b);
  assert.equal(error.length,30);assert.equal(fit.coverage,1);assert(error[28]<.001);
  t.diagnostic('Essai numérique sur une transcription entièrement correcte, hors modèle vocal. Médiane '+error[14]+' s, P95 '+error[28]+' s.');
});
test('Un vers manquant entre deux refrains reste signalé et ne remplit pas le silence',()=>{
  const a=engine();
  const result=a.combineVocalCues([{text:'La lune',t:0},{text:'Un pas',t:2},{text:'La lune',t:12}],[0,2],[],null,20);
  assert(result.cues[1].estimated);assert(result.cues[1].e<5)
});
test('Le mot clé forcé peut être changé ou entièrement désactivé',()=>{
  const a=engine(),tr=a.tr;
  const text='Le phare de lumière';tr.cues=[{text,t:0}];tr.lyricKeys={0:{text,index:1}};
  assert.deepEqual(a.fxWords(tr,0,0,4).filter(w=>w.key).map(w=>w.text),['phare']);
  tr.cues=[...tr.cues];tr.lyricKeys[0].index=-1;assert(!a.fxWords(tr,0,0,4).some(w=>w.key))
})
test('Les vrais temps de mots sont préservés pendant le regroupement du texte transcrit',()=>{
  const a=engine(),pcm=new Float32Array(16000*4).fill(.25);
  const c=a.transcribedLines([['Le',.4,.7],['jour',.8,.95],['revient',1.45,2.1]],4,pcm);
  assert.equal(c[0].text,'Le jour revient');
  assert.deepEqual(a.forcedWordCues(c[0].text,c[0].heard,c[0].t,c[0].e).map(w=>w.t),[.4,.8,1.45])
});
test('Un fichier homonyme illisible ne bloque pas les paroles suivantes',async()=>{
  const a=engine();
  await a.matchLyricFiles([{name:'Marée - Phare.txt',text:async()=>{throw Error('lecture')}},{name:'Marée - Phare.lrc',text:async()=>song.syncedLyrics}]);
  assert.equal(a.tr.cueKind,'timed');assert.equal(a.tr.cues[0].t,2.3)
});
test('Comparaison locale des albums et tolérance à deux secondes',async()=>{
  const a=engine(async()=>ok([{...song,id:4,albumName:'Plage',duration:62},{...song,duration:62.1}]));
  const result=await a.findOnlineLyrics(a.tr,{title:'Phare',artist:'Marée',album:'Sable'});
  assert.equal(result.album,'Sable');assert.equal(result.cues.length,0);assert(result.choices[1].trusted)
});
test('Une coupure réseau laisse le texte et les réglages existants intacts',async()=>{
  let calls=0;
  const a=engine(async()=>{calls++;throw Error('network')});a.storeText(a.tr,'Rien à perdre');
  const before=a.lyricSnapshot(a.tr);
  assert.equal((await a.himeDetect(a.tr,{lookupOnly:true,replace:true})).status,'error');
  assert.equal(calls,1);assert.deepEqual(a.lyricSnapshot(a.tr),before)
})
