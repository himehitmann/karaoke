"use strict";
// CHROMIUM=/usr/bin/chromium node tools/animations49.cjs
// HIME_RENDER=1 encodes and decodes each new effect. HIME_OFFLINE=1 blocks
// even the local assets, except for the self-contained studio itself.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,".."));
const origin="http://127.0.0.1:8467";
const file=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";
const additions=[
  "stagger-text-rise","letter-swing","rolling-letters","popcorn-text","text-dither","pixel-bulge",
  "skew-in-text-effect","type-sequence","letter-drop","text-emerge","focus-reveal","falling-text",
  "infinite-text-passage","cube-roll-letter-role","blob-text-reveal","scroll-text-reveal","smokytext",
  "shiny-pill","typewriter","random-letter-swap","scrambletext","flickertext","textmorph","meshtexthover","negativeXL","overlayWord"
];

const spellings={negativeXL:"Négatif XL",overlayWord:"Superposé",smokytext:"Smoky Text",scrambletext:"Scramble Text",
  flickertext:"Flicker Text",textmorph:"Text Morph",meshtexthover:"Mesh Text Hover"};

async function load(p){
  await p.context().route("**/*",route=>{
    const url=new URL(route.request().url());
    if(url.origin!==origin||route.request().method()!=="GET")return route.abort();
    if(process.env.HIME_OFFLINE&&url.pathname!=="/"+file)return route.abort();
    const local=path.join(root,decodeURIComponent(url.pathname));
    if(!fs.existsSync(local)||!fs.realpathSync(local).startsWith(root+path.sep)||
       !fs.statSync(local).isFile())return route.abort();
    return route.fulfill({path:local})
  });
  const result=await p.goto(origin+"/"+file+"?essai=etoiles");
  assert.ok(result.ok()&&(await result.body()).equals(fs.readFileSync(path.join(root,file))));
  await p.evaluate(()=>studioReady);
  await p.waitForFunction(()=>selected()?.himeStarter==="sky"&&!importing&&!loading);
  await p.evaluate(async()=>{
    await prepareAssets(lineup);await document.fonts.ready;
    seekTo(.875,false)
  })
}

// Compare only pixels affected by lyrics. The still cover, particles and
// player alone would otherwise make a blank animation look successful.
function checkPixels(decoded=false){
  const media=decoded?$("checkVideo"):$("previewCanvas");
  const width=media.videoWidth||media.width,height=media.videoHeight||media.height;
  const settings=decoded?exportSettings():project.settings;
  const t=decoded ? .875 : position;
  const frame=document.createElement("canvas");
  frame.width=width;frame.height=height;
  const c=frame.getContext("2d",{alpha:false,willReadFrequently:true});
  const read=()=>c.getImageData(0,0,width,height).data;
  c.drawImage(media,0,0);const actual=read();
  const seq=decoded?himeExportSequence(exportRange,settings,true):lineup;
  renderFrame(frame,t,seq,settings);const expected=read();
  renderFrame(frame,t,seq,{...settings,lyricsOn:false});const background=read();
  let total=0,error=0,blank=0;
  for(let i=0;i<actual.length;i+=4){
    for(let j=i;j<i+3;j++){
      if(Math.abs(expected[j]-background[j])<50)continue;
      total++;
      error+=Math.abs(expected[j]-actual[j]);
      blank+=Math.abs(background[j]-actual[j])
    }
  }
  return {total,error,blank}
}

async function exportClip(p,id){
  await p.evaluate(()=>openExport({trackId:selected().id,start:0,end:1.75,format:"wide"}));
  await p.selectOption("#resolution","720");
  await p.selectOption("#fps","24");
  if(await p.isVisible("#destination"))await p.selectOption("#destination","download");
  if(await p.isVisible("#skipWaitRow"))await p.click("#skipWaitRow");
  await p.waitForFunction(()=>!$("startExport").disabled);
  await p.click("#startExport");
  await p.waitForFunction(()=>!exporting,null,{timeout:120000});
  assert.ok(await p.isVisible("#videoDownload"),id+" · "+await p.innerText("#exportInfo"));
  assert.ok(await p.isVisible("#checkVideo"),id+" · "+await p.innerText("#checkStatus"));
  await p.evaluate(async()=>{
    const video=$("checkVideo");
    await himeVideoWait(video,"seeked",()=>{video.currentTime=.875})
  });
  const result=await p.evaluate(checkPixels,true);
  assert.ok(result.total>100&&result.error<result.blank,id+" · décodage "+JSON.stringify(result));
  if(process.env.HIME_OUTPUT){
    const download=p.waitForEvent("download");
    await p.click("#videoDownload");
    const clip=await download;
    await clip.saveAs(path.join(process.env.HIME_OUTPUT,id+path.extname(clip.suggestedFilename())))
  }
  await p.click("#closeExport")
}

async function check(browser,width,height){
  const touch=width<500;
  const context=await browser.newContext({viewport:{width,height},isMobile:touch,hasTouch:touch,
    reducedMotion:"reduce",serviceWorkers:"block",permissions:[]});
  const p=await context.newPage(),errors=[];
  p.setDefaultTimeout(15000);
  p.on("pageerror",error=>errors.push(error.message));
  const click=locator=>touch?locator.tap():locator.click();
  const tap=selector=>click(p.locator(selector));
  const paint=()=>p.evaluate(()=>new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r))));
  const checkSection=async()=>{
    await paint();
    assert.deepEqual(await p.locator('#lyricNav [aria-pressed="true"]').evaluateAll(links=>links.map(b=>b.id)),
      ["lyricsLook"],width+" px · la galerie doit rester dans Animation")
  };
  try{
    await load(p);
    if(!await p.isVisible('[data-panel="lyrics"]'))await tap("#switchPane");
    await tap('[data-panel="lyrics"]');
    await tap("#lyricsWords");
    if(!await p.isChecked("#karaokeOn"))await tap("#karaokeOn + .switch");
    await p.selectOption("#karaokeGuide","letters");
    await p.selectOption("#lyricCase","upper");
    await tap("#lyricsLook");await checkSection();
    await tap("#openMotions");await checkSection();
    // At tablet widths closing a tall picker can move the scroll anchor
    // into the previous section, even before a new motion is chosen.
    await tap("#motionClose");await checkSection();
    await tap("#openMotions");await checkSection();
    const names=await p.evaluate(()=>Object.entries(motionNames));
    assert.equal(names.length,62);
    assert.deepEqual(await p.locator("#motionList [data-motion]").evaluateAll(tiles=>tiles.map(b=>b.dataset.motion)),names.map(([id])=>id));
    const recent=names.filter(([id])=>additions.includes(id));
    assert.equal(recent.length,additions.length);
    const original=await p.evaluate(()=>selected().lyrics);
    async function findIntensity(){
      await p.fill("#settingQuery","Intensité de l’animation");
      await tap("#settingResults button:first-child");
      await paint()
    }
    const initial=await p.inputValue("#lyricMotion");
    await tap("#motionClose");
    await findIntensity();
    assert.equal(await p.inputValue("#lyricMotion"),initial);
    assert.equal(await p.evaluate(()=>document.activeElement.dataset.family),"new");
    assert.ok(await p.isVisible('#motionFilters [data-family="new"]'));
    const seen=new Set();
    for(const filter of await p.locator('#motionFilters [data-family]:not([data-family="all"])').all()){
      await click(filter);
      const subset=await p.locator('#motionList [data-motion]:visible').evaluateAll(nodes=>nodes.map(b=>b.dataset.motion));
      if(await filter.getAttribute("data-family")==="new")assert.deepEqual(new Set(subset),new Set(additions));
      else for(const id of subset)seen.add(id)
    }
    for(const [id] of names)assert.ok(seen.has(id),"Famille manquante · "+id);
    await tap('#motionFilters [data-family="new"]');
    await tap('#motionList [data-motion="'+recent[0][0]+'"]');
    await checkSection();
    await tap("#motionClose");await checkSection();
    await findIntensity();
    assert.equal(await p.evaluate(()=>document.activeElement.id),"lyricIntensity");
    await p.fill("#lyricIntensity","65");
    assert.equal(await p.textContent("#lyricIntensityValue"),"65 %");
    await tap("#openMotions");
    await tap('#motionFilters [data-family="all"]');
    await tap("#motionOwn");
    assert.equal(await p.getAttribute("#motionOwn","aria-pressed"),"true");
    for(const [id,title] of names){
      const tile=p.locator('#motionList [data-motion="'+id+'"]');
      await click(tile);await paint();
      assert.equal(await p.inputValue("#lyricMotion"),id);
      assert.equal(await p.innerText("#motionTitle"),title);
      assert.equal(await tile.getAttribute("aria-pressed"),"true");
      assert.equal(await p.isVisible("#lyricIntensityRow"),additions.includes(id));
      const state=await p.evaluate(async id=>{
        const tile=document.querySelector('[data-motion="'+id+'"] canvas');
        // The two previews should contain ink, not just a painted background.
        const ready=c=>{
          const px=c.getContext("2d").getImageData(0,0,c.width,c.height).data;
          if(!px[3])return false;
          let bright=0;
          for(let i=0;i<px.length;i+=4)if(px[i]+px[i+1]+px[i+2]>520)bright++;
          return bright>8
        };
        const {p}=await readProject(projectBlob());
        const s=p.settings;
        return [ready(tile),ready($("motionCurrent")),s.lyricMotion,s.lyricCase,s.karaokeOn,s.karaokeGuide,s.lyricIntensity,selected().lyrics]
      },id);
      assert.deepEqual(state,[true,true,id,"upper",true,"letters",65,original],id);
      const result=await p.evaluate(checkPixels,false);
      assert.ok(result.total>40&&result.error<result.blank,id+" · aperçu "+JSON.stringify(result));
      assert.deepEqual(errors,[],id)
    }
    await tap("#motionClose");
    for(const [id,title] of recent){
      const terms=[title,spellings[id]||id.replaceAll("-"," ")];
      for(const [i,term] of terms.entries()){
        await p.fill("#settingQuery",term);
        const rows=p.locator("#settingResults button");
        const index=await rows.evaluateAll((items,name)=>items.findIndex(b=>b.firstChild.textContent===name),title);
        assert.ok(index>=0,id+" · recherche "+term);
        if(i===0)continue;
        await click(rows.nth(index));
        await paint();
        assert.equal(await p.evaluate(()=>document.activeElement.dataset.motion),id);
        await p.keyboard.press("Enter");
        assert.equal(await p.inputValue("#lyricMotion"),id);
        await tap("#motionClose")
      }
      if(!touch&&process.env.HIME_RENDER){
        await exportClip(p,id);console.log("Export vérifié",id)
      }
    }
    const last=recent.at(-1)[0];
    await tap("#homeButton");
    await p.locator("[data-open-project]").waitFor();
    await p.goto(origin+"/"+file);
    await p.evaluate(()=>studioReady);
    await tap("[data-open-project]");
    await p.waitForFunction(()=>!loading&&!!selected()&&$("homeHub").hidden);
    assert.equal(await p.inputValue("#lyricMotion"),last);
    assert.equal(await p.inputValue("#lyricCase"),"upper");
    assert.equal(await p.inputValue("#lyricIntensity"),"65");
    assert.equal(await p.evaluate(()=>himePersonalStyle(project.settings).patch.lyricIntensity),65);
    assert.equal(await p.inputValue("#karaokeGuide"),"letters");
    assert.equal(await p.evaluate(()=>selected().lyrics),original);
    assert.deepEqual(errors,[]);
    console.log(width+" px · "+names.length+" animations, "+recent.length+" recherches bilingues, sauvegarde et reprise OK"+
      (!touch&&process.env.HIME_RENDER?" · "+recent.length+" exports décodés":""))
  }finally{await context.close()}
}

(async()=>{
  if(process.env.HIME_OUTPUT)fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
  const browser=await chromium.launch(process.env.CHROMIUM?{executablePath:process.env.CHROMIUM}:{});
  try{
    const sizes=[[1440,900],[390,844],[320,680],[1024,760],[844,390]];
    const run=process.env.HIME_WIDTH?sizes.filter(([w])=>Number(process.env.HIME_WIDTH)===w):sizes.slice(0,2);
    assert.ok(run.length,"HIME_WIDTH attend "+sizes.map(([w])=>w).join(", "));
    for(const [w,h] of run)await check(browser,w,h)
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
