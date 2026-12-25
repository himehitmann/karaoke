'use strict';
// Local fixtures exercise the actual timeline, import, editor and Canvas renderer.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {createCanvas}=require('@napi-rs/canvas');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(a,b){
  const first=src.indexOf(a),last=src.indexOf(b,first+a.length);
  assert.ok(first>=0 && last>first,a+' / '+b);return src.slice(first,last)
}
const core=[
  part('const clamp =','const uid ='),
  part('function cueIndex(','function trackRecord('),
  part('const karaokeWord =','function karaokeTimes('),
  part('function wordRowEnd(','function syncedLrc('),
  part('function bindWordEditor()', 'const motionNames='),
  part('const himeOffers =','function offerLyrics('),
  part('function himeBeatMap(','function himeZoom('),
  part('let himeAutoTrack,','function himeRefresh(){'),
  part('const himeTransitions=','function himeLookUI('),
  part('function restorePresentation(','function himeDiscLayout('),
  part('function himeFrameStats(','async function himeInspectClip('),
  part('let himeSceneJob=', 'function himeTrimOpen('),
  part('const himeHistory=','function himePanel('),
  part('async function himeAddClips(','async function himeScan('),
  part('function trackRecord(','function makeWavDemo('),
  part('function neededIds(','function releaseUnusedMedia('),
  part('const lyricKinetics =','const defaults ='),
  part('function normalize(p)','function downloadBlob('),
  part('async function readProject(','// Positions use playlist time')
].join('\n');
function app(){
  const raw={bpm:120,confidence:1,beats:Array.from({length:48},(_,i)=>({
    t:i*.5,strong:i%4===0,strength:i%4===0?1:.6,energy:i<16?.16:.93,drop:i===16
  }))};
  const tr={fileId:'mix',id:'song',title:'Test',duration:24,clipMode:'4',cues:[{t:2.08,text:'La mer'},{t:6.25,text:'Le ciel'}],cueKind:'timed',
    clips:['A','B'].map((id,i)=>({name:id,id,duration:12,kind:'video',start:.25,end:11.5,
      scenes:[{start:.5,end:11,motion:i,peak:5.25}]}))};
  const project={tracks:[tr],settings:{format:'wide',grade:'mint',cutFx:'light'},images:[],selected:'song'};
  const files=new Map(['mix','A','B'].map(id=>[id,new File(['media'],id)]));
  const controls={},$=id=>controls[id]??={};
  const mocks={inspect:async c=>c.scenes,decode:async()=>({duration:12}),notes:[]};
  const engine=Function('tr','files','project','raw','$','mocks',core+`
    let himePending=false,himeUndo=null,exporting=false,importing=false,id=0;
    const uid=()=>'id'+(++id),selected=()=>project.tracks.find(t=>t.id===project.selected),playbackFileId=t=>t.fileId;
    const noop=()=>{},cleanMotion=noop,cleanVisualSettings=noop,validMotionPoints=()=>[],themes={},defaults={},particleKinds=[],particleColors={};
    const rhythmFor=()=>({map:raw}),motionOf=()=>null,lineup={parts:[]},dirtyBlobs=new Set();
    const releaseUnusedMedia=noop,dirty=noop,updateUI=noop,pauseMotion=noop,himeRefresh=noop,previewFrame=noop;
    const stopPlay=noop,himeScan=noop,himeInspectClip=(...args)=>mocks.inspect(...args);
    const himePanel=noop,notify=s=>mocks.notes.push(s),dropMotion=noop,himeReadTypes=async f=>f,himeProbeClip=async()=>({ready:true,duration:12});
    const decodeBlob=(...args)=>mocks.decode(...args),matchLyricFiles=async()=>{mocks.linked=selected();return 1};
    const rebuildTimeline=noop,queueLyricSync=t=>mocks.synced=t;
    const himeDetection=new WeakMap(),himeMessages=new WeakMap(),cancelSync=noop,fxLines=new WeakMap();
    const refreshLyrics=()=>himePlans.delete(tr),drawMediaList=noop,drawSequence=noop,playing=true;
    let wordView=null,tapIndex=0;
    $('lyricsText').focus=noop;
    ${part('$("himeUndoText").onclick=', '$("himeDetect").onclick')}
    ${part('$("autoStyles").onclick=', 'himeControl("revertStyle").onclick')}
    bindWordEditor();himeEditBindings();
    function adjustWord(i,k,t){
      wordView={tr,i,k,row:wordRow(tr,i)};
      $('wordTime').onchange({target:{valueAsNumber:t}})
    }
    return {parseLyrics,adjustWord,himeWordMarks,himePlan,himeStoryCuts,himePin,himeSource,himeFindCut,himeInspectClips,himeSceneRanges,himeSceneState,
      himeRampTime,himeAddClips,himeCutDraw,himeAdaptiveFx,himeVariants,himeAutoProfiles,himeAutoUI,projectBlob,readProject}
  `);
  return {...engine(tr,files,project,raw,$,mocks),tr,raw,files,project,mocks,$}
}
test('Quatre styles · plans continus, phrases et impacts, variations réversibles sur les mêmes frontières',()=>{
  const e=app(),{tr}=e,counts={};
  tr.manualCuts=[1.57,17.1];
  for(const mode of ['amv','velocity','cinema','lyrics']){
    tr.clipMode=mode;tr.clipSeed=0;
    const plan=e.himePlan(tr),times=plan.map(c=>c.t);
    assert.ok([1.57,2,6.25,8,17.1].every(t=>times.includes(t)));
    let t=0;
    for(const c of plan){
      assert.ok(Math.abs(t-c.t)<1e-7 && c.duration>0);
      assert.ok(c.indexInClip+.25>=.5-1e-7 && c.indexInClip+.25+c.duration<=11+1e-7);
      t+=c.duration
    }
    assert.ok(Math.abs(t-24)<1e-7);
    counts[mode]=times.length;
    tr.clipSeed=1;assert.deepEqual(e.himePlan(tr).map(c=>c.t),times)
  }
  assert.ok(counts.amv>counts.velocity && counts.velocity>counts.cinema);
  assert.ok(counts.lyrics<counts.amv)
});
test('Menu automatique · huit choix identiques, format conservé en paysage et en vertical',async()=>{
  const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
  const options=html.match(/<select id="clipMode">.*?<optgroup label="Automatique">(.*?)<\/optgroup>/s)[1];
  const names=Array.from(options.matchAll(/<option value="(\w+)">([^<]+)<\/option>/g),m=>m.slice(1));
  const buttons=Array.from(html.matchAll(/data-edit="(\w+)" aria-pressed="(\w+)"><strong>([^<]+)/g),([,edit,pressed,title])=>
    ({dataset:{edit},title,'aria-pressed':pressed,setAttribute(k,v){this[k]=v}}));
  const e=app(),{tr,$,project}=e;
  assert.deepEqual(names,Object.entries(e.himeAutoProfiles).map(([k,p])=>[k,p.title]));
  assert.deepEqual(buttons.map(b=>[b.dataset.edit,b.title]),names);
  assert.equal(names.length,8);
  $('autoStyles').querySelectorAll=()=>buttons;$('autoBuild').querySelector=()=>({});
  e.himeAutoUI(tr,tr.clips,true);
  assert.equal($('autoLook').value,'cuts');
  const story=buttons.find(b=>b.dataset.edit==='story');
  $('autoStyles').onclick({target:{closest:()=>story}});
  await $('autoBuild').onclick();
  assert.equal(tr.clipMode,'story');
  assert.equal(project.settings.format,'wide');
  assert.equal(project.settings.grade,'mint');
  assert.equal((await e.readProject(e.projectBlob())).p.tracks[0].clipMode,'story');
  $('autoLook').value='keep';
  $('autoLook').onchange();
  project.settings.layout='diptych';project.settings.resolution=720;
  await $('autoBuild').onclick();
  assert.equal(project.settings.lyricMotion,'halftone');
  assert.equal(project.settings.cutFx,'adaptive');
  assert.equal(project.settings.format,'wide');
  assert.equal(project.settings.layout,'diptych');
  assert.equal(project.settings.resolution,720);
  project.settings.format='tall';
  for(const [mode,lyricMotion,subjectBehind] of [['portrait','poster',true],['burst','match',false]]){
    const b=buttons.find(b=>b.dataset.edit===mode);
    $('autoStyles').onclick({target:{closest:()=>b}});
    assert.deepEqual(buttons.filter(b=>b['aria-pressed']==='true'),[b]);
    assert.equal($('autoBuild').disabled,false);
    await $('autoBuild').onclick();
    assert.equal(project.settings.lyricMotion,lyricMotion);
    assert.equal(project.settings.format,'tall');
    assert.equal(project.settings.layout,'diptych');
    assert.equal(project.settings.subjectBehind,subjectBehind);
    assert.equal(tr.clipMode,mode);
    assert.equal((await e.readProject(e.projectBlob())).p.tracks[0].clipMode,mode)
  }
  $('undoCuts').onclick();
  assert.equal(tr.clipMode,'portrait');assert.equal(project.settings.subjectBehind,true);
  await e.himeInspectClips({mode:'burst',look:false});
  assert.equal(project.settings.lyricMotion,'poster');assert.equal(project.settings.subjectBehind,true)
});
test('Portrait · garde le plan jusqu’à la voix, ralentit le geste et préserve le verrou après réouverture',async()=>{
  const e=app(),{tr}=e;tr.clipMode='portrait';
  tr.cues.splice(1,0,{t:2.86,text:'À nouveau'},{t:3.74,text:'Sur la mer'});
  const cuts=e.himePlan(tr),first=cuts[0];
  assert.deepEqual(cuts.slice(0,4).map(c=>c.t),[0,2.08,6.25,8]);
  assert.equal(first.clip,0);assert.equal(e.himeAdaptiveFx(tr,2.07),'mist');assert.equal(e.himeAdaptiveFx(tr,8.01),'light');
  const at=f=>e.himeSource(tr,first.duration*f);
  assert.equal(at(0).shutterRate,1);
  assert.ok(at(.999999).shutterRate<.6);
  assert.ok(Math.abs(at(.999999).sourceTime-at(0).sourceTime-first.duration)<.00001);
  const times=Array.from({length:60},(_,i)=>at(i/60).sourceTime);
  assert.ok(times.every((v,i)=>!i||v>times[i-1]));
  e.himePin(tr,first);tr.clipMode='4';
  const saved=(await e.readProject(e.projectBlob())).p.tracks[0];
  assert.deepEqual(times,times.map((_,i)=>e.himeSource(saved,first.duration*(i/60)).sourceTime));
  e.project.settings.calmCuts=true;assert.equal(at(.99).shutterRate,undefined)
});
test('Rafale · plans très courts avant le mot fort et l’impact, puis respiration et effets variés',()=>{
  const e=app(),{tr}=e;tr.clipMode='burst';
  tr.wordCues=[[{t:2.08}],[{t:6.25},{t:8.03},{t:11.92},{t:16.05,estimated:true}]];
  const cuts=e.himePlan(tr);
  assert.ok(!cuts.some(c=>c.t===16.05));
  for(const time of [8,11.92]){
    const i=cuts.findIndex(c=>c.t===time),run=cuts.slice(i-2,i);
    assert.ok(i>=2 && cuts[i].duration>=1.2);
    assert.ok(run.every(c=>c.duration>=.17&&c.duration<=.32&&c.ramp));
    assert.ok(e.himeSource(tr,run[1].t).shutterRate>1.5);
    assert.equal(e.himeAdaptiveFx(tr,time-.01),e.himeAdaptiveFx(tr,time+.01))
  }
  const fx=new Set(cuts.map(c=>e.himeAdaptiveFx(tr,c.t+.01)));
  for(const name of ['pan','whip','crash','spin'])assert.ok(fx.has(name));
  tr.clipSeed=1;assert.deepEqual(e.himePlan(tr).map(c=>c.t),cuts.map(c=>c.t));
  const locked=cuts.find(c=>c.reason==='rafale');
  e.himePin(tr,locked);tr.manualCuts=[7.49];
  const plan=e.himePlan(tr);
  assert.ok(plan.some(c=>c.t===locked.t&&c.locked));
  assert.ok(plan.some(c=>c.t===7.49&&c.reason==='manuel'));
  let t=0;
  for(const cut of plan){
    assert.ok(Math.abs(cut.t-t)<1e-7&&cut.duration>0);
    assert.ok(cut.indexInClip+.25>=.5-1e-7&&cut.indexInClip+.25+cut.duration<=11+1e-7);
    t+=cut.duration
  }
  assert.ok(Math.abs(t-tr.duration)<1e-7)
});
test('Mouvement · pic local hors des coupes et noirs, calage sur le mot réel, jamais sur une estimation',()=>{
  const e=app(),{tr}=e;
  const samples=Array.from({length:21},(_,i)=>({t:i*.25,black:i===0,change:i===9?32:i===16?96:2}));
  const scenes=e.himeSceneRanges(samples,5);
  assert.equal(scenes[0].peak,2.125);assert.ok(!scenes[1].peak);
  assert.deepEqual(e.himeSceneState({duration:5,scenes}).scenes,scenes);
  assert.equal(e.himeSceneState({duration:5,scenes:[{...scenes[0],peak:4.5}]}).scenes[0].peak,undefined);
  tr.clipMode='lyrics';tr.cues=[{t:0,text:'Très loin'}];
  tr.wordCues=[[{t:.65,estimated:true},{t:1.75}]];
  assert.deepEqual(e.himeWordMarks(tr.cues,tr.wordCues,'timed'),[{t:1.75}]);
  assert.deepEqual(e.himeWordMarks(tr.cues,tr.wordCues,'draft'),[]);
  const cut=e.himePlan(tr)[0];assert.equal(cut.syncAt,1.75);
  assert.equal(e.himeSource(tr,cut.syncAt).sourceTime,5.25);
  tr.wordCues=[[{t:1.83}]];assert.equal(e.himePlan(tr)[0].syncAt,1.83)
});
test('Paroles · seul le mot recalé à la main sur une ligne estimée guide le geste, même après réouverture',async()=>{
  const e=app(),{tr}=e;
  tr.clipMode='lyrics';
  tr.lyrics='[00:00]<00:00.8>Très <00:00.1>loin<00:03>';
  const {cues,wordCues}=e.parseLyrics(tr.lyrics,tr.duration);
  Object.assign(tr,{cues,wordCues});
  assert.equal(cues[0].estimated,true);
  const before=e.himePlan(tr);
  e.adjustWord(0,1,1.75);
  assert.equal(cues[0].estimated,true);
  assert.deepEqual(e.himeWordMarks(cues,tr.wordCues,tr.cueKind),[{t:1.75}]);
  assert.equal(e.himePlan(tr)[0].syncAt,1.75);
  const {p}=await e.readProject(e.projectBlob());
  assert.equal(e.himePlan(p.tracks[0])[0].syncAt,1.75);
  e.$('himeUndoText').onclick();
  assert.deepEqual(e.himePlan(tr),before)
});
test('Film long · conserver les derniers plans même quand la limite de 30 scènes est atteinte',()=>{
  const e=app(),samples=Array.from({length:161},(_,i)=>({t:i*.75,black:false,change:i%2?1:96}));
  const scenes=e.himeSceneRanges(samples,120);
  assert.equal(scenes.length,30);
  assert.equal(scenes[0].start,0);
  assert.equal(scenes.at(-1).end,120);
  assert.ok(scenes.some(s=>s.start>55 && s.end<65))
});
test('Velocity · vitesse instantanée, calage exact des deux bords, verrouillage et sauvegarde .hime',async()=>{
  const e=app(),{tr}=e;tr.clipMode='velocity';
  const cut=e.himePlan(tr)[0],at=f=>e.himeSource(tr,cut.t+cut.duration*f);
  const a=at(0),b=at(.5),z=at(.999999);
  assert.ok(a.shutterRate>1.6 && b.shutterRate<.33);
  assert.ok(Math.abs(z.sourceTime-a.sourceTime-cut.duration)<.00001);
  const times=Array.from({length:80},(_,i)=>at(i/80).sourceTime);
  assert.ok(times.every((v,i)=>!i||v>times[i-1]));
  e.himePin(tr,cut);tr.clipMode='4';
  assert.deepEqual(times,times.map((_,i)=>at(i/80).sourceTime));
  const {p}=await e.readProject(e.projectBlob());
  assert.deepEqual(e.himePlan(p.tracks[0]),e.himePlan(tr));
  e.project.settings.calmCuts=true;
  assert.equal(at(.1).shutterRate,undefined)
});
test('Calage léger · le projet .hime conserve le choix et les versions antérieures gardent le mode complet',async()=>{
  const e=app();
  assert.equal((await e.readProject(e.projectBlob())).p.lightSync,false);
  e.project.lightSync=true;e.tr.alignMode='light';
  const {p}=await e.readProject(e.projectBlob());
  assert.equal(p.lightSync,true);assert.equal(p.tracks[0].alignMode,'light')
});
test('Une seule prise sans rupture · vraies ellipses, source bornée et variation disponible',()=>{
  const e=app(),{tr}=e;tr.clips=tr.clips.slice(0,1);delete tr.clips[0].scenes;
  tr.clipMode='amv';tr.cues=[];
  const cuts=e.himePlan(tr);
  assert.ok(e.himeVariants(tr)>1);
  assert.ok(cuts.filter((c,i)=>i && Math.abs(c.indexInClip-cuts[i-1].indexInClip-cuts[i-1].duration)>.12).length>cuts.length*.6);
  e.$('rollCuts').onclick();assert.notDeepEqual(e.himePlan(tr),cuts);
  assert.deepEqual(e.himePlan(tr).map(c=>c.t),cuts.map(c=>c.t))
});
test('Montage sans changement de format · choix de la présentation, réemploi des analyses, annulation et retouche',async()=>{
  const e=app(),{tr,project,mocks,$}=e;
  let visits=0;mocks.inspect=async c=>{visits++;return c.scenes};
  const original=tr.clips;
  await e.himeInspectClips({mode:'amv',look:true});
  assert.equal(tr.clipMode,'amv');assert.equal(project.settings.cutFx,'adaptive');assert.equal(project.settings.format,'wide');
  assert.match($('clipStatus').textContent,/Anime/);assert.equal(visits,2);
  await e.himeInspectClips({mode:'cinema',look:false});
  assert.equal(tr.clipMode,'cinema');assert.equal(visits,2);
  $('undoCuts').onclick();assert.equal(tr.clipMode,'amv');
  project.settings.grade='blue';$('undoCuts').onclick();
  assert.equal(project.settings.grade,'blue');assert.equal(project.settings.format,'wide');assert.equal(tr.clips,original);
  mocks.inspect=(c,signal)=>new Promise(resolve=>signal.addEventListener('abort',()=>resolve([])));
  const job=e.himeInspectClips({mode:'velocity',look:true});await e.himeInspectClips();await job;
  assert.equal(tr.clips,original);assert.equal(project.settings.format,'wide');assert.match($('clipStatus').textContent,/arrêtée/)
});
test('Vidéo seule · même média pour le son et les plans, association des paroles, rejet sans son',async()=>{
  const e=app(),{project,files,mocks}=e;
  project.tracks=[];project.selected=null;files.clear();
  const video=new File(['vidéo'],'exemple.mp4',{type:'video/mp4'});
  mocks.decode=async()=>{throw Error('Muet')};await e.himeAddClips([video]);
  assert.equal(project.tracks.length,0);assert.equal(files.size,0);assert.match(mocks.notes.at(-1),/piste audio/);
  mocks.decode=async()=>({duration:12});await e.himeAddClips([video]);
  const tr=project.tracks[0];
  assert.equal(tr.fileId,tr.clips[0].id);assert.equal(mocks.linked,tr);assert.equal(mocks.synced,tr);
  const {blobs}=await e.readProject(e.projectBlob());assert.equal(blobs.size,1)
});
test('Transitions · aller-retour déterministe, deux côtés du raccord, opacité et réduction de mouvement',()=>{
  const e=app(),{tr}=e;tr.clipMode='amv';
  assert.equal(e.himeAdaptiveFx(tr,7.99),'crash');assert.equal(e.himeAdaptiveFx(tr,8.01),'crash');
  const paint=(mode,t,extra={})=>{
    const canvas=createCanvas(135,240),ctx=canvas.getContext('2d');
    e.himeCutDraw(ctx,135,240,tr,t,{cutFx:mode,grade:'raw',cutPower:85,...extra},()=>{
      ctx.fillStyle='#ffae55';ctx.fillRect(0,0,135,240);
      ctx.fillStyle='#332346';for(let i=0;i<120;i+=17)ctx.fillRect(i,20+i,15,32)
    });
    assert.equal(ctx.globalAlpha,1);
    const data=Buffer.from(canvas.data());
    for(let i=3;i<data.length;i+=4)assert.equal(data[i],255);
    return data
  };
  for(const mode of ['whip','shutter','panes','rip','burn','loupe','crash','adaptive']){
    const frame=paint(mode,8.01);
    assert.ok(!frame.equals(paint('none',8.01)));
    assert.ok(frame.equals(paint(mode,8.01)));
    assert.ok(paint(mode,8.01,{cutPower:0}).equals(paint('none',8.01)));
    assert.ok(!frame.equals(paint(mode,8.01,{calmCuts:true})))
  }
});

test('Récit · retour de décor sur la reprise du texte, sans recopier la prise, puis respiration',()=>{
  const e=app(),{tr}=e;tr.clipMode='story';
  tr.clips=['A','B','C'].map(id=>({id,duration:40}));
  tr.cues=[
    {t:0,e:4,text:'Lune de mai !'},
    {t:4,e:8,text:'Tu pars à la dérive'},
    {t:8.04,e:10,text:'LUNE DE MAI'},
    {t:14,e:17,text:'La nuit arrive'}
  ];
  const plan=e.himePlan(tr),reprise=plan.find(c=>c.t===8.04);
  assert.equal(reprise.reason,'refrain');
  assert.equal(reprise.clip,plan[0].clip);
  assert.ok(reprise.indexInClip>=plan[0].duration);
  assert.equal(e.himeAdaptiveFx(tr,8.03),'panes');
  assert.equal(e.himeAdaptiveFx(tr,8.05),'panes');
  assert.ok(plan.some(c=>c.t>=10 && c.t<=10.5 && c.reason==='respiration'));
  assert.ok(!plan.some(c=>c.t>0 && c.t<4));
  tr.clipSeed=1;
  assert.deepEqual(e.himePlan(tr).map(c=>c.t),plan.map(c=>c.t));
  tr.clipSeed=0;
  assert.deepEqual(e.himePlan(tr),plan);
  tr.cues=tr.cues.map((l,i)=>i===2?{...l,e:13,text:'Lune de juin'}:l);
  assert.ok(!e.himePlan(tr).some(c=>c.reason==='refrain'||c.t>=10&&c.t<=10.5&&c.reason==='respiration'))
});
test('Récit · rythme instrumental, refrain coréen, repères manuels et plans verrouillés prioritaires',()=>{
  const e=app(),{tr}=e;
  const beats=Array.from({length:80},(_,i)=>({t:i*.5,energy:i<40?.1:.95,strong:i%4===0}));
  const map={beats,bpm:120},clips=[{id:'A',duration:60},{id:'B',duration:60}];
  const instrumental=e.himeStoryCuts(map,40,clips,'story',0);
  assert.ok(instrumental.filter(c=>c.t>=20).length>instrumental.filter(c=>c.t<20).length);
  const lines=[{t:0,text:'달빛'},{t:4,text:'봄'},{t:8,text:'달빛'},{t:10,text:'다시'}];
  const silent=e.himeStoryCuts(null,24,clips,'story',0,[],[],lines);
  assert.ok(silent.some(c=>c.t===8&&c.reason==='refrain'));
  const protectedPlan=e.himeStoryCuts(map,24,clips,'story',0,[4.12],[{id:'A',t:7,length:3,source:2}],lines);
  assert.ok(protectedPlan.some(c=>c.t===4.12&&c.reason==='manuel'));
  assert.ok(protectedPlan.some(c=>c.t===7&&c.duration===3&&c.locked&&c.indexInClip===2));
  assert.ok(!protectedPlan.some(c=>c.t>7&&c.t<10));
  tr.cueKind='draft';tr.cues=lines;tr.clipMode='story';
  assert.ok(!e.himePlan(tr).some(c=>c.reason==='refrain'||c.reason==='paroles'))
});
