"use strict";
const fs=require("node:fs"),path=require("node:path"),test=require("node:test"),assert=require("node:assert/strict");
let canvas;
try{canvas=require("@napi-rs/canvas")}catch{}
const paint=canvas?test:test.skip;
function fixture(){
  const files=new Map(),pic=canvas.createCanvas(208,368);
  pic.naturalWidth=pic.width;pic.naturalHeight=pic.height;
  const src=fs.readFileSync(path.join(__dirname,"..","photo-studio.js"),"utf8")
    .replace("return {bind,refresh,clean,plan","return {framing,bind,refresh,clean,plan");
  const {framing}=Function("document","clamp","files","getImage",src+";return HimePhotos")(
    {createElement:()=>canvas.createCanvas(1,1)},(x,a,b)=>Math.max(a,Math.min(x,b)),files,()=>pic);
  const c=pic.getContext("2d");
  c.fillStyle="#a3938a";c.fillRect(0,0,208,368);
  c.fillStyle="#10100e";
  for(let i=0;i<4;i++)c.fillRect(52,100+i*8,104,3);
  return {files,pic,framing}
}
paint("Le cadrage repère les traits groupés, sans toucher aux choix manuels ni aux anciens projets",()=>{
  const {files,pic,framing}=fixture(),edit={autoFrame:true};
  const aim=framing(edit,"a");
  assert.ok(aim&&Math.abs(aim.x-.5)<.09&&Math.abs(aim.y-.30)<.04);
  assert.equal(aim,framing(edit,"a",pic));
  assert.equal(framing({},"a"),undefined);
  const manual={x:.2,y:.6,zoom:1.9};
  assert.equal(framing({...edit,focus:{a:manual}},"a"),manual);
  files.set("a",{type:"image/gif"});
  assert.equal(framing(edit,"a"),undefined);
});
paint("Un aplat, une image incomplète ou un paysage conservent le cadrage standard",()=>{
  const {pic,framing}=fixture(),edit={autoFrame:true};
  pic.complete=false;
  assert.equal(framing(edit,"a"),undefined);
  pic.complete=true;pic.naturalHeight=160;
  assert.equal(framing(edit,"a"),undefined);
  pic.naturalHeight=368;
  pic.getContext("2d").clearRect(0,0,208,368);
  assert.equal(framing(edit,"a"),undefined);
});
