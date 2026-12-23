'use strict';
// Local catalogue fixtures only. No audio, recorded lyrics or network calls.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const src=fs.readFileSync(path.join(__dirname,"..","studio.js"),"utf8");
const part=(first,last)=>src.slice(src.indexOf(first),src.indexOf(last,src.indexOf(first)+first.length));
const lib=[
  part("const clamp = (v,","const uid ="),part("function parseStamp(","function trackRecord("),
  part("const karaokeWord =","function karaokeReach("),part("const songVariant =","async function lookupOnlineLyrics(")
].join("\n");
const item={id:1,artistName:"JISOO",trackName:"Addicted",albumName:"Album test",duration:179,
  syncedLyrics:"[00:03.50]Phrase fictive A\n[00:06.25]Phrase fictive B"};
function fixture(send=()=>[item]){
  const requests=[];
  const fetch=async(url,params)=>{
    const query=Object.fromEntries(new URL(url).searchParams);
    assert.ok(Object.keys(query).every(key=>["q","artist_name","track_name"].includes(key)));
    assert.equal(params.body,undefined);
    requests.push(query);
    return {ok:true,status:200,json:async()=>send(query)}
  };
  const api=Function("fetch","onlineLyricsReachable","setTimeout",lib+"\nreturn {songQuery,findOnlineLyrics}")(
    fetch,()=>true,fn=>queueMicrotask(fn));
  const run=async(title,artist="",tags={},options={})=>{
    const tr={title,artist,duration:179,fileName:title+".mp3",...options};
    return api.findOnlineLyrics(tr,{...api.songQuery(tr,tags),manual:true},new AbortController().signal)
  };
  return {...api,run,requests}
}
test("Capture · JISOO (지수) Addicted, 2 min 59, sans artiste ni tags",async()=>{
  const a=fixture(),result=await a.run("JISOO (지수) Addicted");
  assert.deepEqual(a.requests,[{track_name:"Addicted",artist_name:"JISOO"}]);
  assert.equal(result.ambiguous,false);assert.equal(result.trusted,true);
  assert.deepEqual(result.cues.map(c=>c.t),[3.5,6.25])
});
test("Nettoyage des titres multilingues, guillemets, tirets, tags et durées jointes",()=>{
  const a=fixture();
  for(const name of ["JISOO (지수) Addicted 2:59","JISOO (지수) Addicted (2:59)",
    "JISOO(지수)-Addicted (가사)","JISOO [지수] ｜ Addicted (Official Audio)",
    "03. JISOO_(지수)_—_‘Addicted’_[Color Coded Lyrics Han/Rom/Eng].mp4",
    "JISOO (지수) : Addicted Lyrics","JISOO（지수） / Addicted",
    "JISOO (지수) Addicted - Lyrics 한글 가사"]){
    const q=a.songQuery({title:name,duration:179});
    assert.deepEqual([q.artist,q.title],["JISOO","Addicted"],name)
  }
  const timed=a.songQuery({title:"Le rendez-vous 2:59",duration:230});
  assert.equal(timed.title,"Le rendez-vous 2:59")
});
test("Le nom coréen est essayé en deuxième et les deux écritures sont reconnues",async()=>{
  for(const artistName of ["지수","지수 (JISOO)","JISOO (지수)"]){
    const a=fixture(q=>q.artist_name==="지수"?[{...item,artistName}]:[]);
    const result=await a.run("JISOO (지수) Addicted");
    assert.equal(result.ambiguous,false);assert.equal(result.artist,artistName);
    assert.deepEqual(a.requests.map(r=>r.artist_name),["JISOO","지수"])
  }
});
test("Repli sur le fichier lorsque seul le titre ID3 existe et priorité à l’artiste explicite",async()=>{
  const a=fixture();
  const result=await a.run("JISOO (지수) Addicted","",{title:"Addicted",album:"Album privé"});
  assert.equal(result.ambiguous,false);
  assert.deepEqual(a.requests,[{track_name:"Addicted",artist_name:"JISOO"}]);
  const b=fixture();assert.equal(await b.run("JISOO (지수) Addicted","Autre personne"),null)
});
test("Tiret inversé, artiste déjà renseigné et titres japonais sans espaces",async()=>{
  const a=fixture();
  assert.equal((await a.run("Addicted – JISOO (지수)")).ambiguous,false);
  assert.equal((await a.run("JISOO Addicted","JISOO")).ambiguous,false);
  for(const title of ["YOASOBI「アイドル」Official Music Video","YOASOBI - アイドル (歌詞付き)","YOASOBI『アイドル』"]){
    const q=a.songQuery({title});
    assert.deepEqual([q.artist,q.title],["YOASOBI","アイドル"])
  }
  const b=fixture(()=>[{...item,artistName:"アド",trackName:"Odo"}]);
  assert.equal((await b.run("Ado (アド) — 踊 (Odo)")).ambiguous,false)
});
test("Un nom sans séparateur reste un titre, même si le catalogue suggère de le scinder",async()=>{
  const a=fixture();
  for(const title of ["The Night We Met","My Way","Twenty-One","JISOO Addicted"]){
    const q=a.songQuery({title});
    assert.deepEqual([q.artist,q.title],["",title])
  }
  const result=await a.run("JISOO Addicted");
  assert.equal(result.ambiguous,true);
  assert.deepEqual(a.requests[0],{q:"JISOO Addicted"})
});
test("Un faux artiste, un live et une reprise n’écartent pas le titre exact",async()=>{
  const bad=[{...item,id:2,artistName:"Autre artiste"},{...item,id:3,trackName:"Addicted (Live)"},
    {...item,id:4,albumName:"Tribute covers"},{...item,id:5,artistName:"JISOO cover band"}];
  const a=fixture(q=>q.artist_name==="지수"?[{...item,artistName:"지수",syncedLyrics:"",plainLyrics:"Essai"}]:bad);
  const r=await a.run("JISOO (지수) Addicted");
  assert.equal(r.id,1);assert.equal(r.ambiguous,false);
  assert.ok(r.choices.every(c=>c.artist!=="Autre artiste"));
  assert.ok(r.choices.slice(1).every(c=>!c.trusted))
});
test("Une reprise isolée exige une confirmation, une version originale de bonne durée reste prioritaire",async()=>{
  for(const extra of [{trackName:"Addicted (Cover)"},{albumName:"Tribute to JISOO"},{trackName:"Addicted (Japanese Version)"}]){
    const a=fixture(()=>[{...item,...extra}]);
    const r=await a.run("JISOO (지수) Addicted");
    assert.ok(r.ambiguous);assert.equal(r.trusted,false)
  }
  const b=fixture(()=>[{...item,id:4,duration:189},{...item,syncedLyrics:"",plainLyrics:"Texte de test"}]);
  assert.equal((await b.run("JISOO (지수) Addicted")).id,1)
});
test("Des alias équivalents ne créent pas de conflit, deux textes distincts demandent un choix",async()=>{
  const a=fixture(()=>[item,{...item,id:2,artistName:"지수"}]);
  assert.equal((await a.run("JISOO (지수) Addicted")).ambiguous,false);
  const b=fixture(()=>[item,{...item,id:2,artistName:"지수",syncedLyrics:"[00:12]Autre phrase fictive"}]);
  assert.equal((await b.run("JISOO (지수) Addicted")).ambiguous,true)
});
test("Dix éditions, 47 lignes fictives identiques et horaires différents ne créent pas un conflit",async()=>{
  const text=Array.from({length:47},(_,i)=>"Ligne fictive numéro "+(i+1));
  const stamp=t=>String(Math.floor(t/60)).padStart(2,"0")+":"+(t%60).toFixed(2).padStart(5,"0");
  const rows=Array.from({length:10},(_,i)=>({
    id:10+i,trackName:"ADDICTED",artistName:"JISOO",duration:i<3?179:180,
    albumName:["Single fictif","Album fictif",null][i%3],
    plainLyrics:text.join("\n"),
    syncedLyrics:text.map((line,j)=>{
      const t=14.94+3*j+i*.015;
      const sync=i===0||i>2;
      if(!sync)return "["+stamp(t)+"]"+line;
      return "["+stamp(t)+"]"+line.split(" ").map((word,k)=>"<"+stamp(t+k*.35)+">"+word).join(" ")
    }).join("\n")
  }));
  rows[1].syncedLyrics=rows[1].syncedLyrics.replace("numéro 1\n","numéro\n[00:17.16]1\n");
  const a=fixture(()=>rows),r=await a.run("JISOO (지수) Addicted");
  assert.equal(a.requests.length,1);assert.equal(r.id,10);assert.equal(r.ambiguous,false);
  assert.equal(r.trusted,true);assert.equal(r.cues.length,47);assert.equal(r.cues[0].t,14.94);
  assert.equal(r.wordCues[0].length,4);
  const b=fixture(()=>rows.slice().reverse());
  assert.equal((await b.run("JISOO (지수) Addicted")).id,10)
});
test("Un homonyme reste visible derrière cinq rééditions du même artiste",async()=>{
  const a=fixture(()=>[...Array.from({length:6},(_,i)=>({...item,id:i+100})),{...item,id:50,artistName:"Autre artiste"}]);
  const r=await a.run("Addicted");
  assert.equal(r.ambiguous,true);assert.ok(r.choices.some(c=>c.id===50));assert.ok(r.choices.length<=5)
});
test("Démo 12 s · écarter une fiche fictive de 1 s et regrouper les textes identiques du single",async()=>{
  const text=Array.from({length:47},(_,i)=>"Couplet inventé "+i).join("\n");
  const single={...item,id:11,albumName:"Single",plainLyrics:text};
  const rows=[
    {...item,id:10,duration:1,syncedLyrics:null,plainLyrics:text},
    single,{...single,id:12,duration:180,albumName:"Compilation",plainLyrics:text.replaceAll("\n"," ")},
    {...single,id:13,duration:180,plainLyrics:"Une autre édition du texte"}
  ];
  const a=fixture(()=>rows);
  const r=await a.run("JISOO (지수) Addicted","",{},{duration:12});
  assert.equal(r.ambiguous,true);assert.equal(r.duration,179);assert.equal(r.id,11);
  assert.deepEqual(r.choices.map(c=>c.id),[11,13]);assert.deepEqual(r.cues,[]);
});
test("Un vrai texte court d’une seconde reste disponible",async()=>{
  const a=fixture(()=>[{...item,duration:1,syncedLyrics:null,plainLyrics:"Hey"}]);
  const r=await a.run("JISOO (지수) Addicted","",{},{duration:1});
  assert.deepEqual(r.lines,["Hey"])
});
