'use strict';
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const root=path.join(__dirname,".."),studio=fs.readFileSync(process.env.HIME_STUDIO||path.join(root,"studio.js"),"utf8");
const {voiceSurvey,voiceSelectionStats,suggestedVoiceRange,referenceHint}=Function("clamp",
  studio.slice(studio.indexOf("function voiceSurvey("),studio.indexOf("let trimDraft="))+
  "\nreturn {voiceSurvey,voiceSelectionStats,suggestedVoiceRange,referenceHint}"
)((v,a,b)=>Math.max(a,Math.min(v,b)));
const rate=22050;
function take(name){
  const pcm=execFileSync("ffmpeg",["-v","error","-i",path.join(root,"exemples","chant",name+".wav"),
    "-ac","1","-ar",String(rate),"-f","f32le","pipe:1"]);
  return new Float32Array(pcm.buffer,pcm.byteOffset,pcm.byteLength/4)
}
const sine=(hz,i)=>Math.sin(2*Math.PI*hz*i/rate);
const intro={
  "note tenue":i=>.3*sine(223,i),
  "bourdon":i=>.38*sine(130,i)+.16*sine(260,i)+.11*sine(390,i),
  "arpège":i=>.4*sine([196,220,294,349][Math.floor(i/rate*2)%4],i),
  "accord":i=>.3*sine(165,i)+.3*sine(247,i)+.2*sine(330,i)
};
for(const name of ["alto","soprano"])test("Sélection · "+name+" après une introduction mono beaucoup plus forte",t=>{
  const voice=take(name),mix=new Float32Array(30*rate);
  for(const [label,sound] of Object.entries(intro)){
    mix.fill(0);
    for(let i=0;i<20*rate;i++)mix[i]=sound(i);
    const offset=label==='arpège'?20:21;
    mix.set(voice,rate*offset);
    const scan=voiceSurvey(mix,rate),{start,end}=suggestedVoiceRange(scan);
    const q=voiceSelectionStats(scan,start,end);
    t.diagnostic(label+" · "+start.toFixed(2)+"–"+end.toFixed(2)+" s");
    assert.ok(start>=20 && start<offset+1.5 && end>offset+5 && end<offset+8.5,label);
    assert.ok(q.tonal>3.5);
    assert.ok(!referenceHint(mix.subarray(start*rate,end*rate),rate,q).includes("uniforme"))
  }
});
test("Sélection · garder une prise uniforme disponible et en expliquer la limite",()=>{
  const mono=Float32Array.from({length:rate*16},(_,i)=>intro.bourdon(i));
  const scan=voiceSurvey(mono,rate),{start,end}=suggestedVoiceRange(scan);
  const stats=voiceSelectionStats(scan,start,end);
  assert.ok(end-start>=11.9);
  assert.match(referenceHint(mono.subarray(start*rate,end*rate),rate,stats),/uniforme/);
  assert.deepEqual(suggestedVoiceRange(scan),{start,end})
});
test("Sélection · ne pas réintroduire de saturation juste avant ou après une prise propre",()=>{
  const mix=new Float32Array(rate*16).fill(1);
  for(let i=2*rate;i<14*rate;i++)mix[i]=.21*sine(211,i);
  const scan=voiceSurvey(mix,rate),{start,end}=suggestedVoiceRange(scan);
  assert.equal(voiceSelectionStats(scan,start,end).clip,0);
  assert.deepEqual({start,end},{start:2,end:14})
});
test("Sélection · une crête avant 1,40 s ne touche pas le passage démarrant à 1,40 s",()=>{
  const mix=new Float32Array(10*rate);
  mix.fill(1,0,Math.round(rate*1.40));
  for(let i=Math.round(rate*1.40);i<10*rate;i++)mix[i]=.15*sine(220,i);
  const stats=voiceSelectionStats(voiceSurvey(mix,rate),1.40,6.40);
  assert.equal(stats.clip,0);
  assert.ok(stats.peak<.16)
});
test("Sélection · proposer puis rétablir revient à la voix isolée même après une autre extraction",()=>{
  const begin=studio.indexOf("$('refSuggest').onclick="),end=studio.indexOf("$('refTrimPlay').onclick=",begin);
  const activate=Function('$','trimDraft','stopTrimPlayback','showTrimBounds','suggestedVoiceRange',studio.slice(begin,end));
  const controls={refStatus:{},refSuggest:{},refIsolateNote:{}};
  const solo={active:true,samples:new Float32Array(2*rate),from:rate,to:3*rate};
  const draft={start:1,end:3,clean:solo};
  const show=()=>{if(draft.clean && draft.start!==1)delete draft.clean};
  activate(id=>controls[id],draft,()=>{},show,()=>({start:17,end:25}));
  controls.refSuggest.onclick();
  assert.equal(draft.start,17);assert.equal(draft.clean,undefined);
  const active=new AbortController();draft.clean={controller:active};
  controls.refSuggest.onclick();
  assert.equal(draft.start,1);assert.equal(draft.end,3);
  assert.equal(draft.clean,solo);assert.ok(active.signal.aborted)
});
test("Sélection · le bruit grave seul ne déclenche pas de proposition et ne masque pas une note tenue",()=>{
  const pcm=new Float32Array(26*rate);
  let seed=807;
  for(let i=0;i<18*rate;i++){
    if(i%6===0)seed=16807*seed%2147483647;
    pcm[i]=.6*seed/2147483647-.3
  }
  assert.equal(suggestedVoiceRange(voiceSurvey(pcm,rate)),null);
  for(let i=19*rate;i<pcm.length;i++)pcm[i]=.08*sine(180,i);
  const choice=suggestedVoiceRange(voiceSurvey(pcm,rate));
  assert.ok(choice.start>=18 && choice.end>24)
});
