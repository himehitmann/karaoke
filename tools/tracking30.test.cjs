'use strict';
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),path=require('node:path');
const {create,follow,sample}=Function(fs.readFileSync(path.join(__dirname,'..','tracking.js'),'utf8')+
  '\nreturn HimeTrack')();
const W=200,H=112;
function frame(pixel,width=W,height=H){
  const data=new Uint8ClampedArray(width*height*4);
  for(let y=0;y<height;y++)for(let x=0;x<width;x++){
    const value=pixel(x,y),i=4*(y*width+x);
    if(typeof value==='number'){
      data[i]=data[i+1]=data[i+2]=value;data[i+3]=255
    }else data.set(value,i)
  }
  return {data,width,height}
}
function texture(x,y){
  const hash=Math.imul(x+971,299311)^Math.imul(y+321,1215147);
  return Math.imul(hash^(hash>>>16),0x45d9f3b)>>>24
}
function shot(cx,cy,{gain=1,bias=0,background=(x,y)=>40+texture(x,y)*.16,noise=0}={}){
  return frame((x,y)=>{
    const dx=x-cx,dy=y-cy;
    const object=dx*dx+dy*dy<=38;
    const v=object?(dx>0 && dy<-1?45:175+texture(dx,dy)*.26):background(x,y);
    return v*gain+bias+noise*(texture(y,x)/255-.5)
  })
}
function close(point,x,y,tolerance=.55){
  assert.ok(Math.hypot(point.x*W-x,point.y*H-y)<=tolerance,
    JSON.stringify({actual:[point.x*W,point.y*H],expected:[x,y]}));
  assert.ok(point.confidence>=0 && point.confidence<=1)
}

test('Suivi · un seul repère pour les deux sens, départ fractionnaire et point décentré',()=>{
  const first=shot(101,58),copy=first.data.slice(),x=103.2,y=57.8;
  for(const direction of [1,-1]){
    const state=create(first,x/W,y/H);
    for(let i=0;i<6;i++){
      const dx=direction*13*i,dy=-direction*5*i;
      const out=follow(state,shot(101+dx,58+dy));
      close(out,x+dx,y+dy);
      assert.ok(out.confidence>.78)
    }
  }
  assert.deepEqual(first.data,copy)
});
test('Suivi · contraste, exposition et bruit sur un fond en mouvement inverse',()=>{
  const state=create(shot(41,36),41/W,36/H);
  for(let i=1;i<=12;i++){
    const x=41+i*7,y=36+Math.round(9*Math.sin(i*.65));
    const out=follow(state,shot(x,y,{gain:.52+i*.035,bias:55-i,noise:13,
      background:(a,b)=>35+texture(a+i*4,b)*.24}));
    close(out,x,y);
    assert.ok(out.confidence>.55)
  }
});
test('Suivi · panoramique texturé rapide sans faux changement de plan',()=>{
  const view=(dx,dy)=>frame((x,y)=>texture(x+dx,y+dy));
  const state=create(view(0,0),.5,.5);
  for(let i=1;i<=3;i++){
    const out=follow(state,view(27*i,9*i));
    close(out,100-27*i,56-9*i);
    assert.ok(out.confidence>.85)
  }
});
test('Suivi · motifs répétitifs ambigus, pas de saut vers une autre copie',()=>{
  const repeated=(dx,dy)=>frame((x,y)=>
    ((Math.imul(x+dx+971,299311)^Math.imul(y+dy+321,1215147))>>>6)&255);
  const state=create(repeated(0,0),.5,.5);
  assert.deepEqual(follow(state,repeated(27,9)),{x:.5,y:.5,confidence:0})
});
test('Suivi · masque temporaire, conservation du dernier point et reprise sans dérive',()=>{
  const state=create(shot(50,60),50/W,60/H);
  const good=follow(state,shot(59,64));
  close(good,59,64);
  const hide=shot(-50,-50);
  for(let i=0;i<4;i++)assert.deepEqual(follow(state,hide),{...good,confidence:0});
  const found=follow(state,shot(96,70));
  close(found,96,70);
  assert.ok(found.confidence>.65)
});
test('Suivi · rejet d’un faux raccord avec le même motif sur un autre plan',()=>{
  const state=create(shot(84,56),84/W,.5);
  const cut=shot(103,46,{background:(x,y)=>130+texture(y+50,x)*.45});
  for(let i=0;i<3;i++)assert.deepEqual(follow(state,cut),{x:84/W,y:.5,confidence:0});
  close(follow(state,shot(88,56)),88,56)
});
test('Suivi · aucune dérive sur un plan fixe, une zone vide ou des données absentes',()=>{
  const first=shot(97,46),state=create(first,97/W,46/H);
  const still={x:97/W,y:46/H,confidence:1};
  for(let i=0;i<23;i++)assert.deepEqual(follow(state,first),still);
  for(const f of [null,{width:W,height:H,data:[]},frame(()=>23),frame(()=>23,13,16)]){
    assert.deepEqual(follow(state,f),{...still,confidence:0});
    assert.deepEqual(follow(create(f,.25,.13),first),{x:.25,y:.13,confidence:0})
  }
  assert.deepEqual(follow(state,first),still)
});
test('Suivi · contour alpha noir, couleur à luminance égale et aplat large',()=>{
  for(const [paint,r] of [
    [hit=>hit?[0,0,0,255]:[0,0,0,0],5],
    [hit=>hit?[255,0,0,255]:[0,130,0,255],5],
    [hit=>hit?180:60,13]
  ]){
    const view=cx=>frame((x,y)=>paint((x-cx)**2+(y-43)**2<=r*r));
    const state=create(view(45),45/W,43/H),out=follow(state,view(62));
    close(out,62,43);
    assert.ok(out.confidence>.6)
  }
});
test('Suivi · point proche du bord et cadres verticaux',()=>{
  const view=dx=>frame((x,y)=>texture(x+dx,y),H,W);
  const state=create(view(0),.01,.92);
  const out=follow(state,view(-9));
  assert.ok(Math.abs((out.x-.01)*H-9)<.1);
  assert.ok(Math.abs(out.y-.92)<.001);
  assert.ok(out.confidence>.85)
});
test('Trajectoire · interpolation au temps réel, bornes et vitesse constante',()=>{
  assert.equal(sample([],1),null);
  const path=[0,.1,.4,.7,1].map(t=>Object.freeze({t,x:t,y:1-t,confidence:.7}));
  Object.freeze(path);
  for(const time of [-2,0,.03,.1,.28,.7,.81,1,7]){
    const out=sample(path,time),goal=Math.max(0,Math.min(time,1));
    assert.ok(Math.abs(out.x-goal)<1e-8 && Math.abs(out.y+goal-1)<1e-8);
    assert.ok(Math.abs(out.confidence-.7)<1e-8)
  }
  assert.deepEqual(sample([{x:.3,y:.1,t:0}],.1),{x:.3,y:.1,confidence:1})
});
test('Trajectoire · virage, arrêt et perte de confiance sans dépassement',()=>{
  const path=[[0,.1,1],[.2,.7,1],[.3,.5,1],[.8,.5,0],[1,.35,1]]
    .map(([t,x,confidence])=>({t,x,y:.4,confidence}));
  for(let i=1;i<path.length;i++){
    const a=path[i-1],b=path[i];
    for(let n=0;n<50;n++){
      const out=sample(path,a.t+(b.t-a.t)*n/50);
      assert.ok(out.x>=Math.min(a.x,b.x)-1e-10 && out.x<=Math.max(a.x,b.x)+1e-10);
      assert.equal(out.y,.4)
    }
  }
  assert.equal(sample(path,.8).confidence,0);
  assert.ok(Math.abs(sample(path,.9).confidence-.5)<1e-10);
  assert.ok(.7-sample(path,.2-1e-5).x<1e-7)
});
