/* Only fetch the converter after the browser has failed to draw a real frame.
 * The file stays in this tab, including during conversion and cancellation.
 * Single-thread ffmpeg.wasm runs on static hosts without cross-origin isolation.
 */
(() => {
  "use strict";
  const core="https://cdn.jsdelivr.net/npm/@ffmpeg/core@0.12.10/dist/umd/ffmpeg-core.";
  const digests={
    js:"b266ab5b952555881dd6310663986994a182acb2b7ff25cf10a25f7a37ac2b21",
    wasm:"9f57947a5bd530d8f00c5b3f2cb2a3492faa7e5d823315342d6a8656d0a6b7b7"
  };
  function abort(){return new DOMException("Import annulé.","AbortError")}
  async function verified(data,ext){
    const hash=await crypto.subtle.digest("SHA-256",data);
    return Array.from(new Uint8Array(hash),n=>n.toString(16).padStart(2,"0")).join("")===digests[ext]
  }
  async function asset(ext,signal){
    // Cache only the two pinned converter resources, never media. Check the
    // digest even when reusing local bytes. Storage refusal is non-fatal.
    const url=core+ext;
    let cache;
    try{
      cache=await caches.open("hime-converter-0.12.10");
      const saved=await cache.match(url);
      if(saved){
        const data=await saved.arrayBuffer();
        if(await verified(data,ext))return data;
        await cache.delete(url)
      }
    }catch{}
    signal.throwIfAborted();
    const res=await fetch(url,{credentials:"omit",referrerPolicy:"no-referrer",redirect:"error",signal});
    if(!res.ok)throw Error();
    const data=await res.arrayBuffer();
    if(!await verified(data,ext))throw Error();
    if(cache)try{await cache.put(url,new Response(data))}catch{}
    return data
  }
  function playable(file,signal){
    if(signal?.aborted)throw abort();
    return new Promise((resolve,reject)=>{
      const video=document.createElement("video"),url=URL.createObjectURL(file);
      const timer=setTimeout(()=>complete(false),12000);
      const cancel=()=>complete(false,true);
      function complete(ok,stop=false){
        clearTimeout(timer);
        video.onerror=video.onloadeddata=null;signal?.removeEventListener("abort",cancel);
        video.removeAttribute("src");video.load();URL.revokeObjectURL(url);
        if(stop)reject(abort());else resolve(ok)
      }
      video.muted=true;video.playsInline=true;video.preload="auto";
      video.onerror=()=>complete(false);
      video.onloadeddata=()=>{
        // HEVC files sometimes emit loadeddata for the audio track alone.
        if(!video.videoWidth || !video.videoHeight || video.readyState<2)return complete(false);
        try{
          const canvas=document.createElement("canvas");
          canvas.width=canvas.height=4;
          const c=canvas.getContext("2d",{willReadFrequently:true});
          c.drawImage(video,0,0,4,4);
          // Pure black is a valid intro. Test alpha instead of brightness.
          complete(c.getImageData(0,0,4,4).data.some((v,i)=>i%4===3&&v>0))
        }catch{complete(false)}
      };
      signal?.addEventListener("abort",cancel,{once:true});video.src=url
    })
  }
  function convertWorker(){
    self.onmessage=async({data:{file,wasm}})=>{
      try{
        const mod=await createFFmpegCore({wasmBinary:wasm});
        const fs=mod.FS;
        fs.mkdir("/in");
        // Mount read-only rather than copying the whole input into WASM memory.
        fs.mount(fs.filesystems.WORKERFS,{blobs:[{name:"source",data:file}]},"/in");
        // Keep the original AAC bitstream, especially for music edits.
        mod.ffprobe("-v","error","-protocol_whitelist","file","-select_streams","a:0",
          "-show_entries","stream=codec_name","-of","csv=p=0","-o","audio.txt","/in/source");
        const aac=fs.readFile("audio.txt",{encoding:"utf8"}).trim()==="aac";
        mod.reset();
        let percent=0;
        mod.setProgress(({progress})=>{
          const next=Math.min(99,Math.floor(progress*100));
          if(next>percent){percent=next;postMessage({percent})}
        });
        const status=mod.exec("-v","error","-protocol_whitelist","file","-i","/in/source",
          "-map","0:V:0","-map","0:a:0?","-map_metadata","-1","-c:v","libx264",
          "-preset","ultrafast","-crf","17","-pix_fmt","yuv420p","-vf","pad=ceil(iw/2)*2:ceil(ih/2)*2",
          ...(aac?["-c:a","copy"]:["-c:a","aac","-b:a","256k"]),"out.mp4");
        if(status!==0)throw Error();
        const bytes=fs.readFile("out.mp4");
        postMessage({bytes},[bytes.buffer])
      }catch{postMessage({error:true})}
    }
  }
  async function transcode(file,signal,report){
    if(signal?.aborted)throw abort();
    let script,wasm;
    const loader=new AbortController(),cancel=()=>loader.abort();
    signal?.addEventListener("abort",cancel,{once:true});
    const timeout=setTimeout(cancel,90000);
    try{
      [script,wasm]=await Promise.all([asset("js",loader.signal),asset("wasm",loader.signal)])
    }catch{
      if(signal?.aborted)throw abort();
      throw Error("Convertisseur vidéo indisponible. Réessaie ou télécharge le fichier d’origine.")
    }finally{
      cancel();clearTimeout(timeout);signal?.removeEventListener("abort",cancel)
    }
    if(signal?.aborted)throw abort();
    report("Conversion H.264 sur cet appareil…");
    if(signal?.aborted)throw abort();
    const code=new Blob([script,"\n;(",convertWorker.toString(),")();"],{type:"text/javascript"});
    const url=URL.createObjectURL(code);
    let worker,stop,timer;
    try{
      worker=new Worker(url);
      return await new Promise((resolve,reject)=>{
        const fail=()=>reject(Error("Conversion vidéo impossible sur cet appareil. Utilise Télécharger pour garder l’original."));
        timer=setTimeout(fail,600000);
        stop=()=>reject(abort());
        signal?.addEventListener("abort",stop,{once:true});
        worker.onerror=worker.onmessageerror=fail;
        worker.onmessage=({data})=>{
          if(data.error)fail();
          else if(data.percent)report("Conversion H.264 sur cet appareil · "+data.percent+" %");
          else if(data.bytes?.length)resolve(new File([data.bytes],file.name.replace(/\.[^.]+$/,"")+".mp4",{type:"video/mp4"}));
          else fail()
        };
        worker.postMessage({file,wasm},[wasm])
      })
    }finally{
      if(stop)signal?.removeEventListener("abort",stop);
      clearTimeout(timer);worker?.terminate();URL.revokeObjectURL(url)
    }
  }
  window.himeCompatibleVideo=async(file,signal,onStatus=()=>{})=>{
    if(await playable(file,signal))return file;
    if(signal?.aborted)throw abort();
    if(file.size>256*1024*1024)throw Error("Fichier trop lourd pour la conversion dans le navigateur. Utilise Télécharger pour garder l’original.");
    onStatus("Préparation du convertisseur H.264 · 31 Mo au premier usage…");
    const output=await transcode(file,signal,onStatus);
    if(!await playable(output,signal))throw Error("Ce navigateur ne lit pas le MP4 H.264. Utilise Télécharger pour garder l’original.");
    return output
  }
})();
