"use strict";
const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs"), path = require("node:path");
const src = fs.readFileSync(path.join(__dirname, "..", "studio.js"), "utf8");
const part = (start, end) => {
  const i = src.indexOf(start), j = src.indexOf(end, i + start.length);
  assert.ok(i >= 0 && j > i, start);
  return src.slice(i, j)
};
const noop = () => {};
class Audio {
  constructor() { this.paused = true; this.starts = 0 }
  async play() { this.paused = false; this.starts++ }
  pause() { this.paused = true }
  load() {}
}
class AudioContext {
  currentTime = 0;
  async resume() {}
  createMediaElementSource() { return {connect:noop} }
  createGain() {
    return {connect:noop, gain:{
      value:1, cancelScheduledValues:noop, setValueAtTime(v){this.value=v},
      linearRampToValueAtTime(v,t){this.value=v; this.end=t}
    }}
  }
}
function app(count=1, localStorage={}) {
  const tracks = Array.from({length:count}, (_,i)=>({id:"T"+i, fileId:i, duration:5}));
  const project = {tracks, selected:"T0", settings:{transition:"fade", fade:1}};
  const controls = {}, $ = id => controls[id] ??= {
    style:{setProperty:noop}, setAttribute(k,v){this[k]=v}, getAttribute(k){return this[k]},
    replaceChildren(value){this.icon=value}
  };
  const ctx = {
    $, project, localStorage, window:{AudioContext}, Audio, files:new Map(tracks.map(t=>[t.fileId,t])),
    assetURL:String, icon:String, drawMediaList:noop, drawSequence:noop, refreshLyrics:noop,
    refreshFraming:noop, refreshVisualEditor:noop, highlightSequence:noop, pauseMotion:noop,
    requestAnimationFrame:noop, cancelAnimationFrame:noop, dirty:noop, previewFrame:noop, notify:assert.fail,
    decodeBlob:async()=>({length:2, numberOfChannels:1, getChannelData:()=>Float32Array.of(.25,-.5)})
  };
  const code = [
    part("const clamp =", "const uid ="), part("function timeLabel(", "function prettySize("),
    part("function playbackFileId(", "function assetURL("), part("function makeTimeline(", "function cueIndex("),
    "let lineup=makeTimeline(), position=0, playing=false, exporting=false, wordLoop=null, tapIndex=0;",
    "let voiceAudition=null, voiceStops=0; function stopVoiceAudition(){voiceAudition=null;voiceStops++}",
    part("class AudioTransport", "function rebuildTimeline("), part("function paintSeek(", "function selectTrack("),
    part("function stopPlay(", "function jumpTrack("), part("function wordSolo(", "function paintWordCursor("),
    part("function showPlaybackSpeed(", '$("fullscreen").onclick'), part("function mixer(seq)", "async function waitForEncoder("),
    `return {
      $, project, playPlaylist, seekTo, mix:()=>mixer(lineup),
      audition(){voiceAudition={mode:"wet"}},
      volume(value) { const el=$("previewVolume"); el.oninput({target:{value}}); el.onchange() },
      step(t) { previewCtx.currentTime=t; playLoop() },
      phrase(start,end) {
        wordLoop={start,end,solo:wordSolo(lineup,project.tracks[0])};
        previewAudio.seq=wordLoop.solo; seekTo(start,false)
      },
      state:()=>({lineup, position, anchorTime, playing, monitor, previewAudio, wordLoop, voiceAudition, voiceStops})
    }`
  ].join("\n");
  return Function(...Object.keys(ctx), '"use strict";\n'+code)(...Object.values(ctx))
}

test("La lecture arrête l'essai vocal en cours une seule fois",async()=>{
  const a=app();
  a.audition();
  await a.playPlaylist();
  assert.equal(a.state().playing,true);
  assert.equal(a.state().voiceAudition,null);
  assert.equal(a.state().voiceStops,1);
  await a.playPlaylist();
  assert.equal(a.state().playing,false);
  assert.equal(a.state().voiceStops,1)
});

test("Volume local, fondu intact, silence et retour au dernier niveau choisi",async()=>{
  const data = new Map(), storage = {getItem:k=>data.get(k), setItem:(k,v)=>data.set(k,v)};
  const a=app(2,storage), {$}=a;
  a.volume(36);
  assert.equal($("previewVolume")["aria-valuetext"],"36 %");
  await a.playPlaylist();
  const {monitor,previewAudio}=a.state();
  assert.equal(monitor.gain.value,.36);
  a.step(4.5);
  a.volume(79);
  assert.equal(monitor.gain.value,.79);
  assert.ok(Math.abs(monitor.gain.end-4.512)<1e-8);
  assert.ok(previewAudio.slots.every(s=>Math.abs(s.gain.gain.value-Math.SQRT1_2)<1e-8));
  a.volume(0);
  assert.equal(monitor.gain.value,0);
  assert.equal($("mute").icon,"mute");
  assert.match($("mute")["aria-label"],/79 %/);
  const reopened=app(1,storage);
  assert.equal(reopened.$("previewVolume").value,"0");
  reopened.$("mute").onclick();
  assert.equal(reopened.$("previewVolumeValue").textContent,"79 %");
  assert.equal(app(1,storage).$("previewVolume").value,"79");
  a.volume(12);
  assert.equal(monitor.gain.value,.12);
  assert.equal($("mute").icon,"volume")
});
test("Stockage refusé ou corrompu et valeurs hors plage",()=>{
  for (const storage of [
    {getItem(){throw Error()},setItem(){throw Error()}},
    {getItem:()=>"{",setItem:noop},
    {getItem:()=>'{"level":-5,"muted":true}',setItem:noop}
  ]) {
    const a=app(1,storage);
    assert.equal(a.$("previewVolume").value,"100");
    a.volume(170);
    assert.equal(a.$("previewVolume").value,"100");
    a.volume(22);
    a.$("mute").onclick();
    assert.equal(a.$("previewVolume").value,"0");
    a.$("mute").onclick();
    assert.equal(a.$("previewVolume").value,"22")
  }
});
test("Une seule piste repart après sa fin naturelle, même en Nightcore, pause puis arrêt sans boucle",async()=>{
  const a=app(), {$}=a;
  $("speedNight").onclick();
  $("previewLoop").onclick();
  assert.equal($("previewLoop")["aria-pressed"],"true");
  await a.playPlaylist();
  const audio=a.state().previewAudio.slots[0].audio;
  audio.paused=true; audio.currentTime=5;
  a.step(4);
  assert.equal(a.state().position,0);
  assert.equal(audio.starts,2);
  assert.equal(audio.currentTime,0);
  assert.equal(audio.playbackRate,1.25);
  a.step(5);
  assert.equal(a.state().position,1.25);
  await a.playPlaylist();
  a.step(12);
  assert.equal(a.state().position,1.25);
  assert.equal(a.state().playing,false);
  await a.playPlaylist();
  $("previewLoop").onclick();
  assert.equal($("previewLoop")["aria-pressed"],"false");
  a.step(15.1);
  assert.equal(a.state().position,5);
  assert.equal(a.state().playing,false);
  assert.ok(audio.paused)
});
test("La boucle revient au premier titre préchargé et recale la sélection après plusieurs fondus",async()=>{
  const a=app(3);
  await a.playPlaylist();
  a.$("previewLoop").onclick();
  a.step(12);
  assert.equal(a.project.selected,"T2");
  const {previewAudio}=a.state();
  assert.ok(previewAudio.slots.some(s=>s.id==="T0" && !s.wanted));
  a.step(13.02);
  assert.equal(a.state().position,0);
  assert.equal(a.state().anchorTime,13.02);
  assert.equal(a.project.selected,"T0");
  assert.ok(previewAudio.slots.some(s=>s.id==="T0" && !s.audio.paused));
  assert.equal(a.$("playtime").textContent,"0:00")
});
test("La phrase reste prioritaire à la fin de la vidéo, un saut en dehors rétablit la boucle complète",async()=>{
  const a=app();
  a.$("previewLoop").onclick();
  await a.playPlaylist();
  a.phrase(3,5);
  a.$("speedSlow").onclick();
  a.step(2.4);
  assert.equal(a.state().position,3);
  assert.ok(a.state().wordLoop);
  a.seekTo(1);
  assert.equal(a.state().wordLoop,null);
  assert.equal(a.state().previewAudio.seq,a.state().lineup);
  a.step(7.2);
  assert.equal(a.state().position,0);
  assert.ok(a.state().playing)
});
test("Aucune modification de la sauvegarde, du mix exporté, de sa durée ni de sa fin",async()=>{
  const a=app(), before=structuredClone(a.project);
  const audio=await a.mix()(0,2);
  a.volume(31);
  a.$("mute").onclick();
  a.$("previewLoop").onclick();
  await a.playPlaylist();
  assert.equal(a.state().monitor.gain.value,0);
  assert.deepEqual(a.project,before);
  assert.equal(a.state().lineup.outputDuration,5);
  assert.deepEqual(await a.mix()(0,2),audio);
  assert.deepEqual(audio,Float32Array.of(.25,-.5,.25,-.5));
  assert.deepEqual(await a.mix()(5*48000,1),new Float32Array(2))
});
