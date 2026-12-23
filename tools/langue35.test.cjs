'use strict';
// Exercise the worker's PCM analysis, selection, scoring and request routing.
// The decoder and its disposable tensors are doubles, no model is downloaded.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const root=path.join(__dirname,".."),src=fs.readFileSync(path.join(root,"speech-worker.js"),"utf8");
const rate=16000;
function song(seconds=80){
  const audio=new Float32Array(seconds*rate);
  for(let i=0;i<audio.length;i++){
    const t=i/rate;
    if(t%32<24)audio[i]=.024*(.58+.42*Math.cos(t*18))*Math.sin(i*.1+Math.sin(i*.002)*.45)
  }
  return audio
}
function intro(audio){
  let seed=31;
  for(let i=0;i<24*rate;i++){
    seed=(Math.imul(seed,1664525)+1013904223)>>>0;
    audio[i]=.6*(seed/2**32-.5)
  }
}
function worker(predict,opts={}){
  const clips=[],allocations=[],messages=[],used=[];
  const self={location:{},postMessage(msg){messages.push(msg)}};
  class Tensor{
    constructor(name,data){
      if(opts.failIds&&name==="int64")throw Error("Identifiants indisponibles");
      this.name=name;this.data=data;this.disposals=0;allocations.push(this)
    }
    dispose(){this.disposals++;if(this.name===opts.failDispose)throw Error("Libération")}
  }
  const speech=async(samples,{language})=>{used.push(language);return {chunks:[]}};
  speech.processor=async clip=>{
    assert.ok(allocations.every(t=>t.disposals===1),"Les tenseurs précédents sont déjà libérés");
    clips.push(clip);
    return {input_features:new Tensor("features",clip),attention_mask:new Tensor("mask")}
  };
  speech.model=async({input_features,decoder_input_ids})=>{
    assert.equal(decoder_input_ids.data[0],42n);
    const logits=predict(input_features.data,clips.length-1);
    const cache=new Tensor("cache");
    return {logits:new Tensor("logits",Float32Array.from(logits)),
      past_key_values:[{a:cache,b:cache}],features:input_features}
  };
  speech.model.generation_config={decoder_start_token_id:42,lang_to_id:{"<|en|>":1,"<|fr|>":2,"<|ja|>":3}};
  const identify=Function("self","model","Tensor","used",src+`
    recognizer=model;TensorClass=Tensor;
    alignSequence=timeSuppliedLyrics=async(samples,lang)=>{used.push(lang);return []};
    return identifyLanguage`)(self,speech,Tensor,used);
  const check=()=>{for(const t of allocations)assert.equal(t.disposals,1,t.name)};
  const run=data=>self.onmessage({data:{id:42,...data}});
  return {clips,identify,run,check,allocations,messages,used}
}
const start=clip=>clip.byteOffset/(rate*4);
const sure=[-2,0,6,0],uncertain=[-2,.1,0,-1];
for(const voice of ["soprano","alto"]){
  test("Chant réel · "+voice+" · une introduction bruyante ne remplace pas le couplet pour le choix de langue",async t=>{
    const file=path.join(process.env.HIME_CHANT_DIR||path.join(root,"exemples","chant"),voice+".wav");
    if(!fs.existsSync(file))return t.skip("Exemple audio absent");
    let bytes;
    try{bytes=execFileSync("ffmpeg",["-v","error","-i",file,"-ar","16000","-ac","1","-f","f32le","pipe:1"])}
    catch(e){if(e.code==="ENOENT")return t.skip("FFmpeg absent");throw e}
    const fragment=new Float32Array(bytes.buffer,bytes.byteOffset,bytes.byteLength/4);
    const audio=new Float32Array(86*rate);intro(audio);
    for(const s of [25,38,53,66])audio.set(fragment,s*rate);
    const w=worker((clip,i)=>start(clip)<24?[0,8,0,0]:i===0?uncertain:sure);
    assert.equal(await w.identify(audio),"fr");assert.equal(w.clips.length,2);
    for(const clip of w.clips){
      assert.ok(start(clip)>=24);assert.equal(clip.buffer,audio.buffer);
      assert.ok(clip.length<=24*rate&&clip.length>=12*rate)
    }
    const [a,b]=w.clips.sort((x,y)=>start(x)-start(y));
    assert.ok(start(a)+a.length/rate<=start(b));w.check()
  })
}
test("Un couplet net demande une seule inférence, même sur une piste longue",async()=>{
  const audio=song(180);intro(audio);
  const w=worker(()=>sure);assert.equal(await w.identify(audio),"fr");
  assert.equal(w.clips.length,1);assert.ok(start(w.clips[0])>=24);w.check()
});
test("Un morceau court et un morceau avec une seule fenêtre utile ne déclenchent pas de second décodage",async()=>{
  const one=song(105);one.fill(0,rate*24);
  for(const audio of [song(8),song(47),one,new Float32Array(rate*80),new Float32Array(rate*90).fill(.25)]){
    const w=worker(()=>uncertain);assert.equal(await w.identify(audio),"en");
    assert.equal(w.clips.length,1);w.check()
  }
});
test("Les clics de batterie et une note continue très forte ne prennent pas la place de la voix",async()=>{
  const audio=song();
  for(let i=0;i<24*rate;i++)audio[i]=.39*Math.sin(i*.18);
  for(let i=0;i<24*rate;i+=rate/2)audio.fill(.9,i,i+16);
  const w=worker(clip=>start(clip)>=24?sure:[0,8,0,0]);
  assert.equal(await w.identify(audio),"fr");assert.equal(w.clips.length,1);w.check()
});
test("Les scores sont normalisés par fenêtre, les valeurs brutes ne biaisent pas le vote",async()=>{
  const w=worker((_,i)=>i===0?[0,1000,999.9,997]:[-2000,-1000,-1000,-992]);
  await w.run({samples:song(),language:"auto"});
  assert.equal(w.clips.length,2);assert.deepEqual(w.used,["ja"]);
  assert.equal(w.messages.at(-1).language,"ja");w.check()
});
test("Un jeton non verbal dominant tempère une prédiction de langue pourtant très tranchée",async()=>{
  const w=worker((_,i)=>i===0?[18,10,0,0]:sure);
  assert.equal(await w.identify(song()),"fr");assert.equal(w.clips.length,2);w.check()
});
test("Deux fenêtres à égalité conservent le premier choix et ne lancent pas de troisième passe",async()=>{
  const w=worker((_,i)=>i===0?uncertain:[-2,0,.1,-1]);
  assert.equal(await w.identify(song(180)),"en");assert.equal(w.clips.length,2);w.check()
});
test("Langue explicite · transcription et deux modes de calage la conservent sans aucun test de langue",async()=>{
  const w=worker(()=>{throw Error("Décodage imprévu")});
  for(const alignment of [undefined,{sequence:true,lines:[]},{lines:[],guide:[]}]){
    await w.run({samples:new Float32Array(640),language:"ko",alignment})
  }
  assert.deepEqual(w.used,["ko","ko","ko"]);assert.equal(w.clips.length,0);
  assert.deepEqual(w.messages.filter(m=>m.type!=="status").map(m=>m.type),["words","matches","matches"])
});
test("Une erreur du second décodage conserve la première prédiction utilisable",async()=>{
  const w=worker((_,i)=>{if(i)throw Error("Modèle indisponible");return uncertain});
  assert.equal(await w.identify(song()),"en");assert.equal(w.clips.length,2);w.check()
});
test("Tenseurs libérés, y compris si la construction ou l’appel du décodeur échoue",async()=>{
  for(const failIds of [true,false]){
    const w=worker(()=>{throw Error("Décodage impossible")},{failIds,failDispose:"features"});
    await assert.rejects(w.identify(song(6)),failIds?/Identifiants/:/Décodage/);
    assert.ok(w.allocations.length>=2);w.check()
  }
});
test("Logits non finis, récupération sur une autre fenêtre ou signalement si elle manque",async()=>{
  const invalid=[0,NaN,NaN,NaN];
  const w=worker((_,i)=>i===0?invalid:sure);
  assert.equal(await w.identify(song()),"fr");w.check();
  const short=worker(()=>invalid);
  await assert.rejects(short.identify(song(8)),/Langue indéterminée/);short.check()
});
