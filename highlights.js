/* Local clip suggestions. No source media is copied or modified.
   await HimeHighlights.analyse(audioBuffer, {signal, onProgress}) returns
   {levels, step}. Keep this small envelope in memory when changing styles.
   HimeHighlights.pick(track, {seconds, speed, style, limit, map}) accepts
   that envelope, optional map.beats from the studio, and optional map.cuts
   from the active edit. Omit cuts for the original continuous video.
   seconds = maximum output duration. start/end = source seconds in the track.
   score orders suggestions within one run; it does not predict an audience. */
const HimeHighlights=(()=>{
  const unit=x=>Math.max(0,Math.min(1,x||0));
  const array=x=>Array.isArray(x)?x:[];
  const clock=()=>typeof performance!=="undefined"?performance.now():Date.now();

  // Sample both polarities independently. Approximately 288 kB per hour,
  // even when the source has multiple channels and a high sample rate.
  async function analyse(buffer,{signal,onProgress}={}){
    const check=()=>{
      if(signal?.aborted)throw Object.assign(Error("Analyse arrêtée."),{name:"AbortError"})
    };
    check();
    const {sampleRate:rate,length,numberOfChannels:count}=buffer||{};
    if(!(Number.isFinite(rate)&&rate>0&&Number.isSafeInteger(length)&&length>0&&
      Number.isInteger(count)&&count>0))throw Error("La piste audio est illisible.");
    const channels=Array.from({length:count},(_,i)=>buffer.getChannelData(i));
    const hop=Math.max(1,Math.round(rate/20)),stride=Math.max(1,Math.floor(rate/6000));
    const levels=new Float32Array(Math.ceil(length/hop));
    let last=clock();
    onProgress?.(0);
    for(let i=0;i<levels.length;i++){
      const lo=i*hop,hi=Math.min(length,lo+hop);
      let energy=0,n=0;
      for(const samples of channels){
        for(let j=lo;j<hi;j+=stride){
          // Periodically vary the sample phase to avoid periodic nulls.
          const v=samples[j];
          energy+=v*v;n++;
          if(stride>1&&(n&31)===0)j++
        }
      }
      levels[i]=Math.sqrt(energy/n)||0;
      if((i&127)===0&&clock()-last>=9){
        onProgress?.(i/levels.length);check();
        await new Promise(resolve=>setTimeout(resolve,0));
        check();last=clock()
      }
    }
    check();onProgress?.(1);
    return {levels,step:hop/rate}
  }

  // Map the analysed scene peak back to its audible time. A velocity
  // curve is monotone, so inverting it by bisection also handles slow ends.
  function elapsed(offset,cut){
    const {duration:d,ramp:r}=cut;
    if(!(r>0&&r<1))return offset;
    let lo=0,hi=d;
    for(let i=0;i<18;i++){
      const t=(lo+hi)/2,tail=Math.min(1.5,d),u=Math.max(0,1-(d-t)/tail);
      const time=cut.settle?t+tail*r*u*u*(1-u):t+d*r*Math.sin(2*Math.PI*t/d)/(2*Math.PI);
      if(time<offset)lo=t;else hi=t
    }
    return (lo+hi)/2
  }
  function scenes(track,cuts,visit){
    const clips=array(track.clips);
    if(!Array.isArray(cuts)){
      const source=clips.find(c=>c?.id&&c.id===track.fileId);
      for(const s of array(source?.scenes))if(s?.end>s.start)visit(s.start,s.end,s.motion,s.peak);
      return
    }
    for(const cut of cuts){
      if(!cut||!(cut.duration>0&&Number.isFinite(cut.t)))continue;
      const clip=clips[cut.clip],from=(clip?.start||0)+(cut.indexInClip||0);
      for(const s of array(clip?.scenes)){
        if(!s)continue;
        const a=Math.max(0,s.start-from),b=Math.min(cut.duration,s.end-from);
        if(!(b>a))continue;
        const local=x=>cut.t+elapsed(x,cut),p=s.peak-from;
        visit(local(a),local(b),s.motion,p>=a&&p<b?local(p):undefined)
      }
    }
  }

  function lower(list,t){
    let lo=0,hi=list.length;
    while(lo<hi){const mid=(lo+hi)>>>1;if(list[mid].t<t)lo=mid+1;else hi=mid}
    return lo
  }
  function pick(track,{seconds=30,speed=1,limit=5,style="balanced",map}={}){
    const duration=track?.duration;
    if(![duration,seconds,speed,limit].every(x=>Number.isFinite(x)&&x>0))return [];
    const size=Math.min(duration,seconds*speed);
    if(size<.1)return [];
    limit=Math.min(20,Math.floor(limit));
    const voice=style==="voice",impact=style==="impact",look=Math.min(2.4*speed,size*.24);
    const step=Math.max(.2,duration/100000),n=Math.ceil(duration/step);
    const index=t=>Math.max(0,Math.min(n-1,Math.floor(t/step)));
    const series=()=>new Float64Array(n+1);
    const power=series(),sound=series(),speech=series(),beat=series(),motion=series(),peaks=series();
    const all=[power,sound,speech,beat,motion,peaks];
    const starts=new Map(),ends=[],words=[],phrases=[];
    const valid=t=>Number.isFinite(t)&&t>=0&&t<duration;
    function open(t,weight=0){
      if(!Number.isFinite(t))return;
      t=Math.max(0,t);
      if(t>duration-size*.77)return;
      const i=index(t);
      if(!starts.has(i)||starts.get(i).weight<weight)starts.set(i,{t,weight})
    }
    const close=(t,weight)=>{if(t>0&&Number.isFinite(t)&&t<=duration)ends.push({t,weight})};
    function fill(field,start,end,value){
      if(!(end>start&&end>0&&start<duration))return;
      for(let i=index(start);i<=index(end-1e-8);i++)field[i]=Math.max(field[i],value)
    }
    const grid=Math.max(step,size/12);
    for(let i=0;i*grid<=duration-size;i++)open(i*grid);
    open(duration-size);close(duration,.6);
    // Compare loudness to this recording's upper decile, never to a fixed
    // mastering level. A quiet room should not dominate the summary.
    if(map?.levels?.length&&map.step>0){
      const hist=new Uint32Array(101);
      let total=0;
      for(let i=0;i<map.levels.length&&i*map.step<duration;i++){
        const j=index(i*map.step),level=map.levels[i];
        if(level>power[j]&&Number.isFinite(level))power[j]=level
      }
      for(const x of power)if(x>.00001){hist[Math.max(0,Math.round(-20*Math.log10(x)))]++;total++}
      let db=0,top=0;
      while(db<100&&(top+=hist[db])<total*.1)db++;
      const peak=hist.findIndex(x=>x>0);
      // A rare loud section can be shorter than a tenth of a long recording.
      const ref=10**(-Math.min(db,peak+18,60)/20);
      let quiet=0;
      for(let i=0;i<n;i++){
        const level=unit(1+20*Math.log10(power[i]/ref)/30);
        power[i]=level;sound[i]=level>.18?1:0;
        if(!sound[i]){quiet++;continue}
        const t=i*step;
        if(quiet*step>=.38){
          open(t,.66);close(t-quiet*step+.08,.82);
          if(level>.5)peaks[i]=.6*level
        }else if(i>2&&level>power[i-2]+.45)peaks[i]=.45*level;
        quiet=0
      }
      if(quiet*step>=.38)close((n-quiet)*step+.08,.82)
    }
    const cues=array(track.cues);
    if(!["draft","silent"].includes(track.cueKind))for(const [i,c] of cues.entries()){
      if(!valid(c?.t)||c.estimated||!String(c.text||"").trim())continue;
      const t=c.t,next=cues[i+1]?.t;
      const row=array(track.wordCues?.[i]);
      const e=Math.min(duration,next>t?next:duration,c.e>t?c.e:Math.max(t+5,row.at(-1)?.e||0));
      const text=String(c.text).trim(),punct=/[.!?…！？。]["'»”)]?$/u.test(text);
      phrases.push({t,e,text});
      open(t,1);close(e,punct?1:.92);fill(speech,t,e,1);
      for(const w of row){
        if(!valid(w?.t)||w.t<t||!(w.e>w.t&&w.e<=e+.01))continue;
        words.push(w);
        if(e-t>size*.2){close(w.e,.48);open(w.t,.38)}
      }
    }
    for(const b of array(map?.beats)){
      if(!valid(b?.t))continue;
      const i=index(b.t),weight=(b.strong?.72:.38)+.18*unit(b.strength)+.1*unit(b.energy);
      beat[i]=Math.max(beat[i],weight);
      if(b.strong||b.drop){open(b.t,.48);close(b.t,.36)}
      if(b.drop){peaks[i]=1;open(b.t-Math.min(.45*speed,look/2),.75)}
    }
    scenes(track,map?.cuts,(a,b,m,p)=>{
      if(!(a<duration&&b>0))return;
      m=unit(m);fill(motion,a,b,m);
      open(a,.43);close(b,.43);
      if(valid(p)&&p>=a&&p<=b&&m>.3){
        peaks[index(p)]=Math.max(peaks[index(p)],m);
        open(p-look*.45,.67)
      }
    });

    // Prefix sums keep evaluation independent of clip length. Only search
    // for endings in the final part of a candidate, inside the time limit.
    for(const field of all)for(let i=0,sum=0;i<=n;i++){
      const value=field[i];field[i]=sum;sum+=value
    }
    const mean=(field,a,b)=>{
      const lo=index(a),hi=index(b-1e-8)+1;
      return (field[hi]-field[lo])/Math.max(1,hi-lo)
    };
    for(const list of [phrases,words,ends])list.sort((a,b)=>a.t-b.t);
    const splits=(list,t)=>{
      const item=list[lower(list,t)-1];
      return item&&t>item.t+1e-8&&t<item.e-1e-8
    };
    const pool=[];
    for(const {t:start,weight} of starts.values()){
      if(splits(words,start))continue;
      const max=Math.min(duration,start+size);
      let end=max,best=0;
      for(let i=lower(ends,max+1e-8)-1;i>=0;i--){
        const edge=ends[i],penalty=2*(max-edge.t)/size;
        // Earlier boundaries can no longer improve the duration/quality tradeoff.
        if(edge.t<start+.77*size||1-penalty<=best)break;
        const quality=edge.weight-penalty;
        if(quality>best&&!splits(words,edge.t)){end=Math.min(max,edge.t);best=quality}
      }
      if(splits(words,end))continue;
      const head=Math.min(start+look,end);
      const avg=field=>mean(field,start,end),first=field=>mean(field,start,head);
      const energy=.66*avg(power)+.34*first(power),active=avg(sound),spoken=avg(speech);
      const rhythm=unit(2.5*avg(beat)),movement=.64*avg(motion)+.36*first(motion);
      const hit=unit(first(peaks)*Math.max(1,look/step));
      const begin=phrases[lower(phrases,start)];
      const line=begin&&begin.t<head;
      const complete=line&&begin.e<=end+.001&&!splits(phrases,start)&&!splits(phrases,end);
      const talk=.45*spoken+.25*first(speech)+(complete?.3:0);
      const action=.34*rhythm+.35*movement+.31*hit;
      const mix=voice?.56*talk+.12*action:impact?.14*talk+.54*action:.34*(talk+action);
      const edges=.52*weight+.48*best;
      const clipped=(splits(phrases,start)?1:0)+(splits(phrases,end)?1:0);
      const score=unit(mix+.16*energy+.16*edges-.075*clipped-(sound[n]?(1-active)*.19:0)
        -.1*(1-(end-start)/size));
      // Discard leftover silence and windows that just catch the tail of
      // an interesting region. A quiet visual passage can still be useful.
      if(active<.22&&spoken<.12&&movement<.22&&rhythm<.2&&!complete&&hit<.9)continue;
      pool.push({start,end,score,complete,rhythm,movement,energy,hit,spoken})
    }
    const chosen=[];
    // Compare the opening lines of a chorus, including occurrences entered
    // halfway through. Avoid offering a shorter repetition of the same words.
    function lines(item){
      if(!item.lines){
        let k=lower(phrases,item.start);
        if(k&&phrases[k-1].e>item.start+.05)k--;
        item.lines=[];
        while(k<phrases.length&&phrases[k].t<item.end&&item.lines.length<3){
          const c=phrases[k++];
          if(c.key===undefined)c.key=c.text.toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"");
          item.lines.push(c.key)
        }
      }
      return item.lines
    }
    function repeat(item,previousLines){
      if(!previousLines.length)return false;
      const keys=lines(item);
      return keys.every(key=>previousLines.includes(key))&&keys.join("").length>=8
    }
    function add(item){
      const {start,end,score,complete,rhythm,movement,energy,hit,spoken}=item;
      const [label,reason]=complete&&(voice||(!impact&&spoken>.45))?
        ["Phrases calées","Le passage commence près d’une phrase et se termine sans couper les lignes repérées."]:
        movement>.42?["Mouvement marqué","Les scènes analysées présentent beaucoup de mouvement."]:
        hit>.4?["Temps fort","Un accent sonore ou visuel arrive dès les premières secondes."]:
        rhythm>.23?["Passage rythmé","Plusieurs pulsations se suivent dans ce passage."]:
        complete?["Début de phrase","Le passage commence près du début d’une phrase."]:
        energy>.16?["Son soutenu","Le son reste présent sur une grande partie de l’extrait."]:
        spoken?["Avec paroles","Les repères de texte couvrent ce passage."]:
        ["Extrait libre","Sélection selon la durée. Vérifie le passage à l’écoute."];
      chosen.push({start,end,score,label,reason})
    }
    // When several windows are equally strong, spread them across the video.
    // Once selected, the best window and its neighbours leave the competition.
    const spacing=duration/Math.max(1,limit);
    let previous;
    while(chosen.length<limit){
      let best=null,rank=-Infinity;
      const prior=previous&&lines(previous);
      for(const item of pool){
        if(item.skip)continue;
        if(previous){
          if(previous.end>item.start&&item.end>previous.start||
            repeat(item,prior)){item.skip=true;continue}
          item.distance=Math.min(item.distance??Infinity,Math.abs(item.start-previous.start))
        }
        const adjusted=item.score-.09*(1-unit((item.distance??Infinity)/spacing));
        if(adjusted>rank){rank=adjusted;best=item}
      }
      if(!best)break;
      previous=best;best.skip=true;add({...best,score:unit(rank)})
    }
    if(!chosen.length){
      const count=Math.min(limit,Math.max(1,Math.floor(duration/size)));
      for(let i=0;i<count;i++){
        const start=count===1?0:Math.max(chosen.at(-1)?.end||0,(duration-size)*i/(count-1));
        add({start,end:Math.min(duration,start+size),score:0})
      }
    }
    return chosen
  }
  return {analyse,pick}
})();
