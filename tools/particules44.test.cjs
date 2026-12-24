'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const {createCanvas}=require('@napi-rs/canvas');
const source=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
const html=fs.readFileSync(path.join(__dirname,'..','index.html'),'utf8');
function part(a,b){
  const begin=source.indexOf(a),end=source.indexOf(b,begin+1);
  assert.ok(begin>=0&&end>begin);
  return source.slice(begin,end)
}
const {drawParticles,particleKinds}=Function('document',[
  part('const clamp =','const uid ='),
  part('function mixHex(','function tintFrom('),
  part('const particleSprites','function measureRhythm('),
  'return {drawParticles,particleKinds}'
].join('\n'))({createElement:()=>createCanvas(2,2)});
const kinds=['spectral','rings','confetti','scratches'];
const base={particleDensity:40,particleSize:85,particleSpeed:80,particleColor:"auto",particleOpacity:55,particleGlow:70,layout:"caption-film"};
function render(kind,time,beat=0,over={},w=640,h=360){
  const canvas=createCanvas(w,h),ctx=canvas.getContext("2d");
  ctx.fillStyle=over.layout==='vinyl-airy'?'#fffcf3':'#090914';
  ctx.fillRect(0,0,w,h);
  drawParticles(ctx,canvas,time,{...base,particleKind:kind,...over},beat);
  assert.equal(ctx.globalCompositeOperation,'source-over');
  assert.equal(ctx.globalAlpha,1);
  const m=ctx.getTransform();assert.deepEqual([m.a,m.b,m.c,m.d,m.e,m.f],[1,0,0,1,0,0]);
  return canvas
}
const pixels=(...args)=>Buffer.from(render(...args).data());
test('Particules · chaque effet du menu reste accessible et les ressources externes sont facultatives',()=>{
  const menu=html.match(/<select id="particleKind">([\s\S]*?)<\/select>/)[1];
  const options=Array.from(menu.matchAll(/<option value="(.+?)">/g),m=>m[1]);
  assert.deepEqual(options.sort(),particleKinds.slice().sort());
  assert.match(html.slice(html.indexOf('id="panel-looks"'),html.indexOf('id="panel-clips"')),/id="particlesEnabled"[\s\S]*id="particleKind"/);
  assert.ok(html.includes('https://drive.google.com/drive/folders/1vWcNfbePvlvB32ocY_IiDF6d_nUl9w72'));
  assert.ok(source.includes('$("particleKind").textContent'));
});
test('Neige, pétales et paillettes suivent le temps et disparaissent sur demande',()=>{
  const all=['snow','powder','petals','sparkle'];
  for(const layout of ['winter-player','window-player','sky-player','cd-astral']){
    const off=pixels("none",0,0,{layout}),seen=[off];
    for (const kind of all) {
      const frame=pixels(kind,2,0,{layout});
      assert.ok(seen.every(other=>!frame.equals(other)),layout+' '+kind);
      assert.ok(!frame.equals(pixels(kind,4,0,{layout})));
      assert.ok(frame.equals(pixels(kind,2,0,{layout})));
      assert.ok(off.equals(pixels(kind,2,0,{layout,particleOpacity:0})));
      seen.push(frame)
    }
  }
});
for(const kind of kinds)test(kind+' · temps absolu, couleur, intensité, arrêt et réduction du mouvement',()=>{
  const still=pixels(kind,2.1);
  assert.ok(!still.equals(pixels(kind,2.1,1)));
  assert.ok(!still.equals(pixels(kind,2.1,0,{particleColor:'custom',particleCustom:'#65de23'})));
  assert.ok(!still.equals(pixels(kind,3.8)));
  assert.deepEqual(still,pixels(kind,2.1));
  assert.deepEqual(pixels(kind,2.1,0,{particleOpacity:0}),pixels("none",2.1));
  assert.deepEqual(pixels(kind,1,0,{particleSpeed:0}),pixels(kind,8,0,{particleSpeed:0}));
  assert.deepEqual(pixels(kind,1,1,{calmCuts:true}),pixels(kind,7,0,{calmCuts:true}));
  for(const [w,h] of [[320,180],[240,240],[180,320]]){
    const white={layout:"vinyl-airy"};
    assert.ok(!pixels(kind,5.1,0,white,w,h).equals(pixels("none",5.1,0,white,w,h)))
  }
});
if(process.env.HIME_OVERLAY_SHEET){
  const cv=createCanvas(1280,720),ctx=cv.getContext("2d");
  kinds.forEach((kind,i)=>ctx.drawImage(render(kind,2.1),i%2*640,Math.floor(i/2)*360));
  fs.writeFileSync(process.env.HIME_OVERLAY_SHEET,cv.toBuffer('image/png'))
}
