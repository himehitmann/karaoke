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
paint('Éclat · niveaux stables, neutres sans dominante et transparence préservée',()=>{
  const api=make(),s=settings('vivid',100);
  const ramp=image(256,20,x=>x),data=pixels(api.enhance(ramp,s,256));
  let prev=-1;
  for(let x=0;x<256;x++){
    const [r,g,b,a]=data.slice(4*x,4*x+4);
    assert.ok(r>=prev&&r-prev<=2,'Courbe en '+x);
    assert.equal(r,g);assert.equal(r,b);assert.equal(a,255);prev=r
  }
  assert.equal(data[0],0);assert.equal(data[4*255],255);
  assert.ok(data[4*128]>165&&data[4*128]<190);
  assert.equal(api.enhance(ramp,settings('vivid',0),256),ramp);
  const portrait=image(32,32,()=>[120,124,102,197]);
  const colour=t=>pixels(api.enhance(portrait,s,32,false,32,false,t)).slice(0,4);
  const low=colour(-85),neutral=colour(0),high=colour(85);
  assert.ok(low[0]<neutral[0]&&high[0]>neutral[0]&&high[1]<neutral[1]);
  assert.equal(high[3],197);
  assert.deepEqual(high,colour(85));
  assert.match(api.describe(portrait,s,32),/Couleurs/)
});
paint('Éclat · le grain et les traits fins restent visibles, les couleurs saturées ne perdent pas leur teinte',()=>{
  const api=make(),s=settings('vivid',85);
  const strokes=image(64,64,(x,y)=>x===19?0:85+3*((x+y)%2));
  const d=pixels(api.enhance(strokes,s,64,false));
  assert.ok(d[4*3]-d[4*4]>=3);
  assert.equal(d[4*19],0);
  assert.ok(Math.abs(d[4*18]-d[4*16])<=6);
  for(const rgb of [[235,85,5],[2,201,245],[79,118,98]]){
    const img=image(40,40,()=>[...rgb,255]);
    const ch=pixels(api.enhance(img,s,40)).slice(0,3);
    const hue=v=>(v[1]-v[0])/(v[2]-v[0]);
    assert.ok(Math.abs(hue(ch)-hue(rgb))<.06);
    if(rgb[0]===79)assert.ok(ch[1]-ch[0]>rgb[1]-rgb[0])
  }
});
paint('Éclat · la teinte est propre à chaque plan et le rendu vidéo suit le contenu',async()=>{
  const api=make(),s=settings('vivid',75);
  const a=await canvas.loadImage(image(80,40,()=>[120,129,111,255]).toBuffer('image/png'));
  const graded=v=>api.enhance(a,s,160,false,160,false,v);
  const first=graded(45);
  assert.equal(first,graded(45));
  const second=graded(-35);
  assert.notEqual(first,second);
  assert.ok(pixels(first)[0]>pixels(second)[0]+10);
  const movie=image(360,256,()=>[120,118,126,255]);
  const preview=()=>pixels(api.enhance(movie,s,360,true,360,true));
  const paused=pixels(api.enhance(movie,s,360,true,360,false));
  assert.deepEqual(preview(),paused);
  const ctx=movie.getContext('2d');ctx.fillStyle='#444';ctx.fillRect(0,0,360,256);
  assert.ok(preview()[1]<paused[1]-35)
});
paint('Éclat · le dégrainage réduit le bruit des aplats sans effacer le trait ni changer les anciens projets',async t=>{
  const api=make(),s=settings('vivid',85);
  let seed=127;
  const noisy=image(120,72,(x,y)=>{
    seed=(1664525*seed+1013904223)>>>0;
    const q=18*(seed/2**32-.5);
    return x===50?8:x===60?[125,82,132,255]:[95+q,98-q,84+q,y<10?141:255]
  });
  const a=await canvas.loadImage(noisy.toBuffer('image/png'));
  const denoise=enhanceDenoise=>api.enhance(a,{...s,enhanceDenoise},120);
  const old=api.enhance(a,s,120);
  assert.equal(denoise(0),old);
  assert.equal(denoise(-1),old);
  assert.equal(denoise('invalide'),old);
  const before=pixels(old),half=denoise(50),during=pixels(half),full=denoise(100),after=pixels(full);
  assert.notEqual(half,old);assert.notEqual(full,half);
  assert.equal(denoise(105),full);
  function deviation(d){
    let sum=0,sq=0,n=0;
    for(let y=14;y<68;y++)for(let x=3;x<45;x++){
      const red=d[4*(120*y+x)];sum+=red;sq+=red*red;n++
    }
    return Math.sqrt(sq/n-(sum/n)**2)
  }
  const [v0,v50,v100]=[before,during,after].map(deviation);
  assert.ok(v0>v50&&v50>v100&&v100<v0*.55,JSON.stringify([v0,v50,v100]));
  for(let i=3;i<before.length;i+=4)assert.equal(after[i],before[i]);
  for(let y=15;y<70;y++){
    assert.ok(after[4*(y*120+50)]<15);
    assert.ok(after[4*(y*120+49)]>85);
    assert.ok(after[4*(y*120+60)]>after[4*(y*120+60)+1]+45)
  }
  assert.deepEqual(pixels(denoise(0)),before);
  for(const mode of ['detail','clean','anime']){
    const normal=api.enhance(a,settings(mode),120);
    assert.equal(api.enhance(a,{...settings(mode),enhanceDenoise:95},120),normal)
  }
  t.diagnostic('Écart type du rouge sur un aplat bruité, dégrainage à 0, 50 et 100 % : '+[v0,v50,v100].map(v=>v.toFixed(2)).join(' / '))
});
paint('Éclat · la lecture vidéo sans WebGL réduit également le grain',()=>{
  const api=make(),s=settings('vivid',90);
  const movie=image(360,256,(x,y)=>x===70?10:92+10*((x+y)%2));
  const live=enhanceDenoise=>pixels(api.enhance(movie,{...s,enhanceDenoise},360,true,360,true));
  const noisy=live(0),clean=live(90);
  assert.ok(Math.abs(clean[4*3]-clean[4*4])<Math.abs(noisy[4*3]-noisy[4*4])*.4);
  assert.ok(clean[4*70]<15);
  assert.deepEqual(live(0),noisy)
});
test('Éclat · le filtre WebGL compile et rejoint le rendu Canvas sur un dessin bruité',{
  skip:!process.env.HIME_BROWSER
},async t=>{
  const {chromium}=require('playwright');
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM||'/usr/bin/chromium',
    args:['--use-gl=angle','--use-angle=swiftshader','--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage();
    await page.addScriptTag({content:src.replace('return {enhance,describe,animation,compare}','return {plan,cpu,initGPU}')});
    const result=await page.evaluate(()=>{
      const draw=HimeEnhance.initGPU(),W=300,H=240,s={enhanceMode:'vivid',enhanceAmount:85,enhanceDenoise:95};
      if(!draw)return null;
      const cv=document.createElement('canvas'),out=document.createElement('canvas');
      cv.width=out.width=W;cv.height=out.height=H;
      const g=cv.getContext('2d'),c=out.getContext('2d',{willReadFrequently:true});
      const img=g.createImageData(W,H);
      let seed=5;
      for(let y=0;y<H;y++)for(let x=0;x<W;x++){
        const q=((seed=(seed*1664525+1013904223)>>>0)/4294967296-.5)*18;
        img.data.set(x===104?[15,4,36,255]:[148+q,118-q,109+q,255],4*(x+y*W))
      }
      g.putImageData(img,0,0);
      const save=canvas=>{c.clearRect(0,0,W,H);c.drawImage(canvas,0,0);return c.getImageData(0,0,W,H).data};
      const plan=HimeEnhance.plan(cv,s,W,false,W,7);
      const gpu=save(draw(cv,plan)),cpu=save(HimeEnhance.cpu(cv,plan)),raw=save(draw(cv,{...plan,denoise:0}));
      const distance=(a,b)=>a.reduce((s,v,i)=>s+Math.abs(v-b[i]),0)/a.length;
      return {delta:distance(gpu,cpu),effect:distance(raw,gpu),line:gpu[4*104]}
    });
    assert.ok(result,'Le programme WebGL doit être compilé et lié');
    assert.ok(result.delta<1&&result.effect>2&&result.line<30,JSON.stringify(result));
    t.diagnostic('Écart moyen GPU/CPU sur 255 = '+result.delta.toFixed(3))
  }finally{await browser.close()}
});

paint("Auto · les ombres d’une photo sont éclaircies sans brûler le blanc ni relever le noir",async()=>{
  const api=make(),s=settings('auto',95);
  const photo=await canvas.loadImage(image(240,150,(x,y)=>x===0?0:x>232?255:12+Math.floor(x/3)).toBuffer('image/png'));
  const out=api.enhance(photo,s,240),d=pixels(out),r=x=>d[x*4+240*4*50];
  assert.equal(r(0),0);assert.equal(r(238),255);
  assert.ok(r(175)>80);assert.ok(r(200)<155);
  assert.match(api.describe(photo,s,240),/ombres éclaircies/);
  assert.equal(api.enhance(photo,settings('auto',0),240),photo);
  const adjusted=api.enhance(photo,s,240,false,240,false,68);
  assert.notEqual(adjusted,out);
  const fresh=api.enhance(photo,s,240);
  assert.deepEqual(pixels(fresh),d);
  assert.deepEqual(pixels(api.enhance(photo,s,240,true,240)),d)
});
paint("Auto · bruit et lumière corrigés ensemble, à contraste conservé sur un trait d’un pixel",async()=>{
  let seed=942;
  const raw=image(280,200,(x,y)=>{
    seed=(1664525*seed+1013904223)>>>0;
    return x===135?7:(x<80?26:76)+Math.floor((seed/4294967296-.5)*12)
  });
  const api=make(),img=await canvas.loadImage(raw.toBuffer("image/png")),s=settings('auto',90);
  const after=pixels(api.enhance(img,s,280)),before=pixels(raw);
  function stats(d){
    let a=0,b=0,k=0,line=0;
    for(let y=8;y<192;y++){
      line+=d[4*(280*y+135)]/184;
      for(let x=150;x<=264;x++){
        const v=d[4*(280*y+x)];a+=v;b+=v*v;k++
      }
    }
    return {tone:a/k,noise:Math.sqrt(b/k-(a/k)**2),line}
  }
  const a=stats(before),b=stats(after);
  assert.ok(b.tone>a.tone+12&&b.noise<a.noise*.86&&b.line<=10,JSON.stringify({a,b}));
  assert.match(api.describe(img,s,280),/grain réduit/);
  assert.deepEqual(pixels(raw),before)
});
paint("Auto · respecte les aplats et ne transforme pas les zones transparentes en ombres",async()=>{
  const api=make(),s=settings('auto',100);
  const input=await canvas.loadImage(image(100,100,x=>x<80?[0,0,0,0]:[72,75,71,255]).toBuffer("image/png"));
  assert.equal(api.enhance(input,s,100),input);
  const ready=await canvas.loadImage(image(192,144,x=>x%8<4?47:220).toBuffer("image/png"));
  assert.equal(api.enhance(ready,s,192),ready);
  assert.match(api.describe(ready,s,192),/conservé/);
  const gif=image(96,96,x=>x>50?67:30);api.animation(gif,{});
  assert.doesNotMatch(api.describe(gif,s,96),/ombres éclaircies/)
});
paint("Auto · le même dessin garde son rendu en changeant d’ordre et après éviction du cache",async()=>{
  const api=make(),s=settings('auto',100);
  const read=async n=>canvas.loadImage(image(160,160,(x,y)=>Math.min(255,5+n+x%110+y%4)).toBuffer('image/png'));
  const subject=await read(4),result=api.enhance(subject,s,160),ref=pixels(result);
  for(const n of [120,60,10,140,75])api.enhance(await read(n),s,160);
  const again=api.enhance(subject,s,160);
  assert.notEqual(again,result);assert.deepEqual(pixels(again),ref)
});
