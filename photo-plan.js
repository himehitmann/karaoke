// Plan in source seconds. Read existing beat and spectrum data without starting
// a decode, touching the DOM or mutating the track. Safe to reuse for export.
const HimePhotoPlan=(()=>{
  "use strict";
  const clip=(v,a,b)=>Math.max(a,Math.min(v,b));
  const unit=v=>clip(Number(v)||0,0,1);
  const marks=(list,duration)=>Array.isArray(list)?list.filter(x=>x && Number.isFinite(x.t) && x.t>=0 && x.t<duration).sort((a,b)=>a.t-b.t):[];

  function lyricReturns(lines,duration,period){
    const gap=Math.max(4,8*period),pairs=new Map(),singles=new Map();
    const tokens=lines.map(l=>l.text.normalize("NFC").toLowerCase().match(/[\p{L}\p{M}\p{N}]+/gu)||[]);
    const keys=tokens.map(words=>words.join(""));
    const linked=i=>lines[i+1] && lines[i+1].t>lines[i].t &&
      lines[i+1].t-Math.min(lines[i].e||Infinity,lines[i].t+gap)<=1;
    function add(map,key,i){
      if(!map.has(key))map.set(key,[]);
      map.get(key).push(i)
    }
    for(const [i,key] of keys.entries()){
      if(!key)continue;
      // Two short lines in the same order are stronger evidence than a
      // single long word. Keep the line break in the signature.
      if(linked(i)&&keys[i+1]&&keys[i+1]!==key&&key.length+keys[i+1].length>=5)
        add(pairs,key+"\n"+keys[i+1],i);
      if((key.length>=6&&new Set(tokens[i]).size>1)||
        /[\p{Script=Han}\p{Script=Hangul}\p{Script=Katakana}\p{Script=Hiragana}]{4}/u.test(key))
        add(singles,key,i)
    }
    const parts=[],used=new Set(),nearby=new Set();
    function reserve(start,size){
      for(let i=start;i<start+size;i++)used.add(i);
      // Separate anchors, even when two distinct phrases repeat near one
      // another. Otherwise the second reset can erase the first photo.
      for(let i=start-1;i>=0&&lines[start].t-lines[i].t<gap;i--)nearby.add(i);
      for(let i=start+1;i<lines.length&&lines[i].t-lines[start].t<gap;i++)nearby.add(i);
      const last=start+size-1,l=lines[last];
      parts.push({t:lines[start].t,end:Math.min(duration,lines[last+1]?.t??duration,
        l.e>l.t?l.e:l.t+gap)})
    }
    function match(positions,min){
      if(positions.length<2)return;
      const start=positions.find(i=>!used.has(i)&&!nearby.has(i));
      if(start==null)return;
      let size=0;
      for(const i of positions){
        if(i-start<2||used.has(i)||nearby.has(i)||lines[i].t-lines[start].t<gap)continue;
        // Never extend a phrase into its own next occurrence (ABAB).
        let n=0;
        while(n<(size||16)&&start+n<i&&keys[start+n]&&keys[start+n]===keys[i+n]&&
          !used.has(i+n)&&(size||!used.has(start+n))&&
          (!n||linked(start+n-1)&&linked(i+n-1)))n++;
        if(n<min)continue;
        if(!size){size=n;reserve(start,n)}
        reserve(i,n)
      }
    }
    for(const positions of pairs.values())match(positions,2);
    if(!parts.length)for(const positions of singles.values())match(positions,1);
    return parts.sort((a,b)=>a.t-b.t)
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
      const levels=new Float32Array(8);
      for(let j=0;j<8;j++){
        const start=Math.floor(fps*(t+j*span/8)),end=Math.floor(fps*(t+(j+1)*span/8));
        for(let k=start;k<end;k+=2)for(let band=0;band<bands;band++)
          v[j*6+Math.floor(band*6/bands)]+=spectrum[k*bands+band]/Math.ceil((end-start)/2);
        for(let k=0;k<6;k++)levels[j]+=v[j*6+k];
        energy+=levels[j]
      }
      if(energy<bands*8*12)continue;
      peak=Math.max(peak,energy);
      // Subtract the average spectral shape at each slice's own level.
      // A repeated volume envelope alone must never pass for a refrain.
      let norm=0;
      for(let k=0;k<6;k++){
        let mean=0;
        for(let j=k;j<v.length;j+=6)mean+=v[j]/energy;
        for(let j=0;j<8;j++){
          const index=j*6+k;
          v[index]-=mean*levels[j];norm+=v[index]*v[index]
        }
      }
      norm=Math.sqrt(norm);
      if(norm<.012*energy)continue;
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
    if(!pair)return [];
    // Include later returns of the same motif, not only its strongest pair.
    const matches=[];
    for(const p of eligible){
      let dot=0;
      for(let k=0;k<p.v.length;k++)dot+=p.v[k]*pair[0].v[k];
      if(dot>.9)matches.push({p,score:dot*p.energy})
    }
    for(const {p} of matches.sort((a,b)=>b.score-a.score)){
      if(pair.every(a=>Math.abs(a.t-p.t)>=1.5*span))pair.push(p)
    }
    return pair.sort((a,b)=>a.t-b.t).map(({t})=>({t,end:Math.min(duration,t+span)}))
  }

  // Optional cut list in source seconds. Keep the times themselves, not a
  // tempo approximation, through saves, playback speed changes and exports.
  function referenceCuts(list){
    if(!Array.isArray(list))return;
    const times=list.slice(0,4096).filter(t=>Number.isFinite(t)&&t>0).sort((a,b)=>a-b);
    const starts=[0];
    for(const t of times){
      if(starts.length===4096)break;
      if(t-starts.at(-1)>=.18-1e-6)starts.push(t)
    }
    if(starts.length>1)return starts
  }

  // When the waveform detector cannot establish a tempo, look for a
  // recurring rise across frequency bands. A lag gives the pacing, never
  // permission to insert a synthetic beat through a rest. Bound work to
  // short edits and keep the original attack timestamp where available.
  function spectralPulse(curve,beats,duration){
    const {spectrum,fps,bands}=curve||{};
    if(!spectrum?.length||!(fps>=20&&fps<=60)||!(bands>=6&&bands<=64)||
      !Number.isInteger(bands)||duration>120||beats.length<5)return;
    const n=Math.min(Math.floor(spectrum.length/bands),Math.floor(duration*fps));
    if(n<5*fps)return;
    const flux=new Float32Array(n);
    let mean=0;
    for(let i=1;i<n;i++){
      for(let j=i*bands;j<(i+1)*bands;j++)flux[i]+=Math.max(0,spectrum[j]-spectrum[j-bands]);
      mean+=flux[i]/n
    }
    if(mean<bands*.5)return;
    const scores=new Float32Array(Math.floor(fps)+1);
    let lag=0,best=.4;
    for(let k=Math.ceil(.3*fps);k<scores.length;k++){
      let a=0,b=0,c=0;
      for(let i=k;i<n;i++){
        const x=flux[i]-mean,y=flux[i-k]-mean;
        a+=x*x;b+=y*y;c+=x*y
      }
      scores[k]=c/Math.sqrt(a*b||1);
      if(scores[k]>best){best=scores[k];lag=k}
    }
    if(!lag)return;
    // A kick and a snare can alternate. Only follow the intervening
    // subdivision when it also carries a clear pulse of its own.
    const half=Math.max(scores[Math.floor(lag/2)],scores[Math.ceil(lag/2)]);
    const period=lag/fps/(lag/fps>=.65&&half>Math.max(.25,.48*best)?2:1);
    const peak=i=>Math.max(flux[i-1]||0,flux[i]||0,flux[i+1]||0);
    const hits=[];
    let j=0;
    for(let i=1;i<n-1;i++){
      if(flux[i]<mean*1.6||flux[i]<flux[i-1]||flux[i]<=flux[i+1])continue;
      let support=0;
      for(const d of [-2,-1,1,2])if(peak(i+lag*d)>mean*1.4)support++;
      if(support<2)continue;
      const t=i/fps;
      while(j+1<beats.length&&Math.abs(beats[j+1].t-t)<Math.abs(beats[j].t-t))j++;
      const raw=Math.abs(beats[j].t-t)<.08?beats[j]:null;
      const hit={...raw,t:raw?.t??t,attack:1,strong:true,strength:Math.max(raw?.strength||0,unit(flux[i]/(4*mean)))};
      const last=hits.at(-1);
      if(last&&hit.t-last.t<period*.43){
        if(hit.strength<=last.strength)continue;
        hits.pop()
      }
      hits.push(hit)
    }
    if(hits.length<6)return;
    // Preserve independent drops and attacks in sections with no stable
    // pulse. Never let a weak offbeat compete with a well-supported hit.
    const remaining=[];
    j=0;
    for(const beat of beats){
      while(j+1<hits.length&&Math.abs(hits[j+1].t-beat.t)<Math.abs(hits[j].t-beat.t))j++;
      const dt=Math.abs(hits[j].t-beat.t);
      if(dt>period*.8||beat.drop&&dt>.001)remaining.push(beat)
    }
    return {period,beats:hits.concat(remaining).sort((a,b)=>a.t-b.t)}
  }

  // Follow tempo changes only after several consistent intervals. A
  // missing kick or an isolated pair of eighth notes cannot reset the pace.
  function localPeriod(beats,start,period){
    const gaps=[];
    for(let i=start+1;i<beats.length&&gaps.length<5;i++){
      const d=beats[i].t-beats[i-1].t;
      if(d<.28||d>1||gaps.length&&Math.abs(d-gaps[0])>.11*gaps[0])break;
      gaps.push(d)
    }
    if(gaps.length<3)return period;
    const mid=gaps.slice().sort((a,b)=>a-b)[gaps.length>>1];
    if(mid/period<.56||mid/period>1.8||Math.abs(mid-period)<.05*period)return period;
    return mid
  }

  function build(track,mode,count){
    const duration=track?.duration;
    if(!Number.isFinite(duration)||duration<=0||!Number.isInteger(count)||count<=0)
      return {cuts:[],choruses:[],source:"regular"};
    const map=track.beatMap||track.map;
    const portrait=mode==="portrait";
    const reference=portrait&&referenceCuts(track.photoEdit?.cuts)?.filter(t=>t<=duration-.18+1e-6);
    const attacks=marks(map?.beats,duration);
    const pulse=!(map?.bpm>0||track.cutBpm||track.cutShift||reference?.length>1)&&spectralPulse(track.curve,attacks,duration);
    const period=map?.bpm>0?clip(60/map.bpm,.28,1):pulse?.period||.5;
    const speed=clip(Number(track.playbackSpeed)||1,.5,2);
    const cadence=clip(Number(track.photoEdit?.cadence)||1,.67,1.5);
    const beats=pulse?.beats||attacks;
    const lines=["draft","silent"].includes(track.cueKind)?[]:
      marks(track.cues,duration).filter(l=>!l.estimated && typeof l.text==="string" && l.text.trim());
    const lyrics=lyricReturns(lines,duration,period);
    const choruses=lyrics.length?lyrics:audioReturns(track.curve,duration,period);
    const source=lyrics.length?"lyrics":choruses.length?"audio":beats.length?"beats":lines.length?"lines":"regular";
    const impacts=b=>b?.drop?1:b?unit(.48*unit(b.strength)+.22*unit(b.attack)+.15*unit(b.energy)+.15*!!b.strong):0;
    if(reference?.length>1){
      let beat=0,part=0;
      const cuts=reference.map((t,i)=>{
        while(beat+1<beats.length&&Math.abs(beats[beat+1].t-t)<=Math.abs(beats[beat].t-t))beat++;
        while(part<choruses.length&&choruses[part].end<=t)part++;
        const hit=Math.abs(beats[beat]?.t-t)<.14?beats[beat]:null;
        const chorus=!!choruses[part]&&t>=choruses[part].t;
        const impact=Math.max(impacts(hit),chorus&&t-choruses[part].t<.14 ? .95 : 0);
        return {t,slot:i%count,duration:(reference[i+1]??duration)-t,impact,chorus}
      });
      return {cuts,choruses,source:"reference"}
    }
    const minimum=(portrait ? .34 : mode==="slow"?1.5:mode==="pulse" ? .58 : .76)*Math.max(1,speed);
    const cuts=[];
    let bi=0,ci=0,li=0,slot=0,phase=0;
    // Ten shots per four bars. The hook compresses to two bars, restarting
    // the phrase on each return. Keep full beats when the grid is sparse.
    const hook=[1,1,2,1,1,2];
    const pattern=portrait?[2,1,1,2,2,1,1,2,2,2]:mode==="pulse"?[2,2,4,2,4]:mode==="slow"?[8,12,8]:mode==="echo"?[6,4,4,6]:[4,4,4,6];
    for(let t=0;t<duration && cuts.length<100000;){
      while(ci<choruses.length && choruses[ci].end<=t+1e-6)ci++;
      const part=choruses[ci];
      // When the hook starts on the pickup, the opening shot already
      // covers it. Give it the same rhythm as every later occurrence.
      const returnStart=!!part&&(t===part.t||t===0&&part.t<minimum);
      const chorus=returnStart||!!part&&t>=part.t-1e-6;
      if(mode==="echo" && returnStart){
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
      const impact=Math.max(impacts(hit),returnStart ? .95 : 0);
      cuts.push({t,slot,impact,chorus,duration:duration-t});
      if(duration-t<2*minimum)break;
      const intro=mode==="orbit" && cuts.length<=Math.min(count,4);
      if(portrait&&returnStart)phase=0;
      const beatsPerShot=portrait&&chorus?hook:pattern;
      const n=intro?2:chorus && mode==="echo"?2:beatsPerShot[phase%beatsPerShot.length];
      const quiet=hit?.energy<.25&&!(chorus&&(mode==="echo"||portrait));
      const step=track.cutBpm||pulse?period:localPeriod(beats,bi,period);
      const aim=t+clip(step*n*(quiet?1.4:1)/cadence,minimum,8/cadence);
      let next=null,best=-Infinity,later=null;
      for(let i=bi;i<beats.length;i++){
        const beat=beats[i];
        if(beat.t<t+minimum)continue;
        if(beat.t>duration-minimum)break;
        if(beat.t>aim+step*1.25){later=beat.t;break}
        const score=(beat.drop?4:0)+impacts(beat)-Math.abs(aim-beat.t)/step;
        if(score>best && (score>=-1 || beat.drop)){next=beat.t;best=score}
      }
      if(next==null && lines[li]?.t<=aim+step*2)next=lines[li].t;
      // On a sparse beat map, wait for the next attack or sung line.
      // A regular fallback would keep cutting through a silent tail.
      if(next==null)next=beats.length?Math.min(later??Infinity,lines[li]?.t??Infinity):aim;
      // If the proposed cut would prevent landing on the following drop,
      // wait for it. Never stretch a shot to an unusably short final hook.
      for(let i=bi;i<beats.length&&beats[i].t<next+minimum;i++){
        const beat=beats[i];
        if(beat.drop&&beat.t>next&&beat.t<=duration-minimum){next=beat.t;break}
      }
      const anchor=choruses[ci+(chorus?1:0)]?.t;
      if(anchor>=t+minimum && anchor<=duration-minimum && anchor<next+minimum)next=anchor;
      if(next>duration-minimum)break;
      cuts.at(-1).duration=next-t;
      t=next;phase++;slot=(slot+1)%count
    }
    return {cuts,choruses,source}
  }
  return {build,referenceCuts}
})();
if(typeof module!=="undefined" && module.exports)module.exports=HimePhotoPlan;
