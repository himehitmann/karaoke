"use strict";
// node --test tools/dub-timeline.test.cjs
const assert=require("node:assert/strict");
const test=require("node:test");
require("../dub-timeline.js");
const {parse,fit}=globalThis.HimeDub;
const first="00:00:00,000 --> 00:00:01,000";
const cue=(mark=first,text="Bonjour")=>mark+"\n"+text;
const tone=(f,n,rate=24000)=>Float32Array.from({length:n},(_,i)=>.8*Math.sin(2*Math.PI*f*i/rate+.35));

test("SRT · BOM, CRLF, accents, plusieurs lignes, blocs adjacents et silences",()=>{
  const text="\uFEFF1\r\n"+first+"\r\n<i>Début</i> du\r\nrefrain !\r\n\r\n2\r\n00:00:01,000 --> 00:00:01,001\r\n2\r\n\r\n00:00:03,215 --> 00:00:07,100\r\n{\\an8}<font color=\"red\">Été</font> &amp; ☀";
  assert.deepEqual(parse(text),[
    {t:0,e:1,text:"Début du refrain !"},{t:1,e:1.001,text:"2"},{t:3.215,e:7.1,text:"Été & ☀"}
  ]);
});
test("VTT · en-tête, identifiants, notes, région, styles, minutage interne et balises",()=>{
  const text="WEBVTT - Exemple\nLanguage: fr\n\nNOTE préambule\nIgnorer cette note.\n\nSTYLE\n::cue {color:red}\n\nREGION\nid:r\n\nligne A\n00:02.500 --> 00:05.001 align:start line:90%,start position:45% size:60% region:r\n<v Luc><b>Une</b> <00:03.510><c.a>voix</c></v>\n\n00:01:05.321 --> 00:01:12.333\n&#x65e5;&#26412; &lt;3<br>Fin";
  assert.deepEqual(parse(text),[{t:2.5,e:5.001,text:"Une voix"},{t:65.321,e:72.333,text:"日本 <3 Fin"}]);
});
test("Les fichiers incorrects, troués par un bloc invalide ou non chronologiques échouent sans résultat partiel",()=>{
  for(const entry of [undefined,"","WEBVTT\n\nNOTE rien","123",first,"00:01.00 --> 00:02.000\nA",
    cue("00:60.000 --> 00:61.000"),cue("00:02.000 --> 00:01.000"),cue("00:01.000 --> 00:01.000"),
    cue(first,"<b></b>"),cue(first,"♪"),cue(first,"nul\0"),cue(first,"<script>alert(1)</script>"),
    cue(first,"texte &#x110000;"),cue(first,"texte <00:02.000>"),
    cue(first,"texte <00:00.500>puis <00:00.400>"),
    cue(first+" line:10%,,"),cue(first+" position:30%,"),cue(first+" texte perdu"),cue(first+" align:truc"),cue(first+" size:300%"),
    cue()+"\n\ncette phrase ne doit pas disparaître\n\n"+cue("00:02.400 --> 00:04.000"),
    "WEBVTT\nune réplique sans heure\n\n"+cue(),"WEBVTT\n\nNOTE\n"+cue(),"WEBVTT\n"+cue(),"WEBVTT\nX-TIMESTAMP-MAP=LOCAL:00:00:00.000,MPEGTS:900000\n\n"+cue(),
    cue()+"\n2\n"+cue("00:04.000 --> 00:07.000")
  ]) assert.throws(()=>parse(entry),Error);
  assert.throws(()=>parse(cue()+"\n\n"+cue("00:00.999 --> 00:10.000")),/Ligne 4 · Chevauchement/);
  assert.throws(()=>parse(cue("00:02.400 --> 00:04.000")+"\n\n"+cue()),/désordre/);
});
test("Les limites suivent l’horodatage et la charge totale",()=>{
  assert.equal(parse(cue("02:59:00,000 --> 03:00:00,000","a".repeat(600)))[0].e,10800);
  for(const entry of [cue("02:59:59,999 --> 03:00:00,001"),cue("00:00.000 --> 01:00.001"),
    cue(first,"a".repeat(601))," \n".repeat(60000)+cue(),cue(first,"a".repeat(4097))," ".repeat(1000001)])assert.throws(()=>parse(entry));
  const stamp=i=>"00:"+String(Math.floor(i/1000)).padStart(2,"0")+"."+String(i%1000).padStart(3,"0");
  const many=Array.from({length:10001},(_,i)=>cue(stamp(i)+" --> "+stamp(i+1),"a"));
  assert.equal(parse(many.slice(0,10000).join("\n\n")).length,10000);
  assert.throws(()=>parse(many.join("\n\n")),/10 000/);
});
test("Les prises courtes restent identiques. Le silence se place uniquement à la fin",()=>{
  const x=new Float32Array([0,.1,.6,-.6,.2]);
  const fitted=fit(x,12);
  assert.deepEqual(fitted.slice(0,5),x);
  assert.deepEqual(fitted.slice(5),new Float32Array(7));
  fitted[0]=1;
  assert.equal(x[0],0);
  assert.deepEqual(fit(x,5),x);
  assert.deepEqual(fit(new Float32Array(4000),32),new Float32Array(32));
});
test("La réduction des marges préserve les pauses internes et les extrémités audibles",()=>{
  const x=new Float32Array(13000),body=tone(240,6000);
  body.fill(0,1300,3600);
  x.set(body,4500);
  const old=x.slice();
  assert.deepEqual(fit(x,6000),body);
  assert.deepEqual(fit(x,7000).slice(1000),body);
  assert.deepEqual(x,old);
});
test("Refus explicite des demandes démesurées ou impropres",()=>{
  const x=tone(180,24000);
  for(const f of [-1,0,1.1,NaN,Infinity,1440001])assert.throws(()=>fit(x,f));
  for(const r of [-12,0,1,1.2,Infinity,7999,96001])assert.throws(()=>fit(x,24000,r));
  for(const audio of [[],new Float32Array(),new Float32Array([NaN]),new Float32Array([Infinity]),new Float32Array(120*8000+1)])
    assert.throws(()=>fit(audio,1000,8000));
  assert.throws(()=>fit(x,17000),/Réplique trop longue/);
  assert.throws(()=>fit(tone(150,1600),1500),/Réplique trop longue/);
});
test("WSOLA · hauteur, énergie et continuité sur vingt combinaisons à 24 kHz",()=>{
  let maxDelta=0,minRms=1;
  for(const hz of [85,115,180,220,400]){
    for(const ratio of [1.01,1.1,1.22,1.35]){
      const x=tone(hz,Math.round(24000*ratio));
      const y=fit(x,24000,24000);
      assert.equal(y.length,24000);
      assert.equal(y[0],x[0]);
      assert.equal(y.at(-1),x.at(-1));
      let crossings=0,energy=0,jump=0;
      for(let i=1;i<y.length;i++){
        if(y[i-1]<=0&&y[i]>0)crossings++;
        energy+=y[i]*y[i];
        jump=Math.max(jump,Math.abs(y[i]-y[i-1]));
      }
      const rms=Math.sqrt(energy/y.length);
      minRms=Math.min(minRms,rms);
      maxDelta=Math.max(maxDelta,Math.abs(crossings-hz));
      assert.ok(Math.abs(crossings-hz)<=2,hz+" Hz → "+crossings);
      assert.ok(rms>=.55 && rms<=.57);
      assert.ok(jump<1.1*.8*2*Math.PI*hz/24000);
    }
  }
  console.log("Écart maximal de passages à zéro sur une seconde =",maxDelta,"RMS minimal =",minRms.toFixed(5));
});
test("WSOLA · compatibilité, arrondis, durée impaire et conservation des extrémités",()=>{
  for(const rate of [8000,16000,22050,24000,44100,48000,96000]){
    for(const seconds of [.08,.113,.25,.5]){
      const size=Math.ceil(rate*seconds),x=tone(197,Math.floor(size*1.35),rate);
      const y=fit(x,size,rate);
      assert.equal(y.length,size);
      assert.ok(y.every(Number.isFinite));
      assert.equal(y[0],x[0]);
      assert.equal(y.at(-1),x.at(-1));
    }
  }
});
test("WSOLA · huit syllabes synthétiques séparées par des pauses restent présentes et dans l’ordre",()=>{
  const x=new Float32Array(8*6000);
  for(let i=0;i<8;i++)x.set(tone(120+20*i,4000),i*6000+1000);
  const y=fit(x,36000);
  let voiced=false,peaks=0;
  for(let i=0;i<y.length;i+=240){
    const block=y.subarray(i,i+240);
    const loud=block.reduce((s,v)=>s+v*v,0)/block.length>.06;
    if(loud&&!voiced)peaks++;
    voiced=loud;
  }
  assert.equal(peaks,8);
  for(let i=0;i<8;i++){
    const block=y.slice(i*4500+1050,i*4500+3450);
    const crossings=block.reduce((sum,v,j)=>sum+Number(j>0&&block[j-1]<=0&&v>0),0);
    assert.ok(Math.abs(crossings-(12+2*i))<=1);
  }
});
