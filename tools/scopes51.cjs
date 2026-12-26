"use strict";
// CHROMIUM=/usr/bin/chromium node tools/scopes51.cjs
// Offline Chromium fixture with synthetic WAV, LRC and PNG files.
const assert=require("node:assert/strict");
const {chromium}=require("playwright");
const {load,restore,song}=require("./playlist50.cjs");

const groups=[["style","shareLayout"],["lyrics","shareLyrics"],["signature","shareSign"]];
const choices=[
  {layout:"vinyl",motion:false,spinOn:true,tintEnabled:false,subBottom:13,subRight:18,
    titleFace:"auto",videoTitle:false,signText:"Alpha",lyricCase:"upper"},
  {layout:"cd-night",motion:true,spinOn:false,tintEnabled:true,subBottom:25,subRight:10,
    titleFace:"auto",videoTitle:true,signText:"Bravo",lyricCase:"lower"}
];
async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  try{
    const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce",serviceWorkers:"block"});
    const p=await ctx.newPage(),errors=[];
    p.setDefaultTimeout(12000);
    p.on("pageerror",err=>{errors.push(err.message);console.error(err.message)});
    const panel=id=>p.click('[data-panel="'+id+'"]');
    const track=index=>p.locator("#tracks .media-main").nth(index).click();
    const logoName=i=>"Logo-"+i+".png";
    const logo=async i=>{
      const b64=await p.evaluate(i=>{
        const cv=document.createElement("canvas");
        cv.width=cv.height=16;
        const c=cv.getContext("2d");c.fillStyle=i?"#00ffff":"#ff0088";c.fillRect(0,0,16,16);
        return cv.toDataURL().split(",")[1]
      },i);
      await p.setInputFiles("#signImageFile",{name:logoName(i),mimeType:"image/png",buffer:Buffer.from(b64,"base64")});
      await p.waitForFunction(name=>project.settings.signImageName===name,logoName(i))
    };
    async function check(index,expected=index){
      await track(index);
      const data=await p.evaluate(keys=>{
        const s=project.settings;
        return {settings:Object.fromEntries(keys.map(k=>[k,s[k]])),logo:files.get(s.signImageId)?.name}
      },Object.keys(choices[expected]));
      assert.deepEqual(data.settings,choices[expected]);
      assert.equal(data.logo,logoName(expected));
      assert.match(await p.inputValue("#lyricsText"),index?/Mai/:/Juin/)
    }
    const changeSharing=async shared=>{
      for(const [name,id] of groups){
        await panel(name);
        await p.click("#"+id+" + .switch");
        assert.equal(await p.isChecked("#"+id),shared);
        assert.equal(await p.isVisible("#"+id+"Undo"),shared)
      }
    };
    const reopen=async()=>{
      await p.click("#homeButton");
      await p.locator("[data-open-project]").first().waitFor();
      await p.reload();
      await p.locator("[data-open-project]").first().click();
      await p.locator("#homeHub").waitFor({state:"hidden"});
      await p.waitForFunction(()=>!loading&&!importing)
    };
    await load(p);
    await track(0);
    await logo(0); // Assigned before splitting, also tests the retired base image.
    await changeSharing(false);
    for(const i of [0,1]){
      await track(i);
      await p.evaluate(values=>{
        Object.assign(project.settings,values,{tintAmount:35,tintColor:"#00ffff"});
        dirty();updateUI()
      },choices[i]);
      if(i)await logo(i)
    }
    for(const i of [0,1])await check(i);
    await reopen();
    for(const i of [0,1])await check(i);
    console.log("OK · Historique après rechargement, teinte, rotation et marges indépendantes");
    await changeSharing(true);
    await p.evaluate(()=>flushSave());
    await check(0,1);
    assert.deepEqual(await p.evaluate(()=>[...mediaNames().values()].filter(n=>n.startsWith("Logo-"))),[logoName(1)]);
    for(const [name,id] of groups){
      await panel(name);
      await p.focus("#"+id+"Undo");
      await p.keyboard.press("Enter");
      assert.ok(!await p.isVisible("#"+id+"Undo"));
      assert.ok(!await p.isChecked("#"+id));
      assert.equal(await p.evaluate(()=>document.activeElement.id),id)
    }
    for(const i of [1,0])await check(i);
    await reopen();
    for(const i of [1,0])await check(i);
    console.log("OK · Trois annulations indépendantes au clavier, logo restauré après sauvegarde et rechargement");
    await restore(p);
    for(const i of [0,1])await check(i);
    const remove=async index=>{
      await p.evaluate(i=>removeItem("audio",project.tracks[i].id),index);
      await p.click("#projectConfirm");
      await p.waitForFunction(()=>project.tracks.length===1)
    };
    await remove(0);
    assert.ok(!await p.isVisible("#shareSign + .switch"));
    assert.deepEqual(await p.evaluate(()=>[...files.values()].filter(f=>f.type==="image/png").map(f=>f.name)),[logoName(1)]);
    await restore(p);
    assert.deepEqual(await p.evaluate(()=>[...mediaNames().values()].filter(n=>n.startsWith("Logo-"))),[logoName(1)]);
    assert.equal(await p.evaluate(()=>files.get(project.settings.signImageId)?.name),logoName(1));
    console.log("OK · Suppression hors sélection et archive .hime sans ancien logo");
    await p.setInputFiles("#audioFiles",song("Juillet",440));
    await p.waitForFunction(()=>project.tracks.length===2&&!importing&&!loading);
    await track(1);
    await logo(0);
    await remove(1);
    await reopen();
    assert.equal(await p.evaluate(()=>files.get(project.settings.signImageId)?.name),logoName(1));
    assert.deepEqual(await p.evaluate(()=>[...mediaNames().values()].filter(n=>n.startsWith("Logo-"))),[logoName(1)]);
    assert.deepEqual(errors,[]);
    console.log("OK · Ajout puis suppression du morceau sélectionné et réouverture")
  }finally{await browser.close()}
}
main().catch(e=>{console.error(e);process.exitCode=1});
