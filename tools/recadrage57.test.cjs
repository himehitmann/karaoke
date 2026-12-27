"use strict";
const test=require("node:test"),assert=require("node:assert/strict");
const fs=require("node:fs"),path=require("node:path"),{createCanvas}=require("@napi-rs/canvas");
const src=fs.readFileSync(path.join(__dirname,"..","studio.js"),"utf8");
function part(first,next){
  const a=src.indexOf(first),b=src.indexOf(next,a+1);
  assert.ok(a>=0&&b>a,first);return src.slice(a,b)
}
const core=Function("createCanvas",[
  part("const clamp =","const uid ="),part("function videoCropState(","const magic ="),
  part("function cleanMotion(","async function decodeAnimation("),
  part("const defaultFrame =","function sleeveRect("),
  `const canDraw=Boolean,paintTint=null,defaultArt={},mediaPass={apply:false,s:{backBlur:0}};
  const HimeEnhance={enhance(img){
    const c=createCanvas(img.width*2,img.height*2);
    c.getContext("2d").drawImage(img,0,0,c.width,c.height);return c
  }};
  return {videoCropState,cleanMotion,videoCropRect,draw(ctx,img,crop,enhance=false,w=200,h=100){
    mediaPass.apply=enhance;
    coverDraw(ctx,img,0,0,w,h,defaultFrame,.5,.5,1,img,crop)
  }}`
].join("\n"))(createCanvas);
const state=c=>core.videoCropState({kind:"video",videoCrop:c}).videoCrop;
const color=(ctx,x,y)=>[...ctx.getImageData(x,y,1,1).data].slice(0,3);

test("Recadrage · restaurer les bords, valider les positions et conserver les anciens projets",()=>{
  assert.equal(state(null),undefined);
  assert.deepEqual(core.videoCropState({kind:"gif",videoCrop:{}}),{});
  const base={name:"Test",id:"v",kind:"video",start:1,end:3,mode:"loop"};
  assert.deepEqual(core.cleanMotion(base),base);
  const c=state({left:35,right:98,top:-1,bottom:"abc",zoom:0,x:150,y:-150,fit:"fill"});
  assert.deepEqual(c,{left:35,right:60,top:0,bottom:0,zoom:10,x:100,y:-100,fit:"contain"});
  assert.deepEqual(core.cleanMotion({...base,videoCrop:c}).videoCrop,c);
  assert.deepEqual(core.videoCropRect(c,3840,2160),{x:1344,y:0,width:192,height:2160})
});

test("Recadrage · image vidéo, amélioration de résolution et source réduite conservent la même zone",()=>{
  const canvas=createCanvas(200,100),ctx=canvas.getContext("2d");
  for(const k of [.5,1,2]){
    const img=createCanvas(400*k,200*k),g=img.getContext("2d");
    g.fillStyle="#c02020";g.fillRect(0,0,img.width,img.height);
    g.fillStyle="#2965ac";g.fillRect(40*k,60*k,200*k,100*k);
    for(const enhance of [false,true]){
      core.draw(ctx,img,state({left:10,right:40,top:30,bottom:20}),enhance);
      for(const [x,y] of [[5,5],[5,95],[195,5],[195,95],[100,50]])assert.deepEqual(color(ctx,x,y),[41,101,172])
    }
  }
});

test("Recadrage · affichage entier, remplissage, déplacement et fondu entre deux vidéos",()=>{
  const source=createCanvas(100,100),ctx=createCanvas(200,100).getContext("2d");
  const g=source.getContext("2d");g.fillStyle="red";g.fillRect(0,0,100,100);
  core.draw(ctx,source,state({fit:"contain"}));
  assert.deepEqual(color(ctx,30,50),[0,0,0]);assert.deepEqual(color(ctx,100,50),[255,0,0]);
  core.draw(ctx,source,state({fit:"cover"}));
  assert.deepEqual(color(ctx,30,50),[255,0,0]);
  g.fillStyle="blue";g.fillRect(0,0,100,100);
  ctx.globalAlpha=.5;const alpha=ctx.globalAlpha;
  core.draw(ctx,source,state({zoom:50,x:50,y:-50}));
  const [red,green,blue]=color(ctx,150,25);
  assert.ok(Math.abs(red-127)<2&&green===0&&Math.abs(blue-127)<2);
  assert.ok(Math.abs(color(ctx,20,20)[0]-127)<2);
  assert.equal(ctx.globalAlpha,alpha)
});
