"use strict";
// Playwright regression for file replacement, timing, undo and recovery.
const {chromium}=require('playwright'),fs=require('fs'),assert=require('node:assert/strict');
const path=require('node:path');
const root=path.resolve(__dirname,'..');
(async()=>{
 const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
 try{
  const p=await browser.newPage({viewport:{width:1440,height:940},reducedMotion:'reduce',serviceWorkers:'block'});
  const errors=[];p.setDefaultTimeout(16000);
  p.on('pageerror',e=>{errors.push(e.message);console.log(e.stack)});
  await p.route('**/*',route=>{
    const url=new URL(route.request().url()),file=path.join(root,url.pathname==='/'?'index.html':url.pathname);
    if(url.origin!=='http://127.0.0.1:8513'||!fs.existsSync(file)||!fs.realpathSync(file).startsWith(root+path.sep)||!fs.statSync(file).isFile())return route.abort();
    return route.fulfill({path:file});
  });
  const ready=async()=>{
    await p.evaluate(()=>studioReady);
    await p.waitForFunction(()=>selected()?.himeStarter==="sky"&&!loading&&!importing);
    await p.locator("#homeHub").waitFor({state:"hidden"});
  };
  await p.goto('http://127.0.0.1:8513/?essai=etoiles');await ready();
  assert.ok(await p.evaluate(()=>selected().exampleSound));
  const initial=await p.evaluate(async()=>{await flushSave();return [selected().id,selected().fileId,selected().backId,selected().duration]});
  console.log('Initial',initial);
  await p.reload();await ready();
  assert.equal(await p.evaluate(()=>selected()?.himeStarter),'sky');
  assert.equal(await p.isVisible('#swapSong'),true);
  await p.setInputFiles('#swapArtFile',root+'/exemples/portrait-hime.png');
  await p.waitForFunction(o=>selected().backId!==o&&!importing,initial[2]);
  const image=await p.evaluate(()=>selected().backId);
  await p.setInputFiles('#swapSongFile',{name:"oops.mp3",mimeType:"audio/mpeg",buffer:Buffer.from('bad')});
  await p.waitForFunction(()=>$('toast').textContent.includes('illisible'));
  assert.equal(await p.evaluate(()=>selected().fileId),initial[1]);
  console.log('Invalid protected');
  await p.evaluate(()=>{
    const tr=selected();
    tr.artist='Notre artiste';tr.title='Notre titre';tr.lang='fr';
    tr.lyrics='WEBVTT\n\n00:00:00.500 --> 00:00:03.200\n<00:00:00.500>Mon <00:00:01.100>texte\n\n00:00:04.000 --> 00:00:05.000\nSuite';
    const {cues,wordCues}=parseLyrics(tr.lyrics,tr.duration);Object.assign(tr,{cues,wordCues,cueKind:'manual',cueMode:'manual',
     translation:{source:['Mon texte','Suite'],lines:['My text','Next']},lyricKeys:{0:{index:1,text:'Mon texte'}},
     manualCues:deepCopy(cues),manualWords:deepCopy(wordCues),manualCuts:[2.5],
     sceneMarks:[{start:.5,end:3,cue:.5,path:[{t:.5,x:.1,y:.3}],source:'',shot:-1,origin:-1}]});
    tr.cues[1].t=4.2;
    dirty();updateUI()
  });
  const song=root+'/exemples/chant/alto.wav';
  await p.setInputFiles('#swapSongFile',song);
  await p.click('#projectCancel');
  assert.equal(await p.evaluate(()=>selected().fileId),initial[1]);
  await p.setInputFiles('#swapSongFile',song);
  await p.click('#projectConfirm');
  await p.waitForFunction(()=>!selected().exampleSound);
  const projectState=()=>p.evaluate(async()=>{
    await flushSave();
    const tr=selected(),parsed=parseLyrics(tr.lyrics,tr.duration);
    return {duration:tr.duration,id:tr.id,art:tr.backId,title:tr.title,artist:tr.artist,lang:tr.lang,lyrics:tr.lyrics,
      source:tr.himeStarter,exampleSound:tr.exampleSound,word:tr.wordCues[0][1].t,parsed:parsed.wordCues[0][1].t,
      compiled:tr.cues.map(c=>c.t),scaleCopy:tr.manualCues[1].t,translation:himeTranslation(tr,0),
      manual:tr.manualCuts[0],mark:tr.sceneMarks[0].cue,pron:tr.lyricKeys[0].index,ready:neededIds().every(id=>files.has(id))}
  });
  const state=await projectState();
  console.log('swapped',state);
  const factor=state.duration/initial[3];
  assert.ok(Math.abs(state.word-state.parsed)<.0006);

  assert.equal(state.title,'Notre titre');assert.equal(state.artist,'Notre artiste');
  assert.equal(state.lang,'fr');assert.equal(state.source,'sky');assert.equal(state.art,image);assert.equal(state.translation,'My text');
  assert.equal(state.scaleCopy,4*factor);assert.equal(state.compiled[1],4.2*factor);assert.equal(state.manual,2.5*factor);
  assert.equal(state.mark,.5*factor);assert.ok(state.ready);
  await p.evaluate(async()=>{const loaded=await readProject(projectBlob()); await installProject(loaded)});
  assert.deepEqual(await projectState(),state);
  console.log('hime OK');
  await p.reload();await ready();
  assert.deepEqual(await projectState(),state);
  assert.equal(await p.isVisible('#swapSong'),false);
  assert.equal(await p.isVisible('#swapArt'),true);
  assert.deepEqual(errors,[]);
  console.log('IndexedDB OK');
 }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1})
