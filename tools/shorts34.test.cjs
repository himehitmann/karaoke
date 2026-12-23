'use strict';
// Exercise the dialog callbacks, ranking and excerpt timeline together.
// Media adapters have a controllable clock, async probes and a tiny canvas.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const studio=read("studio.js");
function part(a,b){
  const i=studio.indexOf(a),j=studio.indexOf(b,i+1);
  assert.ok(i>=0&&j>i,a);return studio.slice(i,j)
}
const core=[part("const clamp =","const uid ="),part("function timeLabel(","function prettySize("),
  part("function playbackFileId(","function assetURL("),part("function dimensions(","function makeTimeline("),
  part("function himeStreamSource(","function himeExportVisuals("),read("highlights.js"),read("shorts.js")].join("\n");
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function video(id="master",duration=120){
  const fileId=id+".mp4",clip={id:fileId,kind:"video",name:fileId,duration,start:0};
  return {id,title:"Film "+id,fileId,duration,cues:[],clips:[clip],clipsOn:true}
}
function pcm(){
  const data=new Float32Array(12000);
  data.fill(.14,4000,6800);data.fill(.25,8000,10700);
  return {sampleRate:100,numberOfChannels:1,length:data.length,getChannelData:()=>data}
}
function screen(tracks=[video()],opts={}){
  const project={tracks,selected:tracks[0]?.id,playhead:7.8,settings:{format:"wide",
    playbackSpeed:opts.speed||1,layout:"album",particles:true,grade:"night",cutFx:"booth"}};
  const files=new Map(tracks.map(tr=>[tr.fileId,{name:tr.fileId,type:"video/mp4",size:256}]));
  const rhythmFiles=new WeakMap(),nodes={},audios=[],scheduled=new Map(),draws=[],exports=[],notices=[];
  const stats={decoded:0,planned:0,inspected:0,saves:0,pauses:0,preview:0,columns:0};
  let now=1000,serial=0;
  function element(tag="",cls="",text=""){
    const listeners={};
    return {tag,cls,textContent:text,children:[],value:"",width:720,height:88,hidden:false,disabled:false,
      open:false,addEventListener(k,fn){listeners[k]=fn},showModal(){this.open=true},
      close(){this.open=false;listeners.close?.()},append(...nodes){this.children.push(...nodes)},
      replaceChildren(...nodes){this.children=nodes},setAttribute(k,v){this[k]=v},
      click(){if(!this.disabled)return this.onclick?.()},
      getContext(){return {clearRect(){},fillRect(){stats.columns++}}}}
  }
  const $=name=>nodes[name]??=element();
  for(const [key,value] of Object.entries({shortFormat:"tall",shortStyle:"balanced",shortLook:"clean",shortLength:"30"}))$(key).value=value;
  class Audio{
    constructor(){this.currentTime=0;this.paused=true;audios.push(this)}
    async play(){if(opts.playError)throw Error("Piste inaccessible");this.paused=false}
    pause(){this.paused=true}
    removeAttribute(key){delete this[key]}
    load(){this.released=true}
  }
  function frame(){
    now+=42;
    const pending=[...scheduled.values()];scheduled.clear();for(const fn of pending)fn()
  }
  const ctx={el:element,$,Audio,Option:class{constructor(label,value){Object.assign(this,{label,value})}},
    project,files,rhythmFiles,selected:()=>tracks.find(t=>t.id===project.selected),assetURL:id=>"blob:"+id,
    exporting:false,importing:!!opts.busy,himePending:false,previewMuted:!!opts.muted,previewLevel:37,
    performance:{now:()=>now},requestAnimationFrame:fn=>{scheduled.set(++serial,fn);return serial},
    cancelAnimationFrame:id=>scheduled.delete(id),stopPlay(){},pauseMotion(){stats.pauses++},
    renderFrame:(canvas,t,seq,view)=>draws.push({t,seq,view,playing:api.advancing()}),
    previewFrame(){stats.preview++},notify:text=>notices.push(text),dirty(){stats.saves++},
    updateUI(){},rebuildTimeline(){},dirtyBlobs:new Set(),
    decodeBlob:async(file,rate)=>{stats.decoded++;return opts.decode?opts.decode(file,rate):pcm()},
    himeBeatMap:()=>({beats:[]}),himeGrid:(tr,map)=>map,
    himeHasEdit:tr=>tr.clipsOn!==false&&tr.clips?.length,himeClips:tr=>tr.clips||[],
    himePlan:tr=>{stats.planned++;return [{clip:0,t:0,duration:tr.duration,indexInClip:0}]},
    himeInspectClip:async(clip,signal,progress)=>{
      stats.inspected++;progress(1,1);return opts.inspect?.(clip,signal)||[]
    },
    trackRecord:(file,duration)=>({...video("added",duration),clips:[],fileId:file.name}),
    himeProbeClip:async(file,signal)=>opts.probe?opts.probe(file,signal):{ready:true,duration:120},
    openExport:range=>{exports.push(range);$("exportDialog").showModal()}
  };
  const api=Function(...Object.keys(ctx),core+"\nHimeShorts.bind();return HimeShorts")(...Object.values(ctx));
  const click=name=>$(name).click();
  function change(name,value,event="onchange"){
    const target=$(name);target.value=value;return target[event]({target})
  }
  const send=file=>{const target=$("shortFile");target.files=[file];target.onchange({target})};
  const open=async()=>{click("openShorts");await tick();frame()};
  return {api,$,project,files,rhythmFiles,stats,draws,audios,exports,notices,frame,scheduled,click,change,send,open}
}
test("Saisie française, heures, centièmes, bornes et valeurs non valides",()=>{
  const {parse,stamp}=screen().api;
  for(const [input,n] of [["4,25",4.25],[" 1:15.5 ",75.5],["1:02:03.45",3723.45],["0:03.007",3.007]]){
    assert.equal(parse(input),n);assert.ok(Math.abs(parse(stamp(n))-n)<.0051)
  }
  for(const input of ["","-2","1:60","1:02:80","5.2455","1:2:3:4","un","NaN","2e4"])assert.ok(Number.isNaN(parse(input)));
  assert.equal(stamp(59.999),"1:00")
});
test("Suggestions automatiques, format propre au clip et réemploi de l’analyse au changement de style",async()=>{
  const p=screen(),before=structuredClone(p.project);
  await p.open();assert.ok(p.api.inView());assert.equal(p.stats.decoded,1);
  assert.equal(p.$("shortList").children.length,2);
  assert.equal(p.$("shortList").children[0]["aria-pressed"],"true");
  assert.ok(p.stats.columns>100);
  const first=p.draws.at(-1);
  assert.equal(first.view.format,"tall");assert.equal(first.view.layout,"caption-film");
  assert.equal(first.seq.parts[0].track.clipsOn,false);
  assert.ok(-first.seq.parts[0].start>=39);
  assert.deepEqual([p.$("shortCanvas").width,p.$("shortCanvas").height],[432,768]);
  p.change("shortStyle","impact");p.change("shortLength","15");p.change("shortLook","project");
  p.change("shortFormat","square");p.frame();
  const view=p.draws.at(-1);assert.equal(view.view.format,"square");assert.equal(view.view.grade,"night");
  assert.ok(view.seq.outputDuration<=15.00001);
  assert.equal(p.stats.decoded,1);assert.deepEqual(p.project,before);
  p.$("shortOriginal").checked=false;p.$("shortOriginal").onchange();await tick();p.frame();
  assert.ok(p.stats.planned);assert.equal(p.stats.decoded,1);
  assert.equal(p.draws.at(-1).seq.parts[0].track,p.project.tracks[0]);
  p.click("shortExport");assert.equal(p.exports[0].original,false);assert.equal(p.exports[0].clean,false);
  assert.equal(p.exports[0].format,"square");assert.deepEqual(p.project,before)
});
test("Déplacement manuel à vitesse modifiée, boucle, son et horloge indépendante",async()=>{
  const p=screen([video()],{speed:1.25});await p.open();
  const audio=p.audios[0],change=p.change,click=p.click;
  change("shortFrom","0:05,25");change("shortTo","0:30,25");p.frame();
  assert.equal(p.$("shortDuration").value,"0:20");
  change("shortPosition","31.25","oninput");change("shortScrub","5","oninput");p.frame();
  assert.equal(p.$("shortClock").value,"0:04 / 0:20");
  click("shortPlay");p.frame();
  assert.equal(audio.currentTime,36.25);assert.equal(audio.volume,.37);assert.equal(audio.playbackRate,1.25);
  assert.equal(p.draws.at(-1).playing,true);
  audio.currentTime=56.26;p.frame();
  assert.equal(audio.currentTime,31.25);assert.equal(p.draws.at(-1).t,0);
  click("shortPlay");assert.ok(audio.paused);
  click("shortExport");assert.equal(p.exports.length,1);
  assert.deepEqual([p.exports[0].start,p.exports[0].end],[31.25,56.25]);
  assert.ok(audio.released&&!p.api.inView());assert.equal(p.scheduled.size,0);
  assert.equal(p.project.playhead,7.8);assert.equal(p.stats.saves,0)
});
test("Une borne incorrecte ne déclenche aucun export, puis une correction est acceptée",async()=>{
  const p=screen();await p.open();
  p.change("shortTo","2:02");assert.ok(p.$("shortExport").disabled);
  p.click("shortExport");assert.equal(p.exports.length,0);
  p.change("shortFrom","00:55");p.change("shortTo","00:54");p.click("shortExport");
  assert.equal(p.exports.length,0);assert.match(p.$("shortStatus").textContent,/temps/);
  p.change("shortTo","1:12");p.click("shortExport");assert.equal(p.exports[0].end,72)
});
test("Exporter puis passer à l’extrait suivant sans rouvrir ni réanalyser la vidéo",async()=>{
  const p=screen();await p.open();
  const two=p.$("shortList").children[1].children[2].textContent;
  p.click("shortExport");p.click("shortNext");p.frame();
  assert.ok(!p.$("exportDialog").open&&p.api.inView());assert.equal(p.stats.decoded,1);
  assert.equal(p.$("shortList").children[1]["aria-pressed"],"true");
  assert.equal(p.$("shortFrom").value+" – "+p.$("shortTo").value,two);
  p.click("shortExport");assert.equal(p.exports.length,2);
  assert.ok(p.exports[0].start!==p.exports[1].start);assert.ok(p.audios.every(a=>a.released))
});
test("Le travail manuel effectué pendant le décodage reste prioritaire",async()=>{
  const reply=Promise.withResolvers(),p=screen([video()],{decode:()=>reply.promise});
  await p.open();p.change("shortFrom","0:04.25");p.change("shortTo","0:22.25");
  reply.resolve(pcm());await tick();p.frame();
  assert.equal(p.$("shortList").children.length,2);
  assert.ok(p.$("shortList").children.every(r=>r["aria-pressed"]==="false"));
  assert.equal(p.$("shortFrom").value,"0:04.25");p.click("shortExport");assert.equal(p.exports[0].end,22.25)
});
test("Interruption du calcul puis résultat tardif, aucune modification du passage retenu",async()=>{
  const reply=Promise.withResolvers(),p=screen([video()],{decode:()=>reply.promise});
  await p.open();await p.click("shortFind");
  const msg=p.$("shortStatus").textContent;assert.match(msg,/arrêtée/);
  reply.resolve(pcm());await tick();
  assert.equal(p.$("shortStatus").textContent,msg);assert.equal(p.$("shortList").children.length,0);
  p.click("shortExport");assert.equal(p.exports[0].start,0)
});
test("Changer de titre écarte les résultats en retard sans perturber la sélection du projet",async()=>{
  const reply=Promise.withResolvers(),a=video("A"),b=video("B",35);
  const p=screen([a,b],{inspect:clip=>clip.id===a.fileId?reply.promise:[]});
  await p.open();p.change("shortTrack",b.id);await tick();p.frame();
  const current=p.$("shortFrom").value;
  reply.resolve([{start:88,end:111,motion:1,peak:89}]);await tick();p.frame();
  assert.equal(p.$("shortFrom").value,current);assert.equal(p.project.selected,"A");
  assert.ok(p.audios[0].released);
  p.click("shortExport");assert.equal(p.exports[0].trackId,"B")
});
test("Vidéo très longue, pas de décodage audio intégral, analyse des scènes et des phrases",async()=>{
  const tr=video("long",3700);
  tr.cues=[{t:3590,e:3616,text:"Dernière scène."}];
  const p=screen([tr],{inspect:()=>[{start:3590,end:3614,peak:3592,motion:.96}]});
  await p.open();assert.equal(p.stats.decoded,0);assert.equal(p.stats.inspected,1);
  assert.match(p.$("shortStatus").textContent,/mouvement/);
  assert.ok(p.api.parse(p.$("shortFrom").value)>3500);
  p.click("shortExport");assert.equal(p.exports[0].original,true)
});
test("Un spectre déjà calculé est réutilisé sans décoder une seconde fois",async()=>{
  const tr=video(),p=screen([tr]);
  const spectrum=new Uint8Array(1200);spectrum.fill(210,400,700);
  p.rhythmFiles.set(p.files.get(tr.fileId),{ready:Promise.resolve(),curve:{frames:1200,spectrum,bands:1,fps:10},map:{beats:[]}});
  await p.open();assert.equal(p.stats.decoded,0);
  assert.ok(p.api.parse(p.$("shortFrom").value)>=39);
  assert.match(p.$("shortStatus").textContent,/énergie/)
});
test("Ajouter manuellement une vidéo à un projet vide garde le média local",async()=>{
  const p=screen([]);await p.open();assert.ok(p.$("shortWorkspace").hidden);
  const file={name:"Essai.mp4",size:256,type:"video/mp4"};p.send(file);await tick();p.frame();
  const tr=p.project.tracks[0];assert.equal(p.files.get(tr.fileId),file);assert.ok(tr.autoLyricsOff);
  assert.equal(tr.motionBg.id,tr.fileId);assert.equal(p.project.selected,tr.id);
  assert.ok(!p.$("shortWorkspace").hidden&&p.$("shortOriginalRow").hidden);
  p.click("shortExport");assert.equal(p.exports[0].original,true)
});
test("Fermer pendant la vérification d’un import ne laisse aucun fichier orphelin",async()=>{
  const reply=Promise.withResolvers(),p=screen([],{probe:()=>reply.promise});await p.open();
  p.send({name:"Tardif.mp4"});p.click("shortClose");reply.resolve({ready:true,duration:90});await tick();
  assert.equal(p.files.size,0);assert.equal(p.stats.saves,0);assert.equal(p.project.tracks.length,0)
});
test("Source manquante, import concurrent et lecture refusée",async()=>{
  const p=screen();p.files.clear();await p.open();
  assert.ok(p.$("shortWorkspace").hidden);assert.match(p.$("shortStatus").textContent,/Réassocie/);
  const importing=screen([video()],{busy:true});await importing.open();assert.ok(!importing.api.inView());
  assert.equal(importing.notices.length,1);
  const muted=screen([video()],{muted:true,playError:true});await muted.open();muted.click("shortPlay");await tick();
  assert.equal(muted.audios[0].volume,0);assert.match(muted.$("shortStatus").textContent,/Lecture impossible/);
  muted.click("shortClose");assert.equal(muted.scheduled.size,0)
});
test("Un fichier importé illisible laisse le titre précédent et ses réglages disponibles",async()=>{
  const p=screen([video()],{probe:()=>({ready:false})});
  await p.open();p.change("shortFrom","0:05");p.change("shortTo","0:20");
  const original=structuredClone(p.project);
  p.send({name:"illisible.mp4"});await tick();
  assert.deepEqual(p.project,original);assert.equal(p.files.size,1);
  assert.ok(!p.$("shortTrack").disabled&&!p.$("shortAdd").disabled);
  assert.match(p.$("shortStatus").textContent,/non reconnue|illisible/);
  p.click("shortExport");assert.deepEqual([p.exports[0].start,p.exports[0].end],[5,20])
});
test("Si le décodage échoue, l’analyse des images permet encore de proposer et lire un passage",async()=>{
  const p=screen([video()],{decode(){throw Error("Décodage indisponible")},
    inspect:()=>[{start:55,end:89,motion:.96,peak:63}]});
  await p.open();
  assert.match(p.$("shortStatus").textContent,/mouvement/);
  assert.doesNotMatch(p.$("shortStatus").textContent,/énergie/);
  assert.ok(p.api.parse(p.$("shortFrom").value)>50);
  p.click("shortPlay");p.frame();assert.ok(p.draws.at(-1).playing);
  p.click("shortClose");assert.equal(p.scheduled.size,0);assert.ok(p.audios[0].released)
});
test("Cliquer sur une autre suggestion met en pause la lecture et change uniquement le clip",async()=>{
  const p=screen(),before=structuredClone(p.project);await p.open();
  p.click("shortPlay");p.frame();const initial=p.draws.at(-1).seq.parts[0].start;
  const rows=p.$("shortList").children;
  rows[1].click();p.frame();assert.ok(p.audios[0].paused);
  assert.equal(rows[1]["aria-pressed"],"true");assert.equal(rows[0]["aria-pressed"],"false");
  assert.notEqual(p.draws.at(-1).seq.parts[0].start,initial);
  assert.equal(p.$("shortWhy").textContent,rows[1].title);
  assert.deepEqual(p.project,before)
});
test("Comparer la vidéo continue au montage conserve le début et la fin saisis, même après l’analyse",async()=>{
  const p=screen();await p.open();p.change("shortFrom","0:05");p.change("shortTo","0:22");
  for(const on of [false,true]){
    p.$("shortOriginal").checked=on;p.$("shortOriginal").onchange();await tick();p.frame();
    assert.equal(p.$("shortFrom").value,"0:05");assert.equal(p.$("shortTo").value,"0:22");
    const seq=p.draws.at(-1).seq;
    assert.equal(seq.parts[0].start,-5);assert.equal(seq.duration,17);
    assert.equal(seq.parts[0].track.clipsOn,!on)
  }
});
test("Retaper la borne d’origine efface l’avertissement et rétablit l’export",async()=>{
  const p=screen();await p.open();
  const to=p.$("shortTo").value;
  p.change("shortTo","9:00","oninput");p.change("shortTo","9:00");
  assert.ok(p.$("shortExport").disabled);assert.match(p.$("shortStatus").textContent,/temps/);
  p.change("shortTo",to,"oninput");p.change("shortTo",to);
  assert.ok(!p.$("shortExport").disabled);assert.doesNotMatch(p.$("shortStatus").textContent,/Vérifie les temps/);
  p.click("shortExport");assert.equal(p.exports.length,1)
});
test("Accepter un dixième de seconde exact même après conversion en nombres flottants",async()=>{
  const p=screen();await p.open();p.change("shortFrom","1,10");p.change("shortTo","1,19");
  assert.ok(p.$("shortExport").disabled);
  p.change("shortTo","1,20","oninput");p.change("shortTo","1,20");p.click("shortExport");
  assert.equal(p.exports.length,1);assert.deepEqual([p.exports[0].start,p.exports[0].end],[1.1,1.2])
});
test("Une accroche proposée reprend la première phrase active, même si le clip débute au milieu",async()=>{
  const tr=video();tr.cueKind="timed";
  tr.cues=[{t:0,e:4,text:"Avant le passage"},{t:6,e:12,text:"Une lumière au loin"},{t:13,e:18,text:"La ligne suivante"}];
  const p=screen([tr]);await p.open();p.change("shortFrom","0:09");p.change("shortTo","0:20");
  assert.equal(p.$("shortHook").value,"");
  p.click("shortSuggest");assert.equal(p.$("shortHook").value,"Une lumière au loin");
  p.click("shortExport");assert.equal(p.exports[0].hook,"Une lumière au loin")
});
test("Une accroche saisie à la main est exportée avec le clip, sans modifier la vidéo ni les paroles",async()=>{
  const p=screen(),before=structuredClone(p.project);await p.open();
  p.change("shortHook","Une nuit à Sète","oninput");p.change("shortFormat","square");p.frame();
  p.click("shortExport");assert.equal(p.exports[0].hook,"Une nuit à Sète");assert.deepEqual(p.project,before)
});
test("Aucun transfert de l’accroche vers une autre vidéo, aucun champ vide exporté",async()=>{
  const p=screen([video("un"),video("deux")]);await p.open();
  p.change("shortHook","Ne pas recopier","oninput");p.change("shortTrack","deux");await tick();
  assert.equal(p.$("shortHook").value,"");
  p.click("shortExport");assert.equal(p.exports[0].trackId,"deux");assert.ok(!p.exports[0].hook)
});
