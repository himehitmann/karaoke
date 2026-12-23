'use strict';
// Local fixtures cover decoder output only. Supplied lyrics are parsed and
// aligned by the separate paths exercised in lyrics.test.cjs and align23.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const src=fs.readFileSync(path.join(__dirname,"..","studio.js"),"utf8");
const part=(first,last)=>src.slice(src.indexOf(first),src.indexOf(last,src.indexOf(first)+1));
const {transcribedLines,unreliable}=Function(part("const clamp =","const uid =")+
  part("function transcribedLines(","function combineVocalCues(")+
  "return {transcribedLines,unreliable:himeUnreliableLyrics}")();
function decode(texts){
  const n=texts.length,pcm=new Float32Array((n+1)*3200).fill(.15);
  return transcribedLines(texts.map((text,i)=>[text,i/5,i/5+.15]),pcm.length/16000,pcm)
}
const lines=rows=>rows.map(c=>c.text).join(" ");
test("Une indication coréenne répartie sur deux jetons ne devient jamais une phrase",()=>{
  for(const tokens of [
    ["(믿는","소리)"],["(믿는 소리)"],["(믿는 소리) (믿는 소리)..."],
    ["（믿는","소리）","[웃음","소리]"],["【기침","소리】"],["(믿는","소리)","(믿는"],
    ["(믿는","소리)","(믿는","소리)","(웃는","소리)","(믿는","소리)"]
  ]){
    assert.deepEqual(decode(tokens),[]);
    assert.equal(unreliable(tokens.join("\n")),true)
  }
});
test("Une transcription sauvegardée peut alterner espaces, ponctuation et lignes de tailles différentes",()=>{
  for(const s of ["(믿는 소리) (믿는\n소리) (믿는 소리)\n(믿는 소리)…",
    "믿는 소리... 믿는소리! 믿는\n소리, 웃는 소리", "（믿는 소리）\n【박수】 (울음 소리)", "(믿는 소리)".repeat(1500)]){
    assert.equal(unreliable(s),true)
  }
});
test("Musique, silence, symboles et crédits de sous-titres seuls",()=>{
  for(const s of [null,undefined,"","  \n","♪ ♫ ♬","...","[Musique]","(sons\nde cloche)","Sans paroles",
    "Instrumental","instrumentale","音楽","음악","[applause]","Thanks for watching!",
    "Merci d’avoir regardé.","Sous-titres réalisés par la communauté d’Amara.org","시청해 주셔서 감사합니다."]){
    assert.equal(unreliable(s),true,String(s))
  }
  assert.deepEqual(decode(["Thanks","for","watching!"]),[]);
  assert.deepEqual(decode(["[musique","(piano","lent)]"]),[])
});
test("Conserver les lignes réelles et leurs horodatages de part et d’autre des indications",()=>{
  const text=["La","lune","(bruit","de","pas)","se","lève.","[applaudissements]"];
  const result=decode(text);
  assert.equal(lines(result),"La lune se lève.");
  assert.deepEqual(result.flatMap(c=>c.heard.map(w=>w.t)),[0,.2,1,1.2]);
  assert.equal(unreliable(text.join(" ")),false);
  assert.equal(lines(decode(["Au","(믿는 소리)loin","la","mer."])),"Au loin la mer.")
});
test("Le filtrage des parenthèses précède celui de l’énergie et ne mange pas la suite",()=>{
  const pcm=new Float32Array(48000).fill(.14);
  pcm.fill(0,8000,16000);
  const words=[["Un",0,.3],["[bruits",.34,.48],["de",.5,.65],["pas]",.7,.95],["oiseau",1,1.45]];
  const before=structuredClone(words);
  assert.equal(lines(transcribedLines(words,3,pcm)),"Un oiseau");
  assert.deepEqual(words,before)
});
test("Sans son mesurable ou avec un horodatage invalide, aucune phrase n’est inventée",()=>{
  const words=[["Bonjour",0,.34],["autre",NaN,.7],["absent",2,3],null];
  for(const pcm of [null,new Float32Array(16000),new Float32Array(16000).fill(NaN)])
    assert.deepEqual(transcribedLines(words,1,pcm),[]);
  assert.equal(lines(transcribedLines(words,1,new Float32Array(16000).fill(.14))),"Bonjour")
});
test("Boucles à un, deux et plusieurs termes, y compris les variantes légères",()=>{
  for(const row of [["Bruit"],["Click","clack"],["le","même","texte"],["one","word","after","another"]]){
    const tokens=Array.from({length:10},(_,i)=>row.map(w=>i%2?w.toUpperCase()+"!":w)).flat();
    assert.equal(unreliable(tokens.join(" ")),true);assert.deepEqual(decode(tokens),[])
  }
  const variants=("rouge bleu ".repeat(4)+"rouge vert "+"rouge bleu ".repeat(4)).trim().split(" ");
  assert.equal(unreliable(variants.join("\n")),true);assert.deepEqual(decode(variants),[])
});
test("Un segment en boucle ne condamne pas les couplets qui l’entourent",()=>{
  const tokens=["Retour","au","port",...("clic clac ".repeat(20).trim().split(" ")),"avant","la","nuit"];
  assert.equal(unreliable(tokens.join("\n")),false);
  const result=decode(tokens);
  assert.equal(lines(result),"Retour au port avant la nuit");
  assert.deepEqual(result.flatMap(c=>c.heard.map(w=>w.t)),[0,.2,.4,8.6,8.8,9]);
  assert.equal(unreliable("Soleil levant\n"+"(믿는 소리) ".repeat(64)+"\nLa lumière revient"),false)
});
test("Garder les refrains, le chant coréen, les reprises éloignées et les vocalises",()=>{
  const verse="Sous les étoiles je reste près de toi",hook="Suis le vent";
  for(const text of [hook+" "+hook+" "+hook+" "+hook,[hook,verse,hook,"La mer nous appelle",hook,verse,hook].join("\n"),
    "바람 소리가 들려요 오늘도 너를 사랑해","나는 내일을 믿는 사람이야","The sound of silence",
    "La musique nous entraîne","oh oh oh oh oh oh oh oh oh oh","na la ".repeat(8)]){
    assert.equal(unreliable(text),false,text);
    assert.equal(lines(decode(text.trim().split(/\s+/u))),text.trim().replace(/\s+/gu," "))
  }
});
test("Fusionner un doublon de frontière sans effacer une répétition voulue plus tard",()=>{
  const pcm=new Float32Array(64000).fill(.14);
  const result=transcribedLines([["Reviens",.2,.35],["Reviens",.23,.43],["reviens",.5,.7],["demain",.9,1.2]],4,pcm);
  assert.equal(lines(result),"Reviens reviens demain")
});
