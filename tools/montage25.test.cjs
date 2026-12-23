'use strict';
// Exercise the production clock and cut planner without browser mocks.
const fs=require('node:fs'),path=require('node:path');
const assert=require('node:assert/strict'),test=require('node:test');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
const read=(a,b)=>{const start=src.indexOf(a),end=src.indexOf(b,start+1);assert.ok(start>=0&&end>start);return src.slice(start,end)};
const {himeStoryCuts,himeMakeCuts}=Function(
  read('const clamp =','const uid =')+'\n'+read('function himeMakeCuts(','function himePlan(')+
  '\nreturn {himeStoryCuts,himeMakeCuts}')();
const pulse=(count=32,period=.5)=>({bpm:60/period,confidence:.95,beats:Array.from({length:count},(_,i)=>({
  t:i*period,strong:i%4===0,strength:i%4===0?1:.6,energy:.15
}))});
const takes=lengths=>lengths.map((d,i)=>({duration:d+.4,id:'clip'+i,
  start:.06,end:d+.31,scenes:[{start:.2,end:d+.2,motion:i%2}]}));
function verify(cuts,clips,duration){
  let t=0;
  for(const cut of cuts){
    const c=clips[cut.clip],a=c.start+cut.indexInClip;
    assert.ok(Math.abs(t-cut.t)<1e-7 && cut.duration>0);
    assert.ok(c.scenes.some(s=>a>=s.start-1e-7 && a+cut.duration<=s.end+1e-7));
    t+=cut.duration
  }
  assert.ok(Math.abs(t-duration)<1e-7)
}
test('Cadences fixes · une attaque manquante ou une subdivision ne décale plus le reste du refrain',()=>{
  const base=pulse(),mistakes=[
    base.beats.filter(x=>x.t!==1.5),
    [...base.beats.slice(0,3),{t:1.25,strength:.22},...base.beats.slice(3)]
  ];
  for(const beats of mistakes){
    for(const mode of ['2','4','8']){
      const cuts=himeMakeCuts({...base,beats},16,[20,20],mode);
      assert.deepEqual(cuts.map(c=>c.t),Array.from({length:32/+mode},(_,i)=>i*(+mode)*.5))
    }
  }
  const sparse={...base,beats:base.beats.filter(b=>b.t!==4)};
  const cuts=himeMakeCuts(sparse,16,[20,20],'4');
  assert.deepEqual(cuts.map(c=>c.t),[0,2,6,8,10,12,14])
});
test('Impacts · priorité à la reprise devant un accent distant de 300 ms, puis au choix manuel',()=>{
  const map={beats:[{t:.8,strong:true},{t:1.1,strong:true,drop:true},{t:2.1,strong:true}]};
  const shots=manual=>himeMakeCuts(map,3,[4,4],'strong',0,manual).map(s=>s.t);
  assert.deepEqual(shots([]),[0,1.1,2.1]);assert.deepEqual(shots([1.13]),[0,1.13,2.1])
});
test('Plans de 1,5 et 0,9 s · alternance sur les vrais temps sans saut hors des scènes analysées',t=>{
  for(const lengths of [[1.5,.9],[2.5,1.5],[1.9,1.5],[9,1.2]]){
    const map=pulse(),clips=takes(lengths);
    const plan=himeStoryCuts(map,16,clips,'flow',0);
    verify(plan,clips,16);
    const repeats=plan.filter((c,i)=>i && c.clip===plan[i-1].clip).length;
    const off=plan.filter(c=>!map.beats.some(b=>Math.abs(b.t-c.t)<1e-7)).length;
    t.diagnostic(lengths.join(' / ')+' s · '+plan.length+' plans, '+repeats+' répétitions immédiates, '+off+' coupes hors temps');
    assert.equal(repeats,0);assert.equal(off,0);assert.ok(plan.every(c=>c.duration>=.49));
    const beats=plan.map(c=>c.t);
    for(let i=0;i<16;i+=4)assert.ok(beats.includes(i));
    assert.deepEqual(beats,himeStoryCuts(map,16,clips,'flow',1).map(c=>c.t))
  }
});
test('Un fichier multi-scène · varier les passages sans faire réapparaître les bords noirs',()=>{
  const clip={id:'a',duration:16,start:0,end:16,scenes:[{start:.2,end:6.4,motion:0},{start:7,end:14,motion:1}]};
  const map=pulse();map.beats.forEach(b=>b.energy=0);
  const cuts=himeStoryCuts(map,16,[clip],'flow',0);
  verify(cuts,[clip],16);
  assert.deepEqual(cuts.map(c=>Number(c.indexInClip>=7)),[0,1,0,1])
});
test('Montage sur les paroles, épinglé ou manuel · les coupes ajoutées respectent chaque frontière protégée',t=>{
  const clips=takes([1.5,.9]),map=pulse(),locks=[{t:6,id:'clip0',length:1.3,source:.26}],manual=[2.18,13.3];
  const lines=[{t:1.04},{t:4.22},{t:6.6},{t:9.1},{t:11.2}];
  for(const mode of ['line','rise','flow']){
    let expected;
    for(let seed=0;seed<6;seed++){
      const cuts=himeStoryCuts(map,16,clips,mode,seed,manual,locks,lines);
      verify(cuts,clips,16);
      const points=cuts.map(c=>c.t);
      for(const x of [...manual,6,7.3,...(mode==='line'?[1,4.22,9,11.2]:[])])assert.ok(points.includes(x),x);
      assert.ok(!points.some(x=>x>6&&x<7.3));
      const fixed=cuts.filter(c=>c.locked);assert.equal(fixed.length,1);assert.equal(fixed[0].clip,0);
      assert.ok(Math.abs(fixed[0].indexInClip-.20)<1e-7);
      if(!expected)expected=points;else assert.deepEqual(points,expected)
    }
  }
  t.diagnostic('18 variations, trois cadences, deux repères libres et un plan épinglé.')
});
test('Tempos variés, passages courts et silences · couverture continue avec variations reproductibles',()=>{
  for(const period of [.29,.333,60/128,.69,.97])for(const scale of [.14,.39,.8,1.22,2.6])for(const mode of ['line','rise','flow']){
    const map=pulse(80,period);
    map.beats=map.beats.filter(b=>b.t<7 || b.t>12);
    const clips=takes([scale,.6+scale/2,1.4*scale]);
    const plan=seed=>himeStoryCuts(map,21.04,clips,mode,seed,[],[],[{t:4.6},{t:7.55},{t:13.12}]);
    const cuts=plan(0);verify(cuts,clips,21.04);
    assert.deepEqual(cuts.map(c=>c.t),plan(2).map(c=>c.t))
  }
});
