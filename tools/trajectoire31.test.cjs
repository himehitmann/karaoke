'use strict';
const test=require('node:test'),assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const src=fs.readFileSync(process.env.HIME_TRACKING||path.join(__dirname,'..','tracking.js'),'utf8');
const api=Function(src+'\nreturn HimeTrack')();
const follow=fs.readFileSync(path.join(__dirname,'..','follow.js'),'utf8');
const bridge=Function(follow.replace('return {analyse}','return {bridge}')+'\nreturn HimeFollow.bridge')();
const W=200,H=112;
function frame(cx,cy,scale=1,scene=0){
  const data=new Uint8ClampedArray(W*H*4);
  for(let y=0;y<H;y++)for(let x=0;x<W;x++){
    const u=(x-cx)/scale,v=(y-cy)/scale;
    // A nonperiodic, inked crest on a coat, with independent fine and broad detail.
    const texture=124+55*Math.cos(.58*u+.07*v*v)+42*Math.sin(1.43*v-.41*u)+28*Math.sin(.28*v*u);
    const value=u*u+v*v<133?texture:scene?196+14*Math.cos(.71*y+.24*x):33+12*Math.sin(.13*y-.51*x);
    const i=4*(y*W+x);
    data[i]=data[i+1]=data[i+2]=value;data[i+3]=255
  }
  return {data,width:W,height:H}
}
function views(factor){
  return Array.from({length:15},(_,i)=>frame(54+i*5,42+i,1+factor*i/14))
}
function run(bank,api){
   const state=api.create(bank[0],54/W,42/H);
   return bank.slice(1).map((shot,i)=>{
     const p=api.follow(state,shot);
     return {error:Math.hypot(p.x*W-(59+i*5),p.y*H-(43+i)),confidence:p.confidence}
   })
}
test('Trajectoire · zoom progressif et recul du même motif sur un fond fixe',()=>{
  for(const z of [-.32,-.24,0,.24,.32]){
    const bank=views(z),out=run(bank,api);
    for(const p of out){
      assert.ok(p.error<.35,JSON.stringify({z,...p}));
      assert.ok(p.confidence>.6,JSON.stringify({z,...p}))
    }
    const back=run(bank,api);
    assert.deepEqual(out,back)
  }
});
test('Trajectoire · plusieurs allers-retours en zoom sans dérive du point d’origine',()=>{
  const state=api.create(frame(54,42),54/W,42/H);
  for(let i=1;i<=64;i++){
    const scale=1+.22*Math.sin(Math.PI*i/8);
    const x=54+Math.round(9*Math.sin(Math.PI*i/8));
    const p=api.follow(state,frame(x,42,scale));
    assert.ok(Math.hypot(p.x*W-x,p.y*H-42)<.4,JSON.stringify({i,p,x}));
    assert.ok(p.confidence>.5)
  }
});
test('Trajectoire · une coupure prolongée ne raccroche jamais une copie du motif',()=>{
  const state=api.create(frame(54,42),54/W,42/H);
  const last=api.follow(state,frame(59,43));
  for(let i=0;i<8;i++){
    assert.deepEqual(api.follow(state,frame(60+i,43,1,1)),{...last,confidence:0})
  }
  assert.deepEqual(api.follow(state,frame(72,43)),{...last,confidence:0})
});
function trajectory(){
  const times=[.04,.13,.21,.29,.37,.45,.53,.61];
  return times.map(t=>({t,x:.25+.2*t,y:.1+.15*t,confidence:.85}))
}
function hide(path,start,count){
  for(let i=start;i<start+count;i++)Object.assign(path[i],{x:path[start-1].x,y:path[start-1].y,confidence:0})
}
test('Trajectoire · raccord bref aux temps réels, lecture stable quelle que soit la cadence',()=>{
  for(const count of [1,2]){
    const path=trajectory(),expected=trajectory();
    hide(path,3,count);bridge(path,path.map(({t})=>({at:t})));
    for(let i=3;i<3+count;i++){
      assert.ok(Math.abs(path[i].x-expected[i].x)<1e-8);
      assert.ok(Math.abs(path[i].y-expected[i].y)<1e-8);
      assert.ok(path[i].confidence<.2)
    }
    for(const fps of [24,30,60]){
      for(let f=Math.ceil(path[2].t*fps);f<=Math.floor(path[5].t*fps);f++){
        const t=f/fps,p=api.sample(path,t);
        assert.ok(Math.abs(p.x-(.25+.2*t))<1e-8 && Math.abs(p.y-(.1+.15*t))<1e-8)
      }
    }
  }
});
test('Trajectoire · pas de raccord sur boucle, saut, virage, reprise incertaine ou perte prolongée',()=>{
  for(const reason of ['loop','jump','turn','uncertain','length','tail']){
    const path=trajectory(),items=path.map(({t})=>({at:t}));
    hide(path,reason==='tail'?6:3,reason==='length'?3:2);
    if(reason==='loop')items[4].at=0;
    if(reason==='jump')items[4].at=2;
    if(reason==='turn')path[6].x-=.05;
    if(reason==='uncertain')path[5].confidence=.1;
    const before=structuredClone(path);
    bridge(path,items);
    assert.deepEqual(path,before,reason)
  }
});
// Use HIME_TRACKING to compare a previous tracker and HIME_BENCH=1 to enable
// timing. Median wall time excludes generation and video decoding. No absolute
// performance threshold because the suite can run on very different machines.
if(process.env.HIME_BENCH==='1')test('Chrono · temps de suivi par image 200 × 112',t=>{
  for(const [name,bank] of [['déplacement',views(0)],['recul',views(-.32)],['fixe',Array(15).fill(frame(54,42))]]){
    const times=[];
    let samples;
    for(let i=0;i<18;i++){
      const before=performance.now();
      samples=run(bank,api);
      if(i>=3)times.push((performance.now()-before)/14)
    }
    times.sort((a,b)=>a-b);
    t.diagnostic(name+' · '+times[7].toFixed(3)+' ms/image · '+samples.filter(p=>!p.confidence).length+' pertes sur 14 images')
  }
});
