"use strict";
// CHROMIUM=/usr/bin/chromium node tools/credits50.cjs
// Test local editing only. Requests to external origins are blocked.
const assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path");
const {chromium}=require("playwright");
const root=fs.realpathSync(path.join(__dirname,".."));
const origin="http://127.0.0.1:8467";
const file=process.env.HIME_OFFLINE?"Hime-Lyrics-Studio.html":"index.html";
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

async function controls(p){
  const tap=selector=>p.locator(selector).click();
  const toggle=id=>tap("#"+id+" + .switch");
  const flags=()=>p.evaluate(()=>["videoOnly","clipBare","showTemplateTitle","showTemplateArtist"].map(id=>$(id).checked));
  await tap('[data-panel="style"]');
  const initial=await flags();
  await toggle("videoOnly");
  assert.deepEqual(await flags(),[true,true,false,false]);
  assert.ok(!await p.isVisible("#progressField"));
  await toggle("showTemplateArtist");
  assert.deepEqual(await flags(),[true,true,false,true]);
  await toggle("showTemplateTitle");
  assert.deepEqual(await flags(),[true,true,true,true]);
  await toggle("showTemplateArtist");
  assert.deepEqual(await flags(),[true,true,true,false]);
  await tap('[data-panel="clips"]');
  await toggle("clipBare");
  assert.deepEqual(await flags(),initial);
  await toggle("clipBare");
  assert.deepEqual(await flags(),[true,true,true,false]);
  await tap('[data-panel="style"]');
  await toggle("videoOnly");
  assert.deepEqual(await flags(),initial);
  await p.fill("#settingQuery","Police du titre");
  await tap("#settingResults button:first-child");
  await p.selectOption("#titleFace","mono");
  await p.selectOption("#artistFace","sans");
  for(const [id,value] of [["titleColor","#ff0951"],["artistColor","#03ef2a"]]){
    await p.locator("#"+id).evaluate((el,color)=>{
      el.value=color;
      el.dispatchEvent(new Event("input",{bubbles:true}))
    },value)
  }
  const state=()=>p.evaluate(()=>{
    const s=project.settings;
    return [s.titleFace,s.artistFace,s.titleColor,s.artistColor]
  });
  assert.deepEqual(await state(),["mono","sans","#ff0951","#03ef2a"]);
  await tap("#resetCredits");
  assert.deepEqual(await state(),["auto","auto","",""]);
  console.log("OK · bascules synchronisées et réglages du modèle restaurés")
}
async function pixels({vertical}){
  const cv=document.createElement("canvas");
  cv.width=vertical?432:768;cv.height=vertical?768:432;
  const c=cv.getContext("2d",{willReadFrequently:true});
  const tr={...selected(),artist:"Mara Grey",title:"Night Sea",lyrics:"",cues:[],himeStarter:null};
  project.tracks=[tr];
  const base={...defaults,lyricsOn:false,signOn:false,motion:false,showTemplateProgress:false,
    filmTitles:true,showTemplateTitle:true,showTemplateArtist:true,format:vertical?"tall":"wide",
    titleColor:"#ff0951",artistColor:"#03ef2a",titleFace:"sans",artistFace:"sans"};
  const errors={};
  const diff=(a,b)=>{
    let n=0;
    for(let i=0;i<a.length;i++)if(a[i]!==b[i])n++;
    return n
  };
  for(const [layout] of [...studioLayouts,["videoOnly"]]){
    const bare=layout==="videoOnly",settings={...base,layout:bare?"winter-player":layout,
      videoOnly:bare,videoTitle:true,videoArtist:true};
    const draw=patch=>{
      const s={...settings,...patch};
      project.settings=s;
      const seq=makeTimeline([tr],s);
      renderFrame(cv,.875,seq,s);
      return new Uint32Array(c.getImageData(0,0,cv.width,cv.height).data.buffer)
    };
    const first=draw({});
    const check=(what,condition)=>{if(!condition)(errors[layout]??=[]).push(what)};
    check("instable",diff(first,draw({}))===0);
    for(const key of ["title","artist"]){
      const on=(bare?"video":"showTemplate")+(key==="title"?"Title":"Artist");
      const hidden=draw({[on]:false});
      check(on,diff(first,hidden)>3);
      const change={[key+"Face"]:"mono",[key+"Color"]:"#4c09ff",[key+"Scale"]:65};
      for(const [prop,value] of Object.entries(change)){
        check(prop,diff(first,draw({[prop]:value}))>3)
      }
      check(key+" lié à l’autre texte",diff(hidden,draw({...change,[on]:false}))===0)
    }
  }
  return errors
}
// Fixed-height panels must leave the opening and closing words reachable
// even when the phrase spans multiple screens. Use the real Canvas fonts.
function longLyrics(){
  const text="Début "+"chanter ensemble ".repeat(58)+"finale";
  const words=text.split(" "),tr=Object.assign(trackRecord({name:"Voyage.wav"},25),{
    lyrics:text,cueKind:"timed",duration:25,cues:[{text,t:0,e:25}],
    wordCues:[words.map((text,i)=>({text,t:i*.2,e:i===words.length-1?25:(i+1)*.2}))]
  });
  project.tracks=[tr];
  const failures=[],cv=document.createElement("canvas"),c=cv.getContext("2d"),fill=c.fillText;
  let frames=0,painted=[];
  c.fillText=function(text,...args){painted.push(text);return fill.call(this,text,...args)};
  const styles=[["still",false,.8],["fade",true,1.25],["scroll",true,1]];
  for(const [w,h] of [[640,360],[360,640]]){
    cv.width=w;cv.height=h;
    for(const [layout] of studioLayouts)for(const [lyricMotion,karaokeOn,playbackSpeed] of styles){
      const s={...defaults,lyricsOn:true,filmTitles:false,motion:false,layout,lyricMotion,karaokeOn,playbackSpeed,karaokeGuide:"word"};
      project.settings=s;
      const seq=makeTimeline([tr],s);
      for(const [t,re] of [[24,/finale/iu],[.01,/début/iu]]){
        frames++;painted=[];renderFrame(cv,t,seq,s);
        if(!re.test(painted.join(" ")))failures.push({layout,lyricMotion,w,t,rows:painted.slice(-5)})
      }
    }
  }
  return {frames,failures}
}
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM});
  try{
    const p=await browser.newPage({viewport:{width:1440,height:940},serviceWorkers:"block"});
    const errors=[];
    p.on("pageerror",err=>errors.push(err.message));
    p.setDefaultTimeout(7500);
    await load(p);
    await controls(p);
    for(const vertical of [false,true]){
      const problems=await p.evaluate(pixels,{vertical});
      console.log(vertical?"Portrait":"Paysage",JSON.stringify(problems));
      if(Object.keys(problems).length)process.exitCode=1
    }
    const result=await p.evaluate(longLyrics);
    console.log("Phrases longues ·",result.frames,"images");
    assert.deepEqual(result.failures,[]);
    assert.deepEqual(errors,[])
  }finally{await browser.close()}
})().catch(err=>{console.error(err);process.exitCode=1});
