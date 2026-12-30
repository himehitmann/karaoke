'use strict';
// Run the publication panel's real handlers and the studio's description builder.
// The providers, clipboard, file sharing and external windows are in memory.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const read=name=>fs.readFileSync(path.join(__dirname,"..",name),"utf8");
const html=read("index.html"),src=read("publish.js"),studio=read("studio.js");
const description=studio.slice(studio.indexOf("function himeStamp("),studio.indexOf("function himeSrt("));
const {validate,validClientId}=Function(read("youtube-upload.js")+"\nreturn HimeYouTube")();
const clientId="123456-test.apps.googleusercontent.com";
const tick=()=>new Promise(resolve=>setImmediate(resolve));
function exported(extra={}){
  const parts=["Aube","Matin","Midi"].map((title,i)=>({start:i*30,end:i*30+30,fade:0,index:i,
    track:{id:String(i),title,artist:"Studio",duration:30,cues:[{text:"Ligne à chanter",t:1,e:6}]}}));
  return {file:new Blob(["exemple"],{type:"video/mp4"}),filename:"Démo.mp4",title:"Démo",
    seq:{speed:1,duration:90,outputDuration:90,parts},settings:{format:"wide",lyricsOn:true},range:null,...extra}
}
function panel(opts={}){
  const nodes={},copied=[],windows=[],shares=[],downloads=[],prepared=[],uploads=[];
  const makeNode=(id,attrs="")=>({
    id,hidden:/\shidden\b/.test(attrs),disabled:/\sdisabled\b/.test(attrs),open:false,
    value:id==="ytPrivacy"?"private":"",textContent:"",dataset:{},checked:false,
    setAttribute(k,v){this[k]=String(v)},getAttribute(k){return this[k]??null},removeAttribute(k){delete this[k]},
    addEventListener(type,fn){this["on"+type]=fn},
    showModal(){this.open=true},close(){this.open=false;this.onclose?.()},
    focus(){this.focused=true},select(){this.selected=true},setSelectionRange(){this.selected=true},
    append(){},remove(){},pause(){this.paused=true}
  });
  for(const [attrs,id] of html.matchAll(/<[^<>]+\sid="([^"]+)"[^<>]*>/g))nodes[id]=makeNode(id,attrs);
  const $=id=>{assert.ok(nodes[id],"Élément du panneau introuvable "+id);return nodes[id]};
  const click=id=>{
    const button=$(id);
    assert.ok(!button.hidden&&!button.disabled,"Bouton indisponible "+id);
    return button.onclick({target:button,currentTarget:button,preventDefault(){}})
  };
  const set=(id,value)=>{
    const target=$(id);target.value=value;
    target.oninput?.({target});target.onchange?.({target})
  };
  const navigator={
    onLine:opts.online!==false,
    clipboard:{async writeText(text){if(opts.noCopy)throw Error("Accès refusé");copied.push(text)}},
    canShare:({files})=>!opts.noShare&&files?.length===1,
    async share(data){shares.push(data);if(opts.shareError)throw opts.shareError}
  };
  const location=new URL("https://studio.example/karaoke/");
  const window={location,navigator,addEventListener(type,fn){this["on"+type]=fn},
    open(url,target,features){
      const pop={url,target,features,opener:{},location:{replace(href){pop.url=href}}};
      windows.push(pop);
      return opts.blocked?null:pop
    }};
  const document={getElementById:$,body:{append(){}},createElement:()=>makeNode("temporary"),
    execCommand:()=>false,addEventListener(type,fn){this["on"+type]=fn}};
  const HimeYouTube={validate,validClientId,async prepare(o){prepared.push(o);return opts.prepare?opts.prepare(o):true},
    async upload(file,o){
      uploads.push({file,...o});
      if(opts.upload)return opts.upload(file,o);
      return {id:"test123",url:"https://www.youtube.com/watch?v=test123",privacy:o.privacy}
    }};
  const ctx={$,navigator,document,window,location,HimeYouTube,project:opts.project,dirty:()=>opts.dirty?.(),
    himeExportSequence:()=>opts.sequence,onlineLyricsReachable:()=>navigator.onLine,prettySize:n=>n+" octets",safeName:s=>s,
    downloadBlob:(blob,name)=>downloads.push({blob,name})};
  const api=Function(...Object.keys(ctx),description+"\n"+src+"\nHimePublish.bind();return HimePublish")(...Object.values(ctx));
  const open=(data=exported())=>{api.ready(data);click("openPublish");return data};
  const setup=async()=>{$("publishDirect").open=true;set("ytClient",clientId);await click("ytPrepare")};
  return {api,$,click,set,open,setup,window,navigator,prepared,uploads,shares,downloads,copied,windows}
}
test("Aucune publication implicite, le rendu fournit un titre et des chapitres YouTube",()=>{
  const p=panel(),result=exported();
  assert.ok(p.$("openPublish").hidden);p.api.ready(result);
  assert.ok(!p.$("publishDialog").open);
  p.click("openPublish");assert.ok(p.$("publishDialog").open);
  assert.match(p.$("publishName").value,/Démo/);
  assert.match(p.$("publishText").value,/00:00 Studio — Aube/);
  assert.match(p.$("publishText").value,/01:00 Studio — Midi/);
  assert.equal(p.$("ytPrivacy").value,"private");
  for(const a of [p.windows,p.copied,p.shares,p.prepared,p.uploads,p.downloads])assert.equal(a.length,0)
});
test("Les brouillons YouTube, RedNote, TikTok et Instagram restent distincts et survivent à la fermeture",()=>{
  const p=panel();p.open();
  const tabs=["publishYT","publishRed","publishTik","publishIG"];
  for(const [i,id] of tabs.entries()){
    p.click(id);p.set("publishName","Titre "+i);p.set("publishText","Description "+i);
    assert.equal(p.$("publishDirect").hidden,i!==0)
  }
  p.click("publishClose");assert.ok(!p.$("publishDialog").open);p.click("openPublish");
  for(const [i,id] of tabs.entries()){
    p.click(id);
    assert.equal(p.$("publishName").value,"Titre "+i);
    assert.equal(p.$("publishText").value,"Description "+i)
  }
  assert.equal(p.uploads.length+p.shares.length+p.windows.length,0)
});
test("La copie reste disponible si le navigateur bloque la fenêtre",async()=>{
  const p=panel({blocked:true});p.open();p.set("publishName","Mon titre");p.set("publishText","Ma description");
  await p.click("publishGo");await tick();
  assert.equal(p.windows.length,1);assert.equal(p.copied.length,1);
  assert.match(p.copied[0],/Ma description/);
  assert.equal(p.uploads.length+p.shares.length,0);
  assert.equal(p.$("publishText").value,"Ma description")
});
test("L’ouverture de chaque plateforme ne transmet ni fichier ni texte dans le lien",async()=>{
  const p=panel();p.open();
  for(const [id,domain] of [["publishYT","youtube.com"],["publishRed","xiaohongshu.com"],["publishTik","tiktok.com"],["publishIG","instagram.com"]]){
    p.click(id);p.set("publishName","TitreSecret");p.set("publishText","ParolesSecretes");
    await p.click("publishGo");await tick();
    const item=p.windows.at(-1),url=new URL(item.url);
    assert.equal(url.protocol,"https:");
    assert.ok(url.hostname===domain||url.hostname.endsWith("."+domain));
    assert.doesNotMatch(url.href,/Secret/);assert.match(p.copied.at(-1),/ParolesSecretes/);
    assert.ok(item.opener===null||item.features?.includes("noopener"))
  }
  assert.equal(p.uploads.length+p.shares.length+p.prepared.length,0)
});
test("Titre et description se copient séparément et la fiche texte se télécharge localement",async()=>{
  const p=panel();p.open();p.set("publishName","Le matin");p.set("publishText","Préparé à la main");
  await p.click("publishCopyName");await p.click("publishCopyText");await tick();
  assert.deepEqual(p.copied,["Le matin","Préparé à la main"]);
  await p.click("publishSave");
  assert.match(p.downloads[0].name,/\.txt$/);
  const text=await p.downloads[0].blob.text();
  assert.match(text,/Le matin/);assert.match(text,/Préparé à la main/);
  assert.equal(p.uploads.length+p.windows.length,0)
});
test("Partager transmet seulement le fichier rendu et la fiche éditée à la feuille de partage",async()=>{
  const p=panel(),data=p.open();p.set("publishName","Mon film");p.set("publishText","Ma légende");
  await p.click("publishShare");await tick();
  const [{files,title,text}]=p.shares;
  assert.equal(files.length,1);assert.equal(files[0].type,data.file.type);assert.equal(files[0].name,data.filename);
  assert.equal(await files[0].text(),await data.file.text());assert.equal(title,"Mon film");assert.match(text,/Ma légende/);
  assert.equal(p.uploads.length+p.windows.length+p.copied.length,0)
});
test("Partage absent ou refusé, la fiche reste intacte",async()=>{
  const unsupported=panel({noShare:true});unsupported.open();assert.ok(unsupported.$("publishShare").hidden);
  for(const shareError of [new DOMException("Abandon","AbortError"),Error("Indisponible")]){
    const p=panel({shareError});p.open();p.set("publishText","Mon texte");await p.click("publishShare");await tick();
    assert.equal(p.$("publishText").value,"Mon texte");
    assert.equal(p.uploads.length+p.windows.length,0);assert.ok(!p.$("publishShare").disabled)
  }
});
test("Préparer Google ne suffit pas à envoyer la vidéo et la visibilité initiale reste privée",async()=>{
  const p=panel(),data=p.open();await p.setup();
  assert.equal(p.prepared.length,1);assert.equal(p.prepared[0].clientId,clientId);assert.equal(p.uploads.length,0);
  assert.ok(p.$("ytSetup").hidden&&!p.$("ytSettings").hidden);
  assert.equal(p.$("ytPrivacy").value,"private");
  p.set("publishName","Titre final");p.set("publishText","Description finale");p.set("ytAudience","no");p.set("ytSynthetic","yes");
  await p.click("ytSend");await tick();const [sent]=p.uploads;
  assert.equal(sent.file,data.file);assert.equal(sent.privacy,"private");assert.equal(sent.clientId,clientId);
  assert.equal(sent.title,"Titre final");assert.equal(sent.description,"Description finale");
  assert.equal(sent.madeForKids,false);assert.equal(sent.synthetic,true);
  assert.ok(!p.$("ytResult").hidden);assert.equal(p.$("ytResult").href,"https://www.youtube.com/watch?v=test123");
  assert.equal(p.windows.length+p.shares.length,0)
});
test("Un nouvel export efface les brouillons, la visibilité publique et l’ancien lien",async()=>{
  const p=panel();p.open();await p.setup();p.set("ytPrivacy","public");p.set("publishText","Première vidéo");
  await p.click("ytSend");await tick();assert.equal(p.uploads[0].privacy,"public");
  p.click("publishClose");p.api.reset();
  assert.ok(p.$("openPublish").hidden);
  p.open(exported({title:"Deuxième vidéo"}));
  assert.equal(p.$("ytPrivacy").value,"private");assert.ok(p.$("ytResult").hidden);
  assert.doesNotMatch(p.$("publishText").value,/Première vidéo/);
  assert.equal(p.uploads.length,1)
});
test("Un export sur disque sans fichier accessible laisse la copie disponible",async()=>{
  const p=panel();p.open(exported({file:null}));
  assert.ok(p.$("publishDirect").hidden&&p.$("publishShare").hidden);
  await p.click("publishCopyText");assert.equal(p.copied.length,1);
  assert.equal(p.uploads.length+p.shares.length,0)
});
test("Copie refusée, le texte est sélectionné et la fenêtre peut être ouverte manuellement",async()=>{
  const p=panel({noCopy:true,blocked:true});p.open();p.set("publishText","Mon texte");
  await p.click("publishGo");await tick();
  assert.ok(p.$("publishText").focused&&p.$("publishText").selected);
  assert.equal(p.$("publishText").value,"Mon texte");
  assert.ok(!p.$("publishLink").hidden);assert.match(p.$("publishLink").href,/youtube\.com\//);
  p.click("publishTik");assert.ok(p.$("publishLink").hidden);
  assert.equal(p.copied.length+p.uploads.length,0)
});
test("Extrait vertical, le titre reprend le morceau et les hashtags dépendent de la destination",()=>{
  const p=panel(),result=exported();
  result.range={trackId:"0",start:8,end:25};result.settings.format="tall";
  result.seq.parts=result.seq.parts.slice(0,1);result.seq.parts[0].start=-8;
  result.seq.outputDuration=result.seq.duration=17;
  p.open(result);assert.ok(!p.$("shortNext").hidden);
  assert.match(p.$("publishName").value,/Aube/);assert.match(p.$("publishText").value,/#Shorts/);
  assert.doesNotMatch(p.$("publishText").value,/Matin|Midi|Chapitres/);
  p.click("publishIG");assert.match(p.$("publishText").value,/#Reels/);
  assert.doesNotMatch(p.$("publishText").value,/#Shorts/)
});
test("La description personnalisée ne suit pas une autre séquence, la limite inclut les hashtags",()=>{
  const original=exported(),p=panel({sequence:original.seq});
  p.set("creditsText","Mes crédits personnalisés "+"é".repeat(3000));
  p.open(original);const text=p.$("publishText").value;
  assert.match(text,/Mes crédits personnalisés/);
  assert.ok(new TextEncoder().encode(text).length<=5000);
  p.click("publishClose");p.api.reset();
  const next=exported();next.seq.parts[0].track.id="autre";p.open(next);
  assert.doesNotMatch(p.$("publishText").value,/Mes crédits personnalisés/)
});
test("Hors connexion ou sans client valide, aucun appel à Google",async()=>{
  const p=panel({online:false});p.open();await p.setup();
  assert.equal(p.prepared.length,0);assert.match(p.$("publishStatus").textContent,/connexion/i);
  p.navigator.onLine=true;p.set("ytClient","clé invalide");await p.click("ytPrepare");
  assert.equal(p.prepared.length+p.uploads.length,0);
  assert.match(p.$("publishStatus").textContent,/identifiant/i)
});
test("Connexion refusée, retour aux commandes sans envoi et sans effacer le brouillon",async()=>{
  const p=panel({prepare:()=>{throw Error("Google indisponible")}});p.open();
  p.set("publishText","Prise en cours");await p.setup();
  assert.equal(p.uploads.length,0);assert.ok(p.$("ytSettings").hidden);
  assert.ok(!p.$("ytPrepare").disabled&&!p.$("publishClose").disabled);
  assert.match(p.$("publishStatus").textContent,/Google indisponible/);
  assert.equal(p.$("publishText").value,"Prise en cours")
});
test("Les champs refusés empêchent l’envoi, un envoi refusé peut être corrigé",async()=>{
  const p=panel({upload:()=>{throw Error("Accès refusé")}});p.open();await p.setup();
  p.set("publishName","<titre>");await p.click("ytSend");
  assert.equal(p.uploads.length,0);assert.equal(p.$("publishCount").dataset.invalid,"true");
  p.set("publishName","Titre simple");p.set("ytPrivacy","unlisted");await p.click("ytSend");
  assert.equal(p.uploads.length,1);assert.equal(p.uploads[0].privacy,"unlisted");
  assert.equal(p.uploads[0].madeForKids,undefined);assert.equal(p.uploads[0].synthetic,undefined);
  assert.ok(p.$("ytResult").hidden&&!p.$("ytSend").disabled);assert.match(p.$("publishStatus").textContent,/Accès refusé/);
  p.click("ytForget");assert.equal(p.$("ytClient").value,"");assert.ok(p.$("ytSettings").hidden)
});
test("Les commandes sont verrouillées pendant l’envoi, l’arrêt et la coupure réseau interrompent le travail",async()=>{
  for(const stop of ["button","offline"]){
    const p=panel({upload:(_,opts)=>new Promise((resolve,reject)=>{
      opts.onProgress(.45,"Envoi");
      opts.signal.addEventListener("abort",()=>reject(new DOMException("Arrêt","AbortError")),{once:true})
    })});
    p.open();await p.setup();const task=p.click("ytSend");
    assert.equal(p.$("ytProgress").value,.45);assert.ok(!p.$("ytStop").hidden);
    for(const id of ["publishClose","publishRed","publishTik","publishIG","publishText","ytSend","publishShare","publishGo"])
      assert.equal(p.$(id).disabled,true,id);
    let cancelBlocked=false;
    p.$("publishDialog").oncancel({preventDefault(){cancelBlocked=true}});assert.ok(cancelBlocked);
    if(stop==="button")p.click("ytStop");
    else{p.navigator.onLine=false;p.api.connection()}
    await task;
    assert.ok(p.uploads[0].signal.aborted);assert.ok(p.$("ytProgress").hidden&&p.$("ytResult").hidden);
    assert.ok(!p.$("publishClose").disabled);assert.match(p.$("publishStatus").textContent,/interrompu/i)
  }
});
test("Arrêt pendant l’activation, un retour tardif ne donne aucun droit d’envoi",async()=>{
  let complete;
  const p=panel({prepare:()=>new Promise(resolve=>complete=resolve)});p.open();
  const task=p.setup();p.click("ytStop");complete(true);await task;
  assert.ok(p.prepared[0].signal.aborted);assert.ok(p.$("ytSetup").hidden===false&&p.$("ytSettings").hidden);
  assert.equal(p.uploads.length,0);assert.ok(!p.$("ytPrepare").disabled)
});
test("La fermeture de l’export invalide aussi une réponse tardive de YouTube",async()=>{
  let complete;
  const p=panel({upload:()=>new Promise(resolve=>complete=resolve)});p.open();await p.setup();
  const task=p.click("ytSend");p.$("exportDialog").close();
  assert.ok(p.uploads[0].signal.aborted&&p.$("openPublish").hidden);
  p.open(exported({title:"Autre film"}));
  p.uploads[0].onProgress(.7,"Ancien résultat");
  complete({url:"https://www.youtube.com/watch?v=old",privacy:"public"});await task;
  assert.ok(p.$("ytResult").hidden);assert.equal(p.$("ytPrivacy").value,"private");
  assert.doesNotMatch(p.$("publishStatus").textContent,/Ancien résultat|envoyée/)
});
test("RedNote, TikTok et Instagram proposent une sélection manuelle du titre avec la légende si la copie échoue",async()=>{
  for(const tab of ["publishRed","publishTik","publishIG"]){
    const p=panel({noCopy:true,blocked:true});p.open();p.click(tab);
    p.set("publishName","Titre personnel");p.set("publishText","Légende personnelle");
    p.click("publishGo");await tick();
    const field=p.$("publishManual");
    assert.ok(!field.hidden&&field.selected);
    assert.match(field.value,/Titre personnel\s+Légende personnelle/);
    assert.equal(p.$("publishText").value,"Légende personnelle");
    p.click("publishYT");assert.ok(field.hidden);
    p.click(tab);assert.equal(p.$("publishText").value,"Légende personnelle")
  }
});
test("Une réponse tardive du presse-papiers ne modifie pas une autre destination",async()=>{
  for(const ok of [true,false]){
    let finish;
    const p=panel();p.open();
    p.navigator.clipboard.writeText=()=>new Promise((resolve,reject)=>finish=()=>ok?resolve():reject(Error("Refus")));
    const pending=p.click("publishCopyText");p.click("publishTik");
    const status=p.$("publishStatus").textContent;
    finish();await pending;await tick();
    assert.equal(p.$("publishStatus").textContent,status);
    assert.ok(!p.$("publishText").selected)
  }
});
test("Une réponse tardive de la feuille de partage ne change pas la fiche d’un autre export",async()=>{
  for(const ok of [true,false]){
    let finish;
    const p=panel();p.open();
    p.navigator.share=()=>new Promise((resolve,reject)=>finish=()=>ok?resolve():reject(Error("Refus")));
    const pending=p.click("publishShare");
    p.click("publishClose");p.$("exportDialog").close();
    p.open(exported({title:"Autre film"}));
    const status=p.$("publishStatus").textContent;
    finish();await pending;await tick();
    assert.equal(p.$("publishStatus").textContent,status)
  }
});
test("Un envoi confirmé ne peut pas être redéclenché en changeant d’onglet",async()=>{
  const p=panel({upload:async()=>({url:"https://www.youtube.com/watch?v=test123",privacy:"private"})});
  p.open();await p.setup();p.set("ytPrivacy","public");await p.click("ytSend");
  assert.match(p.$("publishStatus").textContent,/privée/);
  assert.ok(p.$("ytSend").disabled);
  p.click("publishTik");assert.ok(p.$("ytResult").hidden);
  p.click("publishYT");assert.ok(!p.$("ytResult").hidden&&p.$("ytSend").disabled);
  assert.equal(p.uploads.length,1)
});
test("Un morceau ou une playlist · crédits publics, statut de la licence privé",()=>{
  for(const size of [1,3]){
    const p=panel(),result=exported();
    result.seq.parts.length=size;
    const entry=result.seq.parts[size-1].track;
    entry.musicRights="license";
    entry.musicCredit="Auteur · musique\nhttps://exemple.fr/licence";
    p.open(result);
    const text=p.$("publishText").value;
    assert.ok(text.includes(entry.musicCredit));
    assert.ok(!text.includes("license"));
    assert.equal(p.uploads.length,0)
  }
});
test("RedNote · une vidéo signée reprend le nom du clip et conserve le texte long dans la légende",()=>{
  const p=panel(),result=exported({title:"Projet 2"});
  result.seq.parts.length=1;
  const title="新しい世界 🌙 — La nuit des étoiles en hiver";
  result.seq.parts[0].track={directVideo:true,title:title+".mov"};
  p.open(result);p.click("publishRed");
  assert.equal([...p.$("publishName").value].length,20);
  assert.ok(p.$("publishText").value.startsWith(title));
  assert.match(p.$("publishText").value,/#MontageVideo/);
  assert.doesNotMatch(p.$("publishText").value,/\.mov|Projet 2|#Lyrics/);
  assert.equal(p.$("publishCount").dataset.invalid,"false");
  p.set("publishName",title);assert.equal(p.$("publishCount").dataset.invalid,"true");
  p.click("publishTik");assert.equal(p.$("publishName").value,title)
});
test("Un clic rapide partage le rendu réel et le dernier brouillon, sans ouvrir de page",async()=>{
  for(const [id,tab] of [["quickRed","publishRed"],["quickTik","publishTik"]]){
    const p=panel(),data=p.open();
    p.click(tab);p.set("publishName","Titre personnel");p.set("publishText","La voix du vent");
    p.click("publishYT");p.click("publishClose");await p.click(id);
    assert.equal(p.shares.length,1);assert.equal(p.windows.length+p.copied.length+p.uploads.length,0);
    assert.equal(p.shares[0].title,"Titre personnel");assert.match(p.shares[0].text,/La voix du vent/);
    assert.equal(await p.shares[0].files[0].text(),await data.file.text());
    p.api.reset();assert.equal(p.$("publishQuick").hidden,true);
    await p.click(id);assert.equal(p.shares.length,1)
  }
});
test("Un fichier sur disque sans Web Share utilise la page créateur et la légende du bon export",async()=>{
  const p=panel();
  for(const [id,url] of [["quickRed","https://creator.xiaohongshu.com/publish/publish"],["quickTik","https://www.tiktok.com/tiktokstudio/upload"]]){
    p.api.ready(exported({file:null,title:id}));
    await p.click(id);await tick();
    assert.equal(p.windows.at(-1).url,url);assert.ok(p.copied.at(-1).startsWith(id));
    assert.ok(p.$("publishDialog").open&&p.$("publishDirect").hidden);
    p.click("publishClose")
  }
  assert.equal(p.shares.length+p.uploads.length+p.downloads.length,0)
});
test("Avant le rendu, une légende par réseau, conservée avec le projet et reprise au partage",async()=>{
  const project={};let saves=0;
  const p=panel({project,noShare:true,dirty:()=>saves++}),result=exported();
  const {seq,settings,title}=result;
  p.api.plan({seq,settings,title},project);
  p.set("planName","Mon titre YouTube");
  p.click("planRed");p.set("planName","Mon titre");p.set("planText","Mon texte");
  p.api.plan({seq,settings:{...settings,format:"tall"},title},project);
  assert.equal(p.$("planText").value,"Mon texte");
  p.click("planYT");assert.equal(p.$("planName").value,"Mon titre YouTube");
  assert.match(p.$("planText").value,/#Shorts/);
  p.click("planRed");p.api.reset();
  p.api.plan({seq,settings,title},project);
  assert.ok(saves>0);assert.equal(p.$("planRed")["aria-pressed"],"true");
  p.api.ready(result);
  assert.ok(p.$("planPublication").hidden);
  assert.equal(p.$("draftTitle").textContent,"Mon titre");
  assert.equal(p.$("quickRed").dataset.preferred,"true");
  assert.equal(p.uploads.length+p.windows.length+p.copied.length+p.downloads.length,0);
  await p.click("quickRed");
  assert.equal(p.copied[0],"Mon titre\n\nMon texte");
  assert.equal(p.windows.length,1)
});
test("YouTube activé avant le rendu, seul le clic explicite envoie le fichier final",async()=>{
  const project={},p=panel({project}),result=exported(),{seq,settings,title}=result;
  p.api.plan({seq,settings,title},project);
  p.set("planName","Titre personnel");p.set("planText","Description complète");
  p.click("planGoogle");assert.ok(p.$("ytSend").hidden);
  await p.setup();p.set("ytPrivacy","unlisted");p.click("publishClose");
  assert.ok(!JSON.stringify(project).includes(clientId));
  p.api.ready(result);
  assert.equal(p.uploads.length+p.windows.length+p.shares.length,0);
  assert.match(p.$("quickYT").textContent,/non répertorié/);
  await p.click("quickYT");
  assert.equal(p.uploads.length,1);
  const [send]=p.uploads;
  assert.equal(send.file,result.file);
  assert.equal(send.title,"Titre personnel");assert.equal(send.description,"Description complète");
  assert.equal(send.privacy,"unlisted");assert.equal(p.windows.length,0)
});
test("Le texte d’un extrait reste distinct, la restauration retire seulement les modifications choisies",()=>{
  const project={},p=panel({project}),{seq,settings,title}=exported();
  p.api.plan({seq,settings,title},project);
  p.set("planText","Mon film");p.api.reset();
  p.api.plan({seq,settings,title,range:{trackId:"0",start:0,end:10}},project);
  assert.notEqual(p.$("planText").value,"Mon film");p.set("planText","Mon extrait");p.api.reset();
  p.api.plan({seq,settings,title},project);
  assert.equal(p.$("planText").value,"Mon film");p.click("planAuto");
  assert.equal(project.publication,undefined);
  assert.deepEqual(p.api.cleanDrafts({site:"__proto__",secret:"secret",edits:{youtube:{title:"Titre\nfinal",clientId},fake:{description:"abc"}}}),{site:"youtube",edits:{youtube:{title:"Titre final"}}})
});
