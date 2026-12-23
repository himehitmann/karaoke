'use strict';
// Exercise the real DSP and message path, without loading a neural model.
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),root=path.join(__dirname,"..");
const worker=fs.readFileSync(path.join(root,"clone-worker.js"),"utf8");
const studio=fs.readFileSync(process.env.HIME_STUDIO||path.join(root,"studio.js"),"utf8");
const erase=Function("self",worker+"\nreturn eraseOriginalVoice")({});
const sine=(hz,i,rate=48000)=>Math.sin(2*Math.PI*i*hz/rate);
const tone=(hz,amplitude,rate=48000)=>Float32Array.from({length:Math.round(1.1*rate)},(_,i)=>amplitude*sine(hz,i,rate));
const add=(a,b)=>a.map((v,i)=>v+b[i]);
// Measure an integer number of cycles away from the FFT edge windows.
function level(original,processed,rate=48000){
  let aa=0,ab=0;
  for(let i=rate/5;i<rate;i++){aa+=original[i]**2;ab+=original[i]*processed[i]}
  return 20*Math.log10(Math.abs(ab/aa))
}
test("Maximal atténue les restes cohérents lorsque la séparation ne retrouve que 10 à 50 % du chant",t=>{
  const voice=tone(220,.15),band=tone(770,.1),mix=add(voice,band);
  for(const fraction of [.1,.3,.5]){
    const stem=voice.map(x=>fraction*x);
    const [max]=erase([mix],[stem],"max",48000);
    const v=level(voice,max),m=level(band,max);
    assert(v<20*Math.log10(fraction)-4);assert(Math.abs(m)<.02);
    t.diagnostic(Math.round(fraction*100)+" % · résidu "+v.toFixed(2)+" dB, accompagnement "+m.toFixed(2)+" dB")
  }
  const stem=voice.map(x=>.3*x);
  for(const [mode,expected] of [["normal",-5],["strong",-7.26]]){
    const [out]=erase([mix],[stem],mode,48000);
    assert(Math.abs(level(voice,out)-expected)<.3);
    assert.deepEqual(out,erase([mix],[stem],mode,44100)[0])
  }
});
test("Un instrumental sans voix est intact, un doublon atténué du mix ne déclenche pas la suppression supplémentaire",()=>{
  const band=add(tone(220,.15),tone(770,.001)),zero=new Float32Array(band.length);
  const [clean,partial]=erase([band,band],[zero,band.map(x=>x*.1)],"max",48000);
  assert.deepEqual(clean,band);assert.notEqual(clean,band);
  assert(level(band,partial)>-2.1);
  const [faint]=erase([tone(220,.0002)],[zero],"max",48000);
  assert.deepEqual(faint,tone(220,.0002))
});
test("Un instrument faible et un peu de musique dans la piste de chant restent audibles",()=>{
  const voice=tone(220,.15);
  for(const [amplitude,leak,limit] of [[.001,0,-1.1],[.1,.03,-.4],[.1,.1,-1.9]]){
    const music=tone(770,amplitude),mix=add(voice,music);
    const stem=voice.map((v,i)=>.3*v+leak*music[i]);
    const [out]=erase([mix],[stem],"max",48000);
    assert(level(voice,out)<-32);assert(level(music,out)>limit)
  }
});
test("Le masque suit une voix modulée sur un accord sans atténuer sensiblement les instruments",()=>{
  const voice=tone(200,.1).map((_,i)=>.035*(Math.sin(.026*i+.2*sine(5,i))+.6*sine(392,i)+.3*sine(588,i)+.3*sine(784,i))*(1+.8*sine(7,i)));
  const chord=voice.map((_,i)=>.05*(sine(110,i)+.8*sine(220,i)+.7*sine(330,i)+.7*sine(438,i)+.75*sine(523,i)+.6*sine(728,i))*(1+.4*sine(3,i)));
  const mix=add(voice,chord),stem=voice.map((v,i)=>v*.3*(1+.14*sine(11,i)));
  const [out]=erase([mix],[stem],"max",48000);
  assert(level(voice,out)<-10);assert(level(chord,out)>-.9);assert(out.every(Number.isFinite))
});
test("Le taux d’échantillonnage de la piste parvient jusqu’au masque dans le worker",async()=>{
  const rate=32000,voice=tone(490,.15,rate),music=tone(1050,.1,rate),mix=add(voice,music),stem=voice.map(v=>.3*v);
  const source={sampleRate:rate,numberOfChannels:1,getChannelData:()=>mix};
  let result;
  const self={postMessage:data=>{result=data}};
  Function("self",worker)(self);
  const dispatch=async data=>{
    assert.equal(data.rate,rate);assert.equal(data.engine,"erase");
    assert.notEqual(data.channels[0].buffer,mix.buffer);assert.notEqual(data.stems[0].buffer,stem.buffer);
    await self.onmessage({data});assert.equal(result.type,"result");return result.stems
  };
  const section=studio.slice(studio.indexOf("async function voiceBacking("),studio.indexOf("function voicePolishRecipe("));
  const backing=Function("voiceAborted","$","runVoiceModel",section+"\nreturn voiceBacking")(()=>{},()=>({}),dispatch);
  const [render]=await backing(source,0,mix.length,[stem],"max",{});
  assert.deepEqual(render,erase([mix],[stem],"max",rate)[0]);assert(level(voice,render,rate)<-30)
});
