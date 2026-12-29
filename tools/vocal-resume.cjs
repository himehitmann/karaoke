/* Integration against the optional voice server with local models and WORLD.
   Use native synthesis so request counts independently verify cache hits. */
"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {execFileSync}=require("node:child_process");
const out=process.env.HIME_OUTPUT||"/tmp/hime-resume";
const origin="http://127.0.0.1:"+(process.env.HIME_PORT||48192);
fs.mkdirSync(out,{recursive:true});
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium"});
  const ctx=await browser.newContext({viewport:{width:1366,height:840},reducedMotion:"reduce",serviceWorkers:"block"});
  const p=await ctx.newPage(),errors=[],remote=[],runs=[];
  const ui=k=>p.locator('[data-n="'+k+'"]'),click=k=>ui(k).click(),message=()=>ui("notice").innerText();
  const capture=name=>p.screenshot({path:path.join(out,name+".png")});
  const ready=async(fails=false)=>{
    await ui("busy").waitFor({state:"hidden",timeout:180000});
    const text=await message();
    assert.equal(await ui("notice").evaluate(n=>n.classList.contains("talk-error")),fails,text);
    return text;
  };
  const save=async name=>{
    const [download]=await Promise.all([p.waitForEvent("download"),click("download")]);
    const file=path.join(out,name+".wav");
    await download.saveAs(file);
    return fs.readFileSync(file);
  };
  const open=async()=>{
    await p.locator("#mediaLibrary #narrationDock > section#narrationDialog #talkScript").waitFor({state:"visible"});
    assert.equal(await p.locator("dialog[open]").count(),0);
    await p.locator("#talkScript").focus();
    await p.waitForFunction(()=>!document.querySelector('[data-n="useNative"]').hidden);
    assert.equal(await ui("native").isChecked(),true);
  };
  const restore=async()=>{
    await p.reload();await p.evaluate(()=>studioReady);
    await p.locator("[data-open-project]").first().click();await open();
  };
  let count=0,suspend=2,release,started;
  const blocked=new Promise(done=>{started=done});
  const resume=new Promise(done=>{release=done});
  ctx.on("request",r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==origin)remote.push(r.url().slice(0,100))});
  p.on("pageerror",e=>errors.push(e.message));
  p.setDefaultTimeout(40000);
  await ctx.route("**/voice-api/speak",async r=>{
    if(++count===suspend){started();await resume;await r.abort().catch(()=>{});return}
    await r.continue();
  });
  const render=async (name,sent,button="speak")=>{
    const before=count,time=Date.now();
    await click(button);const text=await ready();
    const row={name,ms:Date.now()-time,calls:count-before,text};runs.push(row);console.log(row);
    assert.equal(row.calls,sent,name);
  };
  const first="La lumière entre dans la pièce.",second="La musique commence.",third="Le rideau se lève.";
  const text=[first,second,third].join("\n");
  const cached=()=>p.evaluate(()=>HimeSpeechCache.count(currentProjectStore.db));
  try{
    await p.goto(origin);await p.evaluate(()=>studioReady);await p.click("#startProject");await open();
    await ui("text").fill(text);await click("speak");
    await Promise.race([blocked,ui("busy").waitFor({state:"hidden",timeout:90000}).then(()=>{throw Error("Deuxième requête attendue")})]);
    assert.equal(await cached(),1);
    // Tear down the whole page while its second synthesis is waiting.
    await restore();release();suspend=-1;
    assert.equal(await ui("text").inputValue(),text);assert.equal(await cached(),1);
    await render("Reprise après interruption",2);const resumed=await save("reprise");
    await restore();await render("Réouverture complète",0);
    assert.ok(resumed.equals(await save("identique")),"Le WAV reconstitué doit être identique");
    await render("Premier passage",0,"preview");
    await ui("text").evaluate((n,word)=>{n.focus();n.setSelectionRange(n.value.indexOf(word),n.value.indexOf(word)+word.length)},second);
    await render("Sélection seule",0,"preview");const excerpt=await save("selection");
    assert.ok(excerpt.length<resumed.length);
    await ui("text").fill(text.replace(second,"Le soleil revient."));
    await render("Une phrase modifiée",1);assert.equal(await cached(),4);
    await ui("gain").locator("xpath=ancestor::details").locator("summary").click();
    await ui("gain").fill("65");await ui("pause").fill("450");
    await render("Volume et pauses",0);
    await ui("gain").fill("100");await ui("pause").fill("150");
    await ui("gain").locator("xpath=ancestor::details").locator("summary").click();
    await ui("resume").locator("xpath=ancestor::details").locator("summary").click();
    await ui("resume").uncheck();await ready();assert.equal(await cached(),0);
    await ui("text").fill(first);await render("Reprise désactivée",1);
    assert.equal(await cached(),0);
    await ui("resume").check();
    await ui("resume").locator("xpath=ancestor::details").locator("summary").click();
    await ui("text").fill("");
    const srt="1\n00:00:00,400 --> 00:00:03,400\n"+first+"\n\n2\n00:00:04,000 --> 00:00:08,800\n"+second+" "+third+"\n";
    fs.writeFileSync(path.join(out,"doublage.srt"),srt);
    await ui("document").setInputFiles(path.join(out,"doublage.srt"));await ready();
    assert.ok(await ui("timed").isVisible());
    await render("Doublage sur deux repères",3);
    const wav=await save("doublage");
    const audible=(s,e)=>wav.subarray(44+Math.round(s*24000)*2,44+Math.round(e*24000)*2).some(Boolean);
    assert.equal(wav.length,44+Math.round(8.8*48000));
    assert.ok(!audible(0,.4)&&audible(.4,3.4)&&!audible(3.4,4)&&audible(4,8.8));
    const video=path.join(out,"source.mp4"),dub=path.join(out,"doublage.mp4");
    execFileSync("ffmpeg",["-nostdin","-y","-v","error","-f","lavfi","-i","testsrc2=s=320x180:r=24:d=10",
      "-f","lavfi","-i","sine=frequency=330:sample_rate=48000:duration=10","-c:v","libx264","-preset","ultrafast",
      "-threads","1","-pix_fmt","yuv420p","-c:a","aac","-b:a","96k","-movflags","+faststart",video]);
    const [download]=await Promise.all([p.waitForEvent("download"),ui("dubFile").setInputFiles(video)]);
    await ready();await download.saveAs(dub);
    const packets=file=>execFileSync("ffmpeg",["-v","error","-i",file,"-map","0:v:0","-c","copy","-f","hash","-"]);
    assert.ok(packets(video).equals(packets(dub)));
    const track=execFileSync("ffmpeg",["-v","error","-i",dub,"-map","0:a:0","-ac","1","-ar","24000","-f","s16le","-"]);
    const audibleDub=(s,e)=>track.subarray(Math.round(s*24000)*2,Math.round(e*24000)*2).some(Boolean);
    assert.ok(track.length>=480000&&!audibleDub(0,.3)&&audibleDub(.4,3.4)&&!audibleDub(3.55,3.9)&&audibleDub(4,8.8)&&!audibleDub(9,9.95));
    console.log("Doublage MP4 · vidéo identique, voix, silences et fin à 10 s");
    await click("insert");await ready();
    assert.deepEqual(await p.evaluate(()=>selected().cues.map(c=>[c.t,c.e,c.text])),[[.4,3.4,first],[4,8.8,second+" "+third]]);
    await ui("text").fill("");await p.locator('[data-tab="stems"]').click();
    await click("fromTrack");assert.ok(await ui("text").isVisible());assert.match(await ui("text").inputValue(),/08,800/);
    await render("Depuis les paroles du morceau",0);
    await ui("text").evaluate((n,word)=>{n.focus();const i=n.value.indexOf(word)+3;n.setSelectionRange(i,i)},third);
    await render("Réplique au curseur",0,"preview");
    const line=await save("replique");
    assert.ok(line.subarray(44).equals(wav.subarray(44+4*48000)),"La réplique entière doit être identique à sa fenêtre dans le doublage");
    await ui("text").fill(srt.replace("03,400","00,450"));
    await click("speak");assert.match(await ready(true),/Réplique 1/);
    await ui("text").fill("WEBVTT\n\n00:00.500 --> 00:03.500\n"+third);
    await render("WebVTT",0);
    await ui("dialogue").check();
    await ui("text").fill("WEBVTT\n\n00:00.500 --> 00:03.500\nA:\n\n00:04.000 --> 00:08.500\nB: Good morning.");
    await click("speak");assert.match(await ready(true),/Réplique 1/);
    await ui("dialogue").uncheck();
    await ui("text").fill(text);await render("Retour en lecture libre",0);
    await ui("advanced").locator("summary").click();
    await ui("effect").selectOption("score");
    assert.ok(await ui("process").isDisabled());
    await ui("scoreFile").setInputFiles({name:"faux.mid",mimeType:"audio/midi",buffer:Buffer.from("incorrect")});
    await ready(true);assert.ok(await ui("process").isDisabled());
    await click("demoMidi");await ready();assert.match(await ui("midiInfo").textContent(),/12 notes/);
    await capture("midi");
    await render("Durée de la partition",0,"process");
    const duration=async()=>{await p.waitForFunction(()=>document.querySelector('[data-n="audio"]').readyState>=1);return ui("audio").evaluate(a=>a.duration)};
    assert.ok(Math.abs((await duration())-6.15)<.01);
    await save("midi");await click("insert");await ready();
    assert.equal(await p.evaluate(()=>selected().cues?.length||0),0);
    await ui("choice").selectOption("1");await ui("effect").selectOption("score_timing");
    const source=await duration();
    await render("Durée de la voix",0,"process");
    assert.ok(Math.abs((await duration())-source)<.01);
    await save("midi-rythme");await click("insert");await ready();
    assert.equal(await p.evaluate(()=>selected().cues.length),3);
    await p.setViewportSize({width:320,height:740});await p.evaluate(()=>showVoiceDock());await ui("choice").selectOption("2");await ui("effect").selectOption("score");
    await capture("telephone");assert.ok(await p.locator("#narrationDialog").evaluate(d=>d.scrollWidth<=d.clientWidth+1));
    if(process.env.HIME_BOOK){
      await p.setViewportSize({width:1366,height:840});
      const repeats=Math.ceil(7200/source);
      const book=(text+"\n").repeat(repeats);
      console.log("Import de",book.length,"caractères");
      await ui("text").fill(book);
      assert.equal(await ui("text").inputValue(),book);
      await ui("text").fill("");
      await ui("document").setInputFiles({name:"livre.txt",mimeType:"text/plain",buffer:Buffer.from(book)});
      await ready();console.log("Texte importé");
      await render("Assemblage long · "+repeats+" répétitions",0);
      assert.ok(await duration()>=7200);
      const measured=await duration();await restore();
      await render("Reprise longue",0);
      assert.equal(await duration(),measured);
      console.log("Durée réelle avant et après rechargement",measured);
    }
    assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
    fs.writeFileSync(path.join(out,"parcours.json"),JSON.stringify(runs,null,2));
    console.log("OK · aucun appel externe, aucune erreur JS");
  }catch(error){console.error(error.message.slice(0,200));await capture("erreur").catch(()=>{});console.error((await message().catch(()=>"")).slice(0,140),errors,remote);throw error}
  finally{release();await browser.close()}
})().catch(e=>{console.error(String(e.stack).slice(0,1300));process.exitCode=1});
