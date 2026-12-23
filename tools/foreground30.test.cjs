'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(path.join(__dirname,'..','foreground.js'),'utf8');
const {mask}=Function(src+'\nreturn HimeForeground')();
function frame(fn,width=160,height=90){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const c=fn(x,y);
    data.set(typeof c==='number'?[c,c,c,255]:c.length===3?[...c,255]:c,4*(x+y*width))
  }
  return {data,width,height}
}
function noise(seed=721){
  return ()=>{seed=(1664525*seed+1013904223)>>>0;return seed/2**32-.5}
}
function quality(a,fn){
  assert.ok(a&&a.confidence>0&&a.confidence<=1);
  assert.ok(a.data instanceof Uint8ClampedArray);
  assert.equal(a.data.length,a.width*a.height);
  let union=0,intersection=0;
  for(let y=0;y<a.height;y++)for(let x=0;x<a.width;x++){
    const hit=a.data[y*a.width+x]>127,expected=fn(x,y);
    if(hit||expected)union++;
    if(hit&&expected)intersection++
  }
  return intersection/union
}
const body=(x,y)=>(x-80)**2+(y-28)**2<18**2?1:y>41&&Math.abs(x-80)<22+(y-41)*.37?2:0;
test('Détourage · repli sans sujet, sur fond uni, bruit, dégradé et bandes',()=>{
  const rand=noise();
  for(const f of [null,{},frame(()=>140,5,20),{width:9,height:9,data:[0]},
    frame(()=>[190,40,120,0]),frame(()=>140),frame(()=>rand()*210+128),
    frame((x,y)=>x+y),frame((x,y)=>y<9||y>=81?0:180),frame((x,y)=>body(x,y)?15:12)]){
    assert.equal(mask(f),null);
    assert.equal(mask(f,{x:.5,y:.5}),null)
  }
});
test('Détourage · silhouette multicolore sur dégradé bruité, buste jusqu’au bord',()=>{
  const rand=noise();
  const f=frame((x,y)=>body(x,y)===1?[210,150,105]:body(x,y)?[40,50,180]:96+x*.18+rand()*36);
  const a=mask(f);
  assert.ok(quality(a,body)>.93);
  assert.equal(a.data[89*160+80],255);
  assert.equal(a.data[5*160+80],0)
});
test('Détourage · priorité centrale ou région du clic même si les couleurs sont identiques',()=>{
  const main=(x,y)=>(x-80)**2+(y-44)**2<18**2;
  const other=(x,y)=>(x-25)**2+(y-40)**2<22**2;
  const f=frame((x,y)=>main(x,y)||other(x,y)?[250,50,100]:[30,115,100]);
  assert.ok(quality(mask(f),main)>.96);
  assert.ok(quality(mask(f,{x:.17,y:.42}),other)>.96);
  assert.equal(mask(f,{x:.98,y:.75}),null)
});
test('Détourage · les petits trous se referment, une ouverture large reste visible, bord progressif',()=>{
  const box=(x,y)=>Math.abs(x-80)<28&&Math.abs(y-45)<30&&((x-80)**2+(y-45)**2)>9**2;
  const a=mask(frame((x,y)=>box(x,y)&&((x-65)**2+(y-35)**2)>3**2?214:55));
  assert.ok(quality(a,box)>.95);
  assert.equal(a.data[65+35*160],255);
  assert.equal(a.data[80+45*160],0);
  const line=a.data.slice(45*160+51,45*160+55);
  assert.ok(line[0]===0&&line[1]>0&&line[1]<line[2]&&line[2]<255&&line[3]===255)
});
test('Détourage · cadre vertical, transparence native et pixels identiques en RVB',()=>{
  const shape=(x,y)=>((x-43)/25)**2+((y-77)/47)**2<1;
  const f=frame((x,y)=>[5,5,5,shape(x,y)?213:0],90,160);
  const a=mask(f);
  assert.equal(a.width,90);assert.equal(a.height,160);
  assert.ok(quality(a,shape)>.96);
  assert.ok(a.data.every((v,i)=>v<=f.data[4*i+3]))
});
test('Détourage · résultats indépendants entre deux plans, une rotation et un retour arrière',()=>{
  const f=frame((x,y)=>body(x,y)?200:13),copy=f.data.slice();
  const a=mask(f),before=a.data.slice();
  mask(frame((x,y)=>x>40&&x<82&&y<50?50:215));
  mask(frame((x,y)=>x>22&&x<50&&y>20?200:28,90,160));
  assert.deepEqual(a.data,before);assert.deepEqual(f.data,copy);
  const b=mask(f);
  assert.notEqual(a.data,b.data);assert.deepEqual(a,b)
});
