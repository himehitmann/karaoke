'use strict';
// HIME_OUTPUT=./renders node --test tools/vertical24.test.cjs
const fs=require("node:fs"),path=require("node:path"),vm=require("node:vm");
const test=require("node:test"),assert=require("node:assert/strict");
const {createCanvas}=require("@napi-rs/canvas");
const file=process.env.HIME_STUDIO||path.join(__dirname,"..","studio.js");
const source=fs.readFileSync(file,"utf8");
const part=(start,end)=>source.slice(source.indexOf(start),source.indexOf(end,source.indexOf(start)+1));
const api=vm.runInNewContext([
  part('const clamp =','const uid ='),
  part('function himeFindCut(','function himeSource('),
  part('const himeTransitions=','const himeQuickChanges='),
  '({himeStyleDefaults,himeCutEnvelope,himeCutDraw})'
].join('\n;\n'),{himeHasEdit:tr=>tr.cuts?.length>0,himePlan:tr=>tr.cuts,document:{createElement:()=>createCanvas(1,1)}});
const tr={duration:2,cuts:[{t:0,duration:1,energy:1},{t:1,duration:1,energy:1}]};
const s={cutFx:'vertical',cutPower:100,grade:'raw',pulseMode:'strong'};
function frame(t,over={},w=180,h=320){
  const cv=createCanvas(w,h),c=cv.getContext('2d');
  const pic=createCanvas(w,h),g=pic.getContext('2d'),night=t>=1;
  g.fillStyle=night?'#072344':'#7a3148';g.fillRect(0,0,w,h);
  g.fillStyle=night?'#247cc5':'#e66548';g.beginPath();g.arc(w*.55,h*.36,w*.41,0,Math.PI*2);g.fill();
  g.fillStyle=night?'#3ef6ef':'#ffd396';
  for(let i=0;i<18;i++)for(let j=0;j<20;j++){
    if((i*5+j*7)%11>2)g.fillRect(w*i/18,h*(j+.5)/20,w/29,h/41)
  }
  g.fillStyle="#fff";g.font="bold "+Math.round(w*.28)+"px sans-serif";
  g.textAlign="center";g.textBaseline="middle";g.fillText(night?"02":"01",w/2,h/2);
  let paints=0;
  api.himeCutDraw(c,w,h,tr,t,{...s,...over},()=>{paints++;c.drawImage(pic,0,0)});
  assert.equal(c.globalAlpha,1);assert.equal(c.globalCompositeOperation,'source-over');
  const m=c.getTransform();assert.deepEqual([m.a,m.b,m.c,m.d,m.e,m.f],[1,0,0,1,0,0]);
  assert.ok(paints>=1&&paints<=3);
  return {cv,paints,p:Buffer.from(cv.data())}
}
test("Filé vertical · menu, validation, bornes réelles et absence de déclenchement sans montage",()=>{
  const html=fs.readFileSync(path.join(path.dirname(file),'index.html'),'utf8');
  assert.match(html,/<select id="cutFx">[^]*?<option value="vertical">Filé vertical<\/option>/);
  const state={...s};api.himeStyleDefaults(state);assert.equal(state.cutFx,'vertical');
  assert.equal(api.himeCutEnvelope({},.99,s).gain,0);
  for(const t of [0,.5,.819,1.241,1.999]){
    const f=frame(t);assert.equal(f.paints,1);assert.equal(f.p.equals(frame(t,{cutFx:'none'}).p),true)
  }
  assert.equal(api.himeCutEnvelope(tr,.99,s).dir,-1);
  assert.equal(api.himeCutEnvelope(tr,1.01,s).dir,1);
});
test("Filé vertical · variation verticale atténuée, opacité, couleurs et réduction de mouvement",()=>{
  function stats(p,w){
    let x=0,y=0,l=0;
    for(let i=4*w;i<p.length;i+=4){
      assert.equal(p[i+3],255);
      x+=Math.abs(p[i+1]-p[i-3]);y+=Math.abs(p[i+1]-p[i+1-w*4]);l+=p[i]+p[i+1]+p[i+2]
    }
    return {ratio:y/x,l}
  }
  for(const [w,h] of [[180,320],[320,180],[720,1280]]){
    const show=over=>frame(1,over,w,h);
    const ref=show({cutFx:"none"}),peak=show({}),calm=show({calmCuts:true});
    const body=stats(ref.p,w),trail=stats(peak.p,w);
    assert.ok(trail.ratio<body.ratio*.5);
    assert.ok(trail.l<body.l*.9&&trail.l>body.l*.25);
    assert.equal(calm.paints,1);assert.equal(show({cutPower:0}).p.equals(ref.p),true);
    assert.ok(Math.abs(stats(calm.p,w).ratio/body.ratio-1)<.05)
  }
});
test("Filé vertical · même rendu après retour arrière, planche chronologique facultative",()=>{
  const times=[.81,.89,.95,.995,1,1.07,1.15,1.25];
  const frames=times.map(t=>frame(t));
  for(let i=times.length-1;i>=0;i--)assert.ok(frame(times[i]).p.equals(frames[i].p));
  if(!process.env.HIME_OUTPUT)return;
  const cv=createCanvas(times.length*184,350),c=cv.getContext('2d');
  c.fillStyle='#14111f';c.fillRect(0,0,cv.width,350);c.fillStyle="#fff";c.font="15px sans-serif";
  frames.forEach(({cv},i)=>{c.drawImage(cv,i*184,0);c.fillText(Math.round((times[i]-1)*1000)+" ms",i*184+12,341)});
  fs.mkdirSync(process.env.HIME_OUTPUT,{recursive:true});
  fs.writeFileSync(path.join(process.env.HIME_OUTPUT,"vertical24.png"),cv.toBuffer('image/png'))
});
test("Papier, pellicule et lentille · raccords visibles à puissance moyenne et neutres hors coupe",()=>{
  const html=fs.readFileSync(path.join(path.dirname(file),'index.html'),'utf8');
  for(const cutFx of ["rip","loupe","burn"]){
    const settings={...s,cutFx,cutPower:75};api.himeStyleDefaults(settings);
    assert.equal(settings.cutFx,cutFx);
    assert.ok(html.includes('<option value="'+cutFx+'">'));
    for(const [w,h] of [[320,180],[180,320]]){
      const still=t=>frame(t,{cutFx:"none"},w,h).p;
      const shot=t=>frame(t,settings,w,h).p;
      const before=shot(.91),after=shot(1.11);
      assert.ok(!before.equals(still(.91))&&!after.equals(still(1.11)));
      assert.ok(shot(.91).equals(before));
      assert.ok(shot(.51).equals(still(.51))&&shot(1.49).equals(still(1.49)));
      if(cutFx==="rip")assert.ok(shot(.999).equals(shot(1.001)),"À la jonction, les deux plans sont entièrement masqués")
    }
  }
});
test("Filé tramé et Bleu acier · coupe vidéo, intensité, palette et déplacement de la tête de lecture",()=>{
  const effect={cutFx:"raster",grade:"steel"};
  const state={...s,...effect};
  api.himeStyleDefaults(state);
  assert.equal(state.cutFx,"raster");assert.equal(state.grade,"steel");
  for(const [w,h] of [[180,320],[320,180],[240,240]]){
    const sample=(t,settings={})=>frame(t,{...effect,...settings},w,h);
    const raw=sample(.5,{grade:"raw",cutFx:"none"});
    const idle=sample(.5);
    assert.equal(idle.paints,1);
    assert.ok(!idle.p.equals(raw.p));
    assert.ok(sample(.5,{cutFx:"none"}).p.equals(idle.p));
    for(const t of [.96,1.04]){
      const current=sample(t);
      assert.equal(current.paints,2);
      assert.ok(!current.p.equals(sample(t,{cutFx:"none"}).p));
      assert.ok(sample(t,{cutPower:0}).p.equals(sample(t,{cutFx:"none",grade:"raw"}).p));
      assert.equal(sample(t,{calmCuts:true}).paints,1);
      assert.ok(current.p.equals(sample(t).p))
    }
  }
});
