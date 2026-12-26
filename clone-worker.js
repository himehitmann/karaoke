function complexFFT(size) {
  const reversed=new Uint16Array(size),cos=new Float32Array(size/2),sin=new Float32Array(size/2);
  for(let i=1;i<size;i++)reversed[i]=(reversed[i>>1]>>1)|((i&1)*(size>>1));
  for(let i=0;i<size/2;i++){cos[i]=Math.cos(2*Math.PI*i/size);sin[i]=Math.sin(2*Math.PI*i/size)}
  return (real,imag,inverse=false)=>{
    for(let i=0;i<size;i++){
      const j=reversed[i];if(j<=i)continue;
      const r=real[i],v=imag[i];real[i]=real[j];imag[i]=imag[j];real[j]=r;imag[j]=v
    }
    for(let length=2;length<=size;length*=2){
      const half=length/2,stride=size/length;
      for(let base=0;base<size;base+=length)for(let j=0;j<half;j++){
        const a=base+j,b=a+half,k=j*stride,s=inverse?sin[k]:-sin[k];
        const r=real[b]*cos[k]-imag[b]*s,v=real[b]*s+imag[b]*cos[k];
        real[b]=real[a]-r;imag[b]=imag[a]-v;real[a]+=r;imag[a]+=v
      }
    }
    if(inverse)for(let i=0;i<size;i++){real[i]/=size;imag[i]/=size}
  }
}

// The converter can transpose a sung vowel towards the reference speaker.
// Track the melody on the source stem and pitch-synchronously reassemble the converted vowels.
function vocalPitchTrack(samples,rate,hop) {
  const stride=4,lowRate=rate/stride,low=new Float32Array(Math.ceil(samples.length/stride));
  for(let i=0;i<low.length;i++){
    const j=i*stride;
    low[i]=((samples[j-2]||0)+4*(samples[j-1]||0)+6*(samples[j]||0)+4*(samples[j+1]||0)+(samples[j+2]||0))/16
  }
  const last=Math.ceil(lowRate/53),first=Math.max(2,Math.floor(lowRate/1150));
  const window=Math.round(lowRate*.032),scores=new Float32Array(last+1),values=new Float32Array(Math.ceil(samples.length/hop));
  // The downsampled estimate has fewer than six samples per cycle for a high
  // soprano note. Refine only the selected neighbourhood at original resolution.
  // Centre both halves of each comparison on the frame, including on glissandi.
  const corr=new Float64Array(2*stride+3);
  function refine(center,coarse){
    const base=Math.round(coarse),size=Math.round(Math.max(rate*.014,Math.min(rate*.033,coarse*4)));
    let best=-1,score=.66;
    for(let i=0;i<corr.length;i++){
      const lag=base+i-stride-1;
      const from=Math.max(0,center-Math.floor((size+lag)/2));
      const end=Math.min(samples.length-lag,from+size);
      let a=0,b=0,c=0;
      for(let j=from;j<end;j++){
        const x=samples[j],y=samples[j+lag];a+=x*x;b+=y*y;c+=x*y
      }
      corr[i]=end-from>=size*.65?c/Math.sqrt(a*b+1e-20):0;
      if(corr[i]>score){score=corr[i];best=i}
    }
    if(best<1 || best>=corr.length-1)return coarse;
    const before=corr[best-1],after=corr[best+1],den=2*score-before-after;
    if(den<1e-6)return coarse;
    const lag=base+best-stride-1+.5*(after-before)/den;
    return Math.abs(lag-coarse)<Math.min(.11*coarse,3.8)?lag:coarse
  }
  for(let f=0;f<values.length;f++){
    const center=Math.round(f*hop/stride),start=center-Math.floor((window+last)/2);
    let energy=0;for(let i=0;i<window;i++)energy+=(low[start+i]||0)**2;
    if(energy/window<1.6e-7)continue;
    let sum=0; scores[0]=1;
    for(let lag=1;lag<=last;lag++){
      let d=0;
      for(let i=0;i<window;i++){const a=(low[start+i]||0)-(low[start+i+lag]||0);d+=a*a}
      sum+=d;scores[lag]=sum ? d*lag/sum : 1
    }
    let best=0,high=0;
    for(let lag=first;lag<last;lag++){
      if(scores[lag]<=scores[lag-1] && scores[lag]<scores[lag+1]){
        // A short high note may have only 5–7 decimated samples per cycle.
        // Do not prefer its octave below just because two periods round better.
        if(!high && lag<=lowRate/650 && scores[lag]<.34)high=lag;
        if(!best || scores[lag]<scores[best])best=lag;
        if(scores[lag]<.14){best=lag;break}
      }
    }
    if(high && high!==best && best>=high*1.7){
      const period=refine(f*hop,high*stride);
      if(rate/period<=1150 && Math.max(...corr)>.975){values[f]=period;continue}
    }
    if(!best||scores[best]>.29)continue;
    const a=scores[best-1],b=scores[best],c=scores[best+1],den=a+c-2*b;
    const precise=best+(Math.abs(den)>1e-7?.5*(a-c)/den:0);
    values[f]=refine(f*hop,stride*precise)
  }
  const raw=values.slice();
  for(let i=1;i<raw.length-1;i++){
    const a=raw[i-1],b=raw[i],c=raw[i+1];
    if(a && c && Math.abs(a-c)<.12*Math.min(a,c) && (!b || b<.8*Math.min(a,c)||b>1.2*Math.max(a,c)))values[i]=(a+c)/2
  }
  return values
}
// A quieter second part can make the difference function lock to two or
// three periods of a high note. Analyse each recording independently so
// the reference never supplies a pitch to the diagnostic.
function restoreHighPeriods(samples,rate,hop,periods,review=false){
  const reach=Math.ceil((review ? .32 : .135)*rate/hop),radius=Math.round(.016*rate);
  const old=periods.slice();
  const window=Float32Array.from({length:2*radius},(_,i)=>.5-.5*Math.cos(Math.PI*i/radius));
  function anchored(f,p,step){
    for(let i=1;i<=reach;i++){
      const v=old[f+i*step];
      if(!v)return false;
      if(Math.abs(v-p)<.067*p)return true
    }
    return false
  }
  // Goertzel power on a 32 ms Hann window, at the exact candidate frequency.
  function level(start,period){
    const c=2*Math.cos(2*Math.PI/period);
    let b=0,a=0;
    for(let i=0;i<window.length;i++){
      const next=samples[start+i]*window[i]+c*a-b;b=a;a=next
    }
    return Math.max(0,a*a+b*b-c*a*b)
  }
  for(let f=1;f<old.length-1;f++){
    const p=old[f],start=f*hop-radius;
    if(!p||p<rate/560||p>rate/104||start<0||start+window.length>samples.length)continue;
    for(let n=2;n<=3;n++){
      const target=p/n;
      if(target>rate/315||target<rate/1120)continue;
      // The diagnostic can use a nearby stable note on either side.
      // Rendering requires confirmation on both sides within the same vowel.
      const left=anchored(f,target,-1),right=anchored(f,target,1);
      if(review ? !(left||right) : !(left&&right))continue;
      const tone=level(start,target);
      if(!tone||tone<level(start,p)*20||tone<level(start,p/(n===2?3:2))*4)continue;
      let energy=0;
      for(let i=0;i<window.length;i++)energy+=samples[start+i]**2*window[i];
      if(tone<.06*radius*energy)continue;
      periods[f]=target;
      break
    }
  }
  // Avoid moving a pulse for a single bad estimate at a consonant or transition.
  if(!review){
    for(let i=0;i<periods.length;){
      if(periods[i]===old[i]){i++;continue}
      const start=i;
      while(i<periods.length&&periods[i]!==old[i])i++;
      if((i-start)*hop<rate*.035)periods.set(old.subarray(start,i),start)
    }
  }
}
// Compare the two isolated takes only. Ignore unvoiced frames, and report
// common pitch coverage so a few clean frames cannot mask a missing phrase.
function singingPitchReview(dry,wet,rate,shift=0,lag=0){
  const hop=Math.max(1,Math.round(rate*.012));
  const source=vocalPitchTrack(dry,rate,hop),voice=vocalPitchTrack(wet,rate,hop);
  restoreHighPeriods(dry,rate,hop,source,true);restoreHighPeriods(wet,rate,hop,voice,true);
  const offsets=[];
  let voiced=0;
  for(let i=1;i<source.length-1;i++){
    const j=i+Math.round(lag/hop);
    if(!source[i] || !source[i-1] || !source[i+1])continue;
    voiced++;
    if(!voice[j] || !voice[j-1] || !voice[j+1])continue;
    const cents=1200*Math.log2(source[i]/voice[j])-100*shift;
    offsets.push(Math.abs(cents))
  }
  offsets.sort((a,b)=>a-b);
  const count=offsets.length,coverage=count/Math.max(1,voiced);
  const enough=count>=Math.ceil(.36*rate/hop) && coverage>=.45;
  return {coverage,commonSeconds:count*hop/rate,median:enough?offsets[Math.floor(count*.5)]:null,
    p90:enough?offsets[Math.floor(count*.9)]:null}
}
function keepVocalMelody(dry,wet,rate,shift=0) {
  const hop=Math.round(rate*.009),voice=vocalPitchTrack(wet,rate,hop),source=vocalPitchTrack(dry,rate,hop);
  // Resolve each track independently. Repairing only the reference would
  // manufacture a pitch difference even when the converter kept the note.
  restoreHighPeriods(dry,rate,hop,source);
  restoreHighPeriods(wet,rate,hop,voice);
  // A transposition (whole octaves by default) rescales the melody the grains follow.
  const scale=2**(-shift/12);
  if(scale!==1)for(let i=0;i<source.length;i++)source[i]*=scale;
  const out=wet.slice(),sum=new Float32Array(wet.length),weights=new Float32Array(wet.length);
  // Pitch tracks store periods in samples. Local interpolation follows vibrato inside each frame.
  const period=(track,pos)=>{
    const x=Math.max(0,Math.min(track.length-1,pos/hop)),i=Math.floor(x),a=track[i],b=track[i+1]||a;
    return (a||b)+(x-i)*(b-(a||b))
  };
  for(let f=0;f<source.length;){
    if(!source[f]||!voice[f]){f++;continue}
    const first=f;let deviation=0,off=0,longest=0;
    while(f<source.length && source[f]&&voice[f]){
      const drift=Math.abs(Math.log2(source[f]/voice[f]));deviation+=drift;
      off=drift>.05?off+1:0;longest=Math.max(longest,off);f++
    }
    // A sustained wrong note in a long legato phrase warrants correction even
    // when the phrase's average error is low. Do not quantize to a scale.
    if(f-first<4 || (scale===1 && deviation/(f-first)<.028 && longest<8))continue;
    const begin=first*hop,end=Math.min(wet.length,f*hop),marks=[];
    let initial=begin;
    for(let i=begin+1;i<Math.min(end,begin+voice[first]);i++)if(wet[i]>wet[initial])initial=i;
    for(let pos=initial;pos<end;){
      marks.push(pos);const p=period(voice,pos),next=pos+p;
      if(!p||next>=end)break;
      // Match the preceding pitch pulse in a short neighbourhood of the predicted epoch.
      const tol=Math.max(1,Math.floor(p*.15)),radius=Math.min(24,Math.round(p/4));
      let mark=Math.round(next),best=-Infinity;
      const here=Math.round(pos);
      for(let k=Math.max(here+1,mark-tol),limit=Math.min(end-1,mark+tol);k<=limit;k++){
        let cross=0,power=1e-9;
        for(let j=-radius;j<=radius;j+=2){const a=wet[here+j]||0,b=wet[k+j]||0;cross+=a*b;power+=b*b}
        const score=cross/Math.sqrt(power);if(score>best){best=score;mark=k}
      }
      // Avoid accumulating a rounding error of up to half a sample per cycle.
      pos=Math.abs(next-mark)<=1 ? next : mark
    }
    let cursor=0;
    for(let dest=initial;dest<end;){
      const center=Math.round(dest),p=period(source,dest);if(!p)break;
      while(cursor+1<marks.length && Math.abs(marks[cursor+1]-dest)<Math.abs(marks[cursor]-dest))cursor++;
      const pulse=marks[cursor],radius=Math.ceil(Math.max(p,period(voice,pulse))*1.12);
      const src=pulse+(center-dest),mark=Math.floor(src),fraction=src-mark;
      for(let j=Math.max(-radius,begin-center,-mark);j<=Math.min(radius,end-1-center,wet.length-2-mark);j++){
        const w=.5+.5*Math.cos(Math.PI*j/radius);
        const sample=wet[mark+j]+fraction*(wet[mark+j+1]-wet[mark+j]);
        sum[center+j]+=sample*w;weights[center+j]+=w
      }
      dest+=p
    }
    const fade=Math.min(rate*.014,(end-begin)/3);
    for(let i=begin;i<end;i++)if(weights[i]>.02){
      const mix=Math.min(1,(i-begin)/fade,(end-i)/fade);out[i]+=mix*(sum[i]/weights[i]-out[i])
    }
  }
  // Preserve breath, consonant attacks and true gaps that the vocoder tends to smear.
  // A short ramp keeps the transitions into and out of pitched notes click-free.
  let dryMix=0;
  const attack=1-Math.exp(-1/(rate*.004)),release=1-Math.exp(-1/(rate*.010));
  for(let f=0;f<source.length;f++){
    const start=f*hop,end=Math.min(out.length,start+hop);
    let energy=0,high=0,previous=dry[Math.max(0,start-1)]||0;
    for(let i=start;i<end;i++){const v=dry[i];energy+=v*v;high+=(v-previous)**2;previous=v}
    const quiet=energy<Math.max(1,end-start)*2e-7;
    const target=quiet?1:source[f]?0:Math.min(1,high/(energy+1e-9)*2.6);
    for(let i=start;i<end;i++){
      dryMix+=(target-dryMix)*(target>dryMix?attack:release);
      out[i]+=dryMix*(dry[i]-out[i])
    }
  }
  return out
}

// The quick singer changes smooth spectral envelopes on the original performance.
// One real-valued gain field for both channels preserves their phase relationship.
function quickSingerAnalysis(rate, channels) {
  const size=2**Math.round(Math.log2(rate*.043)),hop=size/2,bins=hop+1;
  const fft=complexFFT(size),window=Float32Array.from({length:size},(_,i)=>Math.sin(Math.PI*(i+.5)/size));
  const spectra=channels.map(()=>({real:new Float32Array(size),imag:new Float32Array(size)}));
  const powers=new Float64Array(bins),prefix=new Float64Array(bins+1);
  const centers=[];
  for(let b=1;b<=34;b++){
    const hz=600*Math.sinh(b*.11);
    if(hz>=rate*.49)break;
    centers.push(hz)
  }
  const bands=centers.length,band=new Uint8Array(bins),fraction=new Float32Array(bins),edge=new Float32Array(bins);
  for(let k=0,b=0;k<bins;k++){
    const hz=k*rate/size;
    while(b<bands-2 && centers[b+1]<hz)b++;
    band[k]=b;fraction[k]=Math.max(0,Math.min(1,(hz-centers[b])/(centers[b+1]-centers[b])));
    edge[k]=Math.max(0,Math.min(1,(hz-55)/105,(9800-hz)/3400))
  }

  // Local normalized autocorrelation only sets envelope bandwidth and a voicing
  // gate. An octave error here cannot retune or move a single source sample.
  const stride=Math.max(1,Math.round(rate/5500)),lowRate=rate/stride;
  const firstLag=Math.max(2,Math.floor(lowRate/1200)),lastLag=Math.ceil(lowRate/57);
  const pairs=Math.round(.025*lowRate),low=new Float32Array(pairs+lastLag);
  const scores=new Float32Array(lastLag+1);
  function periodicity(samples,center){
    const from=center-Math.floor(low.length*stride/2);
    for(let i=0,pos=from;i<low.length;i++,pos+=stride){
      let sum=0;
      for(let j=Math.max(0,pos),end=Math.min(samples.length,pos+stride);j<end;j++)sum+=samples[j];
      low[i]=sum/stride
    }
    let peak=0;
    for(let lag=firstLag-1;lag<=lastLag;lag++){
      let cross=0,power=0;
      for(let j=0;j<pairs;j++){
        const a=low[j],b=low[j+lag];cross+=a*b;power+=a*a+b*b
      }
      scores[lag]=2*cross/(power+1e-14)
    }
    for(let i=firstLag;i<lastLag;i++)if(scores[i]>=scores[i-1] && scores[i]>scores[i+1])peak=Math.max(peak,scores[i]);
    if(peak<.48)return {hz:160,weight:0};
    for(let i=firstLag;i<lastLag;i++)if(scores[i]>=peak*.93 && scores[i]>=scores[i-1] && scores[i]>scores[i+1]){
      return {hz:lowRate/i,weight:Math.min(1,(scores[i]-.46)/.37)}
    }
    return {hz:160,weight:0}
  }
  function analyse(center) {
    powers.fill(0);
    let loudest=0,maxEnergy=0;
    for(let c=0;c<channels.length;c++){
      const {real,imag}=spectra[c],samples=channels[c],from=center-hop;
      real.fill(0);imag.fill(0);let energy=0;
      for(let j=Math.max(0,-from),end=Math.min(size,samples.length-from);j<end;j++){
        const v=samples[from+j]*window[j];real[j]=v;energy+=v*v
      }
      if(energy>maxEnergy){loudest=c;maxEnergy=energy}
      fft(real,imag);
      for(let k=1;k<bins;k++)powers[k]+=real[k]*real[k]+imag[k]*imag[k]
    }
    const level=maxEnergy/hop;
    if(level<1e-10)return {level,weight:0};
    const {hz,weight}=periodicity(channels[loudest],center);
    if(!weight)return {level,weight};
    for(let k=0;k<bins;k++)prefix[k+1]=prefix[k]+powers[k];
    const floor=1e-9*prefix[bins]/bins+1e-20,env=new Float32Array(bands);
    let mean=0,count=0;
    for(let b=0;b<bands;b++){
      const freq=centers[b],width=Math.max(100,hz*.92,80+freq*.14);
      const lo=Math.max(1,Math.round((freq-width)*size/rate)),hi=Math.min(bins,Math.max(lo+1,1+Math.round((freq+width)*size/rate)));
      env[b]=.5*Math.log((prefix[hi]-prefix[lo])/(hi-lo)+floor);
      if(freq>=220 && freq<=3200){mean+=env[b];count++}
    }
    for(let b=0;b<bands;b++)env[b]-=mean/count;
    return {level,weight,env,hz}
  }
  return {size,hop,bins,fft,window,spectra,powers,centers,band,fraction,edge,analyse}
}

function singerEnvelopeDistance(a,b,centers,sourceMean,targetMean){
  let sum=0,count=0;
  for(let i=0;i<centers.length;i++)if(centers[i]>=240 && centers[i]<=3700){
    const d=(a[i]-sourceMean[i])-(b[i]-targetMean[i]);sum+=Math.min(4,d*d);count++
  }
  return sum/count
}

function singerProfile(analysis,length,withVowels){
  const {hop,centers,analyse}=analysis,frames=[];
  const step=Math.max(hop,Math.ceil(length/220/hop)*hop);
  let peak=0;
  for(let i=Math.min(Math.floor(length/2),Math.floor(hop/2));i<length;i+=step){
    const frame=analyse(i);
    if(frame.weight>=.35){frames.push(frame);peak=Math.max(peak,frame.level)}
  }
  const voiced=frames.filter(f=>f.level>=peak*.001 && f.weight>=.35);
  if(!voiced.length)return null;
  const mean=new Float32Array(centers.length);
  let total=0;
  for(const f of voiced){
    const w=f.weight*Math.min(1,Math.sqrt(f.level/(peak*.065)));
    for(let b=0;b<mean.length;b++)mean[b]+=w*f.env[b];
    total+=w
  }
  for(let b=0;b<mean.length;b++)mean[b]/=total;
  if(!withVowels)return mean;

  // Cluster reference shapes in the vowel range. Matching deviations from
  // each singer's own average avoids selecting a vowel merely for its brightness.
  const shapes=[mean.slice()],groups=Math.min(8,Math.ceil(voiced.length/4));
  const nearest=voiced.map(()=>Infinity);
  while(shapes.length<groups){
    let farthest=0;
    for(let i=0;i<voiced.length;i++){
      nearest[i]=Math.min(nearest[i],singerEnvelopeDistance(voiced[i].env,shapes.at(-1),centers,mean,mean));
      if(nearest[i]>nearest[farthest])farthest=i
    }
    if(nearest[farthest]<.025)break;
    shapes.push(voiced[farthest].env.slice())
  }
  let counts;
  for(let pass=0;pass<4;pass++){
    const sums=shapes.map(()=>new Float64Array(mean.length));counts=shapes.map(()=>0);
    for(const f of voiced){
      let best=0,min=Infinity;
      for(let j=0;j<shapes.length;j++){
        const d=singerEnvelopeDistance(f.env,shapes[j],centers,mean,mean);
        if(d<min){min=d;best=j}
      }
      counts[best]+=f.weight;
      for(let b=0;b<mean.length;b++)sums[best][b]+=f.weight*f.env[b]
    }
    for(let j=0;j<shapes.length;j++)if(counts[j])for(let b=0;b<mean.length;b++)shapes[j][b]=sums[j][b]/counts[j]
  }
  return {mean,shapes,counts}
}

function quickSingerProfile(reference,rate){
  const profile=singerProfile(quickSingerAnalysis(rate,[reference]),reference.length,true);
  if(!profile)throw Error('Aucune voix assez distincte dans la référence. Choisis un passage avec une voyelle audible.');
  return profile
}

function quickSinging(channels,rate,target,progress,guide=null,strength=1){
  const envelope=guide?quickSingerAnalysis(rate,[guide]):null;
  const length=channels[0].length,analysis=quickSingerAnalysis(rate,channels);
  const {size,hop,bins,fft,window,spectra,powers,centers,band,fraction,edge,analyse}=analysis;
  const source=singerProfile(analysis,length,false),out=channels.map(ch=>ch.slice());
  const gains=new Float32Array(bins),bandGain=new Float32Array(centers.length),previous=new Float32Array(centers.length);
  const weights=new Float32Array(target.shapes.length);
  const smoothing=Math.exp(-hop/(rate*.037));
  let active=false;
  for(let center=0;center<length+hop;center+=hop){
    if(center%(hop*64)===0)progress(Math.min(1,center/length));
    const {weight,env,hz}=analyse(center);
    if(!weight){active=false;continue}
    const anchor=source||env;
    const neural=envelope?.analyse(center);
    // When the model loses periodicity there is no reliable spectral
    // envelope. Fall back to the reference's nearest vowel shapes.
    const trust=neural?.weight>.25 ? .38*neural.weight : 0;
    let closest=Infinity,total=0;
    for(let j=0;j<weights.length;j++){
      weights[j]=singerEnvelopeDistance(env,target.shapes[j],centers,anchor,target.mean);
      closest=Math.min(closest,weights[j])
    }
    for(let j=0;j<weights.length;j++){
      weights[j]=Math.sqrt(target.counts[j])*Math.exp((closest-weights[j])/.23);total+=weights[j]
    }
    for(let b=0;b<bandGain.length;b++){
      let vowel=0;
      for(let j=0;j<weights.length;j++)vowel+=weights[j]*target.shapes[j][b];
      const global=target.mean[b]-anchor[b],local=(vowel/total-target.mean[b])-(env[b]-anchor[b]);
      const shape=.92*global+.48*local;
      const correction=trust?shape*(1-trust)+(neural.env[b]-env[b])*trust:shape;
      const logGain=Math.max(-1.38,Math.min(1.38,guide?correction*Math.min(1.65,strength*1.35):correction));
      previous[b]=active?smoothing*previous[b]+(1-smoothing)*logGain:logGain;
      bandGain[b]=Math.exp(previous[b])
    }
    active=true;
    let dry=0,wet=0;
    for(let k=0;k<bins;k++){
      const b=band[k],g=bandGain[b]+fraction[k]*(bandGain[b+1]-bandGain[b]);
      gains[k]=g;const energy=powers[k]*edge[k];dry+=energy;wet+=energy*g*g
    }
    const balance=Math.max(.5,Math.min(2,Math.sqrt((dry+1e-12)/(wet+1e-12))));
    // Retain the low harmonics that establish the note, especially on high vowels.
    for(let k=0;k<bins;k++){
      const harmonic=k*rate/(size*hz);
      const blend=.24+.76*Math.max(0,Math.min(1,(harmonic-1.6)/2.4));
      gains[k]=weight*edge[k]*blend*(gains[k]*balance-1)
    }
    // Overlap-add only the change. Silent/unvoiced windows add exactly zero.
    for(let c=0;c<out.length;c++){
      const {real,imag}=spectra[c];
      for(let k=0;k<size;k++){const g=gains[k<bins?k:size-k];real[k]*=g;imag[k]*=g}
      fft(real,imag,true);
      const from=center-hop;
      for(let j=Math.max(0,-from),end=Math.min(size,length-from);j<end;j++)out[c][from+j]+=real[j]*window[j]
    }
  }
  return out
}

// Final colour matching is intentionally downstream of the neural model, pitch
// correction and chunk merging. Measure the residual on the converted take, not
// the gap between the two input singers (the model has already closed part of it).
// Gain changes only affect existing harmonics. No phase or pitch is transplanted.
function voiceColourProfile(samples,rate,analysis=quickSingerAnalysis(rate,[samples])){
  const profile=singerProfile(analysis,samples.length,true);
  // A single transient, a breath or a nearly silent recording is not a singer.
  if(!profile || profile.counts.reduce((a,b)=>a+b,0)<6)return null;
  let peak=0;
  for(let i=0;i<samples.length;i+=3)peak=Math.max(peak,Math.abs(samples[i]));
  if(peak<.0002 || !Number.isFinite(peak))return null;
  return {...profile,rate,peak}
}
// RMS distance of broad, level-normalised spectral bands in dB. This is
// not an identity score. Different vowels, ranges or microphones affect it.
function voiceColourDistance(a,b){
  if(!a || !b || a.rate!==b.rate || a.mean.length!==b.mean.length)return null;
  let sum=0,n=0;
  for(let i=0;i<a.mean.length;i++){
    const hz=600*Math.sinh((1+i)*.11);
    if(hz<300 || hz>6500)continue;
    sum+=(a.mean[i]-b.mean[i])**2;n++
  }
  return n?20/Math.LN10*Math.sqrt(sum/n):null
}
function colourSinging(samples,rate,target,strength=1,progress=()=>{}){
  if(!target || target.rate!==rate || !(strength>0))return samples;
  const analysis=quickSingerAnalysis(rate,[samples]);
  const source=voiceColourProfile(samples,rate,analysis);
  if(!source || !(voiceColourDistance(source,target)>.24))return samples;
  const {size,hop,bins,fft,window,spectra,powers,centers,band,fraction,edge,analyse}=analysis;
  const {real,imag}=spectra[0],length=samples.length,output=samples.slice();
  const amount=Math.max(0,Math.min(1.65,strength));
  const gain=new Float32Array(bins),delta=new Float32Array(centers.length);
  const smooth=new Float32Array(delta.length),prob=new Float32Array(target.shapes.length);
  const limit=Math.LN10/20*(6+4*amount); // 10 dB at 100%, before level compensation
  const retention=Math.exp(-hop/(rate*.044));
  const energyFloor=(.008*source.peak)**2;
  let active=false;
  for(let center=0;center<length+hop;center+=hop){
    if(center%(hop*64)===0)progress(Math.min(1,center/length));
    const {weight,env,hz,level}=analyse(center);
    // Exact bypass on unvoiced windows. Avoid extending the sound into gaps
    // and avoid a treble boost on sibilants and other noisy consonants.
    if(!(weight>.25) || level<=energyFloor){active=false;continue}
    let total=0,sibilant=0;
    for(let k=1;k<bins;k++){
      total+=powers[k];
      if(k*rate>size*4500)sibilant+=powers[k]
    }
    const harmonicity=Math.max(0,Math.min(1,(weight-.25)/.65,1.35-3*sibilant/(total+1e-16)));
    if(!harmonicity){active=false;continue}
    // Soft vowel correspondence in the centered spectrum. Large differences
    // (e.g. speech to a sustained note) rely mainly on the average spectrum.
    let nearest=Infinity,norm=0;
    for(let j=0;j<prob.length;j++){
      prob[j]=singerEnvelopeDistance(env,target.shapes[j],centers,source.mean,target.mean);
      nearest=Math.min(nearest,prob[j])
    }
    for(let j=0;j<prob.length;j++){
      prob[j]=Math.sqrt(target.counts[j])*Math.exp((nearest-prob[j])/.19);
      norm+=prob[j]
    }
    const confidence=Math.min(.38,.47*Math.exp(-nearest/.8));
    for(let b=0;b<delta.length;b++){
      let vowel=0;
      for(let j=0;j<prob.length;j++)vowel+=prob[j]*target.shapes[j][b];
      const global=target.mean[b]-source.mean[b];
      const local=(vowel/norm-target.mean[b])-(env[b]-source.mean[b]);
      delta[b]=Math.max(-limit,Math.min(limit,amount*(global+confidence*local)))
    }
    // Smooth in frequency to avoid fitting a specific overtone. Relax to
    // the current vowel over ~44 ms, instead of jumping between vowel shapes.
    for(let b=0;b<delta.length;b++){
      const d=(delta[Math.max(0,b-1)]+2*delta[b]+delta[Math.min(b+1,delta.length-1)])*.25;
      smooth[b]=active?retention*smooth[b]+(1-retention)*d:d
    }
    active=true;
    const drive=harmonicity*Math.min(1,(level/energyFloor-1)*.18);
    let changed=0;
    for(let k=1;k<bins;k++){
      const b=band[k],d=smooth[b]+fraction[k]*(smooth[b+1]-smooth[b]);
      const harmonic=k*rate/(size*hz);
      // Protect the fundamental, allow more transfer on the upper partials.
      const protect=.24+.76*Math.max(0,Math.min(1,(harmonic-1.08)/1.37,(k*rate/size-560)/1040));
      gain[k]=Math.exp(drive*edge[k]*protect*d);
      changed+=powers[k]*gain[k]*gain[k]
    }
    const balance=Math.max(.56,Math.min(1.75,Math.sqrt((total+1e-15)/(changed+1e-15))));
    for(let k=1;k<bins;k++)gain[k]=gain[k]*balance-1;
    for(let k=0;k<size;k++){
      const g=gain[k<bins?k:size-k];real[k]*=g;imag[k]*=g
    }
    fft(real,imag,true);
    const from=center-hop;
    for(let j=Math.max(0,-from),end=Math.min(size,length-from);j<end;j++){
      output[from+j]+=real[j]*window[j]
    }
  }
  return limitVoiceChange(samples,output,rate)
}
function limitVoiceChange(samples,output,rate){
  const length=samples.length;
  // An overlap at the boundary can straddle a true digital silence. Preserve
  // flat gaps exactly, without gating ordinary zero crossings of the waveform.
  let start=0,peak=0;
  for(let i=0;i<=length;i++)if(i===length || samples[i]!==0){
    if(i-start>=rate*.003)output.fill(0,start,i);
    start=i+1;if(i<length)peak=Math.max(peak,Math.abs(output[i]))
  }
  if(!Number.isFinite(peak))throw Error('Correction de timbre illisible.');
  if(peak>.995)for(let i=0;i<length;i++)output[i]*=.995/peak;
  return output
}

// Look at the assembled take, so a change of worker never changes which notes
// need repair. Reconstruct only sustained failures. A single doubtful estimate
// at a plosive or the end of a word is not a reason to replace a phrase.
function stabiliseSinging(dry,wet,rate,profile,strength,progress=()=>{}){
  if(!dry || dry.length!==wet.length || !profile || profile.rate!==rate || !(strength>0))return wet;
  const hop=Math.round(rate*.018),lead=vocalPitchTrack(dry,rate,hop),voice=vocalPitchTrack(wet,rate,hop);
  const runs=[];
  for(let f=0;f<lead.length;){
    if(!lead[f]){f++;continue}
    const begin=f;
    let last=f,notes=0,misses=0;
    for(;f<lead.length && f-last<10 && f-begin<180;f++){
      if(!lead[f])continue;
      last=f;notes++;
      if(!voice[f] || Math.abs(Math.log2(voice[f]/lead[f]))>.12)misses++
    }
    if(notes<12 || misses<notes*.34)continue;
    const start=Math.max(0,(begin-3)*hop),stop=Math.min(wet.length,(last+4)*hop);
    const previous=runs.at(-1);
    if(previous && previous.stop>=start)previous.stop=stop;
    else runs.push({start,stop})
  }
  if(!runs.length)return wet;
  // Match the envelope of the converted vowel on the original harmonic
  // grid. Never sum two out-of-tune singers throughout a held note.
  const length=runs.reduce((n,x)=>n+x.stop-x.start,0);
  let done=0;
  for(const {start,stop} of runs){
    const sung=dry.subarray(start,stop),guide=wet.subarray(start,stop);
    const [repaired]=quickSinging([sung],rate,profile,p=>progress((done+p*sung.length)/length),guide,strength);
    let a=0,b=0,peak=0;
    for(let i=0;i<repaired.length;i++){
      a+=guide[i]*guide[i];b+=repaired[i]*repaired[i];peak=Math.max(peak,Math.abs(repaired[i]))
    }
    if(!Number.isFinite(b) || !Number.isFinite(a))throw Error('Signal vocal illisible.');
    const gain=Math.min(1.7,.995/(peak+1e-9),Math.max(.60,Math.sqrt(a/(b+1e-12))));
    const ramp=Math.max(1,Math.round(.024*rate));
    for(let i=0;i<repaired.length;i++){
      const blend=Math.min(1,start?i/ramp:1,stop<wet.length?(repaired.length-1-i)/ramp:1);
      const ratio=.5-.5*Math.cos(blend*Math.PI);
      guide[i]+=ratio*(repaired[i]*gain-guide[i])
    }
    done+=sung.length
  }
  return wet
}

function finishClone(samples,rate,profile,strength,reference,shift,progress=()=>{}){
  // Never steer a deliberate transposition back to the original octave.
  const check=reference&&!shift&&profile;
  const wet=colourSinging(samples,rate,profile,strength,p=>progress(p*(check ? .78 : 1)));
  const out=check?stabiliseSinging(reference,wet,rate,profile,strength,p=>progress(.79+.20*p)):wet;
  progress(1);
  return out
}

// Separate energy around the harmonic ridges from energy between them.
// Reference and output can sing different notes. Compare their texture in
// fixed frequency bands, without transferring any waveform or absolute pitch.
const toneZones=[530,1100,1800,2750,4370,6370,8750];
function partialWeight(bin,period,size){
  const h=bin*period/size,n=Math.round(h);
  return Math.max(0,Math.min(1,2.1-Math.abs(h-n)*size/period/Math.sqrt(1+.07*n*n)))
}
function toneProfile(samples,rate,a=quickSingerAnalysis(rate,[samples]),track=vocalPitchTrack(samples,rate,a.hop)){
  const frames=[],step=Math.max(1,Math.ceil(track.length/160));
  let peak=0;
  for(let f=1;f<track.length-1;f+=step){
    if(!track[f])continue;
    const {level,weight}=a.analyse(f*a.hop);
    if(weight<.6)continue;
    const sig=new Float32Array(14);
    let total=0;
    for(let k=1;k<a.bins;k++){
      const hz=k*rate/a.size,weight=partialWeight(k,track[f],a.size);
      const slot=hz<850?0:hz<1450?1:hz<2250?2:hz<3400?3:hz<5200?4:hz<7500?5:6;
      sig[slot]+=a.powers[k]*weight;sig[slot+7]+=a.powers[k]*(1-weight);
      if(hz<4000)total+=a.powers[k]
    }
    for(let i=0;i<sig.length;i++)sig[i]=.5*Math.log(sig[i]/(total+1e-14)+1e-7);
    frames.push({level,sig});peak=Math.max(peak,level)
  }
  const set=frames.filter(f=>f.level>peak*.015);
  if(set.length<8)return null;
  return Float32Array.from({length:14},(_,b)=>{
    const x=set.map(f=>f.sig[b]).sort((l,r)=>l-r);
    return x[x.length>>1]
  })
}
function matchVoiceTexture(samples,rate,target,strength=1,report=()=>{}){
  if(!target || !strength)return samples;
  const analysis=quickSingerAnalysis(rate,[samples]);
  const {size,hop,bins,fft,window,spectra,powers,edge,analyse}=analysis;
  const track=vocalPitchTrack(samples,rate,hop),source=toneProfile(samples,rate,analysis,track);
  if(!source)return samples;
  const delta=target.map((x,i)=>Math.max(-1.12,Math.min(1.12,(x-source[i])*(i<7 ? .55 : .82)*strength)));
  if(delta.every(d=>Math.abs(d)<.035))return samples;
  const {real,imag}=spectra[0],length=samples.length,output=samples.slice();
  const gain=new Float32Array(bins),partials=new Float32Array(bins),air=new Float32Array(bins);
  for(let k=1,j=0;k<bins;k++){
    const hz=k*rate/size;
    while(j<5 && hz>toneZones[j+1])j++;
    const x=Math.min(1,Math.max(0,(hz-toneZones[j])/(toneZones[j+1]-toneZones[j])));
    partials[k]=(1-x)*delta[j]+x*delta[j+1];
    air[k]=(1-x)*delta[j+7]+x*delta[j+8]
  }
  for(let f=0;f<track.length;f++){
    if(!(f%64))report(f/track.length);
    const center=f*hop,period=track[f];
    if(!period)continue;
    const {weight,level}=analyse(center);
    if(!(weight>.4) || level<.0000005)continue;
    let total=0,changed=0;
    for(let k=1;k<bins;k++){
      const h=k*period/size,hz=k*rate/size,voiced=partialWeight(k,period,size);
      const d=voiced*partials[k]+(1-voiced)*air[k];
      // The first two partials carry the pitch on high notes. Pulling
      // the second too far down can expose a faint lower octave.
      const protect=Math.max(0,Math.min(1,(h-1)*.86,.2+(hz-640)/880,Math.round(h)===2 && d<0 ? .28 : 1));
      gain[k]=Math.exp(weight*edge[k]*protect*d);
      changed+=powers[k]*gain[k]*gain[k];total+=powers[k]
    }
    const balance=Math.max(.56,Math.min(1.75,Math.sqrt((total+1e-15)/(changed+1e-15))));
    for(let k=1;k<bins;k++)gain[k]=gain[k]*balance-1;
    for(let k=0;k<size;k++){
      const g=gain[k<bins?k:size-k];real[k]*=g;imag[k]*=g
    }
    fft(real,imag,true);
    const from=center-hop;
    for(let j=Math.max(0,-from),end=Math.min(size,length-from);j<end;j++){
      output[from+j]+=real[j]*window[j]
    }
  }
  return limitVoiceChange(samples,output,rate)
}

// Only a small voiced part of long songs needs the two local trials. Use the
// unnormalised PCM so calibration hears the same levels as the final render.
function voicePilot(samples,rate){
  if(samples.length<=rate*8.1)return samples;
  const hop=Math.round(rate*.1),span=30,scores=[];
  // Sample pitch across the take at 10 Hz. A loud breath, drone or
  // instrumental opening should not win on the strength of RMS alone.
  const pitch=vocalPitchTrack(samples,rate,hop);
  let sum=0,best=-Infinity,start=0,last=0;
  for(let i=0;i+hop<=samples.length;i+=hop){
    let energy=0,clipped=0;
    for(let j=i;j<i+hop;j+=8){
      energy+=samples[j]**2;
      if(Math.abs(samples[j])>.995)clipped++
    }
    const f=scores.length,rms=Math.sqrt(energy*8/hop);
    const variation=Math.min(1,5*Math.abs(rms-last)/(rms+last+.0001));
    const moving=f && pitch[f] && pitch[f-1] && Math.abs(pitch[f]/pitch[f-1]-1)>.012;
    const vocal=pitch[f] ? .55+.38*variation+(moving ? .12 : 0) : .08;
    const score=Math.min(1,rms/.019)*vocal-Math.min(1,clipped/5);
    last=rms;
    scores.push(score);sum+=score;
    if(scores.length>span)sum-=scores[scores.length-1-span];
    if(scores.length>=span && sum>best){best=sum;start=i+hop-hop*span}
  }
  return samples.subarray(start,start+span*hop)
}
function printDistance(a,b){
  let sum=0;
  for(let i=0;i<a.length;i++)sum+=(a[i]-b[i])**2;
  return Math.sqrt(sum/a.length)
}
// Bound feedback by the original distance between the two voices. A poorly
// conditioned excerpt must not steer the model arbitrarily far from the singer.
function correctedPrint(target,source,observed,strength){
  const scale=Math.min(.65,.65*printDistance(target,source)/(printDistance(target,observed)+1e-9));
  return target.map((value,i)=>value+(value-observed[i])*scale/Math.max(1,strength))
}
function preferTimbre(candidate,base){
  if(!base || !candidate || candidate.pitch.median===null || base.pitch.median===null)return false;
  const {pitch:p,distance:d,colour:c,level}=candidate;
  if(![d,c,level,p.coverage,p.median,p.p90].every(Number.isFinite))return false;
  if(p.coverage<Math.max(.60,base.pitch.coverage-.015) || p.median>Math.min(35,base.pitch.median+4) ||
    p.p90>Math.min(95,base.pitch.p90+14) || level<base.level*.52 || level>base.level*1.9)return false;
  if(d>base.distance+.001 || c>base.colour+.18)return false;
  return d<base.distance-.002 || c<base.colour-.2
}
async function trialMeasure(dry,wet,profile){
  const pitch=singingPitchReview(dry,wet,modelRate);
  if(pitch.median===null)return null;
  const colour=voiceColourDistance(voiceColourProfile(wet,modelRate),profile.colour);
  if(colour===null)return null;
  const tensor=await sourcePrint(wet);
  try{
    let power=0;
    for(const v of wet)power+=v*v;
    return {pitch,colour,level:Math.sqrt(power/wet.length),print:tensor.data.slice(),
      distance:printDistance(profile.embedding,tensor.data)}
  }finally{tensor.dispose()}
}
async function calibrateVoice(samples,sourcePrint,profile,strength,report=announce){
  const dry=voicePilot(samples,modelRate),whole=dry===samples;
  const initial=profile.embedding;
  const standard={embedding:initial,sourcePrint,choice:'standard'};
  if(!profile.colour || dry.length<modelRate*.8)return standard;
  const render=async(embedding,label,from,span)=>{
    const wet=await revoice(dry,null,embedding,{sourcePrint,strength,report:(_,p)=>report(label,from+span*p*.92)});
    return finishClone(wet,modelRate,profile.colour,strength,dry,0,p=>report(label,from+span*(.92+.08*p)))
  };
  const result=(embedding,choice,changed)=>({embedding,choice,sourcePrint,changed:whole?changed:null});
  const first=await render(initial,'Comparaison du timbre · premier essai',0,.39);
  let picked=result(initial,'standard',first);
  try{
    const base=await trialMeasure(dry,first,profile);
    if(!base || base.pitch.coverage<.6 || base.distance<.05)return picked;
    let best=base;
    report('Comparaison des harmoniques et du souffle…',.44);
    const textured=matchVoiceTexture(first,modelRate,profile.colour.texture,strength);
    if(textured!==first){
      const metric=await trialMeasure(dry,textured,profile);
      if(preferTimbre(metric,best)){
        picked=result(initial,'texture',textured);best=metric
      }
    }
    // Always synthesise from the original voice. Re-converting the first
    // output would accumulate artefacts and timing errors.
    const adjusted=correctedPrint(initial,sourcePrint,base.print,strength);
    const next=await render(adjusted,'Comparaison du timbre · second essai',.5,.4);
    report('Vérification du timbre et des notes…',.92);
    const alternative=await trialMeasure(dry,next,profile);
    if(preferTimbre(alternative,base) && preferTimbre(alternative,best)){
      picked=result(adjusted,'adjusted',next);best=alternative
    }
    if(alternative && profile.colour.texture && alternative.distance<base.distance+.02){
      const detailed=matchVoiceTexture(next,modelRate,profile.colour.texture,strength);
      const metric=detailed!==next && await trialMeasure(dry,detailed,profile);
      if(preferTimbre(metric,base) && preferTimbre(metric,best))picked=result(adjusted,'both',detailed)
    }
  }catch(error){
    if(error.name==='AbortError')throw error;
    picked.limited=true
  }
  report('Comparaison terminée',1);
  return picked
}

const stemFFTSize=4096,stemHop=1024,stemBins=2049;
const stemTransform=complexFFT(stemFFTSize);
const stemWindow=Float32Array.from({length:stemFFTSize},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/stemFFTSize));
let stemSession;
// range (optional): this engine only synthesises frames [frameFrom, frameTo) of a song of `total`
// samples, from a slice that starts at sample `sliceStart`. Several engines share a song this
// way; the UI adds their unnormalised outputs and the window weights, then divides once.
async function separateSingerChannels(left,right,base,range=null) {
  await loadVoiceRuntime(base);
  if(!stemSession){
    announce('Chargement du modèle de séparation du chant…',.01);
    const bytes=await voiceModelFile(base,'vocals.onnx',17820856);
    stemSession=await runtime.InferenceSession.create(bytes,{executionProviders:['wasm']})
  }
  const channels=[left,right||left],total=range ? range.total : left.length,shift=range ? range.sliceStart : 0;
  const length=left.length,frames=1+Math.floor(total/stemHop);
  const stems=channels.map(()=>new Float32Array(length)),norm=new Float32Array(length);
  const real=new Float32Array(stemFFTSize),imag=new Float32Array(stemFFTSize),edge=Math.max(1,total-1);
  function analyse(ch,f){
    const offset=f*stemHop-stemFFTSize/2;imag.fill(0);
    for(let i=0;i<stemFFTSize;i++){
      const k=Math.abs(offset+i)%(2*edge);real[i]=(ch[Math.min(k,2*edge-k)-shift]||0)*stemWindow[i]
    }
    stemTransform(real,imag)
  }
  // Bidirectional LSTM context overlaps between batches. Synthesize each central STFT frame once.
  const batch=192,context=36,from=range ? range.frameFrom : 0,to=range ? Math.min(frames,range.frameTo) : frames;
  for(let start=from;start<to;start+=batch){
    const first=Math.max(0,start-context),end=Math.min(to,start+batch),last=Math.min(frames,end+context),count=last-first;
    const magnitude=new Float32Array(2*stemBins*count);
    for(let ch=0;ch<2;ch++)for(let f=first;f<last;f++){
      analyse(channels[ch],f);
      for(let k=0;k<stemBins;k++)magnitude[(ch*stemBins+k)*count+f-first]=Math.hypot(real[k],imag[k])
    }
    const input=new runtime.Tensor('float32',magnitude,[1,2,stemBins,count]);let output;
    try{
      output=(await stemSession.run({[stemSession.inputNames[0]]:input}))[stemSession.outputNames[0]];
      const estimate=output.data;
      for(let ch=0;ch<2;ch++)for(let f=start;f<end;f++){
        analyse(channels[ch],f);
        for(let k=0;k<stemBins;k++){
          const idx=(ch*stemBins+k)*count+f-first,mask=Math.min(1,Math.max(0,estimate[idx])/(magnitude[idx]+1e-8));
          real[k]*=mask;imag[k]*=mask;
          if(k && k<stemBins-1){real[stemFFTSize-k]*=mask;imag[stemFFTSize-k]*=mask}
        }
        stemTransform(real,imag,true);
        const offset=f*stemHop-stemFFTSize/2-shift;
        for(let i=Math.max(0,-offset),limit=Math.min(stemFFTSize,length-offset);i<limit;i++){
          stems[ch][offset+i]+=real[i]*stemWindow[i];if(!ch)norm[offset+i]+=stemWindow[i]**2
        }
      }
    }finally{input.dispose();output?.dispose()}
    const done=(end-from)/Math.max(1,to-from);
    announce('Séparation du chant et de l’accompagnement · '+Math.round(100*done)+' %',done)
  }
  if(range)return [...stems,norm];
  for(const stem of stems)for(let i=0;i<length;i++)stem[i]/=norm[i]||1;
  return stems
}

'use strict';
const modelRate=22050, fftSize=1024, frameHop=256, binCount=513;
let runtime, encoder, converter;
const taper=Float32Array.from({length:fftSize},(_,i)=>.5-.5*Math.cos(2*Math.PI*i/fftSize));
const voiceTransform=complexFFT(fftSize);

// OpenVoice uses reflect padding of 384, a periodic Hann window and linear magnitudes.
function voiceSpectrum(samples,timeFirst=false) {
  const frames=Math.max(1,Math.floor(samples.length/frameHop)),data=new Float32Array(frames*binCount);
  const real=new Float32Array(fftSize),imag=new Float32Array(fftSize),edge=Math.max(1,samples.length-1);
  for(let f=0;f<frames;f++){
    imag.fill(0);
    for(let i=0;i<fftSize;i++){
      const pos=Math.abs(f*frameHop+i-384)%(2*edge);
      real[i]=(samples[Math.min(pos,2*edge-pos)]||0)*taper[i]
    }
    voiceTransform(real,imag);
    for(let k=0;k<binCount;k++)data[timeFirst?f*binCount+k:k*frames+f]=Math.sqrt(real[k]**2+imag[k]**2+1e-6)
  }
  return {data,frames}
}
const gaussian=(()=>{
  const out=new Float32Array(65536);let seed=0x491cf6b7;
  const uniform=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)+1)/4294967297;
  for(let i=0;i<out.length;i+=2){const r=Math.sqrt(-2*Math.log(uniform())),a=2*Math.PI*uniform();out[i]=r*Math.cos(a);out[i+1]=r*Math.sin(a)}
  return out
})();
function posteriorNoise(frames,offset) {
  const noise=new Float32Array(192*frames);
  for(let k=0;k<192;k++)for(let f=0;f<frames;f++)noise[k*frames+f]=gaussian[((offset+f)*197+k*3253)&65535];
  return noise
}
async function modelBytes(url) {
  const r=await fetch(url);if(!r.ok)throw Error('Chargement du modèle impossible ('+r.status+').');
  return new Uint8Array(await r.arrayBuffer())
}
const announce=(text,progress)=>self.postMessage({type:'progress',text,progress});
async function loadVoiceRuntime(base) {
  if(runtime)return;
  if(!base) throw Error('Ouvre le lanceur du dossier hors connexion pour charger les modèles locaux.');
  const engine=new URL('recognition/',base).href;
  runtime=await import(engine+'ort.bundle.min.mjs');
  runtime.env.wasm.numThreads=self.crossOriginIsolated ? Math.max(1,Math.min(4,(navigator.hardwareConcurrency||2)-1)) : 1;runtime.env.wasm.wasmPaths={mjs:engine+'ort-wasm-simd-threaded.jsep.mjs',wasm:engine+'ort-wasm-simd-threaded.jsep.wasm'}
}
async function voiceModelFile(base,name,length) {
  if(!base)throw Error('Les modèles sont dans le dossier hors connexion.');
  const folder=new URL('voice-model/',base).href,bytes=new Uint8Array(length);
  // Two lanes overlap requests without holding the entire model twice.
  // Chunks may finish in either order; validate each before placing it.
  const chunk=8000000,count=Math.ceil(length/chunk);
  const what=name==='vocals.onnx'?'Séparation du chant':'Modèle de voix';
  let next=0,loaded=0;
  async function lane(){
    while(next<count){
      const i=next++,offset=i*chunk;
      const part=await modelBytes(folder+name+(count>1?'.'+i:''));
      if(part.length!==Math.min(chunk,length-offset))throw Error('Le téléchargement du modèle est incomplet. Relance la conversion.');
      bytes.set(part,offset);loaded+=part.length;
      announce(what+' · '+Math.ceil(loaded/1e6)+' / '+Math.ceil(length/1e6)+' Mo',.03+.09*loaded/bytes.length)
    }
  }
  try{await Promise.all([lane(),lane()])}
  catch(error){next=count;throw error}
  return bytes
}
async function loadModels(base) {
  if(converter)return;
  announce('Chargement du moteur de voix sur cet appareil…',.02);
  await loadVoiceRuntime(base);
  const options={executionProviders:['wasm']};
  encoder=await runtime.InferenceSession.create(await voiceModelFile(base,'ref_encoder.onnx',836521),options);
  converter=await runtime.InferenceSession.create(await voiceModelFile(base,'converter.onnx',32664984),options)
}
function sourceReference(samples) {
  // Count voiced time in a continuous window so an instrumental intro or isolated peak cannot dominate.
  const windowSize=Math.min(samples.length,modelRate*7),step=Math.round(modelRate/4),cells=Math.ceil(windowSize/step);
  const energy=[];let running=0,best=-1,start=0;
  for(let i=0;i<samples.length;i+=step){
    let e=0,n=0;for(let j=i;j<Math.min(samples.length,i+step);j+=8){e+=samples[j]**2;n++}
    const score=Math.min(1,Math.sqrt(e/Math.max(1,n))/.055);running+=score;energy.push(score);
    if(energy.length>cells)running-=energy[energy.length-cells-1];
    if(energy.length>=cells && running>best){best=running;start=Math.min(samples.length-windowSize,(energy.length-cells)*step)}
  }
  return samples.subarray(start,start+windowSize)
}
// Average the timbre over several sung windows: one window may hold a whisper, a shout
// or a backing vocal, and a biased source print leaves some of the original singer.
function sourceWindows(samples) {
  const size=Math.min(samples.length,modelRate*6),step=Math.round(modelRate/4),cells=Math.ceil(size/step),scores=[];
  for(let i=0;i+step<=samples.length;i+=step){
    let e=0,n=0;for(let j=i;j<i+step;j+=8){e+=samples[j]**2;n++}
    scores.push(Math.min(1,Math.sqrt(e/Math.max(1,n))/.055))
  }
  const windows=[];
  for(let start=0;start+cells<=Math.max(cells,scores.length);start+=cells){
    let sum=0;for(let k=start;k<Math.min(scores.length,start+cells);k++)sum+=scores[k];
    windows.push({start:Math.min(samples.length-size,start*step),score:sum/cells})
  }
  windows.sort((a,b)=>b.score-a.score);
  const kept=windows.filter((w,i)=>i===0 || w.score>.35).slice(0,4);
  return kept.map(w=>samples.subarray(w.start,w.start+size))
}
// With three or more windows, reject a lone, very distant print. This is
// useful when one passage contains a backing singer or a loud instrument.
// Never infer who is speaking from two disagreeing samples.
function representativePrints(prints){
  if(prints.length<3)return prints.map(()=>true);
  const distances=prints.map(a=>prints.map(b=>{
    let d=0;
    for(let i=0;i<256;i++)d+=(a[i]-b[i])**2;
    return Math.sqrt(d)
  }));
  const sums=distances.map(row=>row.reduce((s,d)=>s+d,0));
  const row=distances[sums.indexOf(Math.min(...sums))];
  const common=[...row].sort((a,b)=>a-b)[Math.floor(row.length/2)];
  return row.map(d=>d<=Math.max(1e-5,common*3))
}
async function averageEmbedding(parts,retained) {
  const prints=[];
  for(const part of parts){
    const tensor=await embedding(part);
    try{
      const data=tensor.data;
      if(data.length!==256 || !data.every(Number.isFinite))throw Error('Empreinte vocale invalide. Essaie un autre passage.');
      prints.push(Float32Array.from(data))
    }finally{tensor.dispose()}
  }
  const keep=representativePrints(prints),count=keep.filter(Boolean).length;
  const sum=new Float32Array(256);
  for(let j=0;j<prints.length;j++)if(keep[j]){
    retained?.push(parts[j]);
    for(let i=0;i<256;i++)sum[i]+=prints[j][i]/count
  }
  return new runtime.Tensor('float32',sum,[1,256,1])
}
function medianPitch(samples,rate) {
  const hop=Math.round(rate*.01),track=vocalPitchTrack(samples,rate,hop),values=[];
  for(const period of track)if(period>0)values.push(rate/period);
  if(values.length<12)return 0;
  values.sort((a,b)=>a-b);return values[values.length>>1]
}
async function embedding(samples) {
  const {data,frames}=voiceSpectrum(samples,true),spec=new runtime.Tensor('float32',data,[1,frames,binCount]);
  let result;
  try {
    result=await encoder.run({spec});
    return new runtime.Tensor('float32',new Float32Array(result.se.data),[1,256,1])
  } finally {spec.dispose();result?.se?.dispose()}
}
// Pick a few different, mostly voiced excerpts rather than letting an opening
// pause, an isolated shout or sustained background noise dominate the print.
// This is a relative signal-quality heuristic, not speaker identification.
function timbreSegments(samples,rate) {
  const hop=Math.round(rate*.04), n=Math.ceil(samples.length/hop);
  if(!n)throw Error('Extrait vocal vide.');
  const pitch=vocalPitchTrack(samples,rate,hop), levels=new Float32Array(n), clipped=new Float32Array(n);
  let peak=0;
  for(let f=0;f<n;f++){
    const from=f*hop,to=Math.min(samples.length,from+hop);
    let sum=0;
    for(let i=from;i<to;i++){
      const v=samples[i];
      if(!Number.isFinite(v))throw Error('Référence audio illisible.');
      peak=Math.max(peak,Math.abs(v));if(Math.abs(v)>=.998)clipped[f]++;
      sum+=v*v
    }
    levels[f]=Math.sqrt(sum/(to-from));clipped[f]/=(to-from)
  }
  if(peak<.00015)throw Error('Référence silencieuse. Choisis une autre sélection.');
  // A loud clipped interlude must not set the gate for softer singing.
  const cleanLevels=levels.filter((_,i)=>clipped[i]<.04);
  const sorted=(cleanLevels.length?cleanLevels:levels.slice()).sort();
  const floor=Math.max(.0002,sorted[Math.floor(sorted.length*.92)]*.05);
  const score=new Float32Array(n), windows=[];
  for(let f=0;f<n;f++){
    const active=levels[f]>floor;
    score[f]=(active?(pitch[f] ? 1 : .22):-.28)-Math.min(2,clipped[f]*85)
  }
  // 3–5 seconds per embedding, at most four. The last window may overlap
  // an earlier one, but never by more than one third of its duration.
  const width=Math.min(n,Math.max(75,Math.min(125,Math.floor(n/Math.max(1,Math.floor(n/90))))));
  for(let start=0;;start=Math.min(n-width,start+5)){
    let total=0;
    for(let f=start;f<start+width;f++)total+=score[f];
    windows.push({start,rank:total/width});
    if(start===n-width)break
  }
  windows.sort((a,b)=>b.rank-a.rank);
  const chosen=[];
  for(const w of windows){
    if(chosen.length===4 || (chosen.length && w.rank<Math.max(.14,chosen[0].rank*.58)))break;
    if(chosen.every(v=>Math.abs(v.start-w.start)>=width*.67))chosen.push(w)
  }
  return chosen.map(({start})=>{
    let lo=start,hi=start+width;
    while(lo<hi-1 && levels[lo]<floor)lo++;
    while(hi>lo+1 && levels[hi-1]<floor)hi--;
    if(hi-lo<Math.min(width,18)){lo=start;hi=start+width}
    const part=samples.subarray(Math.max(start,lo-2)*hop,Math.min(start+width,hi+2)*hop);
    let dc=0;for(let i=0;i<part.length;i++)dc+=part[i];
    dc/=part.length;
    let energy=0,top=0;
    for(let i=0;i<part.length;i++){
      const x=part[i]-dc;energy+=x*x;top=Math.max(top,Math.abs(x))
    }
    if(top<.00015)throw Error('Référence sans variation audible. Choisis un passage chanté.');
    const gain=Math.min(6,.94/top,.085/Math.sqrt(energy/part.length));
    return part.map(v=>(v-dc)*gain)
  })
}
// A saturated count-in or tail skews both the loudness gate used to pick
// excerpts and the spectral colour. Only trim sustained overload at the
// edges. Keep the original PCM when the remainder is too short or silent.
function referenceForClone(samples,rate) {
  const hop=Math.round(rate*.02);
  function overloaded(start){
    let clipped=0;
    for(let i=start;i<start+hop;i++){
      const v=samples[i];
      if(!Number.isFinite(v))throw Error('Référence audio illisible.');
      if(Math.abs(v)>=.998)clipped++
    }
    return clipped>=.04*hop
  }
  let lo=0,hi=samples.length;
  while(lo+hop<=hi && overloaded(lo))lo+=hop;
  if(lo<4*hop)lo=0;
  while(hi-hop>=lo && overloaded(hi-hop))hi-=hop;
  if(samples.length-hi<4*hop)hi=samples.length;
  if((!lo && hi===samples.length) || hi-lo<rate)return samples;
  let active=0;
  for(let i=lo;i<hi;i++)if(Math.abs(samples[i])>.0004 && ++active>rate*.05)return samples.subarray(lo,hi);
  return samples
}
async function targetPrint(samples,retained) {
  const parts=timbreSegments(samples,modelRate);
  announce('Empreinte de référence · '+parts.length+(parts.length===1?' passage':' passages'),.10);
  return averageEmbedding(parts,retained)
}
// Match the exact windows used to condition OpenVoice. Including the
// discarded background again in the final EQ would undo that selection.
function referenceColour(parts){
  function describe(samples){
    const profile=voiceColourProfile(samples,modelRate);
    if(profile)profile.texture=toneProfile(samples,modelRate);
    return profile
  }
  if(parts.length===1)return describe(parts[0]);
  const selected=new Float32Array(parts.reduce((n,part)=>n+part.length,0));
  let at=0;
  for(const part of parts){
    const fade=Math.min(Math.round(modelRate*.005),Math.floor(part.length/2));
    selected.set(part,at);
    for(let i=0;i<fade;i++){
      const gain=.5-.5*Math.cos(Math.PI*i/fade);
      selected[at+i]*=gain;selected[at+part.length-1-i]*=gain
    }
    at+=part.length
  }
  return describe(selected)
}
async function sourcePrint(source) {
  // Estimate both speakers under the same conditions. Otherwise a heavily
  // compressed stem or a quiet lead with long gaps biases the source embedding,
  // leaving the old voice in a transfer. Never normalise the synthesis input.
  if(source.length<=25*modelRate)return averageEmbedding(timbreSegments(source,modelRate));
  const windows=sourceWindows(source);
  const candidates=windows.length>1?windows:[sourceReference(source)];
  const parts=[];
  for(const window of candidates){
    let peak=0;for(let i=0;i<window.length;i++)peak=Math.max(peak,Math.abs(window[i]));
    if(peak>=.00015)parts.push(timbreSegments(window,modelRate)[0])
  }
  if(!parts.length)throw Error('Chant source trop faible pour extraire le timbre.');
  return averageEmbedding(parts)
}
async function revoice(source,reference,profile,options={}) {
  const report=options.report||announce;
  report('Analyse de la voix du morceau et de l’extrait choisi…',.14);
  let src;
  const core=280,overlap=6,context=22,range=options.range;
  const length=range?.length??source.length,total=Math.ceil(length/frameHop);
  const fromBlock=range?.start??0,toBlock=range?.stop??total,inputOffset=(range?.origin??0)*frameHop;
  const outOffset=Math.max(0,fromBlock-overlap)*frameHop;
  const out=new Float32Array(Math.min(length,(toBlock+overlap)*frameHop)-outOffset);
  const shift=Number(options.shift)||0,strength=Math.max(.5,Math.min(1.8,Number(options.strength)||1));
  // Older callers may still dispatch interleaved full inputs. Ranges own
  // contiguous blocks and always use a common print, peak and noise origin.
  const parts=range?1:Math.max(1,options.parts|0),part=Math.max(0,options.part|0)%parts;
  const mine=Math.ceil((toBlock-fromBlock)/(core*parts));let done=0;
  let target=profile ? new runtime.Tensor('float32',profile,[1,256,1]) : await targetPrint(referenceForClone(reference,modelRate));
  try {
    src=options.sourcePrint ? new runtime.Tensor('float32',Float32Array.from(options.sourcePrint),[1,256,1]) : await sourcePrint(source);
    if(strength!==1){
      // Move the target print further away from the original singer for a stronger likeness.
      const a=src.data,b=target.data,pushed=new Float32Array(256);
      for(let i=0;i<256;i++)pushed[i]=a[i]+strength*(b[i]-a[i]);
      const adjusted=new runtime.Tensor('float32',pushed,[1,256,1]);
      target.dispose();target=adjusted
    }
    // Instrumental passages carry no voice: skip them (faster) and leave silence there.
    let peak=range?.peak??0;
    if(!range)for(let i=0;i<source.length;i+=4)peak=Math.max(peak,Math.abs(source[i]));
    const quiet=Math.max(1e-4,peak*.02),activity=new Int8Array(Math.ceil(total/core));
    function hasVoice(start){
      if(start<0 || start>=total)return false;
      const slot=start/core;
      if(activity[slot])return activity[slot]>0;
      const first=Math.max(0,start-overlap)*frameHop-inputOffset;
      const last=Math.min(length,(start+core+overlap)*frameHop)-inputOffset;
      let loud=0,soft=0;
      for(let i=first;i<last;i+=4){
        const x=Math.abs(source[i]);
        if(x>quiet && ++loud>48){activity[slot]=1;return true}
        if(x>.0004)soft++
      }
      // A plosive or loud chorus elsewhere can bury the entire next phrase
      // below the peak-relative gate. Rescue sustained quiet singing using
      // adjacent pitched frames. Silence and isolated clicks remain cheap.
      if(soft>modelRate*.040/4){
        const periods=vocalPitchTrack(source.subarray(first,last),modelRate,Math.round(modelRate*.028));
        for(let i=1;i<periods.length;i++)if(periods[i-1] && periods[i]){
          activity[slot]=1;return true
        }
      }
      activity[slot]=-1;return false
    }
    for(let start=fromBlock;start<toBlock;start+=core){
      if((start/core)%parts!==part)continue;
      done++;
      const lo=Math.max(0,start-overlap),hi=Math.min(total,start+core+overlap);
      const from=Math.max(0,lo-context),end=Math.min(total,hi+context);
      if(!hasVoice(start)){report('Remplacement de la voix',.17+.82*done/mine);continue}
      const wave=new Float32Array((end-from)*frameHop);wave.set(source.subarray(from*frameHop-inputOffset,end*frameHop-inputOffset));
      const {data,frames}=voiceSpectrum(wave);
      let result,spec,noise;
      try {
        spec=new runtime.Tensor('float32',data,[1,binCount,frames]);
        noise=new runtime.Tensor('float32',posteriorNoise(frames,from),[1,192,frames]);
        result=await converter.run({spec,noise,src_se:src,tgt_se:target});
        const samples=keepVocalMelody(wave,result.wav.data,modelRate,shift);
        if(samples.length!==wave.length)throw Error('Durée de sortie du modèle inattendue.');
        const first=lo*frameHop,last=Math.min(length,hi*frameHop),cross=2*overlap*frameHop;
        // Fades must be complementary in absolute sample time. Clipping
        // the fade-out to the file end double-counts the last short block.
        // Never fade towards a neighbour that was skipped as unvoiced.
        const hasPrev=hasVoice(start-core),hasNext=hasVoice(start+core);
        const fadeEnd=(start+core+overlap)*frameHop;
        for(let i=first;i<last;i++){
          const fadeIn=hasPrev?Math.min(1,(i-first)/cross):1;
          const fadeOut=hasNext?Math.min(1,(fadeEnd-i)/cross):1;
          out[i-outOffset]+=samples[i-from*frameHop]*Math.min(fadeIn,fadeOut)
        }
      }finally{spec?.dispose();noise?.dispose();result?.wav?.dispose()}
      report('Remplacement de la voix',.17+.82*done/mine)
    }
  }finally{src?.dispose();target.dispose()}
  if(!out.every(Number.isFinite))throw Error('Le moteur a produit un signal illisible.');
  return out
}
self.onmessage=async({data})=>{
  try{
    if(data.engine==='clone-colour'){
      const detail=data.texture && data.profile?.texture;
      const main=finishClone(data.source,modelRate,data.profile,data.strength,data.reference,data.shift,p=>announce('Ajustement des résonances de la voix…',detail?p*.72:p));
      const changed=detail?matchVoiceTexture(main,modelRate,detail,data.strength,p=>announce('Harmoniques et souffle…',.72+.28*p)):main;
      self.postMessage({type:'result',changed},[changed.buffer]);return
    }
    if(data.engine==='quick-profile'){
      const profile=quickSingerProfile(data.reference,data.rate);
      self.postMessage({type:'result',profile});return
    }
    if(data.engine==='quick'){
      const profile=data.profile||quickSingerProfile(data.reference,data.rate);
      const stems=quickSinging(data.channels||[data.source],data.rate,profile,p=>announce('Transfert du timbre sur le chant…',p));
      const result=data.channels?{stems}:{changed:stems[0]};
      self.postMessage({type:'result',...result},stems.map(ch=>ch.buffer));return
    }
    if(data.engine==='erase'){
      const channels=eraseOriginalVoice(data.channels,data.stems,data.amount,data.rate);
      self.postMessage({type:'result',stems:channels},channels.map(c=>c.buffer));return
    }
    if(data.engine==='pitch'){
      self.postMessage({type:'result',profile:Float32Array.of(medianPitch(data.reference,data.rate))});return
    }
    if(data.engine==='pitch-review'){
      const profile=singingPitchReview(data.source,data.reference,data.rate,data.shift,data.lag);
      if(data.colour && profile.median!==null){
        profile.before=voiceColourDistance(voiceColourProfile(data.source,data.rate),data.colour);
        profile.after=voiceColourDistance(voiceColourProfile(data.reference,data.rate),data.colour)
      }
      self.postMessage({type:'result',profile});return
    }
    if(data.left){
      const stems=await separateSingerChannels(data.left,data.right,data.base,data.range||null);
      self.postMessage({type:'result',stems},stems.map(s=>s.buffer));return
    }
    await loadModels(data.base);
    if(data.engine==='clone-profile'){
      const kept=[],reference=referenceForClone(data.reference,modelRate),tensor=await targetPrint(reference,kept);
      try{
        const embedding=new Float32Array(tensor.data),colour=referenceColour(kept);
        self.postMessage({type:'result',profile:{embedding,colour}},[embedding.buffer])
      }finally{tensor.dispose()}
      return
    }
    if(data.engine==='clone-fit'){
      // The dry-source print is independent from target, strength and mix.
      // Only a matching source window in this dialog can supply it.
      let source=data.sourcePrint;
      if(!(source instanceof Float32Array && source.length===256 && source.every(Number.isFinite))){
        const tensor=await sourcePrint(data.source);
        try{source=tensor.data.slice()}finally{tensor.dispose()}
      }
      const profile=await calibrateVoice(data.source,source,data.profile,data.strength);
      const transfer=[source.buffer,profile.embedding.buffer];
      if(profile.changed)transfer.push(profile.changed.buffer);
      self.postMessage({type:'result',profile},transfer);
      return
    }
    if(data.engine==='clone-source'){
      const tensor=await sourcePrint(data.source);
      try{const profile=new Float32Array(tensor.data);self.postMessage({type:'result',profile},[profile.buffer])}finally{tensor.dispose()}
      return
    }
    const changed=await revoice(data.source,data.reference,data.profile,{shift:data.shift,strength:data.strength,sourcePrint:data.sourcePrint,range:data.range,part:data.part,parts:data.parts});
    self.postMessage({type:'result',changed},[changed.buffer])
  }catch(error){self.postMessage({type:'error',message:String(error.message||error)})}
};


// The separator never catches all of the first singer: reverb, doubles and part of the lead stay
// in "mix minus voice". Where the separated voice is strong (and for a short reverb tail after it),
// the accompaniment is attenuated further, so the new voice is heard alone.
const eraseSize=2048,eraseHop=512,eraseTransform=complexFFT(eraseSize);
const eraseWindow=Float32Array.from({length:eraseSize},(_,i)=>Math.sqrt(.5-.5*Math.cos(2*Math.PI*i/eraseSize)));
function eraseOriginalVoice(mix,stems,amount='strong',rate=44100){
  const [weight,floor]=amount==='max' ? [8,.04] : amount==='normal' ? [1.2,.35] : [3,.12];
  // Preserve the established spectral mask in every mode. Only Maximal
  // also subtracts a coherent copy left behind by a partial separation.
  const bins=eraseSize/2+1,length=mix[0].length,frames=Math.ceil((length+eraseSize)/eraseHop)+1,hold=Math.exp(-eraseHop/44100/.32);
  const adaptive=amount==='max',smooth=1-Math.exp(-eraseHop/rate/.09);
  const low=Math.max(2,Math.ceil(90*eraseSize/rate)),high=Math.min(bins-3,Math.floor(5600*eraseSize/rate));
  const pitchLimit=Math.floor(560*eraseSize/rate);
  const out=[];
  for(let c=0;c<mix.length;c++){
    const m=mix[c],v=stems[Math.min(c,stems.length-1)];
    if(adaptive && !v.some(Boolean)){out.push(m.slice());continue}
    const acc=new Float32Array(length),sum=new Float32Array(length);
    const powerV=adaptive&&new Float32Array(bins),powerA=adaptive&&new Float32Array(bins),cross=adaptive&&new Float32Array(bins);
    const ar=new Float32Array(eraseSize),ai=new Float32Array(eraseSize),vr=new Float32Array(eraseSize),vi=new Float32Array(eraseSize);
    const held=new Float32Array(bins),gains=[new Float32Array(bins),new Float32Array(bins)];
    for(let f=0;f<frames;f++){
      const start=f*eraseHop-eraseSize;
      for(let i=0;i<eraseSize;i++){
        const j=start+i,inside=j>=0 && j<length,w=eraseWindow[i];
        const voice=inside ? v[j] : 0;ar[i]=inside ? (m[j]-voice)*w : 0;vr[i]=voice*w;ai[i]=vi[i]=0
      }
      eraseTransform(ar,ai);eraseTransform(vr,vi);
      const gain=gains[f&1],previous=gains[(f+1)&1];
      let peak=0,distinct=0;
      if(adaptive){
        // A uniformly scaled copy of the mix is not evidence of a singer.
        // Require a distinct stem with a prominent peak in the vocal range.
        let av=0,aa=0,vv=0,pitchPeak=0;
        for(let k=0;k<bins;k++){
          const voice=vr[k]**2+vi[k]**2;
          peak=Math.max(peak,voice);
          if(k>=low && k<=pitchLimit)pitchPeak=Math.max(pitchPeak,voice);
          vv+=voice;aa+=ar[k]**2+ai[k]**2;av+=ar[k]*vr[k]+ai[k]*vi[k]
        }
        const independent=1-av*av/(aa*vv+1e-12);
        if(peak>0)distinct=Math.min(1,(independent-1e-5)/.00005,(pitchPeak/peak-.34)*4)
      }
      for(let k=0;k<bins;k++){
        const a=ar[k]**2+ai[k]**2,voice=vr[k]**2+vi[k]**2;
        held[k]=Math.max(voice,held[k]*hold*hold);
        const g=adaptive && !held[k]?1:Math.max(floor,a/(a+weight*held[k]+1e-12));
        if(adaptive && k>=low && k<=high){
          // Estimate the in-phase residual per bin over 90 ms. Subtract
          // only its projection on the vocal, leaving unrelated audio in
          // the same bin in place. Never invert the instantaneous projection.
          const dot=vr[k]*ar[k]+vi[k]*ai[k];
          const vv=powerV[k]+=smooth*(voice-powerV[k]);
          const aa=powerA[k]+=smooth*(a-powerA[k]);
          const av=cross[k]+=smooth*(dot-cross[k]);
          if(f>=4 && distinct>0 && av>0 && dot>0 && voice>Math.max(.015,peak*.0006) && vv>aa*.006 && aa>vv*.25){
            let crest=voice;
            for(let j=k-2;j<=k+2;j++)crest=Math.max(crest,vr[j]**2+vi[j]**2);
            const coherence=av*av/(vv*aa+1e-12);
            const confidence=Math.min(distinct,(coherence-.962)/.034,(vv/aa-.006)/.006,(crest/peak-.21)/.15);
            if(confidence>0){
              const remove=confidence*Math.min(.94*av/vv,.98*dot/voice);
              ar[k]-=remove*vr[k];ai[k]-=remove*vi[k]
            }
          }
        }
        // Smooth over time and neighbouring bins: no "musical noise".
        gain[k]=f ? .5*g+.5*previous[k] : g
      }
      for(let k=0;k<bins;k++){
        const g=(gain[Math.max(0,k-1)]+2*gain[k]+gain[Math.min(bins-1,k+1)])/4;
        ar[k]*=g;ai[k]*=g;if(k&&k<eraseSize/2){ar[eraseSize-k]=ar[k];ai[eraseSize-k]=-ai[k]}
      }
      eraseTransform(ar,ai,true);
      for(let i=0;i<eraseSize;i++){const j=start+i;if(j<0||j>=length)continue;const w=eraseWindow[i];acc[j]+=ar[i]*w;sum[j]+=w*w}
    }
    for(let i=0;i<length;i++)acc[i]=sum[i]>1e-6 ? acc[i]/sum[i] : m[i]-v[i];
    out.push(acc)
  }
  return out
}
