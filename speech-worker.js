"use strict";
let recognizer, TensorClass;

const hosted=/^https?:$/.test(self.location?.protocol||""),base=hosted ? new URL("./recognition/",self.location.href).href : null;
let notifyProgress=()=>{};
if(hosted) {
  // Model shards stay below static-host file limits. Expose one streamed ONNX
  // response to the runtime, keeping downloads and recognition on this origin.
  const originalFetch=self.fetch.bind(self),root=base+"models/Xenova/whisper-base/onnx/";
  let manifest;
  self.fetch=async (input,options)=>{
    const url=typeof input==="string" ? input : input.url || String(input);
    if(!url.startsWith(root) || !url.endsWith(".onnx"))return originalFetch(input,options);
    if(!manifest)manifest=originalFetch(root+"parts.json").then(r=>r.json()).catch(e=>{manifest=null;throw e});
    const spec=(await manifest)[url.slice(root.length)];if(!spec)return originalFetch(input,options);
    let next=0,reader;
    return new Response(new ReadableStream({
      async pull(control){
        try {
          while(true){
            if(!reader){
              if(next===spec.count){control.close();return}
              const r=await originalFetch(url+"."+next++,options);if(!r.ok)throw Error("Fichier du modèle indisponible.");
              reader=r.body.getReader()
            }
            const part=await reader.read();
            if(!part.done){control.enqueue(part.value);return}
            reader.releaseLock();reader=null
          }
        }catch(e){control.error(e)}
      },cancel(){return reader?.cancel()}
    }),{headers:{"Content-Length":String(spec.size),"Content-Type":"application/octet-stream"}})
  }
}
// Rank excerpts by sustained, modulated energy. A loud pad, hiss or drum
// click should not drown out a quieter verse. Keep one score per second
// and use subarray views so long recordings do not need another PCM copy.
function languageWindows(samples){
  const rate=16000,span=24;
  if(samples.length<=rate*span)return [samples];
  const n=Math.ceil(samples.length/rate),prefix=new Float64Array(n+1),active=new Float64Array(n+1);
  let previous=0;
  for(let second=0;second<n;second++){
    const end=Math.min(samples.length,(second+1)*rate);
    let sum=0,squares=0,frames=0,voiced=0,run=0;
    for(let start=second*rate;start<end;start+=640){
      const stop=Math.min(end,start+640);
      let energy=0,count=0;
      for(let j=start;j<stop;j+=11){energy+=samples[j]*samples[j];count++}
      const level=Math.sqrt(energy/count);
      sum+=level;squares+=level*level;frames++;
      if(level>.0008){if(++run>=3)voiced+=run===3?3:1}
      else run=0
    }
    const mean=sum/frames;
    let score=0,weight=0;
    if(voiced&&mean>.0001){
      // A varying envelope includes held vowels, attacks and short breaths.
      const variation=Math.sqrt(Math.max(0,squares/frames-mean*mean))/mean;
      const rise=second?Math.max(0,1-previous/mean):0;
      const modulation=Math.min(1,Math.max(0,(variation-.1)*2,rise*.8));
      weight=voiced/25*Math.min(1,mean/.003);
      score=weight*modulation
    }
    prefix[second+1]=prefix[second]+score;active[second+1]=active[second]+weight;
    previous=mean
  }
  function strongest(from,to){
    const length=Math.min(span,to-from);
    if(length<12)return null;
    let best=null;
    for(let start=from;start+length<=to;start++){
      const end=start+length,sound=active[end]-active[start];
      // Prefer a quiet margin around the same verse over steady noise.
      // When nothing varies at all, still choose sound over silence.
      const score=Math.max(.025*sound,prefix[end]-prefix[start]-.06*sound);
      if(!best||score>best.score+1e-6)best={start,end,score}
    }
    return best
  }
  const first=strongest(0,n),clip=w=>samples.subarray(w.start*rate,w.end*rate);
  const windows=[clip(first)];
  if(samples.length>=48*rate){
    // Never let the same chorus vote twice. Ignore a silent or unmodulated
    // tail even if the decoder hesitated on the first excerpt.
    const left=strongest(0,first.start),right=strongest(first.end,n);
    const next=(left?.score||0)>(right?.score||0)?left:right;
    if(next?.score>=3)windows.push(clip(next))
  }
  return windows
}
async function scoreLanguage(clip){
  const config=recognizer.model.generation_config;
  let input,ids,out;
  try{
    input=await recognizer.processor(clip);
    ids=new TensorClass("int64",BigInt64Array.of(BigInt(config.decoder_start_token_id)),[1,1]);
    out=await recognizer.model({input_features:input.input_features,decoder_input_ids:ids});
    const scores=out.logits.data,tokens=Object.entries(config.lang_to_id);
    let best=-Infinity,lang="";
    for(const [key,id] of tokens){
      const value=scores[id];
      if(Number.isFinite(value)&&value>best){best=value;lang=key.slice(2,-2)}
    }
    if(!lang)return null;
    // Compare normalized language scores, not raw logits across windows.
    // Discount a window if a non-language token (e.g. no speech) wins.
    let peak=best,total=0;
    for(let i=0;i<scores.length;i++)if(scores[i]>peak)peak=scores[i];
    for(const [,id] of tokens)if(Number.isFinite(scores[id]))total+=Math.exp(scores[id]-best);
    if(peak>best)total+=Math.exp(peak-best);
    return {lang,confidence:1/total}
  }finally{
    // Decoder caches can be nested and reference the same tensor twice.
    const seen=new Set();
    function release(item){
      if(!item||typeof item!=="object"||ArrayBuffer.isView(item)||seen.has(item))return;
      seen.add(item);
      if(typeof item.dispose==="function"){try{item.dispose()}catch{}}
      else for(const child of Object.values(item))release(child)
    }
    release(out);release(ids);release(input)
  }
}
async function identifyLanguage(samples){
  const [first,alternate]=languageWindows(samples);
  const primary=await scoreLanguage(first);
  if(alternate&&(!primary||primary.confidence<.72)){
    let second;
    try{second=await scoreLanguage(alternate)}catch(error){if(!primary)throw error}
    if(second&&(!primary||second.confidence>=.35&&second.confidence>primary.confidence+.05))return second.lang
  }
  if(!primary)throw Error("Langue indéterminée. Choisis la langue du morceau.");
  return primary.lang
}
let loading=null;
function prepare(){
  if(!loading)loading=(async()=>{
    notifyProgress("Préparation de la reconnaissance des mots…");
    if(!base) throw Error("Ouvre le lanceur du dossier autonome pour reconnaître les paroles.");
    const runtime=await import(base+"transformers.min.js"),{pipeline,env}=runtime;TensorClass=runtime.Tensor;
    env.allowLocalModels=true;env.allowRemoteModels=false;
    if(hosted)env.localModelPath=base+"models/";
    // Several threads only when the page is cross-origin isolated (else the runtime refuses).
    env.backends.onnx.wasm.numThreads=self.crossOriginIsolated ? Math.max(1,Math.min(4,(navigator.hardwareConcurrency||2)-1)) : 1;
    env.backends.onnx.wasm.wasmPaths={mjs:base+"ort-wasm-simd-threaded.jsep.mjs",wasm:base+"ort-wasm-simd-threaded.jsep.wasm"};
    const progress=new Map();let last=0;
    recognizer=await pipeline("automatic-speech-recognition","Xenova/whisper-base",{device:"wasm",dtype:"q8",
      progress_callback:event=>{
        if(event.status!=="progress")return;progress.set(event.file,event.loaded||0);
        if(Date.now()-last<350)return;last=Date.now();
        const mb=[...progress.values()].reduce((a,b)=>a+b,0)/1048576;
        notifyProgress("Chargement de la reconnaissance · "+Math.round(mb)+" Mo")
      }})
  })().catch(error=>{loading=null;recognizer=null;throw error});
  return loading
}
self.onmessage=async({data})=>{
  const {id,samples,language,alignment}=data;
  if(data.warm){prepare().then(()=>self.postMessage({id,type:"ready"}),()=>{});return}
  const status=text=>self.postMessage({id,type:"status",text});
  notifyProgress=status;
  try {
    if(!recognizer)await prepare();
    status("Reconnaissance des mots sur cet appareil…");
    const lang=language && !["auto","other"].includes(language) ? language : await identifyLanguage(samples);
    if(alignment?.sequence){
      const matches=await alignSequence(samples,lang,alignment.lines,status,found=>self.postMessage({id,type:"partial",matches:found}));
      self.postMessage({id,type:"matches",matches,language:lang});return
    }
    if(alignment){
      const matches=await timeSuppliedLyrics(samples,lang,alignment,status);
      self.postMessage({id,type:"matches",matches});return
    }
    const result=await recognizer(samples,{language:lang,return_timestamps:"word",chunk_length_s:30,stride_length_s:5,
      task:"transcribe",do_sample:false,chunk_callback_function:()=>status("Reconnaissance des mots sur cet appareil…")});
    // Music notes and lone symbols are what the model writes over instruments, not sung words.
    const words=(result.chunks||[]).filter(w=>/[\p{L}\p{N}]/u.test(w.text||"") && Number.isFinite(w.timestamp?.[0])).map(w=>[w.text.replace(/[♪♫♬]/g,"").trim(),w.timestamp[0],w.timestamp[1]]);
    self.postMessage({id,type:"words",words,language:lang})
  }catch(error){recognizer=null;loading=null;self.postMessage({id,type:"error",message:String(error.message||error).slice(0,200)})}
};

// Each window conditions the acoustic decoder on the supplied lyric tokens.
// Cross-attention gives their timing even when free transcription chose a homophone.
async function timeSuppliedLyrics(samples,language,alignment,report) {
  const {lines,guide,known}=alignment,done=new Set(known),duration=samples.length/16000;
  const activity=voiceActivity(samples);
  if(!activity.on.some(Boolean))return [];
  const cfg=recognizer.model.generation_config,lang=cfg.lang_to_id["<|"+language+"|>"];
  const prompt=[cfg.decoder_start_token_id,...(lang==null ? [] : [lang]),cfg.task_to_id.transcribe,cfg.no_timestamps_token_id];
  const parts=lines.map(line=>recognizer.tokenizer.encode(" "+line.trim(),{add_special_tokens:false}));
  const matches=[];
  for(let first=0;first<lines.length;){
    if(done.has(first)||!parts[first].length||parts[first].length>160){first++;continue}
    let last=first,tokens=parts[first].length;
    while(last+1<lines.length && guide[last+1].t-guide[first].t<16 && tokens+parts[last+1].length<138){
      last++;tokens+=parts[last].length
    }
    const before=first>0 && guide[first].t-guide[first-1].t<5 && parts[first-1].length+tokens<=165 ? first-1 : first;
    const after=last+1<lines.length && guide[last+1].t-guide[last].t<4 && guide[last+1].t-guide[before].t<20 && parts[last+1].length+tokens<165 ? last+1 : last;
    let start=Math.max(0,guide[before].t-2.7),end=Math.min(duration,start+28.6,(guide[after+1]?.t ?? duration)+1.2);
    if(end<guide[last].t+1)start=Math.max(0,end-28.6);
    if(end-start<.2){first=last+1;continue}
    report("Comparaison du texte avec le chant · "+(last+1)+" sur "+lines.length+" lignes");
    const clip=samples.subarray(Math.floor(start*16000),Math.ceil(end*16000));
    const input=await recognizer.processor(clip);
    const all=[...prompt,...parts.slice(before,after+1).flat(),cfg.eos_token_id];
    const ids=new TensorClass("int64",BigInt64Array.from(all,BigInt),[1,all.length]);
    let output,clock;
    try{
      output=await recognizer.model({input_features:input.input_features,decoder_input_ids:ids});
      const heads=Array.from({length:recognizer.model.config.decoder_layers},(_,l)=>output["cross_attentions."+l]);
      if(heads.some(h=>!h))return matches;
      clock=recognizer.model._extract_token_timestamps({cross_attentions:[heads],sequences:{dims:[1,all.length+1]}},
        cfg.alignment_heads,Math.max(1,Math.min(1500,Math.ceil(clip.length/320))));
      const times=clock.data,logits=output.logits.data,vocab=output.logits.dims[2];
      let pos=prompt.length;
      for(let i=before;i<=after;i++){
        const ids=parts[i],n=ids.length;
        if(i>=first && i<=last && !done.has(i) && n){
          let evidence=0,probability=0;
          for(let k=0;k<n;k++){
            const offset=(pos+k-1)*vocab;let max=-Infinity;
            for(let j=offset;j<offset+vocab;j++)if(logits[j]>max)max=logits[j];
            let sum=0;for(let j=offset;j<offset+vocab;j++)sum+=Math.exp(logits[j]-max);
            const p=Math.exp(logits[offset+ids[k]]-max)/sum;probability+=p;if(p>.025)evidence++
          }
          let firstWord=1;while(firstWord<n && !/^\s/u.test(recognizer.tokenizer.decode([ids[firstWord]])))firstWord++;
          const t=start+times[pos],firstEnd=start+times[pos+firstWord],e=start+times[pos+n];
          const supported=n<3 ? probability/n>.22 : evidence>=Math.ceil(n*.35) && probability/n>.065;
          if(supported && Number.isFinite(t) && e-t>.12 && Math.abs(t-guide[i].t)<10 &&
              hasSound(activity.on,t,Math.min(e,t+1.4))){
            const words=decodeTimedWords(ids,times,pos,start,end);
            matches.push({i,t,firstEnd,e:Math.min(e,end),score:probability/n,words})
          }
        }
        pos+=n
      }
    }finally{
      for(const value of Object.values(output||{}))value?.dispose?.();
      ids.dispose?.();input.input_features.dispose?.();clock?.dispose?.()
    }
    first=last+1
  }
  return matches
}

// A UTF-8 character may straddle decoder tokens. Decode each group together
// so accented, Korean and Japanese words survive byte-level tokenization.
function decodeTimedWords(tokens,clock,pos,start,end){
  const words=[];
  const begins=k=>Math.min(end,start+clock[pos+k]);
  let first=0;
  for(let k=1;k<=tokens.length;k++){
    if(k<tokens.length && !/^\s/u.test(recognizer.tokenizer.decode([tokens[k]])))continue;
    const text=recognizer.tokenizer.decode(tokens.slice(first,k)).trim(),t=begins(first),e=begins(k);
    if(text && Number.isFinite(t) && Number.isFinite(e))words.push({text,t,e:Math.max(t,e)});
    first=k
  }
  return words
}
function hasSound(on,start,end) {
  const a=Math.max(0,Math.floor(start*50)),b=Math.min(on.length,Math.ceil(end*50));
  let hits=0;
  for(let i=a;i<b;i++)if(on[i] && ++hits>=Math.min(5,Math.ceil((b-a)*.4)))return true;
  return false
}

// Sung-voice activity on the isolated vocal, 20 ms frames. Gaps shorter than a breath are
// closed, isolated clicks (drum bleed) are dropped.
function voiceActivity(samples){
  const hop=320,n=Math.floor(samples.length/hop),rms=new Float32Array(n);
  for(let f=0;f<n;f++){let sum=0;for(let j=f*hop,end=j+hop;j<end;j++)sum+=samples[j]*samples[j];rms[f]=Math.sqrt(sum/hop)}
  const sorted=Float32Array.from(rms).sort(),floor=sorted[Math.floor(n*.2)]||0,peak=sorted[Math.floor(n*.97)]||0;
  // Do not classify a long, steady note as its own noise floor. On quieter
  // verses allow sustained low-level attacks below 7% of the chorus level.
  const limit=Math.max(.0008,Math.min(peak*.55,floor+(peak-floor)*.037)),on=new Uint8Array(n);
  // A soft verse can be 30 dB below the chorus. Refine the global threshold
  // only for blocks with a real local noise floor and a well-separated voice.
  for(let a=0;a<n;a+=100){
    const sample=rms.slice(Math.max(0,a-40),Math.min(n,a+140)).sort();
    const low=sample[Math.floor(sample.length*.12)],high=sample[Math.floor(sample.length*.91)];
    const threshold=high>=Math.max(.0012,low*6) ? Math.min(limit,Math.max(.0008,low*3,high*.07)) : limit;
    for(let f=a;f<Math.min(n,a+100);f++)on[f]=rms[f]>threshold?1:0
  }
  const runs=(value,shorter,fill)=>{
    for(let f=0;f<n;){
      if(on[f]!==value){f++;continue}
      let g=f;while(g<n && on[g]===value)g++;
      if(g-f<shorter && (value===1 || (f>0 && g<n)))on.fill(fill,f,g);
      f=g
    }
  };
  runs(1,3,0);runs(0,10,1);runs(1,5,0);
  const db=new Float32Array(n);for(let f=0;f<n;f++)db[f]=20*Math.log10(rms[f]+1e-6);
  return {on,db}
}

// Lyrics supplied by the user are laid on the voice window after window, in order. The decoder
// reads the text conditioned on the audio, cross-attention gives each token its time, and the
// token probabilities tell whether the line is really sung in that window. No free transcription.
async function alignSequence(samples,language,lines,report,partial=()=>{}){
  const fps=50,duration=samples.length/16000,{on,db}=voiceActivity(samples),frames=on.length;
  const at=t=>Math.max(0,Math.min(frames,Math.round(t*fps)));
  const nextActive=t=>{for(let f=at(t);f<frames;f++)if(on[f])return f/fps;return null};
  const share=(a,b)=>{let hit=0,all=0;for(let f=at(a);f<Math.min(frames,Math.max(at(a)+1,at(b)));f++){all++;hit+=on[f]}return all ? hit/all : 0};
  // Limit the scan to the current phrase. A long, continuous passage may
  // span several decoder windows without a single pause.
  const segmentEnd=(t,limit)=>{let f=at(t),last=at(limit);while(f<last && on[f])f++;return f/fps};
  // End the window in the longest breath of its last part so no sung line is cut in half.
  const lastPause=(from,to)=>{
    let best=null,bestLength=0;
    for(let f=at(from);f<at(to);f++){
      if(on[f] || !on[f-1])continue;
      let g=f;while(g<frames && !on[g])g++;
      const length=g-f;
      if(length>=20 && length>=bestLength){best=f/fps+Math.min(.45,length/fps/2);bestLength=length}
      f=g
    }
    return best
  };
  // Phrase attacks: voice after a rest of at least 0.2 s.
  const onsets=[];
  for(let f=1,quiet=on[0] ? 0 : 1;f<frames;f++){
    if(on[f] && !on[f-1] && quiet>=10)onsets.push({t:f/fps,rest:Math.min(quiet,50)/fps});
    quiet=on[f] ? 0 : quiet+1
  }
  const attack=(t,floor)=>{
    // Placed on a rest: the line starts at the next attack.
    if(!on[at(t)] && !on[at(t+.1)]){
      for(const o of onsets)if(o.t>=t && o.t>floor)return o.t<=t+2.5 ? soften(o.t) : null;
      return null
    }
    let best=null,score=-Infinity;
    for(const o of onsets){
      if(o.t<t-1.2 || o.t<=floor)continue;
        if(o.t>t+.35)break;
      const value=o.rest-Math.abs(o.t-t)*.45;
      if(value>score){score=value;best=o.t}
    }
    // Still inside the previous phrase: the line starts after it.
    if(best==null)for(const o of onsets)if(o.t>t && o.t>floor){if(o.t<=t+2 && o.rest>=.3)best=o.t;break}
    return best==null ? null : soften(best)
  };
  // Soft consonants (s, f, h) sit under the activity threshold: include them.
  const soften=t=>{
    let f=at(t),base=Infinity;
    for(let g=Math.max(0,f-30);g<f;g++)base=Math.min(base,db[g]);
    let k=f;while(k>0 && f-k<25 && db[k-1]>base+12)k--;
    return k/fps
  };
  const cfg=recognizer.model.generation_config,lang=cfg.lang_to_id["<|"+language+"|>"];
  const prompt=[cfg.decoder_start_token_id,...(lang==null ? [] : [lang]),cfg.task_to_id.transcribe,cfg.no_timestamps_token_id];
  const parts=lines.map(line=>line.trim() ? recognizer.tokenizer.encode(" "+line.trim(),{add_special_tokens:false}).slice(0,150) : []);
  const matches=[];
  let p=0,ws=0,stall=null,windows=0;
  while(p<lines.length && windows<lines.length*4+20){
    if(!parts[p].length){p++;continue}
    const active=nextActive(ws);
    if(active==null)break;
    ws=Math.max(ws,active-.8);
    let we=Math.min(duration,ws+29.5);
    if(we<duration){const cut=lastPause(ws+9,we-.3);if(cut)we=Math.min(we,cut)}
    let q=p,tokens=0;
    while(q<lines.length && tokens+parts[q].length<=230){tokens+=parts[q].length;q++}
    windows++;
    report("Calage du texte sur le chant · "+Math.min(lines.length,p+1)+" sur "+lines.length+" lignes");
    const timed=await alignWindow(samples,ws,we,prompt,parts,p,q,cfg);
    if(!timed)break;
    let accepted=0;
    const placed=line=>Number.isFinite(line.e) && line.t>=ws && line.e-line.t>=.10 && line.t<we-.08 &&
      line.lastStart<=we+.02 && !(we<duration-.05 && line.lastStart>we-.4 && line.i<lines.length-1) && share(line.t,Math.max(line.t+.25,line.lastStart+.15))>.35;
    const heard=line=>parts[line.i].length<3 ? line.score>.12 : line.score>.1 || (line.score>.03 && line.evidence>=.25);
    for(let k=0;k<timed.length;k++){
      const line=timed[k];
      // Cross-attention occasionally assigns the rest before a phrase to its
      // first token. Recover only with independent decoder evidence AND a
      // sustained attack inside that same token. Recheck all placement rules.
      if(!placed(line) && heard(line) && line.t>=ws && !on[at(line.t)]){
        const onset=nextActive(line.t),bound=Math.min(line.e,line.firstEnd,we);
        if(onset!=null && onset-line.t>=.15 && onset-line.t<=2.5 &&
           onset+.10<bound && share(onset,Math.min(bound,onset+.26))>=.70){
          const from=Math.max(ws,soften(onset)-.02);
          const repaired={...line,t:from,attack:true};
          if(line.lastStart===line.t)repaired.lastStart=from;
          if(placed(repaired)){
            line.t=from;line.lastStart=repaired.lastStart;line.attack=true;
            if(line.words[0])line.words[0].t=from
          }
        }
      }
      if(!placed(line) || line.t<=(matches.at(-1)?.t??-1)+.07)break;
      // A line the decoder barely recognises still sits between two recognised neighbours.
      if(!heard(line)){
        const ahead=timed.slice(k+1,k+3).filter(placed);
        if(!ahead.some(heard))break;
        line.weak=true
      }
      line.e=Math.min(line.e,we,Math.max(line.lastStart+.12,segmentEnd(line.lastStart,Math.min(we,line.e))));
      // Sung vowels drag the attention late: start the line on the voice attack it belongs to.
      // Short call-and-response lines can start less than 600 ms apart.
      // Keep the previous final token and permit a modest overlap only
      // with its predicted release, never with the token's own attack.
      const previous=matches.at(-1);
      const floor=previous ? Math.max(previous.t+.10,previous.lastStart+.04,Math.min(previous.t+.60,previous.e-.25,line.t-.25)) : -1;
      const start=attack(line.t,floor);
      if(start!=null && start>floor && start<line.lastStart && start<line.firstEnd-.035){
        const shift=Math.max(0,start-.02)-line.t;line.t+=shift;line.firstEnd=Math.max(line.firstEnd,line.t+.1);line.attack=true;
        if(line.words[0])line.words[0].t=line.t;
        if(previous && previous.e>line.t){previous.e=line.t;for(const w of previous.words){if(w.e>line.t)w.e=line.t;if(w.t>line.t-.05)w.t=Math.max(previous.t,line.t-.05)}}
      }
      matches.push(line);accepted++
    }
    if(accepted){
      p+=accepted;
      const last=matches.at(-1),next=timed[accepted];
      // Retain a little context when retrying the next line. Do not follow
      // an unbroken activity run to the end of the song or lose a fast line.
      const resume=Math.min(last.e,we-.06,next?.t??we);
      ws=Math.max(ws+.04,last.t+.06,last.lastStart-.08,resume-.22);
      stall=null;partial(matches.slice());continue
    }
    // Nothing usable here: jump to where the decoder placed the line, else move on.
    // Nothing usable: look once where the decoder placed the line, then leave that line to
    // its neighbours (it is interpolated) rather than wander into a later chorus.
    if(!stall || stall.p!==p)stall={p,ws,count:0};
    stall.count++;
    const first=timed[0];
    if(stall.count===1 && first && first.t>ws+1.5 && first.t<we-1)ws=first.t-.8;
    else{p++;ws=stall.ws;stall=null}
  }
  return matches
}

async function alignWindow(samples,ws,we,prompt,parts,p,q,cfg){
  const clip=samples.subarray(Math.floor(ws*16000),Math.ceil(we*16000));
  if(clip.length<3200)return null;
  const input=await recognizer.processor(clip);
  const all=[...prompt,...parts.slice(p,q).flat(),cfg.eos_token_id];
  const ids=new TensorClass("int64",BigInt64Array.from(all,BigInt),[1,all.length]);
  let output,clock;
  try{
    output=await recognizer.model({input_features:input.input_features,decoder_input_ids:ids});
    const heads=Array.from({length:recognizer.model.config.decoder_layers},(_,l)=>output["cross_attentions."+l]);
    if(heads.some(h=>!h))return null;
    clock=recognizer.model._extract_token_timestamps({cross_attentions:[heads],sequences:{dims:[1,all.length+1]}},
      cfg.alignment_heads,Math.max(1,Math.min(1500,Math.ceil(clip.length/320))));
    const times=clock.data,logits=output.logits.data,vocab=output.logits.dims[2],out=[];
    let pos=prompt.length;
    for(let i=p;i<q;i++){
      const tokens=parts[i],n=tokens.length;
      let evidence=0,probability=0;
      for(let k=0;k<n;k++){
        const offset=(pos+k-1)*vocab;let max=-Infinity;
        for(let j=offset;j<offset+vocab;j++)if(logits[j]>max)max=logits[j];
        let sum=0;for(let j=offset;j<offset+vocab;j++)sum+=Math.exp(logits[j]-max);
        const chance=Math.exp(logits[offset+tokens[k]]-max)/sum;probability+=chance;if(chance>.025)evidence++
      }
      let firstWord=1;while(firstWord<n && !/^\s/u.test(recognizer.tokenizer.decode([tokens[firstWord]])))firstWord++;
      const words=decodeTimedWords(tokens,times,pos,ws,we);
      const e=Math.min(we,ws+times[pos+n]);
      out.push({i,t:ws+times[pos],firstEnd:ws+times[pos+firstWord],lastStart:ws+times[pos+n-1],e,score:probability/n,evidence:evidence/n,
        words});
      pos+=n
    }
    return out
  }finally{
    for(const value of Object.values(output||{}))value?.dispose?.();
    ids.dispose?.();input.input_features.dispose?.();clock?.dispose?.()
  }
}
