'use strict';
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(path.join(__dirname,'..','foreground.js'),'utf8');
const {mask}=Function(src+'\nreturn HimeForeground')();
function frame(fn,w=160,h=90){
  const data=new Uint8ClampedArray(w*h*4);
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const c=fn(x,y);
    data.set(typeof c==='number'?[c,c,c,255]:[...c,255],4*(y*w+x))
  }
  return {data,width:w,height:h}
}
function coverage(output,inside){
  assert.ok(output,'Aucune région détectée');
  let hit=0,all=0;
  const {width:w,height:h,data}=output;
  for(let y=0;y<h;y++)for(let x=0;x<w;x++){
    const actual=data[y*w+x]>=128,target=inside(x,y);
    if(actual||target)all++;
    if(actual&&target)hit++
  }
  return hit/all
}
const tiles=(x,y)=>(Math.floor(x/8)+Math.floor(y/7))%2?[78,100,136]:[40,150,100];
const windows=(x,y)=>x%17<2||y%14<3?175:55+Math.sin(y*.08)*10;
const stripes=x=>x%19<3?120:50;
const drawing=(x,y)=>[x%39*2,y%21*3,40+Math.sin(x*.15)*40];
const slope=(x,y)=>40+x*.7+y*.3;
test('Détourage · un décor cloisonné ne fait pas partie du buste',()=>{
  const body=(x,y)=>(x-80)**2+(y-28)**2<18**2?1:y>41&&Math.abs(x-80)<22+(y-41)*.37?2:0;
  for(const bg of [tiles,windows,stripes,drawing]){
    const f=frame((x,y)=>body(x,y)===1?[210,150,105]:body(x,y)?[40,50,180]:bg(x,y));
    for(const a of [null,{x:.5,y:.29}]){
      assert.ok(coverage(mask(f,a),body)>.97,bg.name)
    }
  }
});
test('Détourage · choix d’un seul sujet périphérique qui se déplace devant le damier',()=>{
  const area=(x,y,cx)=>(x-cx)**2+(y-38)**2<18**2;
  for(const cx of [27,38,122,130]){
    const f=frame((x,y)=>area(x,y,cx)||area(x,y,80)?[245,92,77]:tiles(x,y));
    const a=mask(f,{x:cx/160,y:38/90});
    assert.ok(coverage(a,(x,y)=>area(x,y,cx))>.96);
    assert.equal(a.data[38*160+80],0)
  }
});
test('Détourage · un dégradé qui croise la couleur du sujet ne perce pas la silhouette',()=>{
  for(const cx of [78,84,89,95,100]){
    const region=(x,y)=>((x-cx)/30)**2+((y-45)/24)**2<1;
    const f=frame((x,y)=>region(x,y)?117:slope(x,y));
    assert.ok(coverage(mask(f,{x:cx/160,y:.5}),region)>.97)
  }
});
test('Détourage · transition progressive sur trois pixels et arrière-plan en pente',()=>{
  const dist=(x,y)=>Math.hypot(x-80,y-45);
  const f=frame((x,y)=>{
    const a=Math.max(0,Math.min(1,.5+(26-dist(x,y))/3));
    return [208,120,164].map(c=>a*c+(1-a)*(95+.5*x+.35*y))
  });
  const a=mask(f,{x:.38,y:.41});
  assert.ok(coverage(a,(x,y)=>dist(x,y)<26)>.9);
  assert.ok(a.data.some(value=>value>0&&value<255))
});
test('Détourage · motifs seuls, dégradés, points et fenêtres en série restent sans masque',()=>{
  const pile=[tiles,drawing,windows,stripes,slope];
  for(const r of [14,23,34]){
    pile.push((x,y)=>x%r<r/4||y%r<r/4?54:201);
    pile.push((x,y)=>((x%r-r/2)**2+(y%r-r/2)**2)<r*r/9?91:204)
  }
  for(const fn of pile){
    const f=frame(fn);
    for(const a of [null,{x:.24,y:.54},{x:.85,y:.725}])assert.equal(mask(f,a),null)
  }
});
