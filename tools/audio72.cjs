"use strict";
// CHROMIUM=/usr/bin/chromium node tools/audio72.cjs
// No network, microphone or models. Exercise the real Web Audio decoder,
// transferable worker buffers and the voice reference scanner.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const src=fs.readFileSync(path.join(__dirname,"..","studio.js"),"utf8");
function part(start,end) {
  const i=src.indexOf(start),j=src.indexOf(end,i+1);
  assert.ok(i>=0&&j>i,start);return src.slice(i,j)
}
const lib=[
  "const files=new Map();let pcmCache=null;",
  part("function measureRhythm(","function rhythmSample("),
  part("function himeBeatMap(","function himePulse("),
  part("const decodeContexts","class AudioTransport"),
  part("async function pcmFor(","// Speech models stretch"),
  part("function voiceSurvey(","function voiceSelectionStats("),
  part("function* referencePeaks(","function paintReferenceWave("),
  part("function* referenceScan(","async function addReference("),
  part("function voiceWavHeader(","async function encodeCleanWav(")
].join("\n");
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{
    const p=await browser.newPage(),errors=[];
    p.on("pageerror",e=>errors.push(String(e)));
    await p.route("**/*",route=>route.fulfill({contentType:"text/html",body:"<!doctype html>"}));
    await p.goto("https://local.test/");
    await p.addScriptTag({content:lib});
    const result=await p.evaluate(async()=>{
      const check=(ok,message)=>{if(!ok)throw Error(message)};
      function signal(sampleRate,length,channels,inverted=false){
        const buffer=new AudioBuffer({sampleRate,length,numberOfChannels:channels});
        for(let c=0;c<channels;c++){
          const samples=buffer.getChannelData(c);
          for(let i=0;i<length;i++){
            const phase=i%Math.round(sampleRate/2);
            const value=((i*12347%121)/120-.5)*(phase<sampleRate*.02?1:.1);
            samples[i]=value*(c===0?1:inverted?-1:c===1?.4:-.13)
          }
        }
        return buffer
      }
      const result=[];
      for(const [length,channels,opposite] of [[791,1],[245760,2,true],[12000*67+23,3],[12000*180+127,2]]){
        const buffer=signal(12000,length,channels,opposite);
        const mono=new Float32Array(length),original=buffer.getChannelData(0).slice();
        for(let c=0;c<channels;c++){
          const samples=buffer.getChannelData(c);
          for(let i=0;i<length;i++)mono[i]+=samples[i]*(1/channels)
        }
        const map=himeBeatMap(buffer),expected=measureRhythm(mono,12000);
        const entry={},blocks=[],copy=buffer.copyFromChannel.bind(buffer);
        buffer.copyFromChannel=(block,...args)=>{blocks.push(block.length);copy(block,...args)};
        const curve=await analyseRhythm(buffer,entry);
        check(Math.max(...blocks)<=245760&&blocks.length===Math.ceil(length/245760)*channels,"unbounded channel copy");
        check(JSON.stringify(map)===JSON.stringify(entry.map),"beat map changed");
        check(original.every((v,i)=>buffer.getChannelData(0)[i]===v),"original modified");
        for(const key of ["bass","spectrum","wave"]){
          const a=curve[key],b=expected[key];
          check(a.length===b.length&&a.every((v,i)=>v===b[i]),key+" changed");
        }
        if(opposite)check(map.beats.length>30&&curve.wave.every(v=>v===0),"stereo phase");
        const hash=await crypto.subtle.digest("SHA-256",await new Blob([curve.spectrum,curve.bass,curve.wave]).arrayBuffer());
        result.push(Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join(""))
      }
      const samples=Int16Array.from({length:44100},(_,i)=>Math.sin(i*.25)*32000);
      const file=new Blob([voiceWavHeader(samples.length,1,44100),samples],{type:"audio/wav"});
      const get=file.arrayBuffer.bind(file);
      let reads=0;
      file.arrayBuffer=async()=>{if(++reads===1)throw Error("temporary");return get()};
      const failed=await Promise.allSettled([decodeBlob(file,12000),decodeBlob(file,12000)]);
      check(reads===1&&failed.every(v=>v.status==="rejected"),"failed decode not shared");
      const [a,b,c]=await Promise.all([decodeBlob(file,12000),decodeBlob(file,12000),decodeBlob(file,16000)]);
      check(a===b&&c!==a&&a.sampleRate===12000&&c.sampleRate===16000&&reads===3,"decode identity");
      files.set("song",file);
      const [x,y]=await Promise.all([pcmFor({fileId:"song"}),pcmFor({fileId:"song"})]);
      check(x===y&&x.pcm.length===8000&&reads===4,"duplicate lyric analysis");
      for(const inv of [false,true]){
        const buffer=signal(44100,44100*39+17,2,inv);
        const left=buffer.getChannelData(0),right=buffer.getChannelData(1);
        const expected=inv?left:left.map((v,i)=>(v+right[i])*.5);
        const scan=await scanReference(buffer,()=>true);
        check(scan.samples.every((v,i)=>v===expected[i]),"voice samples differ");
        const cells=voiceSurvey(expected,44100,inv?null:[left,right]);
        check(JSON.stringify(scan.survey)===JSON.stringify(cells),"voice survey differs");
        let ticks=0;
        check(await scanReference(buffer,()=>++ticks<3)===undefined,"stale reference");
      }
      return result
    });
    assert.deepEqual(errors,[]);
    // Spectrum, low frequencies and waveform from the original full 1024-point FFT.
    assert.deepEqual(result,[
      "0104959f87b8876f56867216070c11c04478c10286c222757512107f2a18fe20",
      "123bf763ad9c53dc09e02346bc459da9650d7ab9e8197e59c37d12db5e0743c7",
      "82c99775ae23c0b20bf3cdf42df47818af68bbc935c6b2c3f3ef13f2a15307f2",
      "6320fda97317a98ae9f432376c3bbc6be923ebe3a878992cab67484185019e7c"
    ]);
    console.log("OK · rythme, stéréo, opposition de phase, décodage partagé, paroles et référence vocale")
  }finally{await browser.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
