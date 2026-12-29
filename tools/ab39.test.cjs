'use strict';
const test=require("node:test");
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const studio=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,"..","studio.js"),"utf8");
const part=(first,last)=>{
  const left=studio.indexOf(first),right=studio.indexOf(last,left+1);
  assert(left>=0&&right>left,first);
  return studio.slice(left,right)
};
const rate=8000,ac=()=>new AbortController().signal;
const audio=(...channels)=>({
  length:channels[0].length,numberOfChannels:channels.length,sampleRate:rate,
  getChannelData:c=>channels[c],copyToChannel:(x,c)=>channels[c].set(x)
});
const wave=(volume,n=rate)=>Float32Array.from({length:n},(_,i)=>volume*Math.cos(i*2*Math.PI*330/rate));
const close=(a,b,tol=2e-5)=>assert.ok(Math.abs(a-b)<tol,'expected '+b+', got '+a);
async function decodeBlob(blob){
  const samples=new Int16Array(await blob.arrayBuffer(),44);
  return audio(Float32Array.from(samples,v=>v/32767))
}
function rig(track=audio(wave(.2,8*rate)),options={}){
  const createBuffer=(n,len)=>audio(...Array.from({length:n},()=>new Float32Array(len)));
  const makeNode=()=>({gain:{setTargetAtTime(v){this.value=v}},connect(){},disconnect(){},start(){},stop(){}});
  const context={resume:async()=>{},currentTime:0,createGain:makeNode,createBuffer,createBufferSource:makeNode};
  const nodes={},$=id=>nodes[id]??={checked:false,value:'',focus(){},pause(){},setAttribute(){}};
  $("voiceConsent").checked=true;$("seedConsent").checked=true;
  $("voiceMatch").checked=true;$("voiceLength").value="4";$("voiceStart").value="2";$("voiceListenTrack").value="t";$("voiceDialog").open=true;
  const settings={mode:"clone",revision:12,referenceId:"r",focus:"isolated",delayMs:0};
  const payloads=[],project={tracks:[{id:"t",fileId:"f"}]};
  const convert=async v=>{payloads.push(v.length);return v.slice()};
  const deps={$,project,exporting:false,playing:false,window:{},files:new Map([["f",{}],["r",{}]]),decodeVoiceSource:async()=>track,
    decodeBlob,voiceSettings:()=>({...settings}),voiceName:()=>"Test",timeLabel:String,
    cloneVocal:convert,neuralSinging:convert,voiceContext:context,syncVoiceButtons:()=>{},stopTrimPlayback:()=>{},voiceRecovery:()=>"",
    clamp:(n,min,max)=>Math.min(max,Math.max(min,n)),...options};
  const source='let voiceAudition,voicePreviewCache,voiceReplayTimer,voiceJob;\n'+
    part('async function renderReference(', '$("refExample").onclick=')+
    part('function voiceWavHeader(', 'function renderVoiceWav(')+
    part('function sameVoice(', 'async function decodeVoiceSource(')+
    part('function stopVoiceAudition()', 'function editVoiceSettings()')+
    'return {voiceCompareGain,renderReference,listenToVoice,stopVoiceAudition,get active(){return voiceAudition}}';
  const api=Function(...Object.keys(deps),source)(...Object.values(deps));
  async function audition(mode){
    api.stopVoiceAudition();
    await api.listenToVoice(mode);
    assert.ok(api.active?.source,$("voiceStatus").textContent);
    return api.active
  }
  return {api,settings,payloads,audition,$}
}
test("A/B · limite les crêtes des deux canaux même si l’original est mono",()=>{
  const {api}=rig(),dry=audio(wave(.55)),l=wave(.088),r=wave(.88);
  const a=api.voiceCompareGain(dry,audio(l,r),0,rate),b=api.voiceCompareGain(dry,audio(r,l),0,rate);
  close(a,b);assert.ok(r[0]*a<=.950001);
  close(api.voiceCompareGain(dry,audio(wave(.01),r),0,rate),.55/Math.sqrt((.01**2+.88**2)/2))
});
test("A/B · le chant initial conserve la position stéréo des pistes séparées",async()=>{
  const track=audio(wave(.1,rate*8),wave(.4,rate*8));
  const {audition}=rig(track);
  const {before}=await audition("solo");
  assert.equal(before.buffer.numberOfChannels,2);
  close(before.buffer.getChannelData(0)[0],.1);
  close(before.buffer.getChannelData(1)[0],.4)
});
test("A/B · un décalage sur un extrait interne garde les deux bords du rendu entier",async()=>{
  const track=audio(Float32Array.from({length:8*rate},(_,i)=>.12+.05*Math.sin(i*.031)));
  const {api,settings,payloads,audition}=rig(track);
  for(const ms of [500,-500,150]){
    settings.delayMs=ms;
    const trial=await audition("solo");
    const full=await decodeBlob(await api.renderReference(track,settings,0,track.length,ac()));
    const wet=trial.source.buffer.getChannelData(0);
    assert.equal(wet.length,4*rate);
    assert.ok(wet.every((v,i)=>v===full.getChannelData(0)[2*rate+i]),"continuité jusque sur les bords");
    assert.deepEqual(trial.before.buffer.getChannelData(0),track.getChannelData(0).slice(2*rate,6*rate))
  }
  assert.deepEqual(payloads,[rate*4+2*Math.ceil(.58*rate),track.length],
    "une conversion d’essai avec marges et une prise complète réutilisée pour les trois mix")
});
test("A/B · l’essai distant reste strictement borné aux secondes sélectionnées",async()=>{
  const {audition,payloads,settings}=rig();
  settings.mode="neural";settings.delayMs=450;
  await audition("wet");
  assert.deepEqual(payloads,[rate*4])
});
test("A/B · l’instrumental et la mesure du chant excluent les marges de calage en cache",async()=>{
  const track=audio(Float32Array.from({length:8*rate},(_,i)=>.14+.025*Math.sin(i*.031)));
  const expected=track.getChannelData(0).subarray(2*rate,6*rate);
  let split=0,review;
  const {settings,audition,payloads}=rig(track,{
    splitVocalStem:async(b,start,n)=>{
      split++;
      return [b.getChannelData(0).slice(start,start+n).map(v=>v*.6)]
    },
    resampleVoice:async v=>v.slice(),
    runVoiceModel:async job=>{
      if(job.engine==="pitch-review"){
        review=job.source;
        return {coverage:1,median:0,p90:0}
      }
      assert.equal(job.engine,"erase");
      return job.channels.map((ch,c)=>ch.map((v,i)=>v-job.stems[c][i]))
    }
  });
  Object.assign(settings,{focus:"mix",polish:true,delayMs:180});
  await audition("wet");
  assert.equal(review.length,expected.length);
  close(review[0],expected[0]*.6);
  close(review.at(-1),expected.at(-1)*.6);
  const clip=(await audition("band")).source.buffer.getChannelData(0);
  assert.equal(clip.length,expected.length);
  assert.ok(clip.every((v,i)=>Math.abs(v-expected[i]*.4)<2e-5));
  settings.delayMs=0;
  const dry=(await audition("solo")).before.buffer.getChannelData(0);
  assert.ok(dry.every((v,i)=>Math.abs(v-expected[i]*.6)<2e-5));
  assert.equal(payloads.length,1);assert.equal(split,1)
});

test("A/B · le consentement est nécessaire avant une conversion ou un envoi",async()=>{
  const {api,settings,payloads,$}=rig();
  $("voiceConsent").checked=false;
  await api.listenToVoice("wet");
  assert.match($("voiceStatus").textContent,/Confirme/);
  $("voiceConsent").checked=true;$("seedConsent").checked=false;settings.mode="neural";
  await api.listenToVoice("solo");
  assert.match($("voiceStatus").textContent,/envoi/);
  assert.deepEqual(payloads,[]);
});
