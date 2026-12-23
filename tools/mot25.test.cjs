'use strict';
const fs=require('node:fs'),path=require('node:path'),test=require('node:test'),assert=require('node:assert/strict');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const i=src.indexOf(a), j=src.indexOf(b,i+1);assert(i>=0 && j>i,a);
  return src.slice(i,j)
}
function api(){
  return Function([
    part('const clamp = (v,','const uid ='),
    part('function cueIndex(','function trackRecord('),
    part('const karaokeWord =','function karaokeTimes('),
    part('function storeText(','// Lines the decoder'),
    part('function wordRowEnd(','function endWordLoop('),
    part('function playLoop()', 'async function playPlaylist('),
    `const noop=()=>{},refreshLyrics=noop,previewFrame=noop,dirty=noop,drawMediaList=noop,cancelSync=noop,queueLyricSync=noop;
    const himeDetection=new WeakMap(),himeSyncHold=new WeakSet(),localCursor=tr=>tr.cursor;
    const calls=[],previewAudio={set:(...args)=>calls.push(args)},previewCtx={currentTime:8},lineup={duration:45,speed:1.25};
    let wordView=null,playing=true,anchorTime=0,position=0,wordLoop={start:7.5,end:10},raf;
    const atTime=()=>null,paintSeek=noop,outputDelay=()=>0,$=()=>({}),timeLabel=noop,requestAnimationFrame=noop;
    return {parseLyrics,wordSolo,jumpInsideWord,wordRow,wordBounds,moveWordBoundary,wordInterval,wordPreviewRow,syncedLrc,storeText,
      go:t=>{previewCtx.currentTime=t;playLoop();return {position,anchorTime,calls}}}`
  ].join('\n'))()
}
const a=api();
function track(raw,duration=15){
  const parsed=a.parseLyrics(raw,duration);
  return {id:'a',duration,lyrics:raw,cueMode:'manual',cues:parsed.cues,wordCues:parsed.wordCues}
}
test("LRC enrichi réimportable avec syllabes, ponctuation, accents, silence et mots déplacés",()=>{
  const tr=track("[00:00.00]\n[00:02.00]<00:02.00>É<00:02.25>coute, <00:02.65>l’été & <00:03.00>明日 !<00:04.00>\n[00:04.00]\n[00:05.00]À demain");
  const row=a.wordRow(tr,1);
  assert.deepEqual(row.map(w=>w.text),["Écoute","l’été","明","日"]);
  tr.wordCues[1]=a.moveWordBoundary(row,1,2,2.7);
  const p=track(a.syncedLrc(tr));
  assert.deepEqual(p.cues.map(c=>c.text),tr.cues.map(c=>c.text));
  assert.deepEqual(p.wordCues[1].map(w=>w.t),[2,2.7,3,3.5]);
  assert.equal(p.wordCues[1][0].syllables[0].chars,1);
  assert.ok(Math.abs(p.wordCues[1][0].syllables[0].at-.25/.7)<.00001);
  assert.equal(p.cues[1].e,4);assert.equal(p.wordCues[3].length,2)
});
test("Déplacer un mot ne modifie ni la source ni les silences autour",()=>{
  const old=[{t:0,e:.18},{t:.31,e:.42},{t:.42,e:.6}],copy=structuredClone(old);
  const after=a.moveWordBoundary(old,1,0,.37);
  assert.equal(after[0].e,.18);assert.equal(after[1].e,.42);assert.equal(after[2],old[2]);
  assert.deepEqual(old,copy);assert.equal(a.moveWordBoundary(old,1,0,NaN),null);
  const before=a.moveWordBoundary(old,1,0,.11);
  assert.equal(before[0].e,.11);assert.equal(before[1].t,.11)
});
test("Les pas de 50 ms ne croisent jamais les mots même à débit très rapide",()=>{
  const tr=track("[00:00.000]À peine le temps de finir cette très longue ligne\n[00:00.150]La suite");
  let row=a.wordRow(tr,0);
  for(let n=0;n<40;n++)for(const [i,w] of row.entries()){
    row=a.moveWordBoundary(row,i,0,w.t+((n+i)%2?.05:-.05))||row;
    assert.ok(row.every((w,k)=>w.t>=0&&w.t<w.e&&w.e<=(row[k+1]?.t??.15)+1e-8))
  }
});
test("La boucle revient au début de la ligne à vitesse 1,25 et auditionne la piste seule pendant un fondu",()=>{
  const tr=track("[00:02.50]Les étoiles\n[00:09.00]La nuit");
  assert.deepEqual(a.wordInterval([{track:tr,start:5},{track:{id:'b'},start:10}],tr,0),{offset:5,start:7.5,end:14});
  assert.equal(a.wordInterval([{track:{id:'b'},start:10}],tr,1),null);
  const seq={speed:1.25,parts:[{track:{id:"intro"},start:0},{track:tr,start:5,index:1,fade:2},{track:{id:'b'},start:10}]};
  const solo=a.wordSolo(seq,tr);
  assert.equal(solo.parts.length,1);assert.equal(solo.parts[0].track,tr);assert.equal(solo.parts[0].fade,0);
  assert.equal(seq.parts[1].fade,2);assert.equal(solo.speed,1.25)
  const state=a.go(8);assert.equal(state.position,7.5);assert.equal(state.anchorTime,2);
  assert.deepEqual(state.calls[0],[7.5,true,true]);assert.equal(a.go(9).position,8.75)
});
test("Aperçu de la prochaine phrase pendant les silences et de la dernière à la fin",()=>{
  const tr=track("[00:01.00]A\n[00:02.00]\n[00:04.00]B\n[00:06.00]");
  for(const [t,i] of [[0,0],[1.999,0],[2,2],[5,2],[14,2]]){tr.cursor=t;assert.equal(a.wordPreviewRow(tr),i)}
  assert.equal(a.wordPreviewRow(undefined),-1)
});
test("Un changement de casse ou d’orthographe préserve les corrections, un nouvel horaire les remplace",()=>{
  for(const text of ['Le soleil\nLa lune','[00:00.00]Le soleil\n[00:06.00]La lune']){
    const tr=track(text);tr.wordCues=[[{text:'Le',t:.3,e:1},{text:'soleil',t:1,e:4}],null];
    a.storeText(tr,text.replace('soleil','Soleil !'),true,true);
    assert.equal(tr.wordCues[0][1].t,1);assert.equal(tr.wordCues[0][1].text,'Soleil');
    if(text.startsWith('[')){
      a.storeText(tr,text.replace('00:06','00:07'),true,true);
      assert.equal(tr.cues[1].t,7)
    }
  }
})

test("Un saut sélectionne le bon mot après 40 secondes ou plusieurs heures de playlist",()=>{
  for(const off of [40,3000,21600.003])for(const w of [{t:5.175,e:6.037},{t:1.2125,e:1.975},{t:3.006,e:3.0061}]){
    const t=a.jumpInsideWord(off,w)-off;
    assert.ok(t>=w.t && t<w.e && t-w.t<=.00011)
  }
})
