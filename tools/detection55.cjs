"use strict";
// CHROMIUM=/usr/bin/chromium node tools/detection55.cjs
// Optional HIME_SAMPLE: French fixture from the narration smoke test, WAV
// with "La lumière entre dans la pièce. La musique commence. Le rideau se lève."
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,"..")),host="https://studio.test";
const other={id:41,trackName:"Maria",artistName:"Justin Bieber",duration:248,
  plainLyrics:Array.from({length:78},(_,i)=>"Distant oceans on the shore "+i).join("\n")};
const song={id:42,trackName:"Maria",artistName:"Lueur",duration:68,
  syncedLyrics:"[00:00.78]La lumière entre dans la pièce.\n[00:04.25]La musique commence.\n[00:06.52]Le rideau se lève.\n[00:07.62]"};
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  const context=await browser.newContext({viewport:{width:1440,height:840},reducedMotion:"reduce",serviceWorkers:"block"});
  const errors=[],queries=[];
  let fixtures=[other,song];
  try{
    await context.route("**/*",route=>{
      const r=route.request(),url=new URL(r.url());
      if(url.origin===host && r.method()==="GET"){
        const disk=path.resolve(root,"."+decodeURIComponent(url.pathname));
        if(disk.startsWith(root+path.sep)&&fs.existsSync(disk)&&fs.statSync(disk).isFile())return route.fulfill({path:disk})
      }
      if(url.origin==="https://lrclib.net"&&url.pathname==="/api/search"&&r.method()==="GET"&&!r.postData()){
        queries.push(url.search);
        return route.fulfill({json:fixtures,headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"}})
      }
      errors.push(r.method()+" "+url.href);return route.abort()
    });
    const page=await context.newPage();
    page.on("pageerror",err=>errors.push(err.message));
    page.setDefaultTimeout(15000);
    await page.goto(host+"/index.html?essai=chant");
    await page.evaluate(()=>studioReady);
    await page.click('[data-panel="lyrics"]');
    await page.click("#lyricsWords");
    await page.evaluate(async data=>{
      cancelSync();
      const tr=selected();
      const speech=new Float32Array(68*16000);
      if(data){
        const audio=await decodeBlob(new Blob([Uint8Array.from(atob(data),c=>c.charCodeAt(0))]),16000);
        speech.set(audio.getChannelData(0).subarray(0,speech.length))
      }
      const wav=new File([sampleWav(speech,16000)],"Maria.wav",{type:"audio/wav"});
      files.set(tr.fileId,wav);
      if(!data)songSamples.set(wav,{lang:"fr",words:"La lumière entre dans la pièce La musique commence Le rideau se lève".split(" ").map((w,i)=>[w,.78+i*.49,1+i*.49])});
      Object.assign(tr,{title:"Maria",fileName:wav.name,artist:"",duration:68,lyrics:"",cues:[],wordCues:null,lang:"fr",cueKind:"empty",cueMode:"auto"});
      Object.assign(project.settings,{lyricsOn:false,lyricMotion:"negativeXL",playbackSpeed:1.25});
      rebuildTimeline(false);updateUI()
    },process.env.HIME_SAMPLE?fs.readFileSync(process.env.HIME_SAMPLE,"base64"):null);
    const tap=async()=>{
      await page.click("#findLyrics");
      await page.waitForFunction(()=>!himeDetection.has(selected()),null,{timeout:160000});
      await page.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))))
    };
    await tap();
    const status=await page.evaluate(()=>[selected().artist,selected().cues.length,selected().lyricsSource?.verified,$("lyricsOn").checked,position,$("himeDetectionStatus").textContent]);
    console.log("Identification",status);
    assert.ok(status[0]==="Lueur"&&status[1]===3&&status[2]>=6&&status[3]&&status[4]>.78&&status[4]<2);
    await page.waitForFunction(()=>!activeSync&&!syncQueue.size);
    assert.deepEqual(await page.evaluate(()=>selected().cues.map(c=>c.t)),[.78,4.25,6.52]);
    // With equally plausible lyrics on two recordings, never replace typed
    // text automatically. Changing the version must redraw only the preview.
    fixtures=[{...song,id:4,artistName:"Bleu",syncedLyrics:"[00:09.10]Eaux profondes\n[00:10.20]Feu"},
      {...song,id:5,artistName:"Bois",syncedLyrics:"[00:12.50]Forêt blanche\n[00:13.80]Météore"}];
    await page.evaluate(()=>{
      lyricResults.clear();const tr=selected();tr.artist="";tr.lyrics="Initial";
      tr.cues=[{t:0,e:4,text:"Initial"}];tr.cueKind=tr.cueMode="manual";delete tr.lyricsSource;
      project.settings.lyricsOn=false;seekTo(0);updateUI()
    });
    await tap();
    await page.selectOption("#himeOfferList","1");
    await page.locator("#trialActions").waitFor();
    assert.deepEqual(await page.evaluate(()=>{
      drawPreview();
      const tr=selected(),c=$("previewCanvas"),copy=document.createElement("canvas");
      copy.width=c.width;copy.height=c.height;
      const ctx=copy.getContext("2d",{alpha:false});
      const data=()=>ctx.getImageData(0,0,c.width,c.height).data;
      ctx.drawImage(c,0,0);const seen=data();
      renderFrame(copy,position,lineup,project.settings);
      const old=data(),seq=lyricTrial(lineup,position);
      renderFrame(copy,position,seq,{...project.settings,lyricsOn:true});
      const expected=data();
      let changed=0,miss=0;
      for(let j=0;j<seen.length;j+=4){
        if(Math.abs(old[j]-expected[j])>25){changed++;if(Math.abs(seen[j]-expected[j])>5)miss++}
      }
      return [tr.lyrics,project.settings.lyricsOn,position>12.5&&position<13.8,changed>100,miss===0]
    }),["Initial",false,true,true,true]);
    await page.click("#trialCancel");
    assert.equal(await page.evaluate(()=>position),0);
    await page.click("#himeAudition");
    await page.click("#trialCommit");
    assert.deepEqual(await page.evaluate(()=>[selected().lyrics,selected().artist,project.settings.lyricsOn]),["Forêt blanche\nMétéore","Bois",true]);
    await page.click("#himeUndoLookup");
    assert.equal(await page.evaluate(()=>selected().lyrics),"Initial");
    console.log("Comparaison, pixels de l’aperçu, retour, application et annulation OK");
    fixtures=[other];
    await page.evaluate(()=>{lyricResults.clear();selected().artist="Justin Bieber";updateUI()});
    await tap();
    assert.equal(await page.evaluate(()=>selected().lyrics),"Initial");
    assert.equal(await page.isVisible("#himeApplyText"),false);
    // A previous bad match is not a trusted performer for the next search.
    // The sample is 68 s of a 248 s recording, beginning at second 45.
    fixtures=[other,{...song,duration:248,syncedLyrics:"[00:04.25]Ouverture\n[00:45.78]La lumière entre dans la pièce.\n[00:49.25]La musique commence.\n[00:51.52]Le rideau se lève.\n[00:52.62]\n[03:04.00]Très loin"}];
    await page.evaluate(()=>{
      lyricResults.clear();const tr=selected();
      Object.assign(tr,{lyrics:"Ancien résultat",cues:[{t:0,text:"Ancien résultat"}],cueKind:"estimated",cueMode:"auto",
        lyricsSource:{name:"Justin Bieber – Maria",site:"LRCLIB",trusted:false,synced:false}});
      const blob=files.get(tr.fileId);
      const times=[.78,.94,1.28,1.58,1.72,1.82,4.25,4.54,4.78,6.52,6.6,6.92,7.1];
      songSamples.set(blob,{lang:"fr",words:"La lumière entre dans la pièce La musique commence Le rideau se lève".split(" ").map((word,i)=>[word,times[i],times[i]+.13])});
      seekTo(0);updateUI()
    });
    await tap();
    await page.waitForFunction(()=>!activeSync&&!syncQueue.size);
    const cut=await page.evaluate(()=>[selected().artist,selected().cues.map(c=>[c.text,+c.t.toFixed(2)]),selected().lyricsSource?.keepTiming]);
    assert.deepEqual(cut,["Lueur",[["La lumière entre dans la pièce.",.78],["La musique commence.",4.25],["Le rideau se lève.",6.52]],true]);
    console.log("Extrait identifié automatiquement, trois lignes et décalage de 45 s vérifiés");
    // A real file import runs the same check in the background. No UI
    // action between import and the first usable synchronized caption.
    const automatic=await page.evaluate(async()=>{
      const prev=selected(),file=files.get(prev.fileId);
      songSamples.get(file).lang="auto";
      await importBatch([file],"audio");
      return project.tracks.at(-1).id
    });
    await page.waitForFunction(id=>!activeSync && !syncQueue.size && project.tracks.find(tr=>tr.id===id)?.lyrics,automatic);
    assert.deepEqual(await page.evaluate(()=>{const t=project.tracks.at(-1);return [t.artist,t.cues.length,t.lyricsSource?.verified]}),["Lueur",3,13]);
    console.log("Import automatique avec deux homonymes, sans clic de recherche OK");
    assert.ok(queries.length && queries.every(q=>!q.includes("Initial")));
    assert.deepEqual(errors,[]);
    console.log("Maria 1:08 contre 4:08, aucune substitution ni fuite audio",queries.length,"requêtes de métadonnées")
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
