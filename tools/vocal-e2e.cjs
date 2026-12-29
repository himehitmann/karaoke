/* Requires a running tools/vocal_server.py --install, Chromium, Playwright and
   the optional dependencies. No microphone or personal recordings are used. */
"use strict";
const {chromium}=require("playwright"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{execFileSync}=require("node:child_process");
const out=process.env.HIME_OUTPUT||"/tmp/hime-voice-e2e";
fs.mkdirSync(out,{recursive:true});
const origin="http://127.0.0.1:"+(process.env.HIME_PORT||48192);
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||"/usr/bin/chromium",
    args:["--use-fake-device-for-media-stream","--use-fake-ui-for-media-stream"]});
  try {
    const p=await browser.newPage({viewport:{width:1366,height:840},reducedMotion:"reduce"});
    const errors=[],remote=[];
    p.on("pageerror",e=>errors.push(e.message));
    p.on("request",r=>{if(/^https?:/.test(r.url())&&new URL(r.url()).origin!==origin)remote.push(r.url().slice(0,100))});
    p.setDefaultTimeout(20000);
    const node=n=>p.locator('[data-n="'+n+'"]'),click=n=>node(n).click(),tab=n=>p.locator('[data-tab="'+n+'"]').click();
    const message=()=>node("notice").innerText();
    const capture=name=>p.screenshot({path:path.join(out,name+".png")});
    const ready=async()=>{
      await node("busy").waitFor({state:"hidden",timeout:240000});
      const text=await message();
      console.log(text);
      assert.equal(await node("notice").evaluate(n=>n.classList.contains("talk-error")),false,text);
    };
    const download=async(id,file)=>{
      const [d]=await Promise.all([p.waitForEvent("download"),click(id)]);
      const dest=path.join(out,file);
      await d.saveAs(dest);
      assert.ok(fs.statSync(dest).size>500);
      return dest;
    };
    const open=async()=>{
      await p.locator("#mediaLibrary #narrationDock > section#narrationDialog #talkScript").waitFor({state:"visible"});
      assert.equal(await p.locator("dialog[open]").count(),0);
      await p.locator("#talkScript").focus();
      await p.waitForFunction(()=>!document.querySelector('[data-n="useNative"]').hidden);
    };
    const inspect=async()=>{
      await p.waitForFunction(()=>document.querySelector('[data-n="audio"]').readyState>=1);
      const duration=await node("audio").evaluate(a=>a.duration);
      assert.ok(duration>.2);
      return duration;
    };
    try{
      await p.goto(origin);
      await p.evaluate(()=>studioReady);
      await p.click("#startProject");
      await open();await capture("studio");
      await node("text").fill("A: Bonjour, le jardin est en fleurs.\nB: I love the rain.");
      await node("dialogue").check();
      await node("reading").locator("xpath=ancestor::details").locator("summary").click();
      await node("chapters").check();
      await node("dictionary").fill("jardin = jardin");
      await node("reading").locator("xpath=ancestor::details").locator("summary").click();
      await click("speak");await ready();const duration=await inspect();assert.ok(duration>2);
      await capture("dialogue");
      assert.equal(await node("choice").locator("option").count(),3);
      await download("batch","chapitres.zip");
      const sample=await download("download","dialogue.wav");
      await node("text").fill("A: Bonjour, le jardin est en fleurs.\nB: This is a new line.");
      await click("speak");await ready();assert.match(await message(),/1 passages? réutilisé/);
      await click("insert");await ready();
      assert.deepEqual(await p.evaluate(()=>[project.tracks.length,selected().cues.length,selected().autoLyricsOff,selected().syntheticVoice.engine]),[1,2,true,"Kokoro"]);
      await tab("profiles");
      await node("files").setInputFiles([sample,sample]);
      assert.equal(await node("save").isDisabled(),true);
      await node("name").fill("Essai local");await node("consent").check();await click("save");await ready();
      await capture("profil");
      assert.equal(await node("library").locator("audio").count(),1);
      await click("mic");await p.waitForTimeout(1400);await click("mic");
      await p.waitForFunction(()=>document.querySelector('[data-n="takes"]').textContent.includes("Micro 1"));
      await tab("say");await node("dialogue").uncheck();await node("text").fill("Un petit mot sur la musique.");
      assert.equal(await node("speak").isDisabled(),true);
      await node("authorized").check();
      await node("transfer").selectOption("quick");await click("speak");await ready();await inspect();
      await node("transfer").selectOption("neural");
      await click("speak");await ready();await inspect();await download("download","transfert.wav");
      await click("compare");await inspect();await click("compare");await inspect();
      await click("insert");await ready();
      assert.equal(await p.evaluate(()=>selected().syntheticVoice.custom),true);
      if(await node("effect").locator('option[value="ballad"]').count()){
        await node("advanced").locator("summary").click();
        await node("effect").selectOption("ballad");await click("process");await ready();await inspect();
        await download("download","ballade.wav");
        await node("advanced").locator("summary").click();
      }
      await tab("stems");await click("separate");await ready();
      assert.equal(await node("choice").locator("option").count(),3);
      await download("batch","pistes.zip");
      await node("advanced").locator("summary").click();
      await node("format").selectOption("mp3");await node("effect").selectOption("choir");
      await click("process");await ready();await inspect();
      const mp3=await download("download","choeur.mp3");
      assert.match(execFileSync("ffprobe",["-v","error","-show_entries","stream=codec_name",mp3],{encoding:"utf8"}),/mp3/);
      await p.evaluate(()=>flushSave());
      await p.reload();await p.evaluate(()=>studioReady);
      if(await p.locator("[data-open-project]").first().isVisible())await p.locator("[data-open-project]").first().click();
      await open();
      assert.equal(await node("text").inputValue(),"Un petit mot sur la musique.");
      assert.equal(await node("authorized").isChecked(),false);
      await tab("profiles");assert.equal(await node("library").locator("audio").count(),1);await tab("say");
      assert.equal(await node("saved").locator("button").count(),2);
      assert.ok(await node("speak").isDisabled());
      const checkpoint=()=>p.evaluate(async()=>{
        const keys=await reqResult(currentProjectStore.db.transaction("project").objectStore("project").getAllKeys());
        return keys.filter(k=>String(k).startsWith("speech:1:"));
      });
      const ref=await node("profile").inputValue();
      assert.ok(ref);
      const before=await checkpoint();
      assert.equal(before.filter(k=>k.startsWith("speech:1:"+ref+":")).length,2);
      assert.ok(before.every(k=>!k.includes("musique")));
      await node("authorized").check();await click("speak");await ready();assert.match(await message(),/1 passage réutilisé/);
      assert.ok(fs.readFileSync(await download("download","restaure.wav")).equals(fs.readFileSync(path.join(out,"transfert.wav"))));
      await tab("profiles");p.once('dialog',d=>d.accept());await node("library").getByText("Supprimer").click();
      assert.equal(await node("library").locator("audio").count(),0);
      assert.deepEqual(await checkpoint(),before.filter(k=>!k.startsWith("speech:1:"+ref+":")));
      await tab("say");
      await node("text").fill("A: Bonjour.\nB: So nice to see you.\nC: Hello!\nD: Good evening.");
      await node("dialogue").check();
      assert.equal(await node("voiceD").isVisible(),true);await click("speak");await ready();
      assert.equal(await node("choice").locator("option").count(),5);
      await node("text").fill("Ceci est une longue phrase qui doit être interrompue en cours de génération.");
      await click("speak");await click("cancel");await ready();assert.match(await message(),/Annulé/);
      await p.setViewportSize({width:390,height:830});await p.evaluate(()=>showVoiceDock());await capture("mobile");
      for(const section of ["say","stems","profiles"]){
        await tab(section);
        assert.equal(await p.locator("#narrationDialog").evaluate(d=>d.scrollWidth<=d.clientWidth+1),true);
      }
      assert.deepEqual(errors,[]);assert.deepEqual(remote,[]);
      console.log("OK · dialogue, correction, micro simulé, consentement, conversion, pistes, ZIP, MP3, sauvegarde, suppression, annulation et mobile");
    }catch(error){await capture("erreur");console.error((await message().catch(()=>"")).slice(0,160),errors,remote);throw error}
  }finally{await browser.close()}
})().catch(e=>{console.error(String(e.stack).slice(0,1200));process.exitCode=1});
