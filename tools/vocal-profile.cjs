/* Local benchmark. Start an isolated instance of vocal_server.py per mode.
   Linux RSS includes shared pages counted by each Chromium process. */
"use strict";
const {chromium}=require("playwright"),fs=require("node:fs"),path=require("node:path"),{spawn}=require("node:child_process");
const assert=require("node:assert/strict");
const origin="http://127.0.0.1:"+(process.env.HIME_PORT||48195);
const samples=[
  ["ff_siwis","Bonjour, je suis ravie de vous rencontrer."],
  ["ff_siwis","Bonjour, je suis ravie de vous rencontrer."],
  ["ff_siwis","Les enfants jouent dans le jardin pendant que la pluie commence à tomber."],
  ["am_michael","The train leaves the station just before eight in the morning."],
  ["ef_dora","Hoy vamos a visitar el museo de la ciudad."],
  ["im_nicola","Oggi il cielo è azzurro e il mare è calmo."],
  ["pf_dora","Vamos fazer uma viagem para a praia amanhã."],
  ["em_alex","Muchas gracias por su atención."],["if_sara","Buona sera a tutti."],
  ["pm_alex","Bom dia, tudo bem?"],["af_heart","I like to sing in the morning."],
  ["bf_emma","They are waiting for us by the door."]];
function memory(){
  // Minimal Linux kernels can omit task/*/children. Reconstruct the tree
  // using PPid instead. A process can disappear during a sample.
  const table=new Map(), byParent=new Map();
  for(const pid of fs.readdirSync("/proc").filter(k=>/^\d+$/.test(k))){
    try{
      const meta=fs.readFileSync("/proc/"+pid+"/status","utf8");
      const parent=meta.match(/^PPid:\s+(\d+)/m)?.[1];
      if(!byParent.has(parent))byParent.set(parent,[]);
      byParent.get(parent).push(pid);
      table.set(pid,Number(meta.match(/^VmRSS:\s+(\d+)/m)?.[1]||0));
    }catch{}
  }
  function rss(pid){
    return (table.get(pid)||0)+(byParent.get(pid)||[]).reduce((a,c)=>a+rss(c),0);
  }
  return rss;
}
async function run(native){
  let browser,poll;
  const args=[path.resolve(__dirname,"vocal_server.py"),"--port",new URL(origin).port];
  if(process.env.HIME_MODELS)args.push("--models",process.env.HIME_MODELS);
  const server=spawn(process.env.PYTHON||"python3",args,{stdio:["ignore","pipe","inherit"]});
  try{
    await new Promise((ok,no)=>{server.once("exit",()=>no(Error("Serveur indisponible")));server.stdout.once("data",ok)});
    browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
    const p=await browser.newPage(),requested=[];
    p.on("request",r=>{if(r.url().includes("/speech-model/"))requested.push(r.url())});
    await p.goto(origin+"/tts-assets.json");
    const info=await (await p.request.get(origin+"/voice-api/info")).json();
    assert.equal(info.models,19);if(native)assert.ok(info.native);
    const baseline=memory()(String(process.pid));
    let peak=baseline,serverPeak=0;
    poll=setInterval(()=>{const rss=memory();peak=Math.max(peak,rss(String(process.pid)));serverPeak=Math.max(serverPeak,rss(String(server.pid)))},250);
    await p.exposeFunction("sample",row=>console.log(JSON.stringify({native,chromium:browser.version(),...row,
      baselineMiB:Math.round(baseline/1024),deltaMiB:Math.round((peak-baseline)/1024),serverMiB:Math.round(serverPeak/1024),requests:requested.length})));
    await p.evaluate(async ({native,samples})=>{
      let w;
      for(const [index,[voice,text]] of samples.entries()){
        const start=performance.now();
        if(index===0||index===2){w?.terminate();w=new Worker("/tts-worker.js")}
        const pcm=await new Promise((ok,no)=>{
          w.onerror=e=>no(Error(e.message));
          w.onmessage=({data})=>{if(data.error)no(Error(data.error));if(data.pcm)ok(data.pcm)};
          w.postMessage({text,voice,speed:1,local:!native&&index===2?"cache":true,native});
        });
        const seconds=(performance.now()-start)/1000,duration=pcm.length/24000;
        await window.sample({index,voice,text,duration,seconds,rtf:seconds/duration,
          peak:pcm.reduce((a,b)=>Math.max(a,Math.abs(b)),0),rms:Math.sqrt(pcm.reduce((s,v)=>s+v*v,0)/pcm.length)});
      }
      w.terminate();
    },{native,samples:native?samples:samples.slice(0,3)});
  }finally{clearInterval(poll);await browser?.close();server.kill()}
}
(async()=>{for(const native of [false,true])await run(native)})().catch(e=>{console.error(e.message);process.exitCode=1});
