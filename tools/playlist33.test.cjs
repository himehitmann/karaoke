'use strict';
// Run the real playlist and single-track callbacks against deterministic
// language/model and catalog adapters. No public lyrics or user data required.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const studio=read("studio.js");
const core=studio.slice(studio.indexOf("const himeTranslationDrafts="),studio.indexOf("function himeClipCredits("));
function song(id,lang="en",lyrics="Day\nNight"){
  return {id,title:"Test "+id,artist:"Studio",fileId:id,lyrics,lang,duration:20,
    cues:lyrics?lyrics.split("\n").map((text,i)=>({text,t:i+1,e:i+2})):[]}
}
const version=(target,from="en")=>({source:["Day","Night"],lines:["1","2"],target,from});
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function screen(tracks,provider={}){
  const events=[],nodes={};let current=tracks[0],net=true;
  const project={tracks};
  const element=()=>({value:"",options:[],dataset:{},open:false,hidden:false,textContent:"",checked:false,
    setAttribute(k,v){this[k]=v},add(o){this.options.push(o)},append(...o){this.options.push(...o)},
    replaceChildren(...o){this.options=o},focus(){this.focused=true},scrollIntoView(){},dispatchEvent(){}});
  const $=name=>nodes[name]??=element();
  const document={createElement:element};
  class Option{constructor(textContent,value){Object.assign(this,{textContent,value})}}
  const change=(name,value)=>{const el=$(name);el.value=value;el.onchange?.()};
  const click=name=>$(name).onclick();
  const HimeTranslate={local:()=>provider.local!==false,suggest:()=>"",detect:async()=>provider.guess||"",
    session:({signal})=>({
      checkBudget:(rows,opts)=>provider.budget?.(rows,opts),
      async translate(lines,opts){
        events.push([opts.source,opts.target,opts.engine,lines[0]]);
        if(provider.translate)return provider.translate(lines,opts);
        return lines.map(line=>opts.target+" "+line)
      },close(){events.push(signal.aborted?"abort":"close")}
    })
  };
  const ctx={document,$,Option,project,exporting:false,selected:()=>current,
    selectTrack:id=>{current=tracks.find(t=>t.id===id)},dirty(){},previewFrame(){},endWordLoop(){},HimeTranslate:provider.api||HimeTranslate,
    himeDetect:async(tr,opts)=>{events.push(["find",tr.id]);return provider.find?.(tr,opts)||{status:"error",reason:"missing"}},
    onlineLyricsReachable:()=>net};
  const api=Function(...Object.keys(ctx),core+"\n"+read("playlist-lyrics.js")+
    "\nhimeTranslationBind();HimeBatch.bind();return {batch:HimeBatch,ui:himeSubtitleState,caption:himeCaptionLines};")(...Object.values(ctx));
  return {...api,events,click,change,$,project,choose:ctx.selectTrack,selected:ctx.selected,
    offline(){net=false;api.batch.connection()},run:()=>click("batchStart"),status:()=>$("batchStatus").textContent}
}
test("Commande unique, deux langues, texte existant, titre à trouver et ambiguïté",async()=>{
  const a=song("A"),b=song("B","es",""),c=song("C","en","");
  a.cues.splice(1,0,{t:1.6,text:""});
  const p=screen([b,a,c],{find(tr,{signal,lookupOnly,batch}){
    assert.ok(lookupOnly&&batch&&!signal.aborted);
    if(tr===c)return {status:"choice"};
    Object.assign(tr,song("B","es","Sol\nLuna"));return {status:"ok",lyrics:true}
  }});
  p.change("batchExtra","it");await p.run();
  assert.equal(p.selected(),b);
  assert.deepEqual(p.events,[["en","fr","local","Day"],["en","it","local","Day"],["find","B"],["es","fr","local","Sol"],["es","it","local","Sol"],["find","C"],"close"]);
  assert.deepEqual(p.caption(a,1),[]);assert.deepEqual(p.caption(a,2),["fr Night","it Night"]);
  assert.equal(b.translation.from,"es");assert.equal(c.translation,undefined);
  assert.match(p.status(),/2 \/ 3.*1 à vérifier/);
  const review=p.$("batchList").options[0];
  assert.equal(review.dataset.review,"true");review.onclick();assert.equal(p.selected(),c);assert.equal(p.$("himeOfferList").focused,true);
  Object.assign(c,song("C"));p.events.length=0;await p.click("batchRetry");
  assert.equal(p.events.length,3);assert.equal(c.translation2.target,"it");
  p.click("batchRestore");for(const item of [a,b,c])assert.ok(!item.translation&&!item.translation2);
  assert.equal(b.lyrics,"Sol\nLuna")
});
test("Reprise d’une langue déjà corrigée, langue source et brouillon",async()=>{
  const a=song("A"),b=song("B","fr"),c=song("C"),saved=a.translation=version("fr");
  const p=screen([a,b,c]);p.ui(c).drafts.translation="Brouillon";p.change("batchExtra","es");
  await p.run();assert.equal(saved,a.translation);assert.equal(a.translation2.target,"es");
  assert.equal(b.translation.target,"es");assert.equal(b.translation2,undefined);
  assert.equal(c.translation,undefined);assert.equal(p.ui(c).drafts.translation,"Brouillon");
  assert.equal(p.events.length,3)
});
test("Aucune suppression des versions anonymes, remplacement explicite et annulation sélective",async()=>{
  const a=song("A"),b=song("B"),v1=a.translation=version(),v2=a.translation2=version("es");
  const p=screen([a,b]);await p.run();assert.equal(a.translation,v1);assert.equal(a.translation2,v2);
  p.$("batchReplace").checked=true;await p.click("batchRetry");
  assert.equal(a.translation.target,"fr");
  const v3=b.translation=version("de");
  p.click("batchRestore");assert.equal(a.translation,v1);assert.equal(a.translation2,v2);assert.equal(b.translation,v3)
});
test("Une erreur dans la seconde langue ne publie pas la première",async()=>{
  const a=song("A"),b=song("B","es");
  const p=screen([a,b],{translate(lines,{target}){return target==="es"?["partiel"]:lines}});
  p.change("batchExtra","es");await p.run();
  assert.ok(!a.translation&&!a.translation2);
  assert.equal(b.translation.target,"fr");assert.match(p.status(),/1 à vérifier/)
});
test("Arrêt entre deux titres, reprise ciblée et navigation libre",async()=>{
  const a=song("A"),b=song("B","ja"),c=song("C");
  let once=true;
  const p=screen([a,b,c],{translate(lines,{signal,source}){
    if(source==="ja"&&once){once=false;return new Promise(resolve=>signal.addEventListener("abort",()=>resolve(lines)))}
    return lines
  }});
  const pending=p.run();await tick();p.choose("C");p.batch.refresh();
  assert.ok(p.batch.busy());p.click("batchStop");await pending;
  assert.ok(a.translation&&!b.translation&&!c.translation);
  assert.match(p.status(),/Arrêté.*2 à vérifier/);assert.equal(p.selected(),c);
  p.events.length=0;await p.click("batchRetry");assert.equal(p.events.length,3);
  assert.ok(b.translation&&c.translation)
});
test("Aucune soumission MyMemory de paroles ajoutées après le clic",async()=>{
  const a=song("A"),b=song("B"),c=song("C","fr","");
  const p=screen([a,b,c],{translate(lines,{valid}){
    b.cues[0].text="Privé";c.lyrics="Privé";a.lyrics="Autre texte";
    assert.equal(valid(),false);return lines
  }});
  p.change("batchEngine","mymemory");await p.run();
  assert.deepEqual(p.events,[["en","fr","mymemory","Day"],"close"]);
  assert.ok(!a.translation&&!b.translation&&!c.translation);assert.match(p.status(),/3 à vérifier/)
});
test("Quota par titre, le titre suivant plus court peut passer",async()=>{
  const a=song("A"),b=song("B","en","Short");
  const p=screen([a,b],{budget(lines,opts){
    assert.deepEqual(opts.targets,["fr","it"]);
    if(lines.length>1)throw Object.assign(Error("Limite"),{code:"QUOTA"})
  }});
  p.change("batchEngine","mymemory");p.change("batchExtra","it");
  await p.run();assert.ok(!a.translation&&b.translation2);assert.equal(p.events.length,3)
});
test("Reprise du modèle lors du clic, sans recommencer les titres précédents",async()=>{
  const a=song("A"),b=song("B","it"),c=song("C","de");let ask=true;
  const p=screen([a,b,c],{translate(lines,{source}){
    if(source!=="en"&&ask)throw Object.assign(Error("Autorisation"),{code:"ACTIVATION_REQUIRED"});
    return lines
  }});
  const run=p.run();await tick();assert.ok(!p.$("batchResume").hidden);
  p.click("batchSkip");await tick();ask=false;p.click("batchContinue");await run;
  assert.ok(a.translation&&!b.translation&&c.translation);
  assert.equal(p.events.filter(e=>e[0]==="en").length,1)
});
test("Changer de projet pendant une activation ignore le résultat tardif",async()=>{
  const a=song("A"),b=song("B");
  const p=screen([a,b],{translate(){throw Object.assign(Error("Autorisation"),{code:"ACTIVATION_REQUIRED"})}});
  const pending=p.run();await tick();p.batch.reset();await pending;
  assert.equal(p.status(),"");assert.ok(!p.batch.busy()&&!a.translation&&!b.translation)
});
test("Aucun basculement automatique en ligne et aucun envoi de paroles sans sélection volontaire",async()=>{
  const a=song("A"),b=song("B","en","");
  const p=screen([a,b],{local:false});await p.run();
  assert.deepEqual(p.events,[["find","B"]]);p.change("batchMode","both");
  assert.ok(p.$("batchStart").disabled);p.change("batchEngine","mymemory");
  assert.ok(!p.$("batchStart").disabled);assert.match(p.$("batchInfo").textContent,/conserver et les partager/);
  p.offline();assert.ok(p.$("batchStart").disabled)
});
test("Recherche limitée, pas de requête suivante, puis traduction des textes disponibles",async()=>{
  const a=song("A","en",""),b=song("B","es",""),c=song("C");
  const p=screen([a,b,c],{find:()=>({status:"error",reason:"limited"})});
  await p.run();assert.equal(p.events.filter(e=>e[0]==="find").length,1);
  assert.ok(c.translation);assert.match(p.status(),/2 à vérifier/)
});
test("Le choix Traduire seul reste local hors ligne et signale les langues indécises",async()=>{
  const a=song("A","auto"),b=song("B","ja"),c=song("C","auto","");
  const p=screen([a,b,c]);p.offline();p.change("batchMode","translate");
  await p.run();assert.deepEqual(p.events,[["ja","fr","local","Day"],"close"]);assert.match(p.status(),/2 à vérifier/);
  p.ui(a).from="de";await p.click("batchRetry");assert.equal(a.translation.from,"de")
});
test("Les trois sections restent visibles, vider la playlist efface le bilan et le choix en ligne",async()=>{
  const a=song("A"),b=song("B");
  const p=screen([a,b]);p.click("lyricsTiming");assert.ok(!p.$("lyricsTextPanel").hidden&&!p.$("lyricsTimingPanel").hidden);
  p.click("lyricsLook");assert.ok(!p.$("lyricsTimingPanel").hidden&&!p.$("lyricsLookPanel").hidden);
  p.click("lyricsWords");p.change("batchEngine","mymemory");await p.run();
  p.project.tracks.length=0;p.batch.refresh();assert.equal(p.$("batchEngine").value,"local");
  assert.ok(p.$("batchLyrics").hidden&&p.$("batchResults").hidden)
});
test("Réutilisation des langues et des refrains entre morceaux, avec le moteur du studio",async()=>{
  let opened=0,rendered=0,closed=0;
  const api=Function("Translator",read("translation.js")+"\nreturn HimeTranslate")({
    availability:async()=>"available",
    async create({targetLanguage}){opened++;return {
      async translate(text){rendered++;return targetLanguage+" "+text},destroy(){closed++}
    }}
  });
  const tracks=Array.from({length:40},(_,i)=>song(i,"en","Morning\nNight\nMorning"));
  const p=screen(tracks,{api});p.change("batchExtra","it");await p.run();
  assert.ok(tracks.every(t=>t.translation?.target==="fr"&&t.translation2?.target==="it"));
  assert.equal(opened,2);assert.equal(rendered,4);assert.equal(closed,2);
  assert.deepEqual(p.caption(tracks.at(-1),2),["fr Morning","it Morning"])
});
test("Les deux distributions chargent le même contrôleur avant le studio",()=>{
  const html=read("index.html"),offline=read("Hime-Lyrics-Studio.html");
  const inventory=JSON.parse(read("offline-assets.json"));
  for(const name of ["translation.js","playlist-lyrics.js"]){
    const src=read(name),hash=require("node:crypto").createHash("sha256").update(src).digest("hex");
    const url="./"+name+"?v="+hash.slice(0,12);
    assert.ok(html.includes('href="'+url+'" as="script"'));
    const script=html.indexOf('<script src="'+url+'">');
    assert.ok(script>=0&&script<html.indexOf('<script src="./studio.js?'));
    assert.equal(inventory.files.find(r=>r.path===name).sha256,hash);
    assert.ok(offline.includes(src)&&offline.indexOf(src)<offline.indexOf(studio))
  }
});
