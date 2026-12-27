'use strict';
// Node 22+ with @napi-rs/canvas, no model, browser or network required.
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','enhancement.js'),'utf8');
let canvas;
try{canvas=require('@napi-rs/canvas')}catch{}
const paint=canvas?test:test.skip;
const settings=(enhanceMode='auto',enhanceAmount=70)=>({enhanceMode,enhanceAmount});
function make(create=()=>canvas.createCanvas(1,1)){
  return Function('document',src+'\nreturn HimeEnhance')({createElement:create})
}
function image(w,h,fn){
  const c=canvas.createCanvas(w,h),g=c.getContext('2d'),d=g.createImageData(w,h);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const v=fn(x,y);d.data.set(typeof v==='number'?[v,v,v,255]:v,(y*w+x)*4)
  }
  g.putImageData(d,0,0);return c
}
const pixels=c=>c.getContext('2d').getImageData(0,0,c.width,c.height).data;
test('Qualité · désactivation, média absent et pixels non lisibles',()=>{
  let count=0;const api=make(()=>{count++;throw Error('Contexte non disponible')});
  const ready={videoWidth:1080,videoHeight:1920,readyState:2};
  for(const s of [undefined,{},settings('off'),settings('anime',0),settings('inconnu')]){
    assert.equal(api.enhance(ready,s,1920,true),ready)
  }
  const waiting={...ready,readyState:1};
  assert.equal(api.enhance(waiting,settings('anime'),1920),waiting);
  assert.equal(api.enhance(null,settings('detail'),1920),null);
  assert.equal(count,0);
  assert.equal(api.enhance(ready,settings('anime'),1920),ready);
  assert.match(api.describe(ready,settings('anime'),1920),/indisponible/);
  assert.equal(count,2)
});
paint('Qualité · auto laisse le dessin net intact et agrandit la petite source',()=>{
  const api=make(),img=image(128,72,x=>x%8<4?45:219);
  const original=pixels(img);
  assert.equal(api.enhance(img,settings(),128,false),img);
  assert.match(api.describe(img,settings(),128),/128 × 72.*conservé/);
  const out=api.enhance(img,settings(),384,false);
  assert.notEqual(out,img);assert.equal(out.width,384);assert.equal(out.height,216);
  assert.match(api.describe(img,settings(),384),/×3,0/);
  assert.deepEqual(pixels(img),original)
});
paint('Qualité · bruit réduit sans effacer le bord entre deux aplats',t=>{
  let seed=413;
  const target=x=>x<45?95:165;
  const img=image(90,60,x=>{
    seed=(1664525*seed+1013904223)>>>0;
    return target(x)+(seed/2**32-.5)*17
  });
  const api=make();
  function rms(src){
    const d=pixels(src);let total=0;
    for(let i=0;i<5400;i++)total+=(d[i*4]-target(i%90))**2;
    return Math.sqrt(total/5400)
  }
  const before=rms(img),out=api.enhance(img,settings('clean',100),90,false),after=rms(out);
  assert.ok(after<before*.77);
  const d=pixels(out);let contrast=0;
  for(let y=0;y<60;y++)contrast+=d[4*(90*y+45)]-d[4*(90*y+44)];
  assert.ok(contrast/60>65);
  assert.match(api.describe(img,settings(),90),/Bruit/);
  assert.ok(rms(api.enhance(img,settings(),90,false))<before*.85);
  t.diagnostic('Aplats synthétiques, erreur RMS de '+before.toFixed(2)+' à '+after.toFixed(2)+' sur 255. Contraste au bord '+(contrast/60).toFixed(1)+' pour 70 attendus.')
});
paint('Qualité · un bord doux devient plus lisible sans inversion ni halo',()=>{
  const api=make(),img=image(90,60,x=>45+160/(1+Math.exp(-(x-45)*.7)));
  const row=src=>Array.from(pixels(src).slice(0,360)).filter((_,k)=>k%4===0);
  const before=row(img),after=row(api.enhance(img,settings('detail',100),90));
  assert.ok(after[46]-after[44]>before[46]-before[44]);
  assert.ok(after.every((v,k)=>!k||v>=after[k-1]));
  const anime=row(api.enhance(img,settings('anime',100),90));
  assert.ok(anime[45]>after[45]);assert.ok(anime.every((v,k)=>!k||v>=anime[k-1]))
});
paint('Qualité · transparence, images successives et plafond de définition',()=>{
  const api=make(),img=image(12,48,x=>x<4?[0,0,0,0]:x<8?[120,55,33,128]:[180,110,60,255]);
  const out=api.enhance(img,settings('anime'),48,false);
  for(let i=0,a=pixels(img),b=pixels(out);i<a.length;i+=4)assert.equal(a[i+3],b[i+3]);
  img.getContext('2d').clearRect(0,0,12,48);
  assert.ok(pixels(api.enhance(img,settings('anime'),48,false)).every(v=>v===0));
  const live=api.enhance(img,settings('detail'),4096,true);
  assert.deepEqual([live.width,live.height],[360,1440]);
  const offline=api.enhance(img,settings('detail'),3840,false);
  assert.deepEqual([offline.width,offline.height],[960,3840])
});
paint('Qualité · stockage borné des images fixes, recalcul lors du changement de profil',async()=>{
  const api=make();
  const source=await canvas.loadImage(image(48,24,x=>x*5).toBuffer('image/png'));
  const detail=api.enhance(source,settings('detail'),96);
  assert.equal(api.enhance(source,settings('detail'),96),detail);
  const anime=api.enhance(source,settings('anime'),96);
  assert.notEqual(anime,detail);assert.notDeepEqual(pixels(anime),pixels(detail));
  const frame=api.enhance(source,settings('detail'),96);
  for(let i=0;i<6;i++){
    const f=await canvas.loadImage(image(8,8,x=>x+i).toBuffer('image/png'));
    api.enhance(f,settings('clean'),32)
  }
  assert.notEqual(api.enhance(source,settings('detail'),96),frame)
});
paint('Portrait · la correction préserve la largeur utile et reste stable pendant le zoom',async()=>{
  const studio=fs.readFileSync(path.join(__dirname,'..','studio.js'),'utf8');
  const code=studio.slice(studio.indexOf('function imagePlacement('),studio.indexOf('function sleeveRect('));
  const api=make(),pass={apply:true,long:108,workLong:108,live:false};
  const photo=await canvas.loadImage(image(108,192,x=>x%8<4?45:219).toBuffer('image/png'));
  const draw=Function('HimeEnhance','mediaPass',`
    const defaultFrame={fit:'cover',zoom:100,x:0,y:0},defaultArt={},canDraw=Boolean,paintTint=null;
    ${code}
    return coverDraw
  `)(api,pass);
  const canvasOut=canvas.createCanvas(108,108),c=canvasOut.getContext('2d');
  c.scale(1.5,1.5);
  let processed;
  const enhance=api.enhance;
  api.enhance=(...args)=>processed=enhance(...args);
  const place=(zoom,peak)=>draw(c,photo,0,0,72,72,undefined,.5,.5,zoom,photo,undefined,peak);
  for(const mode of ['auto','anime','detail','clean']){
    pass.s=settings(mode);
    place(1,1.5);
    const first=processed;
    assert.deepEqual([first.width,first.height],[162,288],mode);
    place(1.5,1.5);
    assert.equal(processed,first,mode)
  }
  // An ordinary cover still uses the original long-edge target.
  place(1);
  assert.deepEqual([processed.width,processed.height],[61,108])
});
paint('Export · les deux photos du fondu restent disponibles au-delà de dix mégapixels cumulés',async()=>{
  const api=make(),s=settings('anime');
  const still=async value=>canvas.loadImage(image(12,12,()=>value).toBuffer('image/png'));
  const a=await still(40),b=await still(160);
  const first=api.enhance(a,s,2240),second=api.enhance(b,s,2240);
  assert.equal(first.width,2240);assert.equal(second.width,2240);
  assert.equal(api.enhance(a,s,2240),first);
  assert.equal(api.enhance(b,s,2240),second)
});
paint('Les GIF partagent le diagnostic et la surface, la définition de travail respecte le mode léger',()=>{
  const api=make(),owner={};
  const a=image(300,225,()=>65),b=image(300,225,()=>167);
  api.animation(a,owner);api.animation(b,owner);
  const frame=api.enhance(a,settings('anime'),3840,true,360);
  assert.equal(frame.width,360);
  const v=pixels(frame)[0],next=api.enhance(b,settings('anime'),3840,true,360);
  assert.equal(next,frame);assert.ok(pixels(next)[0]>v+40);
  assert.match(api.describe(b,settings('anime'),3840),/à l’export/);
  const record=api.enhance(a,settings('anime'),1600,false,360,true);
  assert.equal(record.width,1600)
});
