'use strict';
// Reproduce any failure by re-running this file with the same seed.
// No media or project files are needed. All times are in seconds.
const fs=require('node:fs'),path=require('node:path'),assert=require('node:assert/strict');
const src=fs.readFileSync(process.env.HIME_STUDIO||path.join(__dirname,'..','studio.js'),'utf8');
function part(start,end){
  const a=src.indexOf(start),b=src.indexOf(end,a+start.length);
  assert.ok(a>=0&&b>a,start+' / '+end);
  return src.slice(a,b)
}
const {himeStoryCuts,himeRampTime}=Function([
  part('const clamp =','const uid ='),
  part('function himeMakeCuts(','function himePlan('),
  'return {himeStoryCuts,himeRampTime}'
].join('\n'))();
const seed=12003897,iterations=2000,tolerance=1e-6;
let state=seed,shots=0,peaks=0;
const random=()=>((state=(Math.imul(state,1664525)+1013904223)>>>0)/4294967296);
for(let i=0;i<iterations;i++){
  const mode=process.argv.includes('--story')?'story':['amv','velocity','cinema','lyrics'][i%4];
  const duration=.5+random()*55,period=.25+random()*.85;
  const clips=Array.from({length:1+Math.floor(random()*5)},(_,j)=>{
    const start=random()*.2,end=start+.12+random()*12;
    return {id:String(j),start,end,duration:end+.02,
      scenes:[{start,end,motion:random(),peak:start+(end-start)*random()}]}
  });
  const beats=[],cues=[];
  for(let t=0;t<duration;t+=period){
    if(random()>.1)beats.push({t,energy:random(),strong:random()>.7,drop:random()>.94})
  }
  for(let t=.34;t<duration;t+=.1+random()*3)cues.push(mode==='story'?{t,text:'motif'+(cues.length%5),e:t+.35}:{t,text:'x'});
  const plan=himeStoryCuts({bpm:60/period,beats},duration,clips,mode,i%9,[],[],cues);
  const label=mode+' #'+i;
  let time=0;
  for(const cut of plan){
    const where=label+' @ '+time;
    assert.ok(Math.abs(time-cut.t)<tolerance && cut.duration>0,'Continuité '+where);
    const video=clips[cut.clip];
    assert.ok(video && cut.indexInClip>=0 &&
      video.start+cut.indexInClip+cut.duration<=video.end+tolerance,'Bornes '+where);
    if(cut.syncAt!=null){
      const offset=himeRampTime(cut.syncAt-cut.t,cut.duration,cut.ramp||0);
      const sourceTime=video.start+cut.indexInClip+offset;
      assert.ok(Math.abs(video.scenes[0].peak-sourceTime)<tolerance,'Mouvement '+where);
      peaks++
    }
    shots++;time+=cut.duration
  }
  assert.ok(Math.abs(duration-time)<tolerance,'Durée '+label)
}
assert.ok(peaks>0,'Aucun mouvement calé');
console.log({seed,iterations,shots,peaks});
