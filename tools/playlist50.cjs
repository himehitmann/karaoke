"use strict";
// CHROMIUM=/usr/bin/chromium node tools/playlist50.cjs
// Two generated audio clips with their own timed text. No external requests.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,".."));
const origin="http://127.0.0.1:8467";
const file=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";

function song(name,hz){
  const rate=24000,n=rate*2,bytes=n*2,b=Buffer.alloc(44+bytes);
  b.write("RIFF");b.writeUInt32LE(36+bytes,4);b.write("WAVEfmt ",8);b.writeUInt32LE(16,16);
  b.writeUInt16LE(1,20);b.writeUInt16LE(1,22);b.writeUInt32LE(rate,24);b.writeUInt32LE(rate*2,28);
  b.writeUInt16LE(2,32);b.writeUInt16LE(16,34);b.write("data",36);b.writeUInt32LE(bytes,40);
  for(let i=0;i<n;i++)b.writeInt16LE(5000*Math.sin(2*Math.PI*hz*i/rate),44+2*i);
  return [{name:name+".wav",mimeType:"audio/wav",buffer:b},{name:name+".lrc",mimeType:"text/plain",
    buffer:Buffer.from("[00:00.00]Les jours de "+name+"\n[00:01.40]La nuit descend")}]
}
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
  await p.goto(origin+"/"+file);
  await p.evaluate(()=>studioReady);
  await p.click("#startProject");
  await p.locator("#homeHub").waitFor({state:"hidden"});
  await p.setInputFiles("#emptyImport",[...song("Juin",220),...song("Mai",330)]);
  await p.waitForFunction(()=>project.tracks.length===2&&!importing&&!loading);
  await p.evaluate(async()=>{
    // Shorten the crossfade to leave room for a stable sample in each song.
    Object.assign(project.settings,{fade:.25,endStyle:"off",transition:"fade",signSize:170});
    rebuildTimeline(true);updateUI();await prepareAssets(lineup);await document.fonts.ready;
  })
}

async function restore(p){
  await p.click("#projectMenuButton");
  const [backup]=await Promise.all([p.waitForEvent("download"),p.click("#backup")]);
  assert.match(backup.suggestedFilename(),/\.hime$/);
  const old=await p.evaluateHandle(()=>project);
  try{
    await p.click("#projectMenuButton");
    const [chooser]=await Promise.all([p.waitForEvent("filechooser"),p.click("#restore")]);
    await chooser.setFiles({name:"Playlist.hime",mimeType:"application/octet-stream",buffer:fs.readFileSync(await backup.path())});
    await p.waitForFunction(before=>project!==before&&!loading&&!importing,old);
    await p.evaluate(()=>prepareAssets(lineup))
  }finally{await old.dispose()}
}

const songs=[
  {layout:"vinyl",lyricCase:"upper",signText:"Alpha"},
  {layout:"cd-night",lyricCase:"lower",signText:"Bravo"}
];

async function render(p){
  await p.click("#openExport");
  await p.selectOption("#resolution","720");
  await p.selectOption("#fps","24");
  if(await p.isVisible("#destination"))await p.selectOption("#destination","download");
  if(await p.isVisible("#skipWaitRow"))await p.click("#skipWaitRow");
  await p.waitForFunction(()=>!$("startExport").disabled);
  await p.click("#startExport");
  await p.waitForFunction(()=>!exporting,null,{timeout:120000});
  assert.ok(await p.isVisible("#videoDownload"),await p.innerText("#exportInfo"));
  assert.ok(await p.isVisible("#checkVideo"),await p.innerText("#checkStatus"));
  for(const index of [0,1]){
    const scores=await p.evaluate(async({index,songs})=>{
      const v=$("checkVideo"),t=lineup.parts[index].start+.875;
      await himeVideoWait(v,"seeked",()=>{v.currentTime=t});
      const canvas=document.createElement("canvas");
      canvas.width=v.videoWidth;canvas.height=v.videoHeight;
      const c=canvas.getContext("2d",{alpha:false,willReadFrequently:true});
      const read=()=>c.getImageData(0,0,canvas.width,canvas.height).data;
      c.drawImage(v,0,0);const actual=read();
      // The reference is deliberately independent of songAppearance and the
      // stored overrides. A common setting for both clips must fail this test.
      const opts={...exportSettings(),songLooks:undefined,signOn:true,...songs[index]};
      renderFrame(canvas,t,lineup,opts);const reference=read(),result={};
      for(const field of Object.keys(songs[index])){
        renderFrame(canvas,t,lineup,{...opts,[field]:songs[1-index][field]});
        const other=read();let target=0,wrong=0,count=0;
        for(let i=0;i<actual.length;i++){
          if(Math.abs(reference[i]-other[i])<48)continue;
          count++;
          target+=Math.abs(actual[i]-reference[i]);wrong+=Math.abs(actual[i]-other[i])
        }
        result[field]={count,target,wrong}
      }
      return result
    },{index,songs});
    for(const [id,score] of Object.entries(scores)){
      assert.ok(score.count>100&&score.target<score.wrong,"Morceau "+(index+1)+" · "+id+" · "+JSON.stringify(score))
    }
  }
  await p.click("#closeExport")
}

async function main(){
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM || undefined});
  try{
    const ctx=await browser.newContext({viewport:{width:1440,height:900},reducedMotion:"reduce",serviceWorkers:"block"});
    const p=await ctx.newPage(),errors=[];
    p.setDefaultTimeout(12000);
    p.on("pageerror",err=>{errors.push(err.message);console.error(err.message)});
    const panel=id=>p.click('[data-panel="'+id+'"]');
    const track=index=>p.locator("#tracks .media-main").nth(index).click();
    const groups=[["style","shareLayout"],["lyrics","shareLyrics"],["signature","shareSign"]];
    async function shareAll(shared){
      for(const [name,id] of groups){
        await panel(name);
        assert.equal(await p.isChecked("#"+id),!shared);
        await p.click("#"+id+" + .switch");
        assert.equal(await p.isChecked("#"+id),shared)
      }
    }
    async function checkTrack(index,expected,shared=false){
      await track(index);
      for(const [id,value] of Object.entries(expected))assert.equal(await p.inputValue("#"+id),value,"Morceau "+(index+1)+" · "+id);
      for(const [,id] of groups)assert.equal(await p.isChecked("#"+id),shared,id);
      assert.match(await p.inputValue("#lyricsText"),index?/Mai/:/Juin/)
    }
    await load(p);
    await track(0);
    await shareAll(false);
    for(const [i,s] of songs.entries()){
      await track(i);
      await panel("style");await p.selectOption("#layout",s.layout);
      await panel("lyrics");await p.selectOption("#lyricCase",s.lyricCase);
      await panel("signature");await p.fill("#signText",s.signText)
    }
    for(const i of [0,1,0])await checkTrack(i,songs[i]);
    console.log("OK · Allers-retours entre deux morceaux");
    await restore(p);
    for(const i of [1,0])await checkTrack(i,songs[i]);
    console.log("OK · Restauration .hime et repères indépendants");
    await render(p);
    console.log("OK · Export HD décodé, comparaison des trois réglages sur les deux morceaux");
    await panel("signature");
    const logo=async index=>{
      const b64=await p.evaluate(i=>{
        const cv=document.createElement("canvas");
        cv.width=cv.height=32;
        const c=cv.getContext("2d");c.fillStyle=i?"#00ffff":"#ff0088";c.fillRect(0,0,32,32);
        return cv.toDataURL().split(",")[1]
      },index);
      const name="Signature-"+index+".png";
      await p.setInputFiles("#signImageFile",{name,mimeType:"image/png",buffer:Buffer.from(b64,"base64")});
      await p.waitForFunction(name=>project.settings.signImageName===name,name)
    };
    const checkLogo=async i=>{
      const name="Signature-"+i+".png";
      assert.equal(await p.evaluate(()=>files.get(project.settings.signImageId)?.name),name);
      assert.equal(await p.inputValue("#signKind"),"both")
    };
    for(const i of [1,0]){await track(i);await logo(i)}
    await restore(p);
    for(const i of [1,0]){await checkTrack(i,songs[i]);await checkLogo(i)}
    await p.click("#play");
    await p.waitForFunction(()=>project.selected===project.tracks[1].id);
    await p.waitForFunction(()=>!playing);
    for(const [id,value] of Object.entries(songs[1]))assert.equal(await p.inputValue("#"+id),value);
    await checkLogo(1);
    console.log("OK · Logos indépendants et changement automatique en lecture");
    await track(0);
    await shareAll(true);
    for(const i of [1,0])await checkTrack(i,songs[0],true);
    await restore(p);await checkTrack(1,songs[0],true);await checkLogo(0);
    assert.deepEqual(errors,[]);
    console.log("OK · Partage rétabli et sauvegardé sans écraser les paroles")
  }finally{await browser.close()}
}
module.exports={load,restore,song};
if(require.main===module)main().catch(e=>{console.error(e);process.exitCode=1});
