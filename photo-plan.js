// Plan in source seconds. Read existing beat and spectrum data without starting
// a decode, touching the DOM or mutating the track. Safe to reuse for export.
const HimePhotoPlan=(()=>{
  "use strict";
  const clip=(v,a,b)=>Math.max(a,Math.min(v,b));
  const unit=v=>clip(Number(v)||0,0,1);
  const marks=(list,duration)=>Array.isArray(list)?list.filter(x=>x && Number.isFinite(x.t) && x.t>=0 && x.t<duration).sort((a,b)=>a.t-b.t):[];

  function lyricReturns(lines,duration,period){
    const first=new Map(), repeated=new Set();
    for(const [i,l] of lines.entries()){
      const key=l.text.normalize("NFC").toLowerCase().replace(/[^\p{L}\p{M}\p{N}]+/gu,"");
      if(key.length<6 && !/[\p{Script=Han}\p{Script=Hangul}\p{Script=Katakana}\p{Script=Hiragana}]{3}/u.test(key))continue;
      const prev=first.get(key);
      if(prev==null)first.set(key,i);
      else if(i-prev>1 && l.t-lines[prev].t>=Math.max(4,8*period)){
        repeated.add(prev);repeated.add(i)
      }
    }
    const parts=[];
    for(const [i,l] of lines.entries()){
      if(!repeated.has(i))continue;
      const end=Math.min(duration,lines[i+1]?.t??duration,
        l.e>l.t ? l.e : l.t+Math.max(3,8*period));
      if(repeated.has(i-1) && parts.length && l.t-parts.at(-1).end<1)parts.at(-1).end=end;
      else if(end>l.t)parts.push({t:l.t,end})
    }
    return parts.length>=2?parts:[]
  }

  // A probable refrain, not a vocal transcription. Compare short sequences
  // of band energies across distant sections. Requiring a change in timbre
  // within the phrase rejects a constant pad or a repeated kick alone.
  function audioReturns(curve,duration,period){
    if(!curve?.spectrum?.length || !(curve.fps>0 && curve.bands>=6))return [];
    const {spectrum,fps,bands}=curve;
    const span=clip(16*period,6,12),step=Math.max(span/8,duration/1200);
    if(duration<2.5*span)return [];
    const frames=Math.floor(spectrum.length/bands),parts=[];
    let peak=0;
    for(let i=0;i<1200;i++){
      const t=i*step;
      if(t+span>Math.min(duration,frames/fps)+1e-6)break;
      const v=new Float32Array(48);
      let energy=0;
      for(let j=0;j<8;j++){
        const start=Math.floor(fps*(t+j*span/8)),end=Math.floor(fps*(t+(j+1)*span/8));
        for(let k=start;k<end;k+=2)for(let band=0;band<bands;band++)
          v[j*6+Math.floor(band*6/bands)]+=spectrum[k*bands+band]/Math.ceil((end-start)/2);
        for(let k=0;k<6;k++)energy+=v[j*6+k]
      }
      peak=Math.max(peak,energy);
      let norm=0;
      for(let k=0;k<6;k++){
        let mean=0;
        for(let j=k;j<v.length;j+=6)mean+=v[j]/8;
        for(let j=k;j<v.length;j+=6){v[j]-=mean;norm+=v[j]*v[j]}
      }
      norm=Math.sqrt(norm);
      if(energy<bands*8*12||norm<.012*energy)continue;
      for(let j=0;j<v.length;j++)v[j]/=norm;
      parts.push({v,t,energy})
    }
    let best=0,pair;
    const eligible=parts.filter(p=>p.energy>=.77*peak);
    // Keep comparisons bounded on long tracks with very high dynamic range.
    for(let i=0;i<eligible.length;i++){
      const a=eligible[i];
      for(let k=i+1;k<eligible.length;k++){
        const b=eligible[k];
        if(b.t-a.t<1.5*span)continue;
        let dot=0;
        for(let j=0;j<a.v.length;j++)dot+=a.v[j]*b.v[j];
        const score=dot*(a.energy+b.energy)/(2*peak);
        if(dot>.9 && score>best){best=score;pair=[a,b]}
      }
    }
    return pair?pair.map(({t})=>({t,end:Math.min(duration,t+span)})):[]
  }

  function build(track,mode,count){
    const duration=track?.duration;
    if(!Number.isFinite(duration)||duration<=0||!Number.isInteger(count)||count<=0)
      return {cuts:[],choruses:[],source:"regular"};
    const map=track.beatMap||track.map;
    const period=map?.bpm>0?clip(60/map.bpm,.28,1):.5;
    const speed=clip(Number(track.playbackSpeed)||1,.5,2);
    const beats=marks(map?.beats,duration);
    const lines=["draft","silent"].includes(track.cueKind)?[]:
      marks(track.cues,duration).filter(l=>!l.estimated && typeof l.text==="string" && l.text.trim());
    const lyrics=lyricReturns(lines,duration,period);
    const choruses=lyrics.length?lyrics:audioReturns(track.curve,duration,period);
    const source=lyrics.length?"lyrics":choruses.length?"audio":beats.length?"beats":lines.length?"lines":"regular";
    const impacts=b=>b?.drop?1:b?unit(.48*unit(b.strength)+.22*unit(b.attack)+.15*unit(b.energy)+.15*!!b.strong):0;
    const minimum=(mode==="slow"?1.5:mode==="pulse" ? .58 : .76)*Math.max(1,speed);
    const cuts=[];
    let bi=0,ci=0,li=0,slot=0,phase=0;
    const pattern=mode==="pulse"?[2,2,4,2,4]:mode==="slow"?[8,12,8]:mode==="echo"?[6,4,4,6]:[4,4,4,6];
    for(let t=0;t<duration && cuts.length<100000;){
      while(ci<choruses.length && choruses[ci].end<=t+1e-6)ci++;
      const part=choruses[ci],chorus=!!part && t>=part.t-1e-6;
      if(mode==="echo" && chorus && t===part.t){
        phase=0;slot=0;
        // Reserve the first shot for the hook at each return. With just two
        // images, hold the preceding shot instead of cutting twice to slot 0.
        const prev=cuts.at(-1),earlier=cuts.at(-2);
        if(prev?.slot===0){
          if(count===2 && earlier){
            cuts.pop();
            earlier.duration=t-earlier.t
          }else if(count>1)prev.slot=earlier?.slot===1?2:1
        }
      }
      while(bi<beats.length && beats[bi].t<t-.14)bi++;
      while(li<lines.length && lines[li].t<t+minimum)li++;
      const hit=beats[bi]?.t<=t+.14?beats[bi]:null;
      const impact=Math.max(impacts(hit),t===part?.t ? .95 : 0);
      cuts.push({t,slot,impact,chorus,duration:duration-t});
      if(duration-t<2*minimum)break;
      const intro=mode==="orbit" && cuts.length<=Math.min(count,4);
      const n=intro?2:chorus && mode==="echo"?2:pattern[phase%pattern.length];
      const aim=t+clip(period*n*(hit?.energy<.25?1.4:1),minimum,8);
      let next=null,best=-Infinity;
      for(let i=bi;i<beats.length;i++){
        const beat=beats[i];
        if(beat.t<t+minimum)continue;
        if(beat.t>duration-minimum || beat.t>aim+period*1.25)break;
        const score=(beat.drop?4:0)+impacts(beat)-Math.abs(aim-beat.t)/period;
        if(score>best && (score>=-1 || beat.drop)){next=beat.t;best=score}
      }
      if(next==null && lines[li]?.t<=aim+period*2)next=lines[li].t;
      if(next==null)next=aim;
      const anchor=choruses[ci+(chorus?1:0)]?.t;
      if(anchor>=t+minimum && anchor<next+minimum)next=anchor;
      if(next>duration-minimum)break;
      cuts.at(-1).duration=next-t;
      t=next;phase++;slot=(slot+1)%count
    }
    return {cuts,choruses,source}
  }
  return {build}
})();
if(typeof module!=="undefined" && module.exports)module.exports=HimePhotoPlan;
