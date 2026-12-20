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
async function identifyLanguage(samples) {
  const size=Math.min(samples.length,16000*24),cell=16000;
  let best=0,bestScore=-1,running=0;const energy=[];
  for(let i=0;i<samples.length;i+=cell){
    let sum=0;for(let j=i;j<Math.min(i+cell,samples.length);j+=16)sum+=Math.min(.035,Math.abs(samples[j]));
    energy.push(sum);running+=sum;if(energy.length>24)running-=energy[energy.length-25];
    if((i+cell>=size) && running>bestScore){bestScore=running;best=Math.min(samples.length-size,Math.max(0,i+cell-size))}
  }
  const input=await recognizer.processor(samples.subarray(best,best+size));
  const config=recognizer.model.generation_config;
  const ids=new TensorClass("int64",BigInt64Array.of(BigInt(config.decoder_start_token_id)),[1,1]);
  const out=await recognizer.model({input_features:input.input_features,decoder_input_ids:ids});
  const scores=out.logits.data, tokens=Object.entries(config.lang_to_id);
  const detected=tokens.reduce((best,p)=>scores[p[1]]>scores[best[1]] ? p : best)[0].slice(2,-2);
  for(const tensor of Object.values(out))tensor?.dispose?.();
  ids.dispose?.();input.input_features.dispose?.();return detected
}
self.onmessage=async({data})=>{
  const {id,samples,language,alignment}=data;
  const status=text=>self.postMessage({id,type:"status",text});
  notifyProgress=status;
  try {
    if(!recognizer){
      status("Préparation de la reconnaissance des mots…");
      if(!base) throw Error("Ouvre le lanceur du dossier autonome pour reconnaître les paroles.");
      const runtime=await import(base+"transformers.min.js"),{pipeline,env}=runtime;TensorClass=runtime.Tensor;
      env.allowLocalModels=true;env.allowRemoteModels=false;
      if(hosted)env.localModelPath=base+"models/";
      env.backends.onnx.wasm.numThreads=1;env.backends.onnx.wasm.wasmPaths={mjs:base+"ort-wasm-simd-threaded.jsep.mjs",wasm:base+"ort-wasm-simd-threaded.jsep.wasm"};
      const progress=new Map();let last=0;
      recognizer=await pipeline("automatic-speech-recognition","Xenova/whisper-base",{device:"wasm",dtype:"q8",
        progress_callback:event=>{
          if(event.status!=="progress")return;progress.set(event.file,event.loaded||0);
          if(Date.now()-last<350)return;last=Date.now();
          const mb=[...progress.values()].reduce((a,b)=>a+b,0)/1048576;
          notifyProgress("Chargement de la reconnaissance · "+Math.round(mb)+" Mo")
        }})
    }
    status("Reconnaissance des mots sur cet appareil…");
    const lang=language && !["auto","other"].includes(language) ? language : await identifyLanguage(samples);
    if(alignment){
      const matches=await timeSuppliedLyrics(samples,lang,alignment,status);
      self.postMessage({id,type:"matches",matches});return
    }
    const result=await recognizer(samples,{language:lang,return_timestamps:"word",chunk_length_s:30,stride_length_s:5,
      task:"transcribe",do_sample:false,chunk_callback_function:()=>status("Reconnaissance des mots sur cet appareil…")});
    const words=(result.chunks||[]).filter(w=>w.text?.trim() && Number.isFinite(w.timestamp?.[0])).map(w=>[w.text.trim(),w.timestamp[0],w.timestamp[1]]);
    self.postMessage({id,type:"words",words,language:lang})
  }catch(error){recognizer=null;self.postMessage({id,type:"error",message:String(error.message||error).slice(0,200)})}
};

// Each window conditions the acoustic decoder on the supplied lyric tokens.
// Cross-attention gives their timing even when free transcription chose a homophone.
async function timeSuppliedLyrics(samples,language,alignment,report) {
  const {lines,guide,known}=alignment,done=new Set(known),duration=samples.length/16000;
  const cfg=recognizer.model.generation_config,lang=cfg.lang_to_id["<|"+language+"|>"];
  const prompt=[cfg.decoder_start_token_id,lang,cfg.task_to_id.transcribe,cfg.no_timestamps_token_id];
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
          if(supported && Number.isFinite(t) && e-t>.12 && Math.abs(t-guide[i].t)<10){
            // Word timing for the karaoke highlight: a token that starts with a space opens a new word.
            const words=[];
            for(let k=0;k<n;k++){
              const piece=recognizer.tokenizer.decode([ids[k]]),at=start+times[pos+k];
              if(!words.length || /^\s/u.test(piece))words.push({text:piece.trim(),t:at});
              else words.at(-1).text+=piece
            }
            for(let k=0;k<words.length;k++)words[k].e=k+1<words.length ? words[k+1].t : e;
            matches.push({i,t,firstEnd,e,score:probability/n,words:words.filter(w=>Number.isFinite(w.t) && w.text)})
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
