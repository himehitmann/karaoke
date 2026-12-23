"use strict";
// A single-frame estimate for the reduced composite before lyrics are drawn.
// Scratch buffers are shared, results and scene history never are.
const HimeForeground=(()=>{
  const {min,max,abs,round}=Math;
  let scratch;
  function workspace(n){
    if(scratch?.queue.length===n)return scratch;
    return scratch={
      color:new Uint8Array(4*n),right:new Uint8Array(n),down:new Uint8Array(n),
      state:new Uint8Array(n),shape:new Uint8Array(n),queue:new Int32Array(n),
      edges:new Uint32Array(256),background:new Uint32Array(4096),palette:new Uint16Array(8192)
    }
  }
  function contrast(c,i,j){
    const r=abs(c[i]-c[j]),g=abs(c[i+1]-c[j+1]),b=abs(c[i+2]-c[j+2]);
    return max(abs(c[i+3]-c[j+3]),round((r+g+b+2*max(r,g,b))*.2))
  }
  // Evaluate transitions over several pixels as well as over a single
  // edge. Downsampling a frame often turns an outline into a short ramp.
  function boundary(c,state,right,down,i,a,z){
    const value=z===0?right[a]:z===1?right[i]:z===2?down[a]:down[i];
    if(value>=16)return value;
    const before=2*i-a,after=2*a-i;
    return max(value,contrast(c,4*(state[before]===2?i:before),4*(state[after]===2?a:after))*.64)
  }
  function bin(c,i){
    return (c[i]&240)<<4 | (c[i+1]&240) | c[i+2]>>4
  }
  function mask(frame,anchor){
    if(!frame)return null;
    const {width:w,height:h,data}=frame;
    if(!Number.isInteger(w)||!Number.isInteger(h)||w<8||h<8||w*h>512*512||data?.length!==4*w*h)return null;
    const manual=Number.isFinite(anchor?.x)&&Number.isFinite(anchor?.y);
    const ax=(manual?max(0,min(1,anchor.x)):.5)*(w-1),ay=(manual?max(0,min(1,anchor.y)):.45)*(h-1);
    // One sentinel row/column avoids wraparound at the image edges.
    const s=w+2,n=s*(h+2),step=[-1,1,-s,s];
    const {color:c,right,down,state,shape,queue,edges,background,palette}=workspace(n);
    edges.fill(0);state.fill(2);background.fill(0);shape.fill(0);
    // Suppress isolated compression noise, then estimate the typical gradient.
    // Compare channels independently so similarly bright hues stay separable.
    let opaque=0;
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y+1)*s+x+1,k=4*i,p=4*(y*w+x);
      const l=x?p-4:p,r=x+1<w?p+4:p,u=y?p-4*w:p,d=y+1<h?p+4*w:p;
      for(let j=0;j<3;j++)c[k+j]=(4*data[p+j]+data[l+j]+data[r+j]+data[u+j]+data[d+j]+4)>>3;
      c[k+3]=data[p+3];state[i]=0;
      if(c[k+3]>=32)opaque++;
      if(x)edges[right[i-1]=min(contrast(c,k-4,k),contrast(data,p-4,p))]++;
      if(y)edges[down[i-s]=min(contrast(c,k-4*s,k),contrast(data,p-4*w,p))]++
    }
    if(opaque<8)return null;
    let typical=0,total=edges[0];
    while(total<(2*w*h-w-h)*.63)total+=edges[++typical];
    const threshold=max(7,round(typical*1.65)+2);
    // Seed from the sides and corners. A torso or head often leaves the
    // frame through the middle of the bottom or top edge.
    let head=0,end=0;
    function seed(x,y){
      const i=(y+1)*s+x+1;
      if(state[i]||(manual&&abs(x-ax)<w*.19&&abs(y-ay)<h*.23))return;
      state[i]=1;queue[end++]=i
    }
    for(let y=0;y<h;y++){seed(0,y);seed(w-1,y)}
    for(let x=0;x<w*.18;x++){seed(x,0);seed(w-1-x,0);seed(x,h-1);seed(w-1-x,h-1)}
    function expand(limit){
      while(head<end){
        const i=queue[head++];
        if(!state[i-1]&&right[i-1]<=limit){state[i-1]=1;queue[end++]=i-1}
        if(!state[i+1]&&right[i]<=limit){state[i+1]=1;queue[end++]=i+1}
        if(!state[i-s]&&down[i-s]<=limit){state[i-s]=1;queue[end++]=i-s}
        if(!state[i+s]&&down[i]<=limit){state[i+s]=1;queue[end++]=i+s}
      }
    }
    expand(threshold);
    // A repeating pattern can partition the background into disconnected
    // tiles. Seed matching shades from strips near the side edges, but never
    // learn the manually selected subject from its own side of the frame.
    const strip=Math.ceil(w*.12),repeat=max(4,round(strip*h*.005));
    palette.fill(0);
    for(let y=0;y<h;y++)for(let x=0;x<strip;x++){
      const i=(y+1)*s+x+1,j=(y+1)*s+w-x;
      if(c[4*i+3]>=32&&(!manual||ax>w*.22||abs(y-ay)>h*.36))palette[bin(c,4*i)]++;
      if(c[4*j+3]>=32&&(!manual||ax<w*.78||abs(y-ay)>h*.36))palette[4096+bin(c,4*j)]++
    }
    const weak=end<w*h*.64;
    if(end<w*h)for(let i=s+1;i<n-s-1;i++){
      if(state[i])continue;
      const b=bin(c,4*i);
      const common=weak?palette[b]+palette[b+4096]>=repeat:min(palette[b],palette[b+4096])>=repeat;
      if(common){state[i]=1;queue[end++]=i}
    }
    expand(threshold)
    // In a densely textured scene the first flood may reach very little.
    if(end<w*h*.25){head=0;expand(threshold*1.6)}
    const floor=max(8,w*h*(manual?.0015:.005));
    const center=(round(ay)+1)*s+1+round(ax),shade=bin(c,4*center);
    const rare=max(palette[shade],palette[shade+4096])<repeat;
    if(end<w*h*.1 || (w*h-end<floor&&!rare))return null;
    for(let i=0;i<end;i++)if(c[4*queue[i]+3]>=32)background[bin(c,4*queue[i])]++;
    // Reject flat patches of background enclosed by an outline (e.g. space
    // between arms). Remove isolated dots and bridge tiny cracks.
    for(let i=s+1;i<n-s-1;i++){
      if(!state[i]&&(c[4*i+3]<32||background[bin(c,4*i)]>end*.035))state[i]=1
    }
    // A continuous colour ramp can briefly cross the subject's own shade,
    // creating a hole in the boundary. Follow the flat core at the anchor
    // only if the border palette and enough contour edges support it.
    let recovered=false;
    if(rare && state[center]===1 && c[4*center+3]>=32 && background[shade]<end*.41){
      const k=(round(ay)*w+round(ax))*4;
      const core=min(10,typical>>1);
      let count=1,rim=0,solid=0,walls=0;
      state[center]=3;queue[0]=center;
      for(let j=0;j<count;j++){
        const i=queue[j];
        for(let z=0;z<4;z++){
          const a=i+step[z];
          if(state[a]===3)continue;
          if(state[a]===2){walls++;continue}
          // Convert from the padded index to the original RGBA image.
          const p=(a-2*(a/s|0)-w-1)*4;
          if(state[a]===1 && contrast(data,k,p)<=core){
            state[a]=3;queue[count++]=a
          }else{
            rim++;
            if(boundary(c,state,right,down,i,a,z)>=max(10,typical))solid++
          }
        }
      }
      recovered=count>=max(floor,w*h*.012) && count<w*h*.64 && walls<rim*.03 && solid>rim*.26;
      for(let i=0;i<count;i++)state[queue[i]]=recovered?0:1
    }
    if(!recovered&&w*h-end<floor)return null;
    for(let i=s+1;i<n-s-1;i++){
      if(state[i]===2)continue;
      if(i<2*s||i>=n-2*s||state[i-1]===2||state[i+1]===2){shape[i]=1-state[i];continue}
      const count=state[i-s-1]+state[i-s]+state[i-s+1]+state[i-1]+state[i]+state[i+1]+state[i+s-1]+state[i+s]+state[i+s+1];
      shape[i]=count<=4?1:0
    }
    // Rank whole multicolour silhouettes. Warm, skin-like patches are a
    // small tie-breaker, never a prerequisite for selecting a subject.
    let best=0,start=0,size=0,confidence=0;
    end=0;
    for(let p=s+1;p<n-s-1;p++){
      if(shape[p]!==1)continue;
      const first=end;
      shape[p]=2;queue[end++]=p;
      let left=w,top=h,bottom=0,last=0,mx=0,my=0,nearest=2,skin=0,perimeter=0,strength=0;
      for(let j=first;j<end;j++){
        const i=queue[j],x=i%s-1,y=(i/s|0)-1,k=4*i;
        left=min(left,x);last=max(last,x);top=min(top,y);bottom=max(bottom,y);
        mx+=x;my+=y;
        const dx=(x-ax)/w,dy=(y-ay)/h;
        nearest=min(nearest,dx*dx+dy*dy);
        const r=c[k],g=c[k+1],b=c[k+2];
        if(r>45&&r>g+6&&g>b-5&&r>b+12&&r-b<125)skin++;
        for(let z=0;z<4;z++){
          const a=i+step[z];
          if(shape[a]===1){shape[a]=2;queue[end++]=a}
          else if(!shape[a]&&state[a]!==2){
            strength+=min(100,boundary(c,state,right,down,i,a,z));
            perimeter++
          }
        }
      }
      const area=end-first,bw=last-left+1,bh=bottom-top+1,fill=area/(bw*bh),fraction=area/(w*h);
      if(area<floor||min(bw,bh)<3||fill<.14||fraction>(manual?.86:.72)||!perimeter)continue;
      if(manual?nearest>.007:nearest>.16||bw>w*.94||bh<.1*h)continue;
      const edge=strength/perimeter,compact=min(1,6*Math.sqrt(area)/perimeter);
      if(edge<max(7,typical*1.12)||compact<.22)continue;
      const evidence=min(1,edge/(24+typical*1.8))*.5+compact*.3+min(1,fill*2)*.2;
      const center=1/(1+8*((mx/area-ax)/w)**2+5*((my/area-ay)/h)**2);
      const focus=manual?1/(1+nearest*12000):center/(1+nearest*18);
      const score=evidence*focus*(.45+min(.75,Math.sqrt(fraction*3)))*(1+min(.2,skin/area));
      if(score>best){
        best=score;start=first;size=area;
        confidence=evidence*(.65+.35*focus)*min(1,area/(floor*2))
      }
    }
    if(!size||confidence<.38)return null;
    shape.fill(0);
    for(let j=start;j<start+size;j++)shape[queue[j]]=1;
    // Fill only small enclosed holes. Large openings stay transparent.
    for(let p=s+1;p<n-s-1;p++){
      if(shape[p]||state[p]===2)continue;
      let closed=true;
      end=1;queue[0]=p;shape[p]=2;
      for(let j=0;j<end;j++){
        const i=queue[j];
        for(let z=0;z<4;z++){
          const a=i+step[z];
          if(state[a]===2)closed=false;
          else if(!shape[a]){shape[a]=2;queue[end++]=a}
        }
      }
      if(closed&&end<max(6,size*.03))for(let j=0;j<end;j++)shape[queue[j]]=1
    }
    // Separable 1-2-1 feather, clamped to existing transparency. The
    // returned array belongs to the caller, including across future frames.
    const alpha=new Uint8ClampedArray(w*h);
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y+1)*s+x+1;
      state[i]=(shape[x?i-1:i]===1)+2*(shape[i]===1)+(shape[x+1<w?i+1:i]===1)
    }
    for(let y=0;y<h;y++)for(let x=0;x<w;x++){
      const i=(y+1)*s+x+1;
      const a=state[y?i-s:i]+2*state[i]+state[y+1<h?i+s:i];
      alpha[y*w+x]=min(c[4*i+3],a*255/16)
    }
    return {data:alpha,width:w,height:h,confidence}
  }
  return {mask}
})();
