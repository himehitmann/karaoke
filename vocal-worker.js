"use strict";
const N=2048, hop=512, bins=N/2+1;
const windowWeight=Float32Array.from({length:N},(_,i)=>Math.sin(Math.PI*(i+.5)/N));
const reverse=new Uint16Array(N), cos=new Float32Array(N/2), sin=new Float32Array(N/2);
for(let i=1;i<N;i++) reverse[i]=(reverse[i>>1]>>1)|((i&1)*(N>>1));
for(let i=0;i<N/2;i++){cos[i]=Math.cos(2*Math.PI*i/N);sin[i]=Math.sin(2*Math.PI*i/N)}
function fft(re,im,inverse=false) {
  for(let i=0;i<N;i++) {
    const j=reverse[i];if (j<=i) continue;
    [re[i],re[j]]=[re[j],re[i]];[im[i],im[j]]=[im[j],im[i]]
  }
  for(let length=2;length<=N;length*=2) {
    const half=length/2, step=N/length;
    for(let i=0;i<N;i+=length) for(let j=0;j<half;j++) {
      const k=i+j,z=k+half,o=j*step,s=inverse ? sin[o] : -sin[o];
      const r=re[z]*cos[o]-im[z]*s,v=im[z]*cos[o]+re[z]*s;
      re[z]=re[k]-r;im[z]=im[k]-v;re[k]+=r;im[k]+=v
    }
  }
  if(inverse) for(let i=0;i<N;i++){re[i]/=N;im[i]/=N}
}
function frame(signal,center,re,im) {
  im.fill(0);
  for(let i=0;i<N;i++) re[i]=(signal[center-N/2+i]||0)*windowWeight[i];
  fft(re,im)
}
const bandCount=32;
function bandMap(rate) {
  return Float32Array.from({length:bins},(_,k)=>Math.max(0,Math.min(bandCount-1,Math.log2(Math.max(80,k*rate/N)/80)*4)))
}
function profile(signal,rate,map) {
  const re=new Float32Array(N),im=new Float32Array(N),out=new Float64Array(bandCount),counts=new Float64Array(bandCount);
  let voicedFrames=0;
  const stride=Math.max(hop*4,Math.floor(signal.length/240/hop)*hop);
  for(let center=0;center<signal.length;center+=stride) {
    frame(signal,center,re,im);
    let sum=0;const energy=new Float64Array(bandCount),weights=new Float64Array(bandCount);
    for(let k=2;k<bins;k++) {
      const b=Math.floor(map[k]),e=re[k]*re[k]+im[k]*im[k];
      energy[b]+=e;weights[b]++;sum+=e
    }
    if(sum<N*N*.000015) continue;
    voicedFrames++;
    for(let b=0;b<bandCount;b++) if(weights[b]) {out[b]+=Math.log(energy[b]/(sum*weights[b])+1e-8);counts[b]++}
  }
  if(!voicedFrames) throw Error("Aucune voix audible dans l’extrait.");
  for(let b=0;b<bandCount;b++) out[b]/=Math.max(1,counts[b]);
  return out
}
function convert({mid,side,reference,rate,isolated,amount}) {
  const map=bandMap(rate), renderColor=!!reference, finalVoice=new Float32Array(mid.length), vocal=new Float32Array(mid.length);
  const frames=Math.ceil(mid.length/hop)+1, re=new Float32Array(N),im=new Float32Array(N),scratchR=new Float32Array(N),scratchI=new Float32Array(N);
  const stereo=!!side, useMask=!isolated, featureBins=16;
  const band=Int8Array.from(map,v=>Math.floor(v/2));
  function overlap(signal,center) {
    fft(re,im,true);
    const lo=Math.max(0,N/2-center),hi=Math.min(N,signal.length-center+N/2);
    for(let i=lo;i<hi;i++) signal[center-N/2+i]+=re[i]*windowWeight[i]*.5
  }
  if(!useMask) vocal.set(mid);
  else {
    // Repeating spectral patterns estimate the accompaniment. Stereo differences
    // help preserve instruments panned away from the lead voice.
    for(let block=0;block<frames;block+=192) {
      const end=Math.min(frames,block+192),start=Math.max(0,block-144),limit=Math.min(frames,end+144);
      const mags=[],features=[];
      for(let f=start;f<limit;f++) {
        frame(mid,f*hop,re,im);
        const mag=new Float32Array(bins),feat=new Float32Array(featureBins);
        for(let k=1;k<bins;k++){mag[k]=Math.hypot(re[k],im[k]);feat[band[k]]+=mag[k]}
        let norm=0;for(let b=0;b<featureBins;b++){feat[b]=Math.sqrt(feat[b]);norm+=feat[b]*feat[b]}
        norm=Math.sqrt(norm)||1;for(let b=0;b<featureBins;b++) feat[b]/=norm;
        mags.push(mag);features.push(feat)
      }
      for(let f=block;f<end;f++) {
        const pos=f-start, vector=features[pos], near=[], scores=[];
        for(let g=0;g<features.length;g+=5) {
          if(Math.abs(g-pos)*hop<rate*.34) continue;
          let score=0;for(let b=0;b<featureBins;b++) score+=vector[b]*features[g][b];
          const n=scores.findIndex(v=>score>v),at=n<0?scores.length:n;
          if(at<5){scores.splice(at,0,score);near.splice(at,0,g);scores.length=Math.min(5,scores.length);near.length=scores.length}
        }
        frame(mid,f*hop,re,im);if(stereo)frame(side,f*hop,scratchR,scratchI);
        const mag=mags[pos],bg=new Float32Array(near.length);
        for(let k=0;k<bins;k++) {
          const hz=k*rate/N,m=mag[k]+.00001;
          for(let a=0;a<near.length;a++)bg[a]=mags[near[a]][k];bg.sort();
          const background=bg.length ? bg[bg.length>>1] : 0;
          const timeMask=Math.max(0,1-Math.min(1,background/m)*.92);
          const coherence=stereo ? m*m/(m*m+2*(scratchR[k]**2+scratchI[k]**2)+1e-9) : 1;
          const range=Math.min(1,(hz/105)**3, (8500/Math.max(1,hz))**3);
          const mask=range*coherence*(.18+.82*timeMask);
          re[k]*=mask;im[k]*=mask;
          if(k && k<N/2){re[N-k]*=mask;im[N-k]*=mask}
        }
        overlap(vocal,f*hop)
      }
      self.postMessage({type:"progress",progress:.68*end/frames})
    }
  }
  if(renderColor) {
    const source=profile(vocal,rate,map),target=profile(reference,rate,map),delta=Array.from(source,(v,b)=>target[b]-v);
    const middle=delta.slice(4,26).sort((a,b)=>a-b)[11], strength=amount/100;
    const gain=Float32Array.from(map,(v,k)=>{
      const b=Math.floor(v), smooth=i=>((delta[Math.max(0,i-1)]+2*delta[i]+delta[Math.min(bandCount-1,i+1)])/4-middle);
      const curved=smooth(b)+(v-b)*(smooth(Math.min(bandCount-1,b+1))-smooth(b));
      const db=Math.max(-10,Math.min(10,4.343*curved))*strength, hz=k*rate/N;
      return 10**(db*Math.min(1,hz/100,10000/Math.max(1,hz))/20)
    });
    for(let f=0;f<frames;f++) {
      frame(vocal,f*hop,re,im);
      for(let k=0;k<N;k++){const g=gain[k<=N/2?k:N-k];re[k]*=g;im[k]*=g}
      overlap(finalVoice,f*hop);
      if(f%128===0)self.postMessage({type:"progress",progress:.68+.32*f/frames})
    }
  }
  return {vocal,changed:renderColor ? finalVoice : null}
}
self.onmessage=({data})=>{
  try {
    const result=convert(data);
    self.postMessage({type:"result",...result},[result.vocal.buffer,...(result.changed?[result.changed.buffer]:[])])
  }catch(error){self.postMessage({type:"error",message:error.message})}
};
