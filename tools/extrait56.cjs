"use strict";
// CHROMIUM=/usr/bin/chromium node tools/extrait56.cjs
// Browser regression for an import and a click during listening. The normal
// run simulates only catalogue rows and the output of the speech decoder.
// For a real decoder run, HIME_SUNG_FIXTURES points to an external directory
// with joco68.wav and search-<sorted URLSearchParams>.json LRCLIB responses.
// All media stay local in both modes.
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,"..")),host="https://studio.test";
const fixture=process.env.HIME_SUNG_FIXTURES;
const mismatch="Justin Bieber - Maria (Lyrics)";
const words="Lumière tranquille sous le ciel immense\nUne pluie fine traverse la montagne\nJe longe les falaises au soleil";
const other="Des feuilles brunes recouvrent le chemin\nJe vois passer un bateau jaune\nLes nuages descendent sur la ville";
const speech=text=>text.split("\n").flatMap((line,i)=>line.split(" ").map((word,k)=>[word,1+i*4+k*.4,1.3+i*4+k*.4]));
function record(id,performer,duration,text){
  return {id,duration,artistName:performer,trackName:"Maria",albumName:"Believe",
    syncedLyrics:"[00:02.30]Ouverture\n"+text.split("\n").map((line,i)=>"[00:"+(49+i*4)+".00]"+line).join("\n")+
      "\n[01:58.30]Loin du passage\n[04:03.95]Après le générique"}
}
async function run(browser,mode){
  const paths=[],errors=[],page=await browser.newPage({serviceWorkers:"block",reducedMotion:"reduce"});
  page.on("pageerror",error=>errors.push(String(error)));
  const goodName=mode==="real"?"Jonathan Coulton - Code Monkey (Lyrics)":mismatch;
  const catalogue=mode==="late"?words:other;
  const rows=[record(1,"Justin Bieber",4,catalogue),record(2,"Justin Bieber",248,catalogue)];
  try{
    await page.route("**/*",route=>{
      const r=route.request(),url=new URL(r.url());
      if(r.method()==="GET" && !r.postData()){
        if(url.origin===host){
          const file=path.resolve(root,"."+decodeURIComponent(url.pathname));
          if(file.startsWith(root+path.sep)&&fs.existsSync(file)&&fs.statSync(file).isFile())return route.fulfill({path:file})
        }
        if(url.origin==="https://lrclib.net" && url.pathname==="/api/search" &&
            [...url.searchParams].every(([key,value])=>["track_name","artist_name","q"].includes(key)&&
              ["Maria","Justin Bieber","Justin Bieber Maria","Jonathan Coulton","Code Monkey","Jonathan Coulton Code Monkey"].includes(value))){
          const q=url.searchParams;q.sort();paths.push(q.toString());
          const response={headers:{"access-control-allow-origin":"*","access-control-allow-headers":"*"}};
          if(fixture){
            const file=path.join(fixture,"search-"+q.toString()+".json");
            if(fs.existsSync(file))return route.fulfill({...response,path:file,contentType:"application/json"})
          }else{
            const data=mode==="artist"&&q.get("q")==="Maria"?[record(3,"Lueur",248,words)]:rows;
            return route.fulfill({...response,json:data})
          }
        }
      }
      errors.push(r.method()+" "+url.href);return route.abort()
    });
    await page.goto(host+"/index.html",{waitUntil:"domcontentloaded"});
    await page.evaluate(()=>studioReady);
    await page.click("#startProject");
    await page.click('[data-panel="lyrics"]');
    if(fixture){
      await page.setInputFiles("#audioFiles",{name:goodName+".wav",mimeType:"audio/wav",buffer:fs.readFileSync(path.join(fixture,"joco68.wav"))});
    }else{
      await page.evaluate(async({name,spoken})=>{
        const signal=new Float32Array(68*16000);
        for(let i=0;i<signal.length;i++)signal[i]=.1*Math.sin(i/17);
        window.calls=0;
        recognizeWords=async(_pcm,_lang,_status,abort)=>{
          const index=window.calls++;
          if(!index)await new Promise(resolve=>window.release=resolve);
          if(abort.aborted)throw new DOMException("Abandon","AbortError");
          return index===1?spoken:[]
        };
        await importBatch([new File([sampleWav(signal,16000)],name+".wav",{type:"audio/wav"})],"audio")
      },{name:goodName,spoken:speech(words)})
    }
    await page.waitForFunction(useReal=>useReal?!!activeSync?.lookup:!!window.release,!!fixture,{timeout:25000});
    if(mode!=="real" && mode!=="artist"){
      await page.evaluate(()=>window.job=activeSync.id);
      await page.click("#findLyrics");
      assert.ok(await page.evaluate(()=>activeSync?.id===window.job && activeSync.requested && !himeDetection.has(selected())));
    }
    if(!fixture)await page.evaluate(()=>window.release());
    await page.waitForFunction(()=>!activeSync && !syncQueue.size && !himeDetection.has(selected()),null,{timeout:fixture?390000:30000});
    const result=await page.evaluate(()=>{
      const tr=selected();
      return {title:tr.title,artist:tr.artist,kind:tr.cueKind,lines:tr.cues.length,clock:tr.cues.map(c=>c.t),
        id:tr.lyricsSource?.id,verified:tr.lyricsSource?.verified,calls:window.calls,
        offered:!!himeOffers.get(tr),visible:!$("himeOfferBox").hidden,disabled:$("findLyrics").disabled,
        manual:tr.cueMode==="manual"}
    });
    assert.deepEqual(errors,[]);
    assert.ok(paths.length && new Set(paths).size===paths.length,"duplicate request");
    assert.ok(!result.offered && !result.visible && !result.disabled && !result.manual);
    assert.ok(result.lines>0 && result.clock.every((v,i)=>v>=0 && v<68 && (!i||v>=result.clock[i-1])));
    if(mode==="reject"){
      assert.equal(result.kind,"transcribed");
      assert.equal(result.artist,"");
      assert.equal(result.id,undefined);
      if(!fixture)assert.equal(result.calls,3);
    }else{
      assert.equal(result.kind,"online");
      assert.ok(result.verified>=10);
      assert.equal(result.title,fixture?"Code Monkey":"Maria");
      assert.equal(result.artist,fixture?"Jonathan Coulton":mode==="artist"?"Lueur":"Justin Bieber");
      if(!fixture){
        assert.equal(result.id,mode==="artist"?3:2);
        assert.equal(result.calls,mode==="artist"?3:2);
        assert.deepEqual(result.clock.map(t=>Math.round(t)),[25,29,33])
        if(mode==="late"){
          await page.click("#findLyrics");
          await page.waitForFunction(()=>!himeDetection.has(selected()));
          assert.deepEqual(await page.evaluate(()=>[window.calls,$("himeOfferBox").hidden,
            selected().cues.map(c=>c.t)]),[2,true,result.clock])
        }
      }
    }
    console.log("OK",mode,result.kind,result.lines,"lignes",result.verified||0,"mots confirmés",paths.length,"requêtes de métadonnées");
  }finally{await page.close()}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||undefined});
  try{for(const scenario of fixture?["real","reject"]:["late","artist","reject"])await run(browser,scenario)}
  finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
