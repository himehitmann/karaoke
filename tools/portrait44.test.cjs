"use strict";
const fs=require("node:fs"),path=require("node:path"),assert=require("node:assert/strict"),test=require("node:test");
const {loadImage,createCanvas}=require("@napi-rs/canvas");
const file=name=>path.resolve(__dirname,"..",name);
const api=Function("document",["portrait-models.js","portrait.js"].map(name=>fs.readFileSync(file(name),"utf8")).join("\n")+"\nreturn HimePortrait")({
  createElement:()=>createCanvas(1,1)
});
const point={image:"illustration",l:{x:212/600,y:292/680},r:{x:388/600,y:292/680},m:{x:.5,y:412/680},kind:"drawing"};
test("Portrait · la cascade dessin trouve la paire d’yeux et la bouche du personnage",async()=>{
  const img=await loadImage(file("exemples/portrait-hime.png"));
  const [pose]=await api.detect(img);
  assert.equal(pose?.kind,"drawing");
  for(const key of ["l","r","m"])assert.ok(Math.hypot(pose[key].x-point[key].x,pose[key].y-point[key].y)<.036,key)
});
test("Portrait · paysage, annulation et repères importés incohérents",async()=>{
  const img=await loadImage(file("exemples/pochette.webp"));
  assert.deepEqual(await api.detect(img),[]);
  assert.deepEqual(await api.detect(img,()=>true),[]);
  for(const bad of [{},null,{...point,l:point.r},{...point,l:{x:NaN,y:.6}},{...point,m:{x:0,y:-1}}])assert.equal(api.valid(bad),null);
  assert.equal(api.valid({...point,amount:300}).amount,130)
});
test("Portrait · calques indépendants, stabilité après saut et image intacte à intensité nulle",async()=>{
  const img=await loadImage(file("exemples/portrait-hime.png"));
  const p=api.valid(point);
  const bytes=(t,talk=0)=>Buffer.from(api.render(img,p,t,talk).data());
  const a=bytes(.7),b=bytes(1.412),d=bytes(.7);
  assert.deepEqual(a,d);assert.ok(!a.equals(b));
  const rect=(buf,x,y,w,h)=>Buffer.concat(Array.from({length:h},(_,j)=>buf.subarray(4*((y+j)*600+x),4*((y+j)*600+x+w))));
  assert.ok(!rect(a,160,262,90,60).equals(rect(b,160,262,90,60)));
  assert.ok(!rect(a,85,221,65,215).equals(rect(b,85,221,65,215)));
  assert.ok(!rect(a,260,400,80,40).equals(rect(bytes(.7,1),260,400,80,40)));
  p.mouth=false;assert.deepEqual(a,bytes(.7,1));
  p.eyes=false;assert.deepEqual(rect(a,167,265,80,60),rect(bytes(1.412),167,265,80,60));
  p.hair=false;assert.equal(api.render(img,p,1.412,1),img);
  assert.equal(api.render(img,api.valid({...point,amount:0}),1.412,1),img)
});
