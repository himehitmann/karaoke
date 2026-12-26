"use strict";
// Local measurements of real Hime browser workers. See voice-benchmark52.py for order.
const {chromium}=require("playwright");
const fs=require("node:fs"),path=require("node:path"),crypto=require("node:crypto");
const root=fs.realpathSync(path.join(__dirname,"..")),origin="http://127.0.0.1:8569";
const work=fs.realpathSync(process.argv[2]);
if(work.startsWith(root+path.sep)||work===root)throw Error("Choisis un dossier privé hors dépôt.");
const {cases,hashes}=JSON.parse(fs.readFileSync(path.join(work,"manifest.json")));
const digest=file=>crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
for(const [name,hash] of Object.entries(hashes)){
  if(!/^[a-z0-9_]+$/.test(name)||hash!==digest(path.join(work,name+".wav")))throw Error("Fixture altérée "+name)
}
const runtime=path.join(work,"runtime.jsonl"),metrics=path.join(work,"metrics.jsonl");
const records=file=>fs.existsSync(file)?fs.readFileSync(file,"utf8").trim().split("\n").filter(Boolean).map(line=>JSON.parse(line)):[];
const append=(file,record)=>fs.appendFileSync(file,JSON.stringify(record)+"\n");
// Largest renderer RSS. Includes decoder, app, page, workers and shared mappings.
function memory(pids){
  let kib=0;
  for(const pid of pids){
    try{
      const match=fs.readFileSync("/proc/"+pid+"/status","utf8").match(/^VmRSS:\s+(\d+)/m);
      if(match)kib=Math.max(kib,Number(match[1]))
    }catch{} // Vanished subprocess or /proc unavailable.
  }
  return kib?Math.round(kib/1024*10)/10:null
}
async function convert({source,target,method}){
  const blob=async name=>(await fetch("/fixture/"+name+".wav")).blob();
  const buffer=await decodeBlob(await blob(source),22050),ref=await blob(target);
  const signal=new AbortController().signal;
  let fit=null,wav;
  files.set("bench",ref);
  const t=performance.now();
  if(method==="split"){
    const stems=await splitVocalStem(buffer,0,buffer.length,signal,()=>{});
    let peak=0;
    const voice=Float32Array.from(stems[0],(val,i)=>{
      const x=(val+stems.at(-1)[i])*.5;
      peak=Math.max(peak,Math.abs(x));
      return x
    });
    wav=await encodeCleanWav([new Blob([voice])],voice.length,1,22050,peak,signal)
  }else{
    const settings={mode:method==="quick"?"quick":"clone",focus:"isolated",referenceId:"bench",
      pitch:0,strength:100,fidelity:method==="fit",polish:false,onFit:text=>fit=text};
    wav=await renderReference(buffer,settings,0,buffer.length,signal);
  }
  const ms=performance.now()-t;
  files.delete("bench");
  const bytes=new Uint8Array(await wav.arrayBuffer());
  let data;
  if(bytes.toBase64)data=bytes.toBase64();
  else{
    let binary="";
    for(let i=0;i<bytes.length;i+=16384)binary+=String.fromCharCode(...bytes.subarray(i,i+16384));
    data=btoa(binary);
  }
  return {ms,fit,data}
}
async function measure({source,target,out,lang}){
  const samples=async (name,rate)=>{
    const blob=await (await fetch("/fixture/"+name+".wav")).blob();
    return monoSamples(await decodeBlob(blob,rate))
  };
  const features=window.benchFeatures??=new Map();
  async function embedding(name){
    if(!features.has(name)){
      const source=await samples(name,22050);
      const vector=await runVoiceModel({engine:"clone-source",source},new AbortController().signal);
      features.set(name,vector)
    }
    return features.get(name)
  }
  const dot=(a,b)=>a.reduce((s,x,i)=>s+x*b[i],0);
  const cosine=(a,b)=>dot(a,b)/Math.sqrt(dot(a,a)*dot(b,b));
  const [a,b,y]=await Promise.all([embedding(source),embedding(target),embedding(out)]);
  const result={before:cosine(a,b),after:cosine(y,b),retained:cosine(a,y)};
  if(lang){
    const worker=window.benchAsr??=new Worker("/speech-worker.js");
    const texts=window.benchTexts??=new Map();
    const transcribe=async name=>{
      if(!texts.has(name)){
        const speech=await samples(name,16000);
        const text=await new Promise((ok,fail)=>{
          const timeout=setTimeout(()=>fail(Error("Délai de transcription dépassé")),300000);
          worker.onmessage=({data})=>{
            if(data.type==="status")return;
            clearTimeout(timeout);
            if(data.type==="words")ok(data.words.map(w=>w[0]).join(" "));
            else fail(Error(data.message||data.type))
          };
          worker.onerror=event=>{clearTimeout(timeout);fail(Error(event.message))};
          worker.postMessage({id:1,samples:speech,language:lang},[speech.buffer])
        });
        texts.set(name,text)
      }
      return texts.get(name)
    };
    result.sourceText=await transcribe(source);
    result.outputText=await transcribe(out)
  }
  return result
}
async function main(){
  const server=await chromium.launchServer({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",args:["--disable-background-networking"]});
  try{
    const browser=await chromium.connect(server.wsEndpoint());
    const p=await browser.newPage({serviceWorkers:"block"});
    await p.context().route("**/*",route=>{
      const req=route.request(),url=new URL(req.url()),name=decodeURIComponent(url.pathname);
      const fixture=name.match(/^\/fixture\/([a-z0-9_-]+\.wav)$/),base=fixture?work:root;
      const local=path.join(base,fixture?fixture[1]:name);
      if(req.method()!=="GET"||url.origin!==origin||!fs.existsSync(local)||!fs.realpathSync(local).startsWith(base+path.sep))
        return route.abort();
      return route.fulfill({path:local})
    });
    await p.goto(origin+"/index.html");
    await p.evaluate(()=>studioReady);
    const config={node:process.version,browser:browser.version(),cores:await p.evaluate(()=>navigator.hardwareConcurrency),
      isolated:await p.evaluate(()=>crossOriginIsolated),fingerprints:Object.fromEntries(["studio.js","clone-worker.js","speech-worker.js"].map(f=>[f,digest(path.join(root,f))]))};
    const configPath=path.join(work,"runtime.json");
    if(fs.existsSync(configPath)&&JSON.stringify(JSON.parse(fs.readFileSync(configPath)))!==JSON.stringify(config))
      throw Error("Configuration modifiée depuis la dernière exécution");
    fs.writeFileSync(configPath,JSON.stringify(config,null,2));
    console.log(config);
    const cdp=await browser.newBrowserCDPSession();
    const updatePids=async()=>(await cdp.send("SystemInfo.getProcessInfo")).processInfo.filter(a=>a.type==="renderer").map(a=>a.id);
    const include=new RegExp(process.env.BENCH_ONLY||".");
    const phases=new Set((process.env.BENCH_PHASE||"convert,measure").split(","));
    for(const phase of ["convert","measure"]){
      if(!phases.has(phase))continue;
      const rendered=records(runtime);
      const done=phase==="convert"?rendered:records(metrics);
      for(const test of cases)for(const method of test.methods){
        const {key,target}=test;
        if(done.some(r=>r.key===key&&r.method===method))continue;
        const out=key+"-"+method,source=test.clean&&method!=="split"?key+"-split":test.source;
        const params={key,source,target,method,out,lang:test.text?test.lang:null};
        if(!include.test(out))continue;
        if(phase==="convert"){
          const pid=await updatePids();
          const baseline=memory(pid);
          let peak=baseline;
          function update(){const value=memory(pid);if(value)peak=Math.max(value,peak||0)}
          const timer=setInterval(update,200);
          let response;
          try{response=await p.evaluate(convert,params)}finally{clearInterval(timer)}
          update();
          const {data,ms,fit}=response;
          const filename=path.join(work,out+".wav");
          fs.writeFileSync(filename,Buffer.from(data,"base64"),{mode:0o600});
          append(runtime,{...params,ms,fit,baseline,peak,stat:"rendererRSS",sha256:digest(filename)});
          console.log(phase,out,Math.round(ms)+"ms",peak+" MiB",fit||"")
        }else if(method!=="split"){
          const recorded=rendered.find(row=>row.key===key&&row.method===method);
          if(!recorded)continue;
          if(digest(path.join(work,out+".wav"))!==recorded.sha256)throw Error("Rendu modifié "+out);
          const scores=await p.evaluate(measure,{...params,lang:process.env.BENCH_BROWSER_ASR?params.lang:null});
          append(metrics,{key,method,...scores});
          console.log(phase,out,scores.after.toFixed(3))
        }
      }
    }
    await browser.close()
  }finally{await server.close()}
}
main().catch(error=>{console.error(error);process.exitCode=1});
